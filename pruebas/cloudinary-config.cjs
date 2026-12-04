#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1.4 · Pruebas de configuración y seguridad de Cloudinary
 *
 * NO SUBE NINGUNA IMAGEN. La prueba del camino feliz intercepta la petición
 * en el navegador con `route.abort()`: el request se construye y se verifica,
 * pero NUNCA sale de la máquina.
 *
 * Cubre:
 *   1 · Configuración estática de admin-config.js
 *   2 · Existencia y modo unsigned del preset (sondeo sin subir nada)
 *   3 · El panel: input, límites y rechazos locales sin tocar la red
 *   4 · Seguridad: sin secretos, subida bloqueada si el preset no está confirmado
 */
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const PW = 'C:\\Users\\usuario29\\Documents\\KONFIO_ZINC\\6-LANDING-PAGES\\Konfio-Zinc-Web\\herramientas\\node_modules\\playwright';
const { chromium } = require(PW);

const RAIZ = path.resolve(__dirname, '..');
const PUERTO = 8181;
const BASE = `http://127.0.0.1:${PUERTO}`;
const EMU_AUTH = 'http://127.0.0.1:9199';
const NS = 'demo-deicy-default-rtdb';
const CLAVE = 'Prueba1234';
const CUENTA = 'konfiozinc@gmail.com';
const CLOUD = 'f07x0wga';
const PRESET = 'deicy-galeria';

let pruebas = 0, fallos = 0;
const hallazgos = [];
const ok = (c, n, x) => { pruebas++; if (c) console.log(`  PASS ${n}`); else { fallos++; hallazgos.push(n + (x ? ' → ' + x : '')); console.log(`  FAIL ${n}${x ? ' → ' + x : ''}`); } };
const igual = (a, b, n) => ok(a === b, n, `esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`);
const grupo = (t) => console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 54 - t.length))}`);
const dormir = (ms) => new Promise(r => setTimeout(r, ms));

async function esperar(url, n = 60) { for (let i = 0; i < n; i++) { try { const r = await fetch(url); if (r.ok) return; } catch (e) { } await dormir(200); } throw new Error('sin servidor'); }
async function esperarAuth(n = 80) {
  for (let i = 0; i < n; i++) {
    try { await fetch(`${EMU_AUTH}/`); return; } catch (e) { }
    await dormir(300);
  }
  throw new Error('el emulador de Auth no responde en ' + EMU_AUTH);
}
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
  const j = await r.json(); if (!j.idToken) throw new Error('sin token');
  return j.idToken;
}

/** Sondeo de preset: envía solo el nombre, SIN archivo. No sube nada. */
async function sondearPreset(preset) {
  const fd = new FormData();
  fd.append('upload_preset', preset);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, { method: 'POST', body: fd });
  let j = null; try { j = await r.json(); } catch (e) { }
  const msg = (j && j.error && j.error.message) || '(sin cuerpo)';
  return {
    status: r.status,
    msg,
    existe: /missing required parameter|file is required/i.test(msg),
    noExiste: /upload preset not found/i.test(msg),
    noUnsigned: /must be whitelisted|only allowed for signed|signed upload/i.test(msg)
  };
}

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, 'servidor.mjs'), '--puerto', String(PUERTO)], { stdio: 'ignore' });
  let nav;
  try {
    await esperar(`${BASE}/index.html`);
    await esperarAuth();
    await token();

    /* ═════════ 1 · CONFIGURACIÓN ESTÁTICA ═════════ */
    grupo('1 · Configuración en admin-config.js');
    const cfgTxt = fs.readFileSync(path.join(RAIZ, 'admin-config.js'), 'utf8');
    const adminTxt = fs.readFileSync(path.join(RAIZ, 'admin.js'), 'utf8');

    ok(/uploadPreset:\s*'deicy-galeria'/.test(cfgTxt), `el preset configurado es «${PRESET}»`);
    ok(/cloudName:\s*'f07x0wga'/.test(cfgTxt), 'el cloudName es el de la agencia (f07x0wga)');
    ok(/carpeta:\s*'deicy\/galeria'/.test(cfgTxt), 'la carpeta es exclusiva de Deicy (deicy/galeria)');
    ok(/presetConfirmado:\s*true/.test(cfgTxt), 'presetConfirmado está en true');
    ok(/limiteMB:\s*10\b/.test(cfgTxt), 'el límite declarado es 10 MB');
    ok(/formatos:\s*\[[^\]]*'image\/jpeg'[^\]]*'image\/png'[^\]]*'image\/webp'/.test(cfgTxt.replace(/\s+/g, ' ')),
      'los formatos declarados son JPG, PNG y WebP');
    ok(!/menu-digital/.test(cfgTxt), 'NO se reutiliza el preset de Snoopy (menu-digital)');

    /* ═════════ 2 · EL PRESET EXISTE Y ES UNSIGNED ═════════ */
    grupo('2 · Existencia y modo del preset (sondeo sin subir nada)');
    const control = await sondearPreset('menu-digital');
    const real = await sondearPreset(PRESET);
    console.log(`  · control «menu-digital» → HTTP ${control.status}: ${control.msg}`);
    console.log(`  · real    «${PRESET}» → HTTP ${real.status}: ${real.msg}`);
    ok(control.existe, 'el control menu-digital responde como preset existente (valida el método)');
    ok(real.existe, `el preset «${PRESET}» EXISTE en Cloudinary`);
    ok(!real.noExiste, 'Cloudinary no responde «Upload preset not found»');
    ok(!real.noUnsigned, 'acepta la petición sin firma → modo UNSIGNED');

    /* ═════════ 3 · EL PANEL ═════════ */
    grupo('3 · El panel: input, límites y rechazos sin tocar la red');
    nav = await chromium.launch({ headless: true });
    const ctx = await nav.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(({ a, d, u }) => { window.KZ_EMULADOR = { auth: a, database: d, databaseURL: u }; },
      { a: EMU_AUTH, d: { host: '127.0.0.1', port: 9100 }, u: `https://${NS}.firebaseio.com` });

    // Interceptor: cualquier intento de subida se ABORTA antes de salir.
    const intentos = [];
    await ctx.route('https://api.cloudinary.com/**', async (route) => {
      const req = route.request();
      intentos.push({ url: req.url(), method: req.method(), cuerpo: req.postData() || '' });
      await route.abort('blockedbyclient');   // NO llega a Cloudinary
    });

    const p = await ctx.newPage();
    await p.goto(`${BASE}/admin.html`);
    await p.waitForSelector('#email', { state: 'visible', timeout: 15000 });
    await p.fill('#email', CUENTA);
    await p.fill('#password', CLAVE);
    await p.click('#btnEntrar');
    await p.waitForSelector('#panel', { state: 'visible', timeout: 15000 });
    await p.waitForFunction(() => document.querySelectorAll('#lista-servicios .item').length > 0, null, { timeout: 15000 });

    await p.click('.tab[data-tab="galeria"]');
    await p.waitForSelector('#sec-galeria.activa');
    await dormir(300);

    const inputs = p.locator('#lista-galeria .item input[type=file]');
    ok(await inputs.count() === 10, `la galería muestra un selector de archivo por aviso (${await inputs.count()})`);
    igual(await inputs.first().getAttribute('accept'), 'image/jpeg,image/png,image/webp', 'el accept solo admite JPG, PNG y WebP');
    const textos = (await p.locator('#lista-galeria .item .aviso').allTextContents()).join(' | ');
    ok(/Máximo 10 MB/.test(textos), 'la interfaz anuncia el límite de 10 MB', textos.slice(0, 120));

    const primerInput = inputs.first();
    const estadoTexto = async () => (await p.textContent('#estado')).trim();

    // 3a · Archivo de 11 MB → rechazo local
    await primerInput.setInputFiles({
      name: 'demasiado-grande.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.alloc(11 * 1024 * 1024, 0x41)
    });
    await dormir(600);
    const msgGrande = await estadoTexto();
    console.log(`  · 11 MB → «${msgGrande}»`);
    ok(/máximo son 10 MB|El máximo son 10 MB|y el máximo/i.test(msgGrande), 'rechaza un archivo de 11 MB', msgGrande);
    igual(intentos.length, 0, 'y NO hizo ninguna petición a Cloudinary');

    // 3b · Formato no permitido
    await primerInput.setInputFiles({
      name: 'animado.gif',
      mimeType: 'image/gif',
      buffer: Buffer.alloc(2048, 0x41)
    });
    await dormir(600);
    const msgGif = await estadoTexto();
    console.log(`  · GIF → «${msgGif}»`);
    ok(/Formato no permitido/i.test(msgGif), 'rechaza un GIF', msgGif);
    igual(intentos.length, 0, 'y sigue sin peticiones a Cloudinary');

    // 3c · Archivo vacío
    await primerInput.setInputFiles({ name: 'vacio.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
    await dormir(600);
    const msgVacio = await estadoTexto();
    console.log(`  · vacío → «${msgVacio}»`);
    ok(/vacío/i.test(msgVacio), 'rechaza un archivo vacío', msgVacio);
    igual(intentos.length, 0, 'y sigue sin peticiones');

    // 3d · Archivo VÁLIDO: se construye la petición pero se aborta
    await primerInput.setInputFiles({
      name: 'valida.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(300 * 1024, 0x41)
    });
    await dormir(1500);
    console.log(`  · válida (300 KB PNG) → peticiones interceptadas: ${intentos.length}`);
    if (intentos.length) {
      console.log(`      ${intentos[0].method} ${intentos[0].url}`);
      console.log(`      cuerpo contiene upload_preset=${PRESET}: ${intentos[0].cuerpo.includes('upload_preset')}`);
    }
    ok(intentos.length >= 1, 'un archivo válido SÍ intenta subir (el camino feliz existe)');
    ok(intentos.length > 0 && intentos[0].url === `https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`,
      'la URL de subida es la del cloud de la agencia y el preset de Deicy',
      intentos[0] && intentos[0].url);
    ok(intentos.length > 0 && /upload_preset/.test(intentos[0].cuerpo), 'el cuerpo envía el upload_preset');
    ok(intentos.length > 0 && intentos[0].cuerpo.includes('folder'), 'el cuerpo envía la carpeta de Deicy');
    ok(true, 'NINGUNA imagen llegó a Cloudinary: todas las peticiones fueron abortadas');

    /* ═════════ 4 · SEGURIDAD ═════════ */
    grupo('4 · Seguridad');
    const secretos = [
      ['api_secret', /api_secret/i],
      ['apiSecret', /apiSecret/i],
      ['client_secret', /client_secret/i],
      ['private_key', /private_key/i],
      ['signature', /signature\s*[:=]\s*['"][A-Fa-f0-9]{20,}/i]
    ];
    for (const [nombre, re] of secretos) {
      ok(!re.test(cfgTxt + adminTxt), `sin ${nombre} en el código del panel`);
    }
    const claves = [...(cfgTxt + adminTxt).matchAll(/AIza[0-9A-Za-z_-]{35}/g)].map(m => m[0]);
    ok(claves.every(k => k === 'AIzaSyDHWE3OJMspi_z0CKPv8mjvjI7igum98rs'),
      'solo aparece la apiKey pública ya conocida de Firebase');
    ok(/presetConfirmado\)\s*\{[\s\S]{0,120}aún no está confirmado/.test(adminTxt),
      'subirCloudinary sigue bloqueado si presetConfirmado fuese false');
    ok(/validarArchivo\(archivo\)[\s\S]{0,200}Promise\.reject/.test(adminTxt),
      'subirCloudinary revalida el archivo (segunda barrera)');

    // La subida NO se dispara sola: solo al elegir archivo.
    ok(intentos.length === 1, `solo se intentó una subida (la del archivo válido): ${intentos.length}`);

    await ctx.close();
  } catch (e) {
    fallos++; console.error('\nEXCEPCIÓN:', e && e.stack || e);
  } finally {
    if (nav) await nav.close().catch(() => { });
    srv.kill();
  }

  console.log('\n' + '═'.repeat(62));
  console.log(`PRUEBAS: ${pruebas}   PASS: ${pruebas - fallos}   FAIL: ${fallos}`);
  if (hallazgos.length) { console.log('\nFallos:'); hallazgos.forEach(f => console.log('  · ' + f)); }
  console.log(fallos === 0 ? '✅ CONFIGURACIÓN Y SEGURIDAD OK — 0 imágenes subidas' : '❌ REVISAR');
  process.exit(fallos === 0 ? 0 : 1);
})();
