# PDF Editor and OCR: implementation plan

Goal: a Sejda-style PDF editor in DEB. You open a PDF, see its pages, click existing text to change it, add new text, images, shapes and signatures, then download the edited PDF. As with every DEB tool, it all runs in the browser and nothing is uploaded.

Status: **plan only. Nothing is built yet.** It needs one new package (see [Packages](#8-packages-needing-approval)).

---

## 1. What is possible, and how far

| Feature | Can we do it? | How close to Sejda |
|---|---|---|
| View pages, zoom, page thumbnails | Yes | Same |
| Add new text (font, size, colour, bold/italic, alignment) | Yes | Same |
| Add images (PNG, JPEG, others via conversion), move, resize, rotate | Yes | Same |
| Whiteout (cover anything with a box) | Yes | Same |
| Shapes: rectangle, ellipse, line, arrow; highlight | Yes | Same |
| Draw / signature (freehand, saved for reuse) | Yes | Same |
| Undo / redo, move and delete anything added | Yes | Same |
| Rotate, delete, reorder and insert blank pages | Yes | Same |
| **Edit existing text** (click a line, retype it) | Yes, with limits | Close. See section 3 |
| Fill existing form fields | Yes | Same for normal forms. Not XFA forms |
| Scanned PDFs (pictures of text) | Yes, with OCR (section 7) | Better than Sejda's editor, which has no OCR |
| Reflow a paragraph when text gets longer | No | Sejda doesn't really do this either. Each line is edited on its own |
| Password-protected PDFs | No | pdf-lib can't save encrypted files. Unlock them first |

In short, everything Sejda's editor does for *adding* content can be matched. *Editing existing text* can reach about 80–90% of Sejda on normal PDFs (Word or Google Docs exports, invoices, letters). It does worse on PDFs with unusual fonts or text sitting on top of images.

---

## 2. How it works

```
         open PDF (File)
               │
   ┌───────────┴────────────┐
   │ pdf.js                 │  renders each page to a <canvas>
   │ (pdfjs-dist)           │  + reads text runs: string, position, font, size
   └───────────┬────────────┘
               │
   HTML overlay layer per page (absolutely positioned, scaled with zoom)
     · existing text runs  → clickable, become editable boxes
     · added objects        → text boxes, images, shapes, drawings
               │
   Edit model (plain JSON, in PDF points):
     { pages: [{ index, rotate, objects: [ {type:'text'|'image'|'rect'|'ellipse'|'line'|'ink'|'textEdit', ...} ] }],
       pageOps: [ reorder / delete / insert / rotate ] }
               │
   Save: pdf-lib opens the ORIGINAL bytes and applies the model
     · text      → page.drawText (embedded font)
     · image     → embedJpg/embedPng + drawImage
     · shapes    → drawRectangle / drawEllipse / drawLine / drawSvgPath
     · ink       → drawSvgPath from the stroke points
     · textEdit  → remove original text (or cover it) + draw the new text
               │
           download edited.pdf
```

Key design rules:

- **The original file is never modified in memory.** Every save starts from the original bytes and replays the edit model. Undo/redo just moves through model snapshots, which keeps undo simple and saves repeatable.
- **All positions are stored in PDF points** (1/72 inch, origin bottom-left, before page rotation). The screen overlay converts with `scale` and the page's `/Rotate`. DEB already has this conversion (`toUserSpace` in `pdf-page-numbers.js`), which gets reused.
- **pdf.js only loads on the editor page.** The rest of DEB stays as light as it is now.

---

## 3. Editing existing text: the hard part

### What pdf.js gives us
`page.getTextContent()` returns text runs (usually one per line or part of a line), each with its string, transform (position, size, angle), width, height and font name.

### Editing flow
1. Click a run. It turns into an editable box at the same spot, size and colour, with a matched font.
2. Type the new text. Enter adds lines. Escape cancels.
3. On save, the original text is taken away and the new text is drawn in its place.

### Removing the original text: two methods

**Method A: true removal (default).** Parse the page's content stream, track the text position through the drawing commands (`BT`/`ET`, `Tm`, `Td`, `TD`, `T*`, `Tf`, `Tj`, `TJ`, `'`, `"`, `cm`, `q`/`Q`), and delete the commands whose text falls inside the edited run's box. Then draw the new text.
- Result: the old text is really gone. It can't be selected, copied or found by search. This matters for privacy, for example when changing an amount on an invoice.
- Works on most normal PDFs.

**Method B: cover (fallback).** If the content stream can't be parsed safely (unusual structure, text inside forms or patterns), draw a box in the background colour over the old text, then draw the new text on top. The background colour is sampled from the rendered page around the text.
- Looks right on plain backgrounds.
- Limit: **the old text is still inside the file** (selectable, searchable). The editor will warn when it uses this method.

### Matching the font
PDFs usually embed only the letters they use (a "subset" font), so we can't reuse the original font for new letters. The plan:
- Read the font name (e.g. `ABCDEF+Calibri-Bold`) and pick the closest match: sans/serif/mono, bold, italic.
- Use the 14 standard PDF fonts (Helvetica, Times, Courier families). They need no package, but they **only support Western characters**. No ₹, no Hindi, no emoji.
- With `@pdf-lib/fontkit` (optional package), we can embed full fonts, either a few bundled free ones (e.g. Noto Sans for Hindi and ₹) or a `.ttf` you pick from your computer. **Recommended if you need ₹ or Hindi.**

Expected result: new text sits in the right place at the right size and colour, but the font may look slightly different from the original. Sejda has the same limitation.

### Other limits of text editing
- Each run is edited separately. Longer text does not push the following lines down.
- Characters in some PDFs map to wrong letters (broken encoding), so pdf.js reads them as gibberish. Those runs are shown as "can't edit, use whiteout".
- Text drawn as shapes (outlined text, logos) isn't text and can't be edited.

---

## 4. User interface

Same DEB layout. The tool page gets a full-width workspace:

```
┌ toolbar ─────────────────────────────────────────────────────────────┐
│ Select │ Edit text │ Add text │ Image │ Whiteout │ Shapes ▾ │ Draw/Sign │
│ Undo Redo │ Zoom − 100% + │ Font ▾ Size Colour B I │      [Save PDF] │
├ thumbnails ┬ pages (scroll) ─────────────────────────────────────────┤
│  [1]       │  ┌───────────────────────┐                              │
│  [2]       │  │  rendered page        │  ← overlay: click text, drag │
│  [3]       │  │  + editable overlay   │     objects, resize handles  │
│  + page    │  └───────────────────────┘                              │
└────────────┴─────────────────────────────────────────────────────────┘
```

- Keyboard: Delete removes the selection, Ctrl+Z / Ctrl+Y undo and redo, arrow keys nudge (Shift for bigger steps), Ctrl+V pastes an image onto the page.
- Drag an image file onto a page to place it there.
- Signatures are saved in this browser (localStorage) for reuse, only if you tick "remember".
- Large PDFs: pages render lazily as you scroll, so 200+ page files stay usable.

---

## 5. Phases

| Phase | What you get | Effort (estimate) |
|---|---|---|
| **1. Viewer + add content** | Open, render, zoom, thumbnails. Add text, images, whiteout, rectangles. Move, resize, delete. Undo/redo. Save. | Largest phase, the foundation |
| **2. More objects** | Ellipse, line, arrow, highlight, freehand draw, signature pad, image rotate, opacity | Medium |
| **3. Edit existing text** | Click-to-edit runs, font matching, Method B (cover) first, then Method A (true removal) | Medium–large. Method A is the riskiest part |
| **4. Pages + forms** | Rotate, delete, reorder, insert blank pages. Fill form fields | Small–medium |
| **5. Unicode fonts** *(only if fontkit approved)* | ₹, Hindi and other scripts. Use your own .ttf | Small |
| **6. OCR tool** | Image/PDF to text, searchable PDF, screenshot paste (section 7) | Medium |
| **7. OCR in the editor** | "Recognise text" on scanned pages, then edit them like normal text | Small–medium, needs phases 3 and 6 |

The OCR tool (phase 6) doesn't depend on the editor, so it can be built first if you want it sooner.

Each phase ships as a working tool, so you can stop after any phase.

---

## 6. Testing

Automated (`node --test`, like the current tests):
- Coordinate conversion screen ↔ PDF points at every zoom and rotation (0/90/180/270).
- Save replays the model: generate PDFs with pdf-lib, apply edits, reload, check objects, page count and sizes.
- Content-stream text removal: run sample streams through it and check that only the targeted text commands are removed and the rest are unchanged byte for byte.
- Undo/redo history.

In the browser (headless Edge, as used for the compression check):
- Edit a text run, save, reload with pdf.js, and confirm the new string is present and the old one is gone (Method A).
- Image add and save, checking that the image is in the output at the right size.
- Every tool page still loads (the existing smoke test).

Test PDFs to collect: a Word export, a Google Docs export, an invoice, a rotated page, a scanned page, a form, a 100+ page file.

---

## 7. OCR (reading text from scans and photos)

OCR uses **Tesseract**, an open-source text-recognition engine with a neural-network (LSTM) model. It runs on your own computer through WebAssembly. The model files are bundled inside DEB, not loaded from the internet, so OCR works offline and your scans never leave the device. It's a recognition model, not a chat AI: it turns pictures of text into real text.

### What OCR adds

| Feature | Where | What it does |
|---|---|---|
| **Image / PDF to text** | New tool: *OCR (Image & PDF to Text)* | Drop a photo, screenshot or scanned PDF, then copy or download the text. Shows a confidence score and highlights unsure words |
| **Searchable PDF** | Same tool, "Make searchable PDF" button | Keeps the scan exactly as it looks and adds an invisible text layer, so you can select, copy and Ctrl+F the text |
| **Edit scanned PDFs** | PDF Editor | On a scanned page, click "Recognise text". The words become editable text runs, so the click-to-edit flow from section 3 then works on scans too (it covers the old pixels, like Method B) |
| **Paste a screenshot** | OCR tool | Ctrl+V a screenshot and get its text straight away |

### Languages
- **English** (included by default).
- **Hindi** (optional, about 2–3 MB more). Mixed English and Hindi pages work by selecting both.
- Other languages can be added later. Each is a separate model file.

### How good it is
- **Clean printed text** (scans, screenshots, typed documents): very good, usually more than 95% of words correct.
- **Phone photos**: good if the photo is sharp, straight and well lit. Before recognising, DEB will straighten, enlarge and boost the contrast of the image automatically.
- **Hindi**: usable, with more mistakes than English, especially with joined letters.
- **Handwriting**: poor. Tesseract isn't trained for it.
- **Speed**: roughly 2–10 seconds per page on a normal laptop. It runs in a background worker, so the page doesn't freeze, and a progress bar shows each page.

### How it fits the design
```
image / PDF page ──► pdf.js renders page to canvas (for PDFs)
                 ──► clean-up: grayscale, contrast, upscale small text, deskew
                 ──► Tesseract worker (WASM + local model) ──► words + boxes + confidence
                         │
          ┌──────────────┼─────────────────────────┐
          ▼              ▼                         ▼
     plain text   searchable PDF:            PDF Editor:
                  pdf-lib draws each word    words become editable
                  invisibly on the page      text runs on scanned pages
```

### Testing
- Generate images of known text (canvas → PNG) and check the recognised text matches above a set accuracy.
- Searchable PDF: reload it with pdf.js and check that `getTextContent()` returns the words at the right positions.
- Check in headless Edge with the network blocked, to prove OCR works offline and makes no network requests.

---

## 8. Packages needing approval

| Package | Why | Size in browser | License |
|---|---|---|---|
| `pdfjs-dist` (v6.5) | **Required.** Renders pages and reads text positions. pdf-lib can't render. | Roughly 1.5 MB, loaded only on the editor and OCR pages and cached offline | Apache-2.0 |
| `@pdf-lib/fontkit` (v1.1) | **Optional.** Full fonts for ₹, Hindi and your own .ttf files | Roughly 0.7 MB, editor page only | MIT |
| `tesseract.js` (v7) | **For OCR.** The recognition engine and its WebAssembly core | Roughly 3–5 MB, OCR and editor pages only | Apache-2.0 |
| `@tesseract.js-data/eng` | **For OCR.** English model | Roughly 4–11 MB depending on the speed/accuracy variant chosen | MIT |
| `@tesseract.js-data/hin` | **Optional.** Hindi model | Roughly 2–3 MB | MIT |

All files are served from DEB itself. Nothing is downloaded from the internet at run time, there is no server and no upload. The OCR models load only on the pages that use them, so the rest of DEB stays as fast as it is now.

---

## 9. Risks

- **Text removal (Method A) on odd PDFs.** Mitigation: if parsing finds anything unexpected, use Method B and tell the user.
- **Font look.** New text may not match the original font exactly (section 3).
- **Memory on huge PDFs.** Mitigation: lazy rendering, and dropping canvases for off-screen pages.
- **OCR accuracy** on blurry photos, handwriting and Hindi (section 7). Unsure words are highlighted so you can check them.
- **Editing signed PDFs** breaks their digital signature. This is unavoidable for any editor; the editor will show a warning.
