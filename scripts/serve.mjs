#!/usr/bin/env node
/**
 * Local COOP/COEP static server for AU-OS v3.0 testing (zero external dependencies).
 * Serves slot_b/ by default (or slot_a/ if --slot=a is passed).
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const slotArg = process.argv.find((a) => a.startsWith('--slot='));
const slotDir = slotArg === '--slot=a' ? 'slot_a' : 'slot_b';
const rootDir = path.join(repoRoot, slotDir);
const port = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const rel = urlPath === '/' ? 'au_core.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(rootDir, rel);

  if (!fullPath.startsWith(rootDir)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'text/plain; charset=utf-8',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`AU-OS v3.0 (${slotDir}) running with COOP/COEP at http://127.0.0.1:${port}/au_core.html`);
});
