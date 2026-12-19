#!/usr/bin/env node
// Servidor estático local para experimentar: node serve.js [porta] [pasta]. Adaptado do WABS.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const raiz = path.resolve(process.argv[3] || import.meta.dirname), porta = Number(process.argv[2] || process.env.PORT || 8000);
const PUBLICO = new Set(['index.html', 'gestor.html', 'manifest.webmanifest', 'gestor.webmanifest', 'sw.js', 'js', 'css', 'vendor', 'assets', 'formularios']);
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.toml': 'text/plain; charset=utf-8' };

http.createServer(async (req, res) => {
  const fim = (c) => res.writeHead(c).end(String(c));
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host ?? '')) return fim(421);
  if (req.method !== 'GET' && req.method !== 'HEAD') return fim(405);
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch { return fim(400); }
  const rel = path.normalize(p.endsWith('/') ? p + 'index.html' : p).split(/[\\/]/).filter(Boolean);
  if (!PUBLICO.has(rel[0]) || rel.some((s) => s.startsWith('.') || s.includes('\0'))) return fim(404);
  try {
    const dados = await readFile(path.join(raiz, ...rel));
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(rel.at(-1))] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : dados);
  } catch { fim(404); }
}).listen(porta, '127.0.0.1', () => console.log(`Motorista: http://localhost:${porta}/\nGestor:    http://localhost:${porta}/gestor.html\n(Ctrl+C para terminar)`));
