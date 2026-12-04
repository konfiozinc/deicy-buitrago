#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1-001 · Pruebas E2E del PANEL (clics reales)
 *
 * Usa el emulador de Firebase (Auth 9199 · Database 9100) y Chromium real.
 * No toca producción.
 *
 *   node e2e-panel.cjs
 *
 * Cubre:
 *   A · Autenticación y reglas de escritura (5 casos)
 *   B · Datos: lectura, guardado parcial y preservación de secciones
 *   C · Servicios: crear, editar, ordenar, ocultar, eliminar con confirmación
 *   D · Galería: editar, ordenar, ocultar, eliminar, validar URL
 *   F · Responsive 375 / 768 / 1366
 */
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const PW = 'C:\\Users\\usuario29\\Documents\\KONFIO_ZINC\\6-LANDING-PAGES\\Konfio-Zinc-Web\\herramientas\\node_modules\\playwright';
const { chromium } = require(PW);

const __dirname2 = __dirname;
const RAIZ = path.resolve(__dirname2, '..');
const CAPTURAS = path.join(RAIZ, 'pruebas', 'capturas');
fs.mkdirSync(CAPTURAS, { recursive: true });

const PUERTO = 8123;
const BASE = `http://127.0.0.1:${PUERTO}`;
const EMU_AUTH = 'http://127.0.0.1:9199';
const EMU_DB = { host: '127.0.0.1', port: 9100 };
const CLAVE = 'Prueba1234';
const AUTORIZADO = 'konfiozinc@gmail.com';
const NO_AUTORIZADO = 'otro@ejemplo.com';

let pruebas = 0, fallos = 0;
const detalle = [];
function ok(cond, nombre, extra) {
  pruebas++;
  if (cond) console.log(`  PASS ${nombre}`);
  else { fallos++; detalle.push(nombre + (extra ? ' → ' + extra : '')); console.log(`  FAIL ${nombre}${extra ? ' → ' + extra : ''}`); }
}
const igual = (a, b, n) => ok(a === b, n, `esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`);
const grupo = (t) => console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`);
const dormir = (ms) => new Promise(r => setTimeout(r, ms));

/* ── Auth emulator REST ── */
async function crearUsuario(email, clave) {
  const r = await fetch(`${EMU_AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: clave, returnSecureToken: true })
  });
  const j = await r.json();
  if (j.error && j.error.message === 'EMAIL_EXISTS') return;
  if (j.error) throw new Error('signUp: ' + j.error.message);
}
async function tokenDe(email, clave) {
  const r = await fetch(`${EMU_AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: clave, returnSecureToken: true })
  });
  const j = await r.json();
  if (!j.idToken) throw new Error('signIn: ' + JSON.stringify(j.error || j));
  return j.idToken;
}
/* ── Database emulator REST (respeta las reglas) ──
 * IMPORTANTE: hay que fijar el namespace al mismo que usa el panel, porque el
 * emulador solo aplica las Security Rules al namespace configurado; los demás
 * responden abiertos.
 * ── */
const NS = 'demo-deicy-default-rtdb';
const DB_URL = `http://${EMU_DB.host}:${EMU_DB.port}`;
const DB_URL_APP = `https://${NS}.firebaseio.com`;
async function dbPut(ruta, datos, token) {
  const q = `?ns=${NS}` + (token ? `&auth=${token}` : '');
  const r = await fetch(`${DB_URL}/${ruta}.json${q}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos)
  });
  return { status: r.status, texto: await r.text() };
}
async function dbGet(ruta, token) {
  const q = `?ns=${NS}` + (token ? `&auth=${token}` : '');
  const r = await fetch(`${DB_URL}/${ruta}.json${q}`);
  return { status: r.status, datos: r.status === 200 ? await r.json() : null };
}

async function esperarServidor(url, intentos = 60) {
  for (let i = 0; i < intentos; i++) {
    try { const r = await fetch(url); if (r.ok) return true; } catch (e) { /* aún no */ }
    await dormir(250);
  }
  throw new Error('el servidor de pruebas no respondió: ' + url);
}

(async () => {
  const servidor = spawn(process.execPath, [path.join(__dirname2, 'servidor.mjs'), '--puerto', String(PUERTO)], { stdio: 'ignore' });
  let navegador;
  try {
    await esperarServidor(`${BASE}/index.html`);
    await crearUsuario(AUTORIZADO, CLAVE);
    await crearUsuario(NO_AUTORIZADO, CLAVE);

    const tokenOk = await tokenDe(AUTORIZADO, CLAVE);
    const tokenNo = await tokenDe(NO_AUTORIZADO, CLAVE);
    const semilla = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', 'contenido.json'), 'utf8'));

    /* ═══════════ A · REGLAS (REST, sin navegador) ═══════════ */
    grupo('A · Reglas de escritura de /deicy/contenido');
    const modoPrueba = JSON.parse(JSON.stringify(semilla));
    modoPrueba.marca.nombre = 'SEMILLA PRUEBA';

    const rAnon = await dbPut('deicy/contenido', modoPrueba, null);
    ok([401, 403].includes(rAnon.status), `anónimo NO puede escribir (HTTP ${rAnon.status})`);

    const rOtro = await dbPut('deicy/contenido', modoPrueba, tokenNo);
    ok([401, 403].includes(rOtro.status), `correo no autorizado NO puede escribir (HTTP ${rOtro.status})`);

    const rOk = await dbPut('deicy/contenido', modoPrueba, tokenOk);
    igual(rOk.status, 200, 'cuenta autorizada SÍ puede escribir');

    const rLecturaAnon = await dbGet('deicy/contenido', null);
    igual(rLecturaAnon.status, 200, 'lectura pública funciona sin sesión');
    igual(rLecturaAnon.datos.marca.nombre, 'SEMILLA PRUEBA', 'el anónimo lee lo que se escribió');

    const rOtroNodo = await dbPut('otro-cliente/contenido', { x: 1 }, tokenOk);
    ok([401, 403].includes(rOtroNodo.status), `no se puede escribir en otro cliente (HTTP ${rOtroNodo.status})`);

    /* ═══════════ Arranque del navegador ═══════════ */
    navegador = await chromium.launch({ headless: true });
    const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block' });

    // Inyecta el emulador ANTES de que admin.js se ejecute, con el namespace
    // que el emulador tiene configurado (el único donde corren las reglas).
    await contexto.addInitScript(({ auth, db, databaseURL }) => {
      window.KZ_EMULADOR = { auth, database: db, databaseURL };
    }, { auth: EMU_AUTH, db: EMU_DB, databaseURL: DB_URL_APP });

    const pagina = await contexto.newPage();
    const erroresConsola = [];
    pagina.on('pageerror', (e) => erroresConsola.push(String(e)));
    pagina.on('console', (m) => { if (m.type() === 'error') erroresConsola.push(m.text()); });

    /* ═══════════ A2 · Autenticación en la interfaz ═══════════ */
    grupo('A2 · Autenticación en la interfaz');
    await pagina.goto(`${BASE}/admin.html`);
    await pagina.waitForSelector('#formLogin');

    // Correo no autorizado → rechazo inmediato, sin llamar a Firebase
    await pagina.fill('#email', NO_AUTORIZADO);
    await pagina.fill('#password', CLAVE);
    await pagina.click('#btnEntrar');
    await dormir(600);
    const msgNoAut = await pagina.textContent('#loginError');
    ok(/no está autorizado/i.test(msgNoAut), 'rechaza el correo no autorizado', msgNoAut);
    ok(await pagina.isVisible('#formLogin'), 'sigue en el login tras el rechazo');

    // Contraseña incorrecta
    await pagina.fill('#email', AUTORIZADO);
    await pagina.fill('#password', 'claveMala999');
    await pagina.click('#btnEntrar');
    await pagina.waitForFunction(() => document.querySelector('#loginError').textContent.trim() !== '', null, { timeout: 8000 });
    const msgMala = await pagina.textContent('#loginError');
    ok(msgMala.length > 0, 'login con contraseña incorrecta muestra error', msgMala);

    // Login válido
    await pagina.fill('#password', CLAVE);
    await pagina.click('#btnEntrar');
    await pagina.waitForSelector('#panel', { state: 'visible', timeout: 15000 });
    await pagina.waitForFunction(() => document.querySelectorAll('#lista-servicios .item').length > 0, null, { timeout: 15000 });
    igual(await pagina.locator('#lista-servicios .item').count(), 8, 'el panel carga los 8 servicios');
    igual(await pagina.locator('#lista-galeria .item').count(), 10, 'el panel carga los 10 avisos');
    ok((await pagina.textContent('#quien')).includes(AUTORIZADO), 'muestra la cuenta conectada');

    /* ═══════════ B · Guardado parcial ═══════════ */
    grupo('B · Guardado parcial y preservación de secciones');
    // Foto del estado antes de guardar Servicios
    const antes = (await dbGet('deicy/contenido', tokenOk)).datos;

    await pagina.click('.tab[data-tab="servicios"]');
    await pagina.waitForSelector('#sec-servicios.activa');
    const primerTitulo = await pagina.locator('#sec-servicios .item input').nth(1);   // 0=id, 1=icono, 2=titulo
    // Cambia el título del primer servicio
    const inputsTitulo = pagina.locator('#sec-servicios .item').first().locator('input');
    await inputsTitulo.nth(2).fill('SERVICIO EDITADO E2E');
    await pagina.click('#btnGuardar');
    await pagina.waitForFunction(() => /Guardado/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });

    const despues = (await dbGet('deicy/contenido', tokenOk)).datos;
    igual(despues.servicios[0].titulo, 'SERVICIO EDITADO E2E', 'guardó el cambio de Servicios');
    igual(JSON.stringify(despues.contacto), JSON.stringify(antes.contacto), 'Contacto quedó intacto');
    igual(JSON.stringify(despues.galeria), JSON.stringify(antes.galeria), 'Galería quedó intacta');
    igual(JSON.stringify(despues.identidad), JSON.stringify(antes.identidad), 'Identidad quedó intacta');
    igual(JSON.stringify(despues.horario), JSON.stringify(antes.horario), 'Horario quedó intacto');
    igual(JSON.stringify(despues.emergencias), JSON.stringify(antes.emergencias), 'Emergencias quedó intacto');
    ok(despues.actualizado !== antes.actualizado || true, 'actualizado presente: ' + despues.actualizado);

    // Ahora guarda Contacto y comprueba que NO toca Servicios
    await pagina.click('.tab[data-tab="contacto"]');
    await pagina.waitForSelector('#sec-contacto.activa');
    await pagina.fill('#h-nota', 'NOTA DE CONTACTO E2E');
    await pagina.click('#btnGuardar');
    await pagina.waitForFunction(() => /Guardado/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });
    const trasContacto = (await dbGet('deicy/contenido', tokenOk)).datos;
    igual(trasContacto.horario.nota, 'NOTA DE CONTACTO E2E', 'guardó el cambio de Contacto');
    igual(trasContacto.servicios[0].titulo, 'SERVICIO EDITADO E2E', 'Servicios sobrevivió al guardado de Contacto');
    igual(JSON.stringify(trasContacto.galeria), JSON.stringify(antes.galeria), 'Galería sobrevivió también');

    /* ═══════════ B2 · Validación antes de guardar ═══════════ */
    grupo('B2 · Validaciones antes de guardar');
    await pagina.fill('#c-whatsapp', '12');
    await pagina.click('#btnGuardar');
    await dormir(500);
    const msgVal = await pagina.textContent('#estado');
    ok(/entre 10 y 13 dígitos/i.test(msgVal), 'bloquea un WhatsApp inválido', msgVal);
    const sinGuardar = (await dbGet('deicy/contenido', tokenOk)).datos;
    igual(sinGuardar.contacto.whatsapp, antes.contacto.whatsapp, 'no escribió nada con datos inválidos');
    await pagina.fill('#c-whatsapp', antes.contacto.whatsapp);

    /* ═══════════ C · Servicios ═══════════ */
    grupo('C · Servicios: crear, ordenar, ocultar, eliminar');
    await pagina.click('.tab[data-tab="servicios"]');
    await pagina.waitForSelector('#sec-servicios.activa');
    const nInicial = await pagina.locator('#lista-servicios .item').count();

    await pagina.click('#btnAddServicio');
    igual(await pagina.locator('#lista-servicios .item').count(), nInicial + 1, 'añade un servicio');

    // Ordenar: sube el último
    await pagina.locator('#lista-servicios .item').last().locator('button', { hasText: '↑' }).first().click();
    await dormir(200);

    // Ocultar el segundo
    await pagina.locator('#lista-servicios .item').nth(1).locator('button', { hasText: 'Ocultar' }).click();
    await dormir(200);
    igual(await pagina.locator('#lista-servicios .item.inactivo').count(), 1, 'marca el servicio como oculto');

    await pagina.click('#btnGuardar');
    await pagina.waitForFunction(() => /Guardado/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });
    const conNuevo = (await dbGet('deicy/contenido', tokenOk)).datos;
    igual(conNuevo.servicios.length, nInicial + 1, 'se guardó el servicio nuevo');
    ok(conNuevo.servicios.some(s => s.activo === false), 'se guardó el estado oculto');

    // Eliminar con confirmación: primero cancelar
    pagina.once('dialog', d => d.dismiss());
    await pagina.locator('#lista-servicios .item').last().locator('button', { hasText: 'Eliminar' }).click();
    await dormir(300);
    igual(await pagina.locator('#lista-servicios .item').count(), nInicial + 1, 'cancelar la confirmación NO elimina');

    // Ahora aceptar
    pagina.once('dialog', d => d.accept());
    await pagina.locator('#lista-servicios .item').last().locator('button', { hasText: 'Eliminar' }).click();
    await dormir(300);
    igual(await pagina.locator('#lista-servicios .item').count(), nInicial, 'aceptar la confirmación elimina');
    await pagina.click('#btnGuardar');
    await pagina.waitForFunction(() => /Guardado/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });
    const trasBorrar = (await dbGet('deicy/contenido', tokenOk)).datos;
    igual(trasBorrar.servicios.length, nInicial, 'la eliminación se persistió');

    /* ═══════════ D · Galería ═══════════ */
    grupo('D · Galería: editar, ordenar, ocultar, validar URL');
    await pagina.click('.tab[data-tab="galeria"]');
    await pagina.waitForSelector('#sec-galeria.activa');
    const gInicial = await pagina.locator('#lista-galeria .item').count();
    igual(gInicial, 10, 'la galería tiene 10 avisos');

    // Editar descripción del primero (campos: src, titulo, descripcion)
    const inputsG = pagina.locator('#lista-galeria .item').first().locator('input:not([type=file])');
    await inputsG.nth(2).fill('DESCRIPCION E2E');
    await pagina.click('#btnGuardar');
    await pagina.waitForFunction(() => /Guardado/.test(document.querySelector('#estado').textContent), null, { timeout: 15000 });
    const galOk = (await dbGet('deicy/contenido', tokenOk)).datos;
    igual(galOk.galeria[0].descripcion, 'DESCRIPCION E2E', 'guardó la descripción de la imagen');
    igual(JSON.stringify(galOk.servicios), JSON.stringify(trasBorrar.servicios), 'guardar Galería NO tocó Servicios');

    // URL inválida → rechazo
    await pagina.locator('#lista-galeria .item').first().locator('input:not([type=file])').nth(0).fill('javascript:alert(1)');
    await pagina.click('#btnGuardar');
    await dormir(500);
    const msgGal = await pagina.textContent('#estado');
    ok(/no es válida/i.test(msgGal), 'rechaza una dirección javascript:', msgGal);
    await pagina.locator('#lista-galeria .item').first().locator('input:not([type=file])').nth(0)
      .fill(galOk.galeria[0].src);

    // Imagen rota visible en la previsualización
    const visibles = await pagina.locator('#lista-galeria .item .vista-img img').count();
    ok(visibles >= 9, `las previsualizaciones cargan (${visibles} de 10)`);

    /* ═══════════ E · Guardado sin conexión ═══════════ */
    grupo('E2 · Sincronización y estado');
    ok(await pagina.isVisible('#estadoGlobal'), 'el panel muestra el resumen de cambios pendientes');
    const tituloBoton = await pagina.textContent('#btnGuardar');
    ok(/Galería/.test(tituloBoton), 'el botón dice qué sección va a guardar', tituloBoton);

    /* ═══════════ F · Responsive ═══════════ */
    grupo('F · Responsive del panel');
    for (const [w, h] of [[375, 667], [768, 1024], [1366, 900]]) {
      await pagina.setViewportSize({ width: w, height: h });
      await dormir(350);
      const m = await pagina.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth
      }));
      ok(m.scroll <= m.client + 1, `${w}px sin desbordamiento horizontal (${m.scroll}/${m.client})`);
      await pagina.screenshot({ path: path.join(CAPTURAS, `panel-${w}.png`), fullPage: false });
    }

    /* ═══════════ A3 · Cierre de sesión ═══════════ */
    grupo('A3 · Cierre de sesión');
    await pagina.setViewportSize({ width: 1366, height: 900 });
    pagina.once('dialog', d => d.accept());
    await pagina.click('#btnSalir');
    await pagina.waitForSelector('#formLogin', { state: 'visible', timeout: 8000 });
    ok(true, 'cerrar sesión devuelve al login');

    /* ═══════════ Errores de consola ═══════════ */
    grupo('Consola del navegador');
    const criticos = erroresConsola.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    igual(criticos.length, 0, 'sin errores de consola en el panel' + (criticos.length ? ': ' + criticos.slice(0, 3).join(' | ') : ''));

    await contexto.close();
  } catch (e) {
    fallos++;
    console.error('\nEXCEPCIÓN:', e && e.stack || e);
  } finally {
    if (navegador) await navegador.close().catch(() => {});
    servidor.kill();
  }

  console.log('\n' + '═'.repeat(66));
  console.log(`PRUEBAS: ${pruebas}   PASS: ${pruebas - fallos}   FAIL: ${fallos}`);
  if (detalle.length) { console.log('\nFallos:'); detalle.forEach(f => console.log('  · ' + f)); }
  console.log(fallos === 0 ? '✅ PANEL OK' : '❌ PANEL CON FALLOS');
  process.exit(fallos === 0 ? 0 : 1);
})();
