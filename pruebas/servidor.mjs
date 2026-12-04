#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1-001 · Servidor de pruebas
 *
 * Sirve el repositorio como lo haría GitHub Pages y, además, responde el nodo
 * REST de Realtime Database en `/deicy/contenido.json` para poder probar la
 * lectura de la nube sin tocar producción.
 *
 *   node servidor.mjs [--puerto 8080] [--sin-nube] [--datos archivo.json]
 *
 *   --sin-nube   devuelve 503 en el nodo (simula la nube caída)
 *   --datos      documento JSON que se sirve en el nodo
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const puerto = Number((args[args.indexOf('--puerto') + 1]) || 8080);
const SIN_NUBE = args.includes('--sin-nube');
const idxDatos = args.indexOf('--datos');
const ARCHIVO_DATOS = idxDatos !== -1 ? args[idxDatos + 1] : null;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8'
};

/** Documento que se sirve en el nodo cuando no se pasa --datos. */
function documentoNube() {
  if (ARCHIVO_DATOS) return JSON.parse(fs.readFileSync(ARCHIVO_DATOS, 'utf8'));
  return JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', 'contenido.json'), 'utf8'));
}

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // ── Nodo REST de Realtime Database ──
  if (url.pathname.startsWith('/deicy/')) {
    if (SIN_NUBE) {
      res.writeHead(503, { 'Content-Type': 'text/plain' });
      res.end('nube no disponible (prueba)');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify(documentoNube()));
    return;
  }

  // ── Estáticos ──
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const destino = path.join(RAIZ, rel);

  // Impide salir de la raíz del proyecto.
  if (!destino.startsWith(RAIZ)) {
    res.writeHead(403); res.end('fuera de raíz'); return;
  }
  if (!fs.existsSync(destino) || fs.statSync(destino).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404');
    return;
  }
  res.writeHead(200, {
    'Content-Type': TIPOS[path.extname(destino).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(destino).pipe(res);
});

servidor.listen(puerto, '127.0.0.1', () => {
  console.log(`Servidor de pruebas: http://127.0.0.1:${puerto}`);
  console.log(`Nodo REST: http://127.0.0.1:${puerto}/deicy/contenido.json ${SIN_NUBE ? '(SIMULANDO CAÍDA)' : ''}`);
});
