// After `astro build`, list every file in dist/ so the service worker can cache the whole site.
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const skip = new Set(['sw.js', 'precache.json']);

async function walk(dir) {
  const out = [];
  for (const name of await readdir(dir)) {
    const full = join(dir, name);
    if ((await stat(full)).isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

const hash = createHash('sha256');
const files = [];
for (const full of (await walk(dist)).sort()) {
  const rel = relative(dist, full).split(sep).join('/');
  if (skip.has(rel)) continue;
  hash.update(rel).update(await readFile(full));
  files.push('/' + rel.replace(/(^|\/)index\.html$/, '$1'));
}
const version = hash.digest('hex').slice(0, 12);
await writeFile(join(dist, 'precache.json'), JSON.stringify({ version, files }));
console.log(`precache.json: ${files.length} files, version ${version}`);
