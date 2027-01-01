// Builds the public site into dist/: the landing page, and the live demo at /demo/.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
await rm(at('dist'), { recursive: true, force: true }); await mkdir(at('dist/demo'), { recursive: true });
await cp(at('site'), at('dist'), { recursive: true }); await cp(at('public/fonts'), at('dist/fonts'), { recursive: true }); await cp(at('public/icon.svg'), at('dist/icon.svg'));
await build({ entryPoints: [at('demo/main.js')], outfile: at('dist/demo/demo.js'), bundle: true, format: 'esm', target: 'es2022', define: { 'globalThis.DEMO': 'true' }, charset: 'utf8' });
await writeFile(at('dist/demo/demo.css'), (await readFile(at('public/app.css'), 'utf8')).replaceAll('url(/fonts/', 'url(../fonts/') + await readFile(at('demo/demo.css'), 'utf8'));
await writeFile(at('dist/demo/index.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Greenlit live demo</title><meta name="description" content="Try Greenlit as an admin, an editor, a read-only colleague or a client."><link rel="icon" href="../icon.svg"><link rel="stylesheet" href="demo.css"></head>
<body><div id="app"></div><noscript>The demo needs JavaScript.</noscript><script type="module" src="demo.js"></script></body></html>
`);
console.log('Site written to dist/');
