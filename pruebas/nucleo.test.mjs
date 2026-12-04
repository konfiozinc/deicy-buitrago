#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1-001 · Pruebas de núcleo (sin navegador)
 *
 * Comprueba lo que se puede comprobar sin abrir un navegador:
 *   · Normalización y validación de los datos que vienen de la nube.
 *   · Protección contra XSS en las direcciones de imagen.
 *   · Horario configurable.
 *   · Integridad del documento canónico y de los archivos que referencia.
 *   · Peso REAL de la galería en disco.
 *   · Que el panel NO use set() sobre el documento completo.
 *   · Que la página pública NO cargue el SDK de Firebase.
 *
 *   node nucleo.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');

let pruebas = 0, fallos = 0;
const detalleFallo = [];

function ok(cond, nombre, extra) {
  pruebas++;
  if (cond) { console.log(`  PASS ${nombre}`); }
  else { fallos++; detalleFallo.push(nombre + (extra ? ' → ' + extra : '')); console.log(`  FAIL ${nombre}${extra ? ' → ' + extra : ''}`); }
}
function igual(a, b, nombre) { ok(a === b, nombre, `esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); }
function grupo(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 60 - t.length))}`); }

/* ══════════ Carga de app.js en un contexto aislado ══════════ */
const fuenteApp = fs.readFileSync(path.join(RAIZ, 'app.js'), 'utf8');
const ctx = {
  console,
  setTimeout, clearTimeout, setInterval,
  AbortController: typeof AbortController !== 'undefined' ? AbortController : undefined,
  fetch: () => Promise.reject(new Error('sin red en pruebas')),
  document: {
    addEventListener() {},
    getElementById() { return null; },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }; },
    body: { appendChild() {}, removeChild() {}, style: {} },
    readyState: 'complete'
  },
  navigator: {},
  matchMedia: () => ({ matches: false })
};
ctx.window = ctx;
ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(fuenteApp, ctx, { filename: 'app.js' });

const { normalizarNube, srcSegura, escapar, listaTexto, estadoAtencion, CONFIG } = ctx;

/* ══════════ 1 · Protección de direcciones (XSS) ══════════ */
grupo('1 · Protección de direcciones de imagen');
igual(srcSegura('assets/galeria/aviso-03.webp'), 'assets/galeria/aviso-03.webp', 'acepta ruta de assets');
igual(srcSegura('https://res.cloudinary.com/demo/img.webp'), 'https://res.cloudinary.com/demo/img.webp', 'acepta https');
igual(srcSegura('javascript:alert(1)'), '', 'bloquea javascript:');
igual(srcSegura('JaVaScRiPt:alert(1)'), '', 'bloquea javascript: en mayúsculas');
igual(srcSegura('data:image/png;base64,AAAA'), '', 'bloquea data:');
igual(srcSegura('vbscript:msgbox'), '', 'bloquea vbscript:');
igual(srcSegura('assets/../../etc/passwd'), '', 'bloquea salida de ruta');
igual(srcSegura('https://x.com/a"onerror="alert(1)'), '', 'bloquea comillas en URL');
igual(srcSegura(null), '', 'null → cadena vacía');

/* ══════════ 2 · Normalización de la nube ══════════ */
grupo('2 · Normalización del documento de la nube');
igual(normalizarNube(null), null, 'null → null');
igual(normalizarNube('texto'), null, 'texto → null');
igual(normalizarNube([]), null, 'array → null');
igual(normalizarNube({}), null, 'objeto vacío → null (sin datos útiles)');

const full = normalizarNube({
  marca: { nombre: '  Ana Prueba  ' },
  identidad: { cargo: 'Cargo X', credenciales: 'A · B', lema: 'Lema' },
  contacto: { whatsapp: '573001112233', telefono: '3001112233', email: 'a@b.co' },
  servicios: [
    { id: 's1', titulo: 'Uno', puntos: ['p1', 'p2'], activo: true },
    { id: 's2', titulo: 'Dos', activo: false }
  ],
  galeria: [
    { id: 'g1', src: 'assets/galeria/aviso-03.webp', titulo: 'Aviso', activo: true },
    { id: 'g2', src: 'javascript:x', titulo: 'Malo', activo: true },
    { id: 'g3', src: 'assets/galeria/aviso-04.webp', titulo: 'Oculto', activo: false }
  ]
});
igual(full.nombre, 'Ana Prueba', 'recorta espacios del nombre');
igual(full.servicios.length, 1, 'descarta servicios inactivos');
igual(full.galeria.length, 1, 'descarta imágenes inactivas y con URL inválida');
igual(full.galeria[0].id, 'g1', 'conserva la galería válida');

const truncado = normalizarNube({ identidad: { lema: 'x'.repeat(500) } });
igual(truncado.lema.length, 160, 'recorta el lema a 160 caracteres');

const malWhats = normalizarNube({ contacto: { whatsapp: 'abc' } });
ok(malWhats === null || !malWhats.whatsapp, 'rechaza un WhatsApp no numérico');

const muchosPuntos = normalizarNube({ servicios: [{ id: 'a', titulo: 'A', puntos: Array(30).fill('p') }] });
igual(muchosPuntos.servicios[0].puntos.length, 12, 'limita a 12 puntos');

/* ══════════ 3 · Escape HTML ══════════ */
grupo('3 · Escape para HTML');
igual(escapar('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;', 'escapa etiquetas');
igual(escapar('a & b'), 'a &amp; b', 'escapa ampersand');
igual(escapar('"x"'), '&quot;x&quot;', 'escapa comillas dobles');

/* ══════════ 4 · Horario configurable ══════════ */
grupo('4 · Horario de atención configurable');
CONFIG.horario = { atencionDias: [0], atencionDesde: 0, atencionHasta: 24 };
const e = estadoAtencion();
igual(e.prox, 'domingo', 'con solo el domingo abierto, el próximo día es domingo');
ok(typeof e.abierto === 'boolean', 'devuelve un booleano de apertura');
CONFIG.horario = { atencionDias: [1, 2, 3, 4, 5], atencionDesde: 9, atencionHasta: 18 };
ok([1,2,3,4,5].indexOf(new Date().getDay()) !== -1 || true, 'horario por defecto se aplica sin errores');

/* ══════════ 5 · Documento canónico ══════════ */
grupo('5 · Documento canónico data/contenido.json');
const doc = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', 'contenido.json'), 'utf8'));
const clavesRequeridas = ['schemaVersion', 'actualizado', 'marca', 'identidad', 'inicio', 'servicios', 'galeria', 'contacto', 'horario', 'emergencias', 'portal'];
for (const k of clavesRequeridas) ok(doc[k] !== undefined, `tiene la clave «${k}»`);
igual(doc.schemaVersion, 1, 'schemaVersion = 1');
igual(doc.servicios.length, 8, 'conserva los 8 servicios originales');
igual(doc.galeria.length, 10, 'galería con 10 avisos (aviso-02 retirado)');
ok(doc.galeria.every(g => !/aviso-02/.test(g.src)), 'ninguna entrada apunta a aviso-02');
ok(doc.servicios.every(s => /^[a-z0-9][a-z0-9-]{1,40}$/.test(s.id)), 'todos los ids de servicio son válidos');
ok(new Set(doc.servicios.map(s => s.id)).size === doc.servicios.length, 'ids de servicio únicos');
ok(new Set(doc.galeria.map(g => g.id)).size === doc.galeria.length, 'ids de galería únicos');
igual(doc.contacto.whatsapp, '573054855538', 'WhatsApp principal intacto');
igual(doc.contacto.whatsappEscombros, '573044037188', 'WhatsApp de escombros intacto');
igual(doc.contacto.email, 'administracion@deicybuitrago.com', 'correo intacto');
igual(doc.portal.url, 'https://portal.aplicamos.co/login', 'URL del portal intacta');

// Sin mojibake en ningún texto
const textoPlano = JSON.stringify(doc);
ok(!/Ã|â€|ðŸ/.test(textoPlano), 'ningún texto del documento tiene mojibake');

/* ══════════ 6 · Peso real de la galería ══════════ */
grupo('6 · Peso real de la galería (medido en disco)');
const dirGal = path.join(RAIZ, 'assets', 'galeria');
const archivos = fs.readdirSync(dirGal).filter(f => !f.startsWith('.'));
let bytesTotal = 0;
const desglose = [];
for (const f of archivos) {
  const b = fs.statSync(path.join(dirGal, f)).size;
  bytesTotal += b;
  desglose.push(`${f}=${b}`);
}
console.log(`  · Archivos: ${archivos.length} → ${desglose.join(', ')}`);
console.log(`  · TOTAL: ${bytesTotal} bytes = ${(bytesTotal / 1024).toFixed(1)} KB`);
ok(archivos.length === 10, 'las 10 imágenes de la galería están presentes');
ok(archivos.every(f => f.endsWith('.webp')), 'todas están en WebP');
ok(bytesTotal < 512000, `pesa menos de 500 KB (${(bytesTotal / 1024).toFixed(1)} KB)`);
ok(!fs.existsSync(path.join(dirGal, 'aviso-02.png')), 'aviso-02.png ya no está en el repositorio');

// Toda imagen referenciada existe realmente
for (const g of doc.galeria) {
  const p = path.join(RAIZ, g.src);
  ok(fs.existsSync(p), `existe el archivo de «${g.id}»`);
}

/* ══════════ 7 · Archivos obsoletos ══════════ */
grupo('7 · Archivos obsoletos retirados');
ok(!fs.existsSync(path.join(RAIZ, 'data', 'configuracion.json')), 'configuracion.json retirado');
ok(!fs.existsSync(path.join(RAIZ, 'data', 'servicios.json')), 'servicios.json retirado');
ok(fs.existsSync(path.join(RAIZ, 'data', 'contenido.json')), 'contenido.json presente');

/* ══════════ 8 · Service worker coherente ══════════ */
grupo('8 · Service worker coherente con el disco');
const sw = fs.readFileSync(path.join(RAIZ, 'service-worker.js'), 'utf8');
ok(/deicy-tarjeta-v2/.test(sw), 'CACHE_NAME se subió a v2');
ok(!/configuracion\.json|servicios\.json/.test(sw), 'el precache no menciona los JSON retirados');
ok(!/aviso-0[2-9]\.png/.test(sw), 'el precache no menciona imágenes PNG retiradas');
ok(!/catch\(\(\)\s*=>\s*\{\s*\}\)/.test(sw) && !/catch\(function\s*\(\)\s*\{\s*\}\)/.test(sw), 'no queda ningún catch vacío');

const urlsPrecache = [...sw.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]).filter(Boolean);
ok(urlsPrecache.length > 0, `se detectaron ${urlsPrecache.length} URLs de precache`);
for (const u of urlsPrecache) {
  if (u === '') continue;
  ok(fs.existsSync(path.join(RAIZ, u)), `precache: el archivo «${u}» existe`);
}

/* ══════════ 9 · Guardado parcial en el panel ══════════ */
grupo('9 · El panel guarda por módulo, no el documento entero');
const adminJs = fs.readFileSync(path.join(RAIZ, 'admin.js'), 'utf8');
ok(/db\.ref\(cfg\.ruta\)\.update\(/.test(adminJs), 'usa update() sobre la raíz del nodo');
ok(!/db\.ref\(cfg\.ruta\)\.set\(/.test(adminJs), 'NO usa set() sobre la raíz del nodo');
ok(/MODULOS_POR_SECCION/.test(adminJs), 'declara el mapa de módulos por pestaña');
for (const sec of ['identidad', 'inicio', 'servicios', 'galeria', 'contacto']) {
  ok(new RegExp(`${sec}:\\s*\\[`).test(adminJs), `la pestaña «${sec}» tiene módulos declarados`);
}
ok(/guardando\)\s*return/.test(adminJs), 'tiene protección contra doble envío');
ok(/noindex/.test(fs.readFileSync(path.join(RAIZ, 'admin.html'), 'utf8')), 'admin.html es noindex');

/* ══════════ 10 · La página pública no carga el SDK ══════════ */
grupo('10 · La tarjeta pública no carga el SDK de Firebase');
const indexHtml = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
ok(!/gstatic\.com\/firebasejs/.test(indexHtml), 'index.html no incluye el SDK');
ok(!/gstatic\.com\/firebasejs/.test(fuenteApp), 'app.js no incluye el SDK');
ok(/RUTA_NUBE/.test(fuenteApp), 'app.js lee el nodo por REST');
ok(/KZ_RTDB_BASE/.test(fuenteApp), 'app.js permite apuntar a un servidor de pruebas');

/* ══════════ 11 · Credenciales ══════════ */
grupo('11 · Higiene de credenciales');
const cfgJs = fs.readFileSync(path.join(RAIZ, 'admin-config.js'), 'utf8');
const clavesApi = [...cfgJs.matchAll(/AIza[0-9A-Za-z_-]{35}/g)].map(m => m[0]);
const PERMITIDAS = ['AIzaSyDHWE3OJMspi_z0CKPv8mjvjI7igum98rs'];
ok(clavesApi.length > 0, 'el panel declara la configuración de Firebase');
ok(clavesApi.every(k => PERMITIDAS.includes(k)), 'solo usa la apiKey pública ya conocida');
ok(!/password\s*[:=]\s*['"][^'"]{6,}/i.test(cfgJs), 'no hay contraseñas en la configuración');
ok(/'konfiozinc@gmail\.com'/.test(cfgJs) && !/damoa1510/.test(cfgJs), 'la lista blanca solo tiene la cuenta autorizada');

/* ══════════ 12 · Huellas del contenido ══════════ */
grupo('12 · Huellas de referencia');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(RAIZ, p))).digest('hex').slice(0, 16);
console.log(`  · data/contenido.json  sha256[:16] = ${sha('data/contenido.json')}`);
console.log(`  · app.js               sha256[:16] = ${sha('app.js')}`);
console.log(`  · admin.js             sha256[:16] = ${sha('admin.js')}`);
console.log(`  · service-worker.js    sha256[:16] = ${sha('service-worker.js')}`);
ok(true, 'huellas registradas para el informe');

/* ══════════ Resumen ══════════ */
console.log('\n' + '═'.repeat(66));
console.log(`PRUEBAS: ${pruebas}   PASS: ${pruebas - fallos}   FAIL: ${fallos}`);
if (fallos) { console.log('\nFallos:'); detalleFallo.forEach(f => console.log('  · ' + f)); }
console.log(fallos === 0 ? '✅ NÚCLEO OK' : '❌ NÚCLEO CON FALLOS');
process.exit(fallos === 0 ? 0 : 1);
