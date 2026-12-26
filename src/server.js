// Local test server: in-memory data, a built-in test user and pretend payments. Production runs on Vercel (api/index.js).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { config } from './config.js';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { memoryKv } from './kv.js';

const app = createApp(openDb(memoryKv(), config.freeSearches), { dev: true });
const { headers } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const pageHeaders = Object.fromEntries(headers[0].headers.map((h) => [h.key, h.value]));
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', json: 'application/json' };

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname.startsWith('/api/')) {
    const chunks = await Array.fromAsync(req);
    const r = await app(new Request(`http://localhost${req.url}`, {
      method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined,
    }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(await r.text());
  }
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!/^[\w-]+\.\w+$/.test(name)) return res.writeHead(404).end();
  try {
    const file = await readFile(new URL(`../public/${name}`, import.meta.url));
    res.writeHead(200, { ...pageHeaders, 'Content-Type': types[name.split('.').pop()] }).end(file);
  } catch { res.writeHead(404).end(); }
}).listen(config.port, '127.0.0.1', () => console.log(`http://localhost:${config.port} (sinov rejimi)`));
