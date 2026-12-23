// 打包 plugin 前端（hono/jsx/dom）到 dist/plugin/public：app.js、app.css 與字型。
// 用法：node scripts/build-client.mjs [--watch]
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = `${root}dist/plugin/public`;
const watch = process.argv.includes('--watch');

await rm(outdir, { recursive: true, force: true });

const options = {
  absWorkingDir: root,
  entryPoints: { app: 'src/plugin/client/main.tsx' },
  outdir,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  jsx: 'automatic',
  jsxImportSource: 'hono/jsx/dom',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  // 字型檔名帶雜湊，可以長期快取
  assetNames: 'assets/[name]-[hash]',
  loader: { '.woff2': 'file', '.woff': 'file' },
  logLevel: 'info',
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
