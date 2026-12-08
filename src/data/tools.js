// Single source of truth for DEB categories and tools.
// Used by Astro pages at build time and by client scripts (search, recent, favorites).

export const categories = [
  { id: 'images', name: 'Images', title: 'Image tools', color: '#0EA5E9', blurb: 'Compress, convert, resize and clean photos on this computer.' },
  { id: 'pdf', name: 'PDF', title: 'PDF tools', color: '#E11D48', blurb: 'Merge, split, shrink and build PDFs without uploading them.' },
  { id: 'data', name: 'Data', title: 'Data tools', color: '#16A34A', blurb: 'Convert between CSV and JSON and preview tables.' },
  { id: 'developer', name: 'Developer', title: 'Developer tools', color: '#7C3AED', blurb: 'Formatters, encoders, decoders and generators.' },
  { id: 'text', name: 'Text', title: 'Text tools', color: '#D97706', blurb: 'Count, compare, clean and transform text.' },
  { id: 'files', name: 'Files', title: 'File tools', color: '#0D9488', blurb: 'Pack files into a ZIP or open one up.' },
  { id: 'utilities', name: 'Utilities', title: 'Utilities', color: '#DB2777', blurb: 'Converters, calculators and QR codes.' },
  { id: 'security', name: 'Security', title: 'Privacy & security', color: '#4F46E5', blurb: 'Passwords, hashes and photo metadata removal.' },
];

export const tools = [
  { slug: 'pdf-editor', name: 'PDF Editor', cat: 'pdf', desc: 'Edit text, add text, images, shapes and signatures', keys: 'edit pdf text change word image picture sign signature whiteout annotate draw highlight fill', accepts: ['pdf'] },
  { slug: 'ocr', name: 'OCR: Image & PDF to Text', cat: 'text', desc: 'Read text from photos, screenshots and scanned PDFs', keys: 'ocr scan scanned recognise recognize extract text image to text photo screenshot searchable pdf hindi', accepts: ['image', 'pdf'] },
  { slug: 'pdf-merge', name: 'Merge PDF', cat: 'pdf', desc: 'Combine several PDFs in the order you choose', keys: 'combine join append', accepts: ['pdf'] },
  { slug: 'pdf-split', name: 'Split PDF', cat: 'pdf', desc: 'Split by page ranges or into single pages', keys: 'separate extract pages range burst', accepts: ['pdf'] },
  { slug: 'pdf-compress', name: 'Compress PDF', cat: 'pdf', desc: 'Shrink PDFs by compressing the photos and scans inside', keys: 'reduce shrink smaller optimize', accepts: ['pdf'] },
  { slug: 'images-to-pdf', name: 'Images to PDF', cat: 'pdf', desc: 'Turn photos or scans into one PDF', keys: 'jpg png webp scan photo convert', accepts: ['image'] },

  { slug: 'image-compress', name: 'Compress Image', cat: 'images', desc: 'Make images smaller with a live quality preview', keys: 'reduce shrink optimize jpeg webp', accepts: ['image'] },
  { slug: 'image-convert', name: 'Convert Image', cat: 'images', desc: 'Convert between PNG, JPEG and WebP', keys: 'format png jpg jpeg webp change', accepts: ['image'] },
  { slug: 'image-resize', name: 'Resize Image', cat: 'images', desc: 'Change size in pixels or by percentage', keys: 'scale dimensions width height smaller', accepts: ['image'] },
  { slug: 'exif-remove', name: 'Remove Photo Metadata', cat: 'security', desc: 'Strip EXIF, GPS and camera data from photos', keys: 'exif gps location privacy clean strip metadata', accepts: ['image'] },

  { slug: 'word-counter', name: 'Word Counter', cat: 'text', desc: 'Words, characters, sentences and reading time', keys: 'count characters letters length', accepts: ['text'] },
  { slug: 'text-diff', name: 'Compare Text', cat: 'text', desc: 'See line-by-line differences between two texts', keys: 'diff difference compare changes', accepts: ['text'] },

  { slug: 'json-formatter', name: 'JSON Formatter', cat: 'developer', desc: 'Beautify, minify and validate JSON', keys: 'pretty print validate minify lint', accepts: ['json'] },
  { slug: 'base64', name: 'Base64 Encode / Decode', cat: 'developer', desc: 'Encode text or files, decode Base64 back', keys: 'encode decode data url b64', accepts: ['text', 'any'] },

  { slug: 'password-generator', name: 'Password Generator', cat: 'security', desc: 'Strong random passwords from your browser', keys: 'random secure passphrase generate', accepts: [] },

  { slug: 'zip-tool', name: 'ZIP & Unzip', cat: 'files', desc: 'Create a ZIP or extract files from one', keys: 'archive compress extract unzip', accepts: ['zip', 'any'] },

  { slug: 'unit-converter', name: 'Unit Converter', cat: 'utilities', desc: 'Length, weight, temperature, data and more', keys: 'convert units metric imperial', accepts: [] },
  { slug: 'qr-generator', name: 'QR Code Generator', cat: 'utilities', desc: 'Make a QR code for text, a link or Wi-Fi', keys: 'qr barcode link wifi', accepts: ['text'] },

  // ---- Added in round 2 ----
  { slug: 'pdf-rotate', name: 'Rotate PDF', cat: 'pdf', desc: 'Turn all pages or chosen pages by 90°', keys: 'turn orientation landscape portrait', accepts: ['pdf'] },
  { slug: 'pdf-delete-pages', name: 'Delete PDF Pages', cat: 'pdf', desc: 'Remove pages you do not need', keys: 'remove pages cut extract keep', accepts: ['pdf'] },
  { slug: 'pdf-page-numbers', name: 'Add Page Numbers', cat: 'pdf', desc: 'Stamp page numbers on every page', keys: 'number paginate footer header', accepts: ['pdf'] },

  { slug: 'image-crop', name: 'Crop Image', cat: 'images', desc: 'Cut an image to a ratio or exact size', keys: 'trim cut aspect square 16:9', accepts: ['image'] },
  { slug: 'image-rotate', name: 'Rotate & Flip Image', cat: 'images', desc: 'Turn by 90° or mirror an image', keys: 'turn mirror flip orientation', accepts: ['image'] },

  { slug: 'case-converter', name: 'Case Converter', cat: 'text', desc: 'UPPER, lower, Title, camelCase, snake_case and more', keys: 'uppercase lowercase title sentence camel snake kebab', accepts: ['text'] },
  { slug: 'line-tools', name: 'Sort & Clean Lines', cat: 'text', desc: 'Sort, remove duplicates, trim and number lines', keys: 'sort dedupe duplicates unique trim empty lines shuffle reverse', accepts: ['text'] },
  { slug: 'find-replace', name: 'Find & Replace', cat: 'text', desc: 'Replace words or patterns across a text', keys: 'search substitute regex', accepts: ['text'] },

  { slug: 'csv-json', name: 'CSV ⇄ JSON', cat: 'data', desc: 'Convert CSV to JSON and back, with a table preview', keys: 'csv json table spreadsheet excel convert', accepts: ['text', 'json'] },

  { slug: 'url-encode', name: 'URL Encode / Decode', cat: 'developer', desc: 'Percent-encode text and read query strings', keys: 'percent encode decode query string uri', accepts: ['text'] },
  { slug: 'jwt-decoder', name: 'JWT Decoder', cat: 'developer', desc: 'Read the header, payload and expiry of a JWT', keys: 'jwt token json web token decode bearer', accepts: ['text'] },
  { slug: 'uuid-generator', name: 'UUID Generator', cat: 'developer', desc: 'Random v4 UUIDs, one or many at a time', keys: 'guid uuid random id', accepts: [] },
  { slug: 'timestamp-converter', name: 'Timestamp Converter', cat: 'developer', desc: 'Unix time to date and back', keys: 'unix epoch time date iso', accepts: ['text'] },
  { slug: 'regex-tester', name: 'Regex Tester', cat: 'developer', desc: 'Test a regular expression and see every match', keys: 'regular expression regexp match pattern', accepts: ['text'] },

  { slug: 'hash-generator', name: 'Hash Generator', cat: 'security', desc: 'SHA-1, SHA-256, SHA-384, SHA-512 of text or files', keys: 'sha checksum hash digest verify file', accepts: ['text', 'any'] },

  { slug: 'percentage-calculator', name: 'Percentage Calculator', cat: 'utilities', desc: 'Percent of, percent change and more', keys: 'percent increase decrease discount', accepts: [] },
  { slug: 'date-calculator', name: 'Date Calculator', cat: 'utilities', desc: 'Days between dates, age, and adding days', keys: 'days between age add subtract calendar', accepts: [] },
  { slug: 'color-converter', name: 'Color Converter', cat: 'utilities', desc: 'HEX, RGB and HSL with a picker', keys: 'colour hex rgb hsl picker', accepts: [] },
];

export const quickActions = [
  'pdf-editor', 'ocr', 'pdf-merge', 'pdf-compress', 'pdf-rotate', 'image-compress', 'image-resize', 'image-crop',
  'json-formatter', 'jwt-decoder', 'password-generator', 'qr-generator', 'word-counter',
  'exif-remove', 'zip-tool', 'csv-json',
];

export const catById = Object.fromEntries(categories.map((c) => [c.id, c]));
export const toolBySlug = Object.fromEntries(tools.map((t) => [t.slug, t]));
export const toolsIn = (catId) => tools.filter((t) => t.cat === catId);
export const toolUrl = (slug) => `/tools/${slug}/`;
export const catUrl = (catId) => `/${catId}/`;
