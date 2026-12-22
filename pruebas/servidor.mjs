// Servidor de archivos mínimo para las pruebas. Uso: node pruebas/servidor.mjs [puerto] [carpeta]
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const puerto = Number(process.argv[2] || 8765);
const raiz = resolve(process.argv[3] || '.');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
createServer((req, res) => {
  let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (ruta.endsWith('/')) ruta += 'index.html';
  const archivo = normalize(join(raiz, ruta));
  if (!archivo.startsWith(raiz)) { res.writeHead(403); res.end(); return; }
  let st;
  try { st = statSync(archivo); } catch (e) { res.writeHead(404); res.end('no'); return; }
  if (st.isDirectory()) { res.writeHead(302, { Location: ruta + '/' }); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
  createReadStream(archivo).pipe(res);
}).listen(puerto, '127.0.0.1', () => console.log('servidor en http://127.0.0.1:' + puerto + ' sirviendo ' + raiz));
