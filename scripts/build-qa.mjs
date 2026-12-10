import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
const outdir = '/private/tmp/variable-merge-native-qa';
await mkdir(outdir, { recursive: true });
await build({ entryPoints: ['tests/figma-qa.ts'], outfile: `${outdir}/code.js`, bundle: true, format: 'iife', target: 'es2017', sourcemap: 'inline' });
await writeFile(`${outdir}/manifest.json`, JSON.stringify({ name: 'Variable Merge — Disposable QA', id: 'variable-merge-disposable-qa', api: '1.0.0', documentAccess: 'dynamic-page', main: 'code.js', editorType: ['figma'], networkAccess: { allowedDomains: ['none'] } }, null, 2));
console.log(`Import ${outdir}/manifest.json in Figma Development plugins. Run ONLY in a new empty file named Disposable - Variable Merge QA - 2026-10-16.`);
