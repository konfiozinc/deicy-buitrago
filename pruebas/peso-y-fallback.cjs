#!/usr/bin/env node
/**
 * KZ-DEICY-FASE1.1 · ¿Qué descarga realmente el navegador?
 *
 * Mide la primera carga de la tarjeta sin abrir la galería y comprueba si el
 * PNG grande del logo (439 KB) se descarga o si el <picture> sirve el WebP.
 * También verifica el fallback: qué pasa si la nube no responde.
 */
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const PW = 'C:\\Users\\usuario29\\Documents\\KONFIO_ZINC\\6-LANDING-PAGES\\Konfio-Zinc-Web\\herramientas\\node_modules\\playwright';
const { chromium } = require(PW);

const RAIZ = path.resolve(__dirname, '..');
let pruebas = 0, fallos = 0;
const ok = (c, n, x) => { pruebas++; if (c) console.log(`  PASS ${n}`); else { fallos++; console.log(`  FAIL ${n}${x ? ' → ' + x : ''}`); } };
const dormir = (ms) => new Promise(r => setTimeout(r, ms));
async function esperar(url, n = 60) { for (let i = 0; i < n; i++) { try { const r = await fetch(url); if (r.ok) return; } catch (e) { } await dormir(200); } throw new Error('sin servidor'); }

(async () => {
  const P = 8151;
  const srv = spawn(process.execPath, [path.join(__dirname, 'servidor.mjs'), '--puerto', String(P)], { stdio: 'ignore' });
  let nav;
  try {
    await esperar(`http://127.0.0.1:${P}/index.html`);
    nav = await chromium.launch({ headless: true });

    console.log('\n── Primera carga: ¿qué se descarga? ─────────────────────');
    const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.addInitScript((b) => { window.KZ_RTDB_BASE = b; }, `http://127.0.0.1:${P}`);
    const p = await ctx.newPage();
    const descargas = [];
    p.on('response', async (r) => {
      const u = r.url().replace(`http://127.0.0.1:${P}`, '');
      try { const b = await r.body(); descargas.push({ u, n: b.length }); } catch (e) { }
    });
    await p.goto(`http://127.0.0.1:${P}/index.html`);
    await p.waitForFunction(() => /NUBE|Deicy/.test(document.querySelector('#c-nombre').textContent), null, { timeout: 10000 }).catch(() => { });
    await dormir(1500);

    for (const d of descargas) console.log(`  · ${d.u.padEnd(34)} ${String(d.n).padStart(8)} B`);
    const total = descargas.reduce((a, d) => a + d.n, 0);
    console.log(`  · TOTAL primera carga: ${total} B = ${(total / 1024).toFixed(1)} KB`);

    const pngLogo = descargas.find(d => /logo-deicy\.png$/.test(d.u));
    const webpLogo = descargas.find(d => /logo-hero\.webp$/.test(d.u));
    ok(!!webpLogo, 'el <picture> sirve el WebP del hero');
    ok(!pngLogo, 'el PNG de 439 KB NO se descarga en la primera carga', pngLogo ? pngLogo.n + ' B' : '');
    const galeria = descargas.filter(d => /galeria/.test(d.u));
    ok(galeria.length === 0, 'ninguna imagen de galería se descarga sin abrir el carrusel', galeria.map(g => g.u).join(','));
    ok(total < 200 * 1024, `la primera carga queda por debajo de 200 KB (${(total / 1024).toFixed(1)} KB)`);
    await ctx.close();

    console.log('\n── Fallback: la nube NO responde ────────────────────────');
    const P2 = P + 1;
    const srv2 = spawn(process.execPath, [path.join(__dirname, 'servidor.mjs'), '--puerto', String(P2), '--sin-nube'], { stdio: 'ignore' });
    try {
      await esperar(`http://127.0.0.1:${P2}/index.html`);
      const ctx2 = await nav.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      await ctx2.addInitScript((b) => { window.KZ_RTDB_BASE = b; }, `http://127.0.0.1:${P2}`);
      const p2 = await ctx2.newPage();
      // El 503 del nodo es lo que esta prueba PROVOCA a propósito: no es un
      // fallo. Lo que no puede haber es imágenes rotas.
      const erroresImagen = [];
      let nubeCaida = false;
      p2.on('response', (r) => {
        if (r.status() < 400) return;
        const u = r.url().replace(`http://127.0.0.1:${P2}`, '');
        if (/\/assets\//.test(u)) erroresImagen.push(`${u} → ${r.status()}`);
        if (/deicy\/contenido\.json/.test(u)) nubeCaida = true;
      });
      await p2.goto(`http://127.0.0.1:${P2}/index.html`);
      await dormir(1800);
      await p2.click('#btnGaleria');
      await p2.waitForSelector('#overlay.activo .carrusel-cont', { timeout: 8000 });
      const cont = (await p2.textContent('.carrusel-cont')).trim();
      const src = await p2.getAttribute('.carrusel-img', 'src');
      console.log(`  · contador del carrusel: «${cont}»`);
      console.log(`  · primera imagen: «${src}»`);
      // Avanza por todo el carrusel para descubrir todas las imágenes del fallback
      const vistas = [];
      const total0 = Number((cont.split('/')[1] || '0').trim());
      for (let i = 0; i < total0; i++) {
        vistas.push(await p2.getAttribute('.carrusel-img', 'src'));
        await p2.click('#carNext');
        await dormir(180);
      }
      const unicas = [...new Set(vistas)];
      console.log(`  · imágenes del fallback: ${unicas.length}`);
      for (const u of unicas) console.log(`      ${u}`);
      await dormir(600);
      console.log(`  · el nodo REST respondió con error (esperado): ${nubeCaida}`);
      console.log(`  · imágenes con error HTTP: ${erroresImagen.length}`);
      erroresImagen.slice(0, 12).forEach(r => console.log(`      ${r}`));

      ok(!/aviso-02/.test(unicas.join(',')), 'el fallback ya no muestra aviso-02 (el logo mal etiquetado)');
      ok(unicas.every(u => /\.webp$/.test(u)), 'todas las imágenes del fallback son WebP existentes',
        unicas.filter(u => !/\.webp$/.test(u)).join(', '));
      ok(erroresImagen.length === 0 && nubeCaida,
        'ninguna IMAGEN da 404 con la nube caída (y el nodo sí devolvió el 503 esperado)',
        erroresImagen.slice(0, 5).join(' | '));
      await ctx2.close();
    } finally { srv2.kill(); }
  } catch (e) {
    fallos++; console.error('\nEXCEPCIÓN:', e && e.stack || e);
  } finally {
    if (nav) await nav.close().catch(() => { });
    srv.kill();
  }
  console.log('\n' + '═'.repeat(58));
  console.log(`PRUEBAS: ${pruebas}   PASS: ${pruebas - fallos}   FAIL: ${fallos}`);
  process.exit(fallos === 0 ? 0 : 1);
})();
