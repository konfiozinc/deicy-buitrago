#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1.2 · Pruebas de regresión de las correcciones
 *
 * Cubre lo que las seis baterías de base NO cubrían:
 *   A · Persistencia real: guardar → recargar → sigue → guardar → recargar → sigue.
 *   B · schemaVersion se escribe en el primer guardado de las CINCO pestañas.
 *   C · Fusión semilla + nube: un documento parcial no borra la semilla ni se
 *       descarta, y lo que está en la nube manda.
 *   D · El teléfono fijo ya no existe en ninguna parte.
 *   E · Todas las rutas locales de imagen de app.js existen en disco.
 *
 * Solo emulador. No toca producción.
 *
 *   node regresion-fase12.cjs
 */
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const PW = 'C:\\Users\\usuario29\\Documents\\KONFIO_ZINC\\6-LANDING-PAGES\\Konfio-Zinc-Web\\herramientas\\node_modules\\playwright';
const { chromium } = require(PW);

const RAIZ = path.resolve(__dirname, '..');
const PUERTO = 8161;
const BASE = `http://127.0.0.1:${PUERTO}`;
const EMU_AUTH = 'http://127.0.0.1:9199';
const NS = 'demo-deicy-default-rtdb';
const DB = 'http://127.0.0.1:9100';
const CLAVE = 'Prueba1234';
const CUENTA = 'konfiozinc@gmail.com';

let pruebas = 0, fallos = 0;
const hallazgos = [];
const ok = (c, n, x) => { pruebas++; if (c) console.log(`  PASS ${n}`); else { fallos++; hallazgos.push(n + (x ? ' → ' + x : '')); console.log(`  FAIL ${n}${x ? ' → ' + x : ''}`); } };
const igual = (a, b, n) => ok(a === b, n, `esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`);
const grupo = (t) => console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 56 - t.length))}`);
const dormir = (ms) => new Promise(r => setTimeout(r, ms));

async function esperar(url, n = 60) { for (let i = 0; i < n; i++) { try { const r = await fetch(url); if (r.ok) return; } catch (e) { } await dormir(200); } throw new Error('sin servidor: ' + url); }
async function crearUsuario() {
  const r = await fetch(`${EMU_AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: CUENTA, password: CLAVE, returnSecureToken: true })
  });
  const j = await r.json();
  if (j.error && j.error.message !== 'EMAIL_EXISTS') throw new Error(j.error.message);
}
async function token() {
  await crearUsuario();
  const r = await fetch(`${EMU_AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: CUENTA, password: CLAVE, returnSecureToken: true })
  });
  const j = await r.json();
  if (!j.idToken) throw new Error('sin token');
  return j.idToken;
}
const leerNodo = async (tk) => {
  const r = await fetch(`${DB}/deicy/contenido.json?ns=${NS}&auth=${tk}`);
  return r.status === 200 ? await r.json() : null;
};
const escribirNodo = async (tk, datos) => {
  const r = await fetch(`${DB}/deicy/contenido.json?ns=${NS}&auth=${tk}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos)
  });
  return r.status;
};
const limpiar = async (tk) => {
  await fetch(`${DB}/deicy/contenido.json?ns=${NS}&auth=${tk}`, { method: 'PUT', body: 'null' });
};

(async () => {
  const servidor = spawn(process.execPath, [path.join(__dirname, 'servidor.mjs'), '--puerto', String(PUERTO)], { stdio: 'ignore' });
  let nav;
  try {
    await esperar(`${BASE}/index.html`);
    const tk = await token();
    const semilla = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', 'contenido.json'), 'utf8'));

    nav = await chromium.launch({ headless: true });
    const ctx = await nav.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(({ a, d, u }) => { window.KZ_EMULADOR = { auth: a, database: d, databaseURL: u }; },
      { a: EMU_AUTH, d: { host: '127.0.0.1', port: 9100 }, u: `https://${NS}.firebaseio.com` });

    async function abrirPanel() {
      const p = await ctx.newPage();
      await p.goto(`${BASE}/admin.html`);
      const auto = await p.waitForSelector('#panel', { state: 'visible', timeout: 6000 }).then(() => true).catch(() => false);
      if (!auto) {
        await p.waitForSelector('#email', { state: 'visible', timeout: 15000 });
        await p.fill('#email', CUENTA);
        await p.fill('#password', CLAVE);
        await p.click('#btnEntrar');
        await p.waitForSelector('#panel', { state: 'visible', timeout: 15000 });
      }
      await p.waitForFunction(() => document.querySelectorAll('#lista-servicios .item').length > 0, null, { timeout: 15000 });
      return p;
    }
    async function ir(p, tab) { await p.click(`.tab[data-tab="${tab}"]`); await p.waitForSelector(`#sec-${tab}.activa`); await dormir(120); }
    async function guardar(p, tab) {
      await ir(p, tab);
      await p.click('#btnGuardar');
      await p.waitForFunction(() => /Guardado|No se pudo/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });
      return (await p.textContent('#estado')).trim();
    }

    /* ═════════ A · PERSISTENCIA REAL ═════════ */
    grupo('A · Guardar → recargar → sigue → guardar → recargar → sigue');
    await limpiar(tk);

    // 1) primer guardado
    let p = await abrirPanel();
    await ir(p, 'identidad');
    await p.fill('#m-nombre', 'PERSISTE PASO 1');
    await guardar(p, 'identidad');
    let n = await leerNodo(tk);
    ok(!!n && n.schemaVersion !== undefined, 'el primer guardado escribe schemaVersion', JSON.stringify(Object.keys(n || {})));
    igual(n && n.schemaVersion, 1, 'schemaVersion vale 1');
    await p.close();

    // 2) recarga: debe conservarlo
    p = await abrirPanel();
    igual((await p.inputValue('#m-nombre')), 'PERSISTE PASO 1', 'tras recargar, el cambio persiste');
    await p.close();

    // 3) segundo guardado sobre el documento ya existente
    p = await abrirPanel();
    await ir(p, 'identidad');
    await p.fill('#i-cargo', 'CARGO PERSISTE PASO 2');
    await guardar(p, 'identidad');
    n = await leerNodo(tk);
    igual(n.marca.nombre, 'PERSISTE PASO 1', 'el nombre del primer guardado sobrevive al segundo');
    igual(n.identidad.cargo, 'CARGO PERSISTE PASO 2', 'y el cargo nuevo se guardó');
    await p.close();

    // 4) recarga otra vez: deben seguir los dos
    p = await abrirPanel();
    igual((await p.inputValue('#m-nombre')), 'PERSISTE PASO 1', 'segunda recarga: el nombre sigue');
    igual((await p.inputValue('#i-cargo')), 'CARGO PERSISTE PASO 2', 'segunda recarga: el cargo sigue');
    ok(await p.locator('#lista-servicios .item').count() === 8, 'la pestaña Servicios conserva los 8 (desde la semilla)');
    await p.close();

    /* ═════════ B · schemaVersion EN LAS CINCO PESTAÑAS ═════════ */
    grupo('B · schemaVersion en el primer guardado de cada pestaña');
    for (const tab of ['identidad', 'inicio', 'servicios', 'galeria', 'contacto']) {
      await limpiar(tk);
      const pg = await abrirPanel();
      await guardar(pg, tab);
      const d = await leerNodo(tk);
      ok(!!d && d.schemaVersion === 1, `«${tab}» escribe schemaVersion=1`, JSON.stringify(d && Object.keys(d)));
      await pg.close();
    }

    /* ═════════ C · FUSIÓN SEMILLA + NUBE ═════════ */
    grupo('C · Un documento parcial no se descarta y no borra la semilla');
    await escribirNodo(tk, {
      schemaVersion: 1,
      actualizado: '2026-12-04',
      identidad: { cargo: 'CARGO DE LA NUBE', credenciales: 'X · Y', lema: 'LEMA DE LA NUBE' }
    });
    let pg = await abrirPanel();
    igual((await pg.inputValue('#i-cargo')), 'CARGO DE LA NUBE', 'lo que está en la nube manda (cargo)');
    igual(await pg.locator('#lista-servicios .item').count(), 8, 'los servicios que NO están en la nube vienen de la semilla');
    igual(await pg.locator('#lista-galeria .item').count(), 10, 'la galería también viene de la semilla');
    ok((await pg.inputValue('#m-nombre')) === semilla.marca.nombre, 'y el nombre viene de la semilla');
    await pg.close();

    // Documento SIN schemaVersion (lo que escribía la versión anterior con el fallo)
    grupo('C2 · Documento parcial SIN schemaVersion (compatibilidad hacia atrás)');
    await escribirNodo(tk, {
      actualizado: '2026-12-04',
      marca: { nombre: 'NOMBRE SIN SCHEMAVERSION' },
      identidad: { cargo: 'CARGO SIN SCHEMAVERSION' }
    });
    pg = await abrirPanel();
    igual((await pg.inputValue('#m-nombre')), 'NOMBRE SIN SCHEMAVERSION', 'no se descarta por no tener schemaVersion');
    igual((await pg.inputValue('#i-cargo')), 'CARGO SIN SCHEMAVERSION', 'y aplica el cargo');
    igual(await pg.locator('#lista-servicios .item').count(), 8, 'rellena los módulos ausentes desde la semilla');
    await pg.close();

    /* ═════════ D · TELÉFONO FIJO ELIMINADO ═════════ */
    grupo('D · El teléfono fijo ya no existe');
    const htmlAdmin = fs.readFileSync(path.join(RAIZ, 'admin.html'), 'utf8');
    const jsAdmin = fs.readFileSync(path.join(RAIZ, 'admin.js'), 'utf8');
    const htmlIndex = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
    const jsApp = fs.readFileSync(path.join(RAIZ, 'app.js'), 'utf8');
    const cfgJs = fs.readFileSync(path.join(RAIZ, 'admin-config.js'), 'utf8');

    ok(!/id="c-fijo"/.test(htmlAdmin), 'admin.html no tiene el campo #c-fijo');
    ok(!/data-campo="contacto\.fijo"/.test(htmlAdmin), 'admin.html no enlaza contacto.fijo');
    ok(!/data-campo="contacto\.fijo"/.test(jsAdmin), 'admin.js no enlaza contacto.fijo');
    ok(semilla.contacto.fijo === undefined, 'data/contenido.json no trae contacto.fijo', JSON.stringify(Object.keys(semilla.contacto)));
    ok(!/6044445636|604 444 5636/.test(htmlIndex + jsApp), 'la tarjeta pública no muestra el número fijo');
    ok(!/6044445636/.test(cfgJs), 'admin-config.js no menciona el número fijo');
    ok(!/c-fijo/.test(htmlAdmin), 'no queda ningún rastro del control en el HTML');

    // El panel no lo muestra y no lo escribe aunque la base lo traiga
    await escribirNodo(tk, { schemaVersion: 1, actualizado: '2026-12-04', contacto: { whatsapp: '573054855538', telefono: '3054855538', fijo: '6044445636' } });
    pg = await abrirPanel();
    await ir(pg, 'contacto');
    igual(await pg.locator('#c-fijo').count(), 0, 'el panel no pinta el campo aunque la base lo traiga');
    await pg.fill('#h-nota', 'GUARDADO LIMPIA EL FIJO');
    await guardar(pg, 'contacto');
    const limpio = await leerNodo(tk);
    ok(limpio.contacto.fijo === undefined, 'al guardar Contacto el campo fijo antiguo se elimina del documento',
      JSON.stringify(limpio.contacto));
    igual(limpio.contacto.whatsapp, '573054855538', 'el WhatsApp vigente se conserva');
    igual(limpio.contacto.telefono, '3054855538', 'el teléfono móvil vigente se conserva');
    await pg.close();

    /* ═════════ E · RUTAS DE IMAGEN DE app.js ═════════ */
    grupo('E · Todas las rutas locales de imagen de app.js existen');
    const refs = [...jsApp.matchAll(/src:\s*'(assets\/[^']+)'/g)].map(m => m[1]);
    console.log(`  · rutas locales encontradas en app.js: ${refs.length}`);
    ok(refs.length === 10, `app.js declara 10 imágenes de galería (${refs.length})`);
    let faltan = 0;
    for (const r of new Set(refs)) {
      const existe = fs.existsSync(path.join(RAIZ, r.replace(/\//g, '\\')));
      if (!existe) { faltan++; console.log(`     ✖ NO EXISTE: ${r}`); }
    }
    igual(faltan, 0, 'ninguna ruta de app.js apunta a un archivo inexistente');
    igual(jsApp.match(/assets\/galeria\/[^']+\.png/g), null, 'app.js no referencia ningún PNG de galería');
    ok(!/aviso-02/.test(jsApp), 'app.js no menciona aviso-02');

    // Y la galería de la semilla coincide con los archivos del disco
    const galDisco = fs.readdirSync(path.join(RAIZ, 'assets', 'galeria')).filter(f => f.endsWith('.webp')).sort();
    const galJson = semilla.galeria.map(g => g.src.split('/').pop()).sort();
    igual(galJson.join(','), galDisco.join(','), 'las 10 imágenes de data/contenido.json son las 10 del disco');

    /* ═════════ F · HASHES ═════════ */
    grupo('F · Huellas SHA-256 de los archivos corregidos');
    for (const f of ['admin.js', 'admin.html', 'app.js', 'data/contenido.json', 'README.md']) {
      const b = fs.readFileSync(path.join(RAIZ, f));
      console.log(`  · ${f.padEnd(22)} ${crypto.createHash('sha256').update(b).digest('hex')}  (${b.length} B)`);
    }
    ok(true, 'huellas registradas');

    await ctx.close();
  } catch (e) {
    fallos++; console.error('\nEXCEPCIÓN:', e && e.stack || e);
  } finally {
    if (nav) await nav.close().catch(() => { });
    servidor.kill();
  }

  console.log('\n' + '═'.repeat(62));
  console.log(`PRUEBAS: ${pruebas}   PASS: ${pruebas - fallos}   FAIL: ${fallos}`);
  if (hallazgos.length) { console.log('\nFallos:'); hallazgos.forEach(f => console.log('  · ' + f)); }
  console.log(fallos === 0 ? '✅ REGRESIÓN FASE 1.2 OK' : '❌ REGRESIÓN CON FALLOS');
  process.exit(fallos === 0 ? 0 : 1);
})();
