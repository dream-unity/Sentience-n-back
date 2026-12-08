import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'dist');
const runtime = ['index.html', 'style.css', 'relational-core.js', 'number-core.js', 'number-speech-data.js', 'audio-clips.js', 'audio-player.js', 'app.js', '.nojekyll'];
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const files = {};
for (const name of runtime) {
  const data = await readFile(resolve(root, name));
  await copyFile(resolve(root, name), resolve(output, name));
  files[name] = { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}
const source = await readFile(resolve(root, 'index.html'), 'utf8');
for (const name of runtime.filter(name => name.endsWith('.js') || name.endsWith('.css'))) {
  if (!source.includes(`./${name}`)) throw new Error(`Runtime asset not linked: ${name}`);
}
let standalone = source.replace('<link rel="stylesheet" href="./style.css">', `<style>\n${await readFile(resolve(root, 'style.css'), 'utf8')}\n</style>`);
for (const name of runtime.filter(name => name.endsWith('.js'))) {
  const script = (await readFile(resolve(root, name), 'utf8')).replace(/<\/script/gi, '<\\/script');
  standalone = standalone.replace(`<script src="./${name}"></script>`, `<script data-bundled-file="${name}">\n${script}\n</script>`);
}
await writeFile(resolve(output, 'sentience-n-back-offline.html'), standalone);
await writeFile(resolve(output, 'release-manifest.json'), JSON.stringify({ version: '3.0.0', source: process.env.GITHUB_SHA || 'local', routes: ['/sentience-n-back/', '/cognivision/sentience-n-back/'], files }, null, 2)+'\n');
console.log(`Built Sentience-n-back: ${runtime.length} runtime files and one complete offline HTML.`);
