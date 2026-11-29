/**
 * Builds the Ticket Designer into ONE self-contained HTML file:
 *
 *   npm run build:designer  →  apps/designer/dist/ticket-designer.html
 *
 * The file works offline: double-click it to open. No server, no install.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['apps/designer/src/main.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110', 'firefox110', 'safari16'],
  minify: true,
  write: false,
  legalComments: 'none',
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const shell = readFileSync('apps/designer/index.html', 'utf8');
const html = shell.replace('<!--APP-->', () => `<script>${js}</script>`);

mkdirSync('apps/designer/dist', { recursive: true });
writeFileSync('apps/designer/dist/ticket-designer.html', html);
console.log(`Built apps/designer/dist/ticket-designer.html (${Math.round(html.length / 1024)} KB)`);
