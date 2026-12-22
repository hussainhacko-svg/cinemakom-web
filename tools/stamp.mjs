// Writes the file list and a version made from their contents into sw.js:
//   node tools/stamp.mjs
// Run it before every upload, or returning visitors keep the old site.
// It also puts the files only the host reads (robots.txt, _redirects, 404.html)
// into dist/, so the Pages build command needs no change when they do.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const files = ['index.html', 'manifest.webmanifest'];
for (const dir of ['css', 'js', 'icons', 'fonts']) {
  for (const f of readdirSync(new URL(dir, root)).sort()) if (/\.(css|js|svg|png|woff2)$/.test(f)) files.push(`${dir}/${f}`);
}
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(new URL(f, root)));
const version = hash.digest('hex').slice(0, 12);
const sw = new URL('sw.js', root);
writeFileSync(sw, readFileSync(sw, 'utf8')
  .replace(/const VERSION = .*/, `const VERSION = '${version}';`)
  .replace(/const FILES = .*/, `const FILES = ${JSON.stringify(['./'].concat(files))};`));
console.log(`sw.js: ${version}, ${files.length} files`);

// 404.html without _redirects would turn every page but the home page into a 404.
const hostFiles = ['robots.txt', '_redirects', '404.html'];
for (const f of hostFiles) readFileSync(new URL(f, root));
mkdirSync(new URL('dist', root), { recursive: true });
for (const f of hostFiles) copyFileSync(new URL(f, root), new URL(`dist/${f}`, root));
console.log(`dist: ${hostFiles.join(', ')}`);
