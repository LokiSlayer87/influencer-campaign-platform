// Builds the public site into dist/: the landing page, the team app at /app/ and the client portal at /app/client/.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), text = (p) => readFile(at(p), 'utf8');
await rm(at('dist'), { recursive: true, force: true }); await mkdir(at('dist/app/client'), { recursive: true });
await cp(at('site'), at('dist'), { recursive: true }); await cp(at('public/fonts'), at('dist/fonts'), { recursive: true }); await cp(at('public/icon.svg'), at('dist/icon.svg'));
await build({ entryPoints: [at('demo/main.js')], outfile: at('dist/app/app.js'), bundle: true, format: 'esm', target: 'es2022', define: { 'globalThis.DEMO': 'true' }, charset: 'utf8' });
await writeFile(at('dist/app/app.css'), (await text('public/app.css')).replaceAll('url(/fonts/', 'url(../fonts/'));
const page = (portal, title, root) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · Influencer Campaign Platform</title><meta name="theme-color" content="#000000">
<link rel="icon" href="${root}icon.svg"><link rel="apple-touch-icon" href="${root}icons/192.png"><link rel="manifest" href="${root}manifest.webmanifest"><link rel="stylesheet" href="${root}app/app.css"></head>
<body data-portal="${portal}" data-root="${root}"><div id="app"></div><noscript>The platform needs JavaScript.</noscript><script type="module" src="${root}app/app.js"></script></body></html>
`;
await writeFile(at('dist/app/index.html'), page('team', 'Team workspace', '../')); await writeFile(at('dist/app/client/index.html'), page('client', 'Client portal', '../../'));
const files = (await readdir(at('dist'), { recursive: true, withFileTypes: true })).filter((f) => f.isFile() && !f.name.endsWith('.txt')).map((f) => `${f.parentPath}/${f.name}`.slice(at('dist/').length)).sort();
const hash = createHash('sha256'); for (const f of files) hash.update(f).update(await readFile(at(`dist/${f}`)));
const urls = ['./', 'app/', 'app/client/', ...files.filter((f) => !f.endsWith('index.html'))];
await writeFile(at('dist/sw.js'), (await text('demo/sw.js')).replace('__VERSION__', hash.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(urls)));
console.log('Site written to dist/');
