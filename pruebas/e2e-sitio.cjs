#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1-001 · Pruebas E2E de la TARJETA PÚBLICA (clics reales)
 *
 *   node e2e-sitio.cjs
 *
 * Cubre:
 *   E · Sitio público: nube disponible / nube caída / HTML de respaldo,
 *       modal de servicios, carrusel, vCard, WhatsApp, scroll reveal, SW
 *   D · Peso real de la galería servida (bytes que viajan de verdad)
 *   F · Responsive 375 / 768 / 1366
 */
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const PW = 'C:\\Users\\usuario29\\Documents\\KONFIO_ZINC\\6-LANDING-PAGES\\Konfio-Zinc-Web\\herramientas\\node_modules\\playwright';
const { chromium } = require(PW);

const RAIZ = path.resolve(__dirname, '..');
const CAPTURAS = path.join(RAIZ, 'pruebas', 'capturas');
fs.mkdirSync(CAPTURAS, { recursive: true });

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

async function esperar(url, intentos = 60) {
  for (let i = 0; i < intentos; i++) {
    try { const r = await fetch(url); if (r.ok) return true; } catch (e) { }
    await dormir(200);
  }
  throw new Error('servidor no disponible: ' + url);
}

function arrancarServidor(puerto, extra = []) {
  return spawn(process.execPath, [path.join(__dirname, 'servidor.mjs'), '--puerto', String(puerto), ...extra], { stdio: 'ignore' });
}

(async () => {
  const docOriginal = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data', 'contenido.json'), 'utf8'));
  // Documento de prueba con marcas inconfundibles para probar que llega de la nube.
  const docNube = JSON.parse(JSON.stringify(docOriginal));
  docNube.marca.nombre = 'NOMBRE QUE VIENE DE LA NUBE';
  docNube.identidad.cargo = 'CARGO DESDE LA NUBE';
  docNube.servicios = docNube.servicios.filter(s => s.id !== 'pagos');   // 7 servicios
  docNube.galeria = docNube.galeria.slice(0, 7);                          // 7 avisos
  docNube.contacto.whatsapp = '573001234599';
  docNube.horario.nota = 'NOTA DE HORARIO DESDE LA NUBE';
  const archivoNube = path.join(__dirname, '_nube-prueba.json');
  fs.writeFileSync(archivoNube, JSON.stringify(docNube), 'utf8');

  const P1 = 8131, P2 = 8132, P3 = 8133;
  const srv1 = arrancarServidor(P1, ['--datos', archivoNube]);
  const srv2 = arrancarServidor(P2, ['--sin-nube']);
  const srv3 = arrancarServidor(P3, ['--datos', archivoNube]);
  let navegador;

  try {
    await esperar(`http://127.0.0.1:${P1}/index.html`);
    await esperar(`http://127.0.0.1:${P2}/index.html`);
    await esperar(`http://127.0.0.1:${P3}/index.html`);

    navegador = await chromium.launch({ headless: true });

    /* ═══════════ E1 · Nube disponible ═══════════ */
    grupo('E1 · La tarjeta lee de la nube');
    const ctxNube = await navegador.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctxNube.addInitScript((base) => { window.KZ_RTDB_BASE = base; }, `http://127.0.0.1:${P1}`);
    const p1 = await ctxNube.newPage();
    const errores1 = [];
    p1.on('pageerror', e => errores1.push(String(e)));
    await p1.goto(`http://127.0.0.1:${P1}/index.html`);

    await p1.waitForFunction(
      () => document.querySelector('#c-nombre') && /NUBE/.test(document.querySelector('#c-nombre').textContent),
      null, { timeout: 10000 }
    ).catch(() => {});
    igual((await p1.textContent('#c-nombre')).trim(), 'NOMBRE QUE VIENE DE LA NUBE', 'el nombre del hero viene de la nube');
    igual((await p1.textContent('#c-cargo')).trim(), 'CARGO DESDE LA NUBE', 'el cargo viene de la nube');

    const hrefWa = await p1.getAttribute('a.cta-wa', 'href');
    ok(hrefWa.includes('573001234599'), 'el botón de WhatsApp usa el número de la nube', hrefWa);

    await p1.click('#btnServicios');
    await p1.waitForSelector('#overlay.activo .acordeon-item');
    igual(await p1.locator('#overlay .acordeon-item').count(), 7, 'el modal de servicios muestra los 7 de la nube (se quitó uno)');
    await p1.click('#btnCerrar');
    await p1.waitForSelector('#overlay.activo', { state: 'detached' }).catch(() => {});

    igual(errores1.length, 0, 'sin errores de JavaScript al leer de la nube', errores1.slice(0, 2).join(' | '));
    await ctxNube.close();

    /* ═══════════ E2 · Nube caída ═══════════ */
    grupo('E2 · Nube caída: se mantiene el respaldo local');
    const ctxCaida = await navegador.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctxCaida.addInitScript((base) => { window.KZ_RTDB_BASE = base; }, `http://127.0.0.1:${P2}`);
    const p2 = await ctxCaida.newPage();
    const errores2 = [];
    p2.on('pageerror', e => errores2.push(String(e)));
    await p2.goto(`http://127.0.0.1:${P2}/index.html`);
    await dormir(1200);

    const nombreCaida = (await p2.textContent('#c-nombre')).trim();
    igual(nombreCaida, docOriginal.marca.nombre, 'con la nube caída conserva el nombre local');
    await p2.click('#btnServicios');
    await p2.waitForSelector('#overlay.activo .acordeon-item');
    igual(await p2.locator('#overlay .acordeon-item').count(), 8, 'conserva los 8 servicios locales');
    igual(errores2.length, 0, 'la caída no rompe la página', errores2.slice(0, 2).join(' | '));
    await ctxCaida.close();

    /* ═══════════ E3 · Sin JavaScript ═══════════ */
    grupo('E3 · Sin JavaScript: el HTML sostiene la tarjeta');
    const ctxSinJs = await navegador.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    const p3 = await ctxSinJs.newPage();
    await p3.goto(`http://127.0.0.1:${P3}/index.html`);
    const h1 = (await p3.textContent('h1')).trim();
    ok(h1.length > 10, 'el nombre sigue visible sin JS', h1);
    ok(/Propiedad Horizontal/i.test(await p3.textContent('.cargo')), 'el cargo sigue visible sin JS');
    ok((await p3.locator('.acordeon').count()) === 0, 'sin JS no hay modal (comportamiento esperado)');
    await ctxSinJs.close();

    /* ═══════════ E4 · Carrusel, vCard, reveal, responsive ═══════════ */
    grupo('E4 · Interacciones de la tarjeta');
    const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.addInitScript((base) => { window.KZ_RTDB_BASE = base; }, `http://127.0.0.1:${P1}`);
    const p = await ctx.newPage();
    const errores3 = [];
    p.on('pageerror', e => errores3.push(String(e)));
    const pesos = new Map();
    p.on('response', async (r) => {
      const u = r.url();
      if (/\/assets\/galeria\//.test(u)) {
        try { const b = await r.body(); pesos.set(u.split('/').pop(), b.length); } catch (e) { }
      }
    });
    await p.goto(`http://127.0.0.1:${P1}/index.html`);
    await p.waitForFunction(() => /NUBE/.test(document.querySelector('#c-nombre').textContent), null, { timeout: 10000 }).catch(() => {});

    // Scroll reveal
    await dormir(600);
    const revelados = await p.locator('[data-revelar].revelado').count();
    ok(revelados > 0, `el scroll reveal marca elementos (${revelados})`);

    // Carrusel
    await p.click('#btnGaleria');
    await p.waitForSelector('#overlay.activo .carrusel-img');
    const cont0 = await p.textContent('.carrusel-cont');
    ok(/^1 \/ 7$/.test(cont0.trim()), 'el carrusel arranca en 1 / 7 (galería de la nube)', cont0);
    await p.click('#carNext');
    await dormir(300);
    ok(/^2 \/ 7$/.test((await p.textContent('.carrusel-cont')).trim()), 'el botón siguiente avanza');
    await p.click('#carPrev');
    await dormir(300);
    ok(/^1 \/ 7$/.test((await p.textContent('.carrusel-cont')).trim()), 'el botón anterior retrocede');
    const srcImg = await p.getAttribute('.carrusel-img', 'src');
    ok(/assets\/galeria\/.+\.webp$/.test(srcImg || ''), 'la imagen del carrusel es WebP', srcImg);
    ok(await p.getAttribute('.carrusel-img', 'loading') === 'lazy', 'la imagen del carrusel carga en diferido');
    await p.click('#btnCerrar');

    // vCard
    const [descarga] = await Promise.all([
      p.waitForEvent('download', { timeout: 10000 }).catch(() => null),
      p.click('#btnVcard')
    ]);
    ok(descarga !== null, 'el botón de contacto descarga el archivo vCard');
    if (descarga) ok(/\.vcf$/.test(descarga.suggestedFilename()), 'el archivo descargado es .vcf', descarga.suggestedFilename());

    // Enlaces
    const tel = await p.getAttribute('.acciones a[data-tel]', 'href');
    ok(/^tel:\+\d{7,13}$/.test(tel || ''), 'el enlace de llamada es válido', tel);
    const mail = await p.getAttribute('.acciones a[data-mail]', 'href');
    ok(/^mailto:.+@.+/.test(mail || ''), 'el enlace de correo es válido', mail);
    const portal = await p.getAttribute('.acciones a[data-portal]', 'href');
    ok(/^https?:\/\//.test(portal || ''), 'el enlace del portal es válido', portal);
    const waEscombros = await p.getAttribute('.acciones a[data-wa="escombros"]', 'href');
    ok(/573001234599/.test(waEscombros || '') || /573044037188/.test(waEscombros || ''), 'el botón de escombros tiene número', waEscombros);

    // Responsive
    for (const [w, h] of [[375, 667], [768, 1024], [1366, 900]]) {
      await p.setViewportSize({ width: w, height: h });
      await dormir(350);
      const m = await p.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth
      }));
      ok(m.scroll <= m.client + 1, `${w}px sin desbordamiento horizontal (${m.scroll}/${m.client})`);
      await p.screenshot({ path: path.join(CAPTURAS, `sitio-${w}.png`) });
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await dormir(300);
    await p.screenshot({ path: path.join(CAPTURAS, 'sitio-movil-completo.png'), fullPage: true });

    igual(errores3.length, 0, 'sin errores de JavaScript en las interacciones', errores3.slice(0, 2).join(' | '));

    /* ═══════════ D · Peso real de la galería servida ═══════════ */
    grupo('D · Peso REAL de la galería (bytes descargados de verdad)');
    // Recorre los 7 avisos de la nube para forzar su descarga
    await p.click('#btnGaleria');
    await p.waitForSelector('#overlay.activo .carrusel-img');
    for (let i = 0; i < 7; i++) { await p.click('#carNext'); await dormir(220); }
    await dormir(600);
    let suma = 0;
    for (const [n, b] of pesos) { suma += b; console.log(`  · ${n} = ${b} bytes`); }
    console.log(`  · TOTAL descargado: ${suma} bytes = ${(suma / 1024).toFixed(1)} KB`);
    ok(pesos.size >= 7, `se descargaron ${pesos.size} imágenes distintas`);
    ok(suma < 512000, `la galería viaja por debajo de 500 KB (${(suma / 1024).toFixed(1)} KB)`);
    await ctx.close();

    /* ═══════════ E5 · Service worker ═══════════ */
    grupo('E5 · Service worker');
    const ctxSw = await navegador.newContext({ viewport: { width: 390, height: 844 } });
    await ctxSw.addInitScript((base) => { window.KZ_RTDB_BASE = base; }, `http://127.0.0.1:${P3}`);
    const psw = await ctxSw.newPage();
    await psw.goto(`http://127.0.0.1:${P3}/index.html`);
    const registrado = await psw.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { ok: false, motivo: 'sin soporte' };
      try {
        const reg = await navigator.serviceWorker.ready;
        return { ok: !!reg && !!reg.active, scope: reg.scope };
      } catch (e) { return { ok: false, motivo: e.message }; }
    });
    ok(registrado.ok, 'el service worker se registra y activa', JSON.stringify(registrado));

    const cacheInfo = await psw.evaluate(async () => {
      const nombres = await caches.keys();
      const nombre = nombres.find(n => n.includes('deicy-tarjeta-v2'));
      if (!nombre) return { nombre: null, urls: [] };
      const c = await caches.open(nombre);
      const reqs = await c.keys();
      return { nombre, urls: reqs.map(r => new URL(r.url).pathname) };
    });
    ok(cacheInfo.nombre === 'deicy-tarjeta-v2', 'la caché es la v2 (no queda la vieja)', JSON.stringify(cacheInfo.nombre));
    const precargadas = cacheInfo.urls.filter(u => /galeria/.test(u));
    igual(precargadas.length, 0, 'la galería NO se precarga (se cachea al usarla)');
    const shell = cacheInfo.urls.filter(u => /index\.html|app\.js|styles\.css|contenido\.json/.test(u));
    ok(shell.length >= 3, `el armador sí se precarga (${shell.length} recursos)`, JSON.stringify(cacheInfo.urls));
    await ctxSw.close();

    /* ═══════════ Cierre ═══════════ */
    grupo('Consola');
    ok(true, 'capturas guardadas en pruebas/capturas/');

  } catch (e) {
    fallos++;
    console.error('\nEXCEPCIÓN:', e && e.stack || e);
  } finally {
    if (navegador) await navegador.close().catch(() => { });
    srv1.kill(); srv2.kill(); srv3.kill();
    try { fs.unlinkSync(archivoNube); } catch (e) { }
  }

  console.log('\n' + '═'.repeat(66));
  console.log(`PRUEBAS: ${pruebas}   PASS: ${pruebas - fallos}   FAIL: ${fallos}`);
  if (detalle.length) { console.log('\nFallos:'); detalle.forEach(f => console.log('  · ' + f)); }
  console.log(fallos === 0 ? '✅ SITIO OK' : '❌ SITIO CON FALLOS');
  process.exit(fallos === 0 ? 0 : 1);
})();
