#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1.1 · Auditoría del PRIMER GUARDADO
 *
 * Responde, contra el emulador y con clics reales:
 *   ¿Qué escribe exactamente el primer guardado de cada pestaña?
 *   ¿Qué ve el panel al recargar después de ese primer guardado?
 *   ¿Puede el sitio público consumir un documento parcial?
 *   ¿Dos guardados consecutivos se pisan?
 *
 * SOLO LECTURA sobre producción. No toca nada fuera del emulador.
 *
 *   node primero-guardado.cjs
 */
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const PW = 'C:\\Users\\usuario29\\Documents\\KONFIO_ZINC\\6-LANDING-PAGES\\Konfio-Zinc-Web\\herramientas\\node_modules\\playwright';
const { chromium } = require(PW);

const RAIZ = path.resolve(__dirname, '..');
const PUERTO = 8141;
const BASE = `http://127.0.0.1:${PUERTO}`;
const EMU_AUTH = 'http://127.0.0.1:9199';
const NS = 'demo-deicy-default-rtdb';
const DB = 'http://127.0.0.1:9100';
const CLAVE = 'Prueba1234';
const CUENTA = 'konfiozinc@gmail.com';

let pruebas = 0, fallos = 0;
const hallazgos = [];
const ok = (c, n, x) => { pruebas++; if (c) console.log(`  PASS ${n}`); else { fallos++; hallazgos.push(n + (x ? ' → ' + x : '')); console.log(`  FAIL ${n}${x ? ' → ' + x : ''}`); } };
const grupo = (t) => console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 54 - t.length))}`);
const dormir = (ms) => new Promise(r => setTimeout(r, ms));

async function esperar(url, n = 60) {
  for (let i = 0; i < n; i++) { try { const r = await fetch(url); if (r.ok) return; } catch (e) { } await dormir(200); }
  throw new Error('sin servidor: ' + url);
}
async function crearUsuario(email, clave) {
  const r = await fetch(`${EMU_AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: clave, returnSecureToken: true })
  });
  const j = await r.json();
  if (j.error && j.error.message === 'EMAIL_EXISTS') return;
  if (j.error) throw new Error('signUp: ' + j.error.message);
}
async function token() {
  await crearUsuario(CUENTA, CLAVE);   // el emulador arranca vacío en cada corrida
  const r = await fetch(`${EMU_AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: CUENTA, password: CLAVE, returnSecureToken: true })
  });
  const j = await r.json();
  if (!j.idToken) throw new Error('sin token: ' + JSON.stringify(j.error || j));
  return j.idToken;
}
async function limpiar(tk) {
  const r = await fetch(`${DB}/deicy/contenido.json?ns=${NS}&auth=${tk}`, { method: 'PUT', body: 'null' });
  return r.status;
}
async function leerNodo(tk) {
  const r = await fetch(`${DB}/deicy/contenido.json?ns=${NS}&auth=${tk}`);
  if (r.status !== 200) return { status: r.status, datos: undefined };
  return { status: 200, datos: await r.json() };
}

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

    /** Abre el panel y espera a que cargue el contenido.
     *  La sesión de Firebase persiste entre páginas del mismo contexto, así
     *  que hay que tolerar entrar ya autenticado (que es además lo que ocurre
     *  de verdad al recargar). */
    async function abrirPanel() {
      const p = await ctx.newPage();
      await p.goto(`${BASE}/admin.html`);
      // Si la sesión ya está activa, el panel aparece solo. Si no, se entra.
      const autoLogueado = await p.waitForSelector('#panel', { state: 'visible', timeout: 6000 })
        .then(() => true).catch(() => false);
      if (!autoLogueado) {
        await p.waitForSelector('#formLogin', { state: 'visible', timeout: 15000 });
        await p.waitForSelector('#email', { state: 'visible', timeout: 10000 });
        await p.fill('#email', CUENTA);
        await p.fill('#password', CLAVE);
        await p.click('#btnEntrar');
        await p.waitForSelector('#panel', { state: 'visible', timeout: 15000 });
      }
      await p.waitForFunction(() => document.querySelectorAll('#lista-servicios .item').length > 0, null, { timeout: 15000 });
      return p;
    }
    async function ir(p, tab) {
      await p.click(`.tab[data-tab="${tab}"]`);
      await p.waitForSelector(`#sec-${tab}.activa`);
      await dormir(120);
    }
    async function guardar(p, tab) {
      await ir(p, tab);
      await p.click('#btnGuardar');
      await p.waitForFunction(() => /Guardado|No se pudo/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });
      return (await p.textContent('#estado')).trim();
    }

    /* ═════════ A · NODO VACÍO ═════════ */
    grupo('A · Nodo vacío: qué ve el panel y qué escribe');
    await limpiar(tk);
    let estado = await leerNodo(tk);
    ok(estado.datos === null || estado.datos === undefined, 'el nodo arranca vacío', JSON.stringify(estado.datos));

    let p = await abrirPanel();
    ok(await p.locator('#lista-servicios .item').count() === 8, 'el panel muestra los 8 servicios de la semilla');
    ok(await p.locator('#lista-galeria .item').count() === 10, 'el panel muestra los 10 avisos de la semilla');
    const nombreInicial = await p.inputValue('#m-nombre');
    ok(nombreInicial === semilla.marca.nombre, 'el nombre viene de data/contenido.json', nombreInicial);

    estado = await leerNodo(tk);
    ok(estado.datos === null || estado.datos === undefined,
      'solo abrir el panel NO escribe nada en la base', JSON.stringify(estado.datos));

    /* ═════════ B · GUARDAR SOLO IDENTIDAD ═════════ */
    grupo('B · Primer guardado: SOLO Identidad');
    await p.fill('#m-nombre', 'NOMBRE GUARDADO EN IDENTIDAD');
    const msgB = await guardar(p, 'identidad');
    console.log(`  · estado del panel: «${msgB}»`);
    estado = await leerNodo(tk);
    const clavesB = Object.keys(estado.datos || {});
    console.log(`  · claves escritas en /deicy/contenido: ${JSON.stringify(clavesB)}`);
    console.log(`  · schemaVersion presente: ${estado.datos && estado.datos.schemaVersion !== undefined}`);
    ok(clavesB.includes('marca'), 'escribió marca');
    ok(clavesB.includes('identidad'), 'escribió identidad');
    ok(!clavesB.includes('servicios'), 'NO escribió servicios (correcto: no era su pestaña)');
    ok(!clavesB.includes('galeria'), 'NO escribió galería (correcto)');
    ok(!clavesB.includes('contacto'), 'NO escribió contacto (correcto)');
    ok(!!(estado.datos && estado.datos.schemaVersion !== undefined),
      'escribió schemaVersion en el primer guardado (necesario para reconocer el documento)');

    /* ═════════ C · RECARGA TRAS UN DOCUMENTO PARCIAL ═════════ */
    grupo('C · Recargar el panel con un documento parcial en la base');
    await p.close();
    p = await abrirPanel();
    const nombreTrasRecarga = await p.inputValue('#m-nombre');
    console.log(`  · la base dice «NOMBRE GUARDADO EN IDENTIDAD», el panel muestra «${nombreTrasRecarga}»`);
    ok(nombreTrasRecarga === 'NOMBRE GUARDADO EN IDENTIDAD',
      'al recargar, el panel conserva lo guardado', nombreTrasRecarga);
    ok(await p.locator('#lista-servicios .item').count() === 8,
      'y sigue mostrando los servicios (desde la semilla, no desde la base)');

    /* ═════════ D · SOBRESCRITURA POR RECARGA ═════════ */
    grupo('D · ¿Un segundo guardado puede destruir el primero?');
    await p.fill('#i-lema', 'LEMA NUEVO TRAS RECARGA');
    await guardar(p, 'identidad');
    const trasD = (await leerNodo(tk)).datos;
    console.log(`  · nombre en la base ahora: «${trasD && trasD.marca && trasD.marca.nombre}»`);
    ok(trasD && trasD.marca && trasD.marca.nombre === 'NOMBRE GUARDADO EN IDENTIDAD',
      'el nombre guardado sobrevive al segundo guardado de la misma pestaña',
      trasD && trasD.marca && trasD.marca.nombre);
    ok(trasD && trasD.identidad && trasD.identidad.lema === 'LEMA NUEVO TRAS RECARGA', 'el lema nuevo sí se guardó');
    await p.close();

    /* ═════════ E · CADA PESTAÑA, CON EL NODO VACÍO ═════════ */
    grupo('E · Primer guardado de cada pestaña, siempre sobre nodo vacío');
    const casos = [
      { tab: 'inicio', campos: [['#n-ctaTexto', 'CTA PRIMER GUARDADO']], espera: ['inicio'], noEspera: ['marca', 'servicios', 'galeria', 'contacto'] },
      { tab: 'servicios', campos: null, espera: ['servicios'], noEspera: ['marca', 'galeria', 'contacto', 'inicio'] },
      { tab: 'galeria', campos: null, espera: ['galeria'], noEspera: ['marca', 'servicios', 'contacto', 'inicio'] },
      { tab: 'contacto', campos: [['#h-nota', 'NOTA PRIMER GUARDADO']], espera: ['contacto', 'horario', 'emergencias', 'portal'], noEspera: ['marca', 'servicios', 'galeria'] }
    ];
    const resultado = [];
    for (const c of casos) {
      await limpiar(tk);
      const pg = await abrirPanel();
      await ir(pg, c.tab);                                   // la pestaña primero
      if (c.campos) for (const [sel, val] of c.campos) await pg.fill(sel, val);
      await pg.click('#btnGuardar');
      await pg.waitForFunction(() => /Guardado|No se pudo/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });
      const d = (await leerNodo(tk)).datos || {};
      const claves = Object.keys(d).sort();
      resultado.push({ tab: c.tab, claves, schemaVersion: d.schemaVersion });
      console.log(`  · ${c.tab.padEnd(10)} → ${JSON.stringify(claves)}  schemaVersion=${d.schemaVersion}`);
      for (const k of c.espera) ok(k in d, `${c.tab}: escribió «${k}»`);
      for (const k of c.noEspera) ok(!(k in d), `${c.tab}: NO escribió «${k}»`);
      await pg.close();
    }

    grupo('E2 · Ningún primer guardado deja el documento sin schemaVersion');
    for (const r of resultado) {
      ok(r.schemaVersion !== undefined, `«${r.tab}» escribió schemaVersion`, JSON.stringify(r.claves));
    }

    /* ═════════ F · EL SITIO PÚBLICO CON UN DOCUMENTO PARCIAL ═════════ */
    grupo('F · El sitio público con documento parcialmente inicializado');
    // Documento EXACTAMENTE como lo deja el panel tras guardar solo Identidad:
    // sin schemaVersion y sin servicios ni galería.
    const parcial = {
      actualizado: '2026-12-04',
      marca: { nombre: 'SOLO IDENTIDAD EN LA NUBE' },
      identidad: { cargo: 'CARGO PARCIAL', credenciales: 'C · D', lema: 'LEMA PARCIAL' }
    };
    const archivoParcial = path.join(__dirname, '_parcial-prueba.json');
    fs.writeFileSync(archivoParcial, JSON.stringify(parcial), 'utf8');
    const PUERTO_PARCIAL = PUERTO + 1;
    const servidorParcial = spawn(process.execPath,
      [path.join(__dirname, 'servidor.mjs'), '--puerto', String(PUERTO_PARCIAL), '--datos', archivoParcial],
      { stdio: 'ignore' });

    try {
      await esperar(`http://127.0.0.1:${PUERTO_PARCIAL}/index.html`);
      const ctxSitio = await nav.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      await ctxSitio.addInitScript((b) => { window.KZ_RTDB_BASE = b; }, `http://127.0.0.1:${PUERTO_PARCIAL}`);
      const ps = await ctxSitio.newPage();
      const errs = [];
      ps.on('pageerror', e => errs.push(String(e)));
      await ps.goto(`http://127.0.0.1:${PUERTO_PARCIAL}/index.html`);
      await ps.waitForFunction(() => /SOLO IDENTIDAD/.test(document.querySelector('#c-nombre').textContent), null, { timeout: 10000 }).catch(() => {});
      const nomSitio = (await ps.textContent('#c-nombre')).trim();
      ok(nomSitio === 'SOLO IDENTIDAD EN LA NUBE', 'la tarjeta aplica lo que sí está en la nube (documento sin schemaVersion)', nomSitio);
      ok((await ps.textContent('#c-cargo')).trim() === 'CARGO PARCIAL', 'aplica el cargo parcial');

      await ps.click('#btnServicios');
      await ps.waitForSelector('#overlay.activo .acordeon-item');
      ok(await ps.locator('#overlay .acordeon-item').count() === 8,
        'los servicios NO están en la nube y el sitio los muestra desde lo local (8)');
      await ps.click('#btnCerrar');

      await ps.click('#btnGaleria');
      await ps.waitForSelector('#overlay.activo .carrusel-cont');
      ok(/1 \/ 10/.test((await ps.textContent('.carrusel-cont')).trim()),
        'la galería también cae al respaldo local (1 / 10)', (await ps.textContent('.carrusel-cont')).trim());
      await ps.click('#btnCerrar');

      // Y la sobre de "Sobre Deicy" usa las credenciales de la nube
      await ps.click('#btnSobre');
      await ps.waitForSelector('#overlay.activo .puntos');
      const puntos = await ps.locator('#overlay .puntos li').allTextContents();
      ok(puntos.some(t => /CARGO PARCIAL/.test(t)), 'la ventana «Sobre» usa el cargo de la nube', puntos.join(' | '));

      ok(errs.length === 0, 'sin errores de JavaScript con documento parcial', errs.slice(0, 2).join(' | '));
      await ctxSitio.close();
    } finally {
      servidorParcial.kill();
      try { fs.unlinkSync(archivoParcial); } catch (e) { }
    }

    /* ═════════ G · DOS GUARDADOS CONSECUTIVOS DE PESTAÑAS DISTINTAS ═════════ */
    grupo('G · Dos guardados consecutivos de pestañas distintas');
    await limpiar(tk);
    const pg = await abrirPanel();
    await ir(pg, 'identidad');
    await pg.fill('#m-nombre', 'IDENTIDAD PRIMERO');
    await guardar(pg, 'identidad');
    await ir(pg, 'contacto');
    await pg.fill('#c-whatsapp', '573001119999');
    await guardar(pg, 'contacto');
    const dg = (await leerNodo(tk)).datos || {};
    console.log(`  · claves finales: ${JSON.stringify(Object.keys(dg).sort())}`);
    ok(dg.marca && dg.marca.nombre === 'IDENTIDAD PRIMERO', 'el guardado de Identidad sobrevive al de Contacto');
    ok(dg.contacto && dg.contacto.whatsapp === '573001119999', 'el WhatsApp nuevo se guardó');
    ok(!!dg.schemaVersion, 'schemaVersion sigue presente');

    // Y en el sentido inverso
    await limpiar(tk);
    await pg.close();
    const pg2 = await abrirPanel();
    await ir(pg2, 'contacto');
    await pg2.fill('#c-whatsapp', '573001118888');
    await guardar(pg2, 'contacto');
    await ir(pg2, 'identidad');
    await pg2.fill('#m-nombre', 'IDENTIDAD DESPUES');
    await guardar(pg2, 'identidad');
    const dg2 = (await leerNodo(tk)).datos || {};
    ok(dg2.contacto && dg2.contacto.whatsapp === '573001118888', 'en orden inverso, Contacto también sobrevive');
    ok(dg2.marca && dg2.marca.nombre === 'IDENTIDAD DESPUES', 'e Identidad se guardó');
    await pg2.close();

    /* ═════════ H · RECARGA FINAL: ¿ve el usuario todo lo guardado? ═════════ */
    grupo('H · Recarga final con varios módulos guardados');
    const pg3 = await abrirPanel();
    const nomFinal = await pg3.inputValue('#m-nombre');
    await pg3.click('.tab[data-tab="contacto"]');
    await pg3.waitForSelector('#sec-contacto.activa');
    const waFinal = await pg3.inputValue('#c-whatsapp');
    const servFinal = await pg3.locator('#lista-servicios .item').count();
    console.log(`  · panel tras recargar → nombre="${nomFinal}" whatsapp="${waFinal}" servicios=${servFinal}`);
    ok(nomFinal === 'IDENTIDAD DESPUES', 'la identidad guardada se ve al recargar', nomFinal);
    ok(waFinal === '573001118888', 'el contacto guardado se ve al recargar', waFinal);
    await pg3.close();

    await ctx.close();
  } catch (e) {
    fallos++;
    console.error('\nEXCEPCIÓN:', e && e.stack || e);
  } finally {
    if (nav) await nav.close().catch(() => { });
    servidor.kill();
  }

  console.log('\n' + '═'.repeat(62));
  console.log(`PRUEBAS: ${pruebas}   PASS: ${pruebas - fallos}   FAIL: ${fallos}`);
  if (hallazgos.length) { console.log('\nHallazgos:'); hallazgos.forEach(f => console.log('  · ' + f)); }
  console.log(fallos === 0 ? '✅ PRIMER GUARDADO SIN RIESGOS' : '❌ HAY RIESGO DE PÉRDIDA DE INFORMACIÓN');
  process.exit(fallos === 0 ? 0 : 1);
})();
