/* ============================================================
 * Deicy Yolima Buitrago Arismendy — lógica de la tarjeta
 * Extraído de index.html (estaba inline: ocupaba el 53% del HTML).
 * Se carga al final del body, en el mismo punto donde estaba, así que el
 * comportamiento es idéntico: cuando se ejecuta, el DOM ya está parseado.
 * ============================================================ */
'use strict';
var CONFIG = {
  nombre: 'Deicy Yolima Buitrago Arismendy',
  cargo: 'Administradora · Propiedad Horizontal',
  credenciales: 'Especialista en Gerencia · PNL Practitioner',
  lema: 'Compromiso, gestión y servicio para tu comunidad',
  telefono: '3054855538',
  whatsapp: '573054855538',
  email: 'administracion@deicybuitrago.com',
  portal: 'https://portal.aplicamos.co/login'
};

var SERVICIOS = [
  { id:'pagos', icono:'💳', titulo:'Pagos a proveedores', descripcion:'Ciclos de pago, requisitos y envío de facturas.', puntos:['Ciclos de pago','Requisitos para radicar facturas','Envío de soportes al correo','Seguimiento del estado'] },
  { id:'remodelaciones', icono:'🔨', titulo:'Remodelaciones o reformas', descripcion:'Normas, permisos y depósitos para obras.', puntos:['Normas internas','Permisos y autorización','Depósito de garantía','Horarios permitidos'] },
  { id:'trasteos', icono:'📦', titulo:'Trasteos y mudanzas', descripcion:'Horarios, depósito y requisitos.', puntos:['Horarios autorizados','Depósito (10 SMDLV)','Reserva de ascensor','Notificación previa'] },
  { id:'documentos', icono:'📄', titulo:'Solicitud de documentos', descripcion:'Paz y salvo, certificados, facturas y cobros.', puntos:['Paz y salvo','Certificados','Facturas y cobros','Entrega en 3 días hábiles'] },
  { id:'salon', icono:'🎉', titulo:'Reserva salón social', descripcion:'Reserva del salón por el portal Aplicamos.', puntos:['Reserva por Aplicamos','Disponibilidad y tarifas','Reglas de uso','Depósito y entrega'] },
  { id:'escombros', icono:'🗑️', titulo:'Línea amiga escombros', descripcion:'Recolección de residuos voluminosos y especiales.', puntos:['Colchones','Muebles','Madera e icopor','Escombros y residuos'] },
  { id:'canales', icono:'📢', titulo:'Canales de atención', descripcion:'Formas de contactar y autogestionar trámites.', puntos:['WhatsApp administración','Llamada y línea fija','Correo electrónico','Autogestión por Aplicamos'] },
  { id:'mudanza', icono:'⚠️', titulo:'Notificación de mudanza', descripcion:'Requisitos, depósitos y horarios.', puntos:['Notificar con anticipación','Requisitos y documentos','Depósitos y horarios','Coordinación de accesos'] }
];

var GALERIA = [
  { src: 'assets/galeria/aviso-03.webp', titulo: 'Normas de remodelación', descripcion: 'Reglas y permisos para obras en el apartamento' },
  { src: 'assets/galeria/aviso-04.webp', titulo: 'Residuos especiales', descripcion: 'Cómo desechar colchones, muebles, madera, icopor y escombros' },
  { src: 'assets/galeria/aviso-05.webp', titulo: 'Canales de atención', descripcion: 'WhatsApp, llamadas, correo y autogestión en línea' },
  { src: 'assets/galeria/aviso-06.webp', titulo: 'Solicitud de documentos', descripcion: 'Paz y salvo, certificados, facturas y cobros (3 días hábiles)' },
  { src: 'assets/galeria/aviso-07.webp', titulo: 'Trasteos y mudanzas', descripcion: 'Requisitos, depósito 10 SMDLV y horarios autorizados' },
  { src: 'assets/galeria/aviso-08.webp', titulo: 'Reserva salón social', descripcion: 'Cómo reservar el salón social por el portal Aplicamos' },
  { src: 'assets/galeria/aviso-09.webp', titulo: 'Tutorial Aplicamos', descripcion: 'Guía paso a paso para ingresar al portal' },
  { src: 'assets/galeria/aviso-10.webp', titulo: 'Vista previa de servicios', descripcion: 'Captura del menú con dos servicios' },
  { src: 'assets/galeria/aviso-11.webp', titulo: 'Lista de servicios', descripcion: 'Captura completa de los servicios de la app' },
  { src: 'assets/galeria/aviso-12.webp', titulo: 'Banner motivacional', descripcion: '“La vida es como un espejo” · foto de Deicy' }
];

var indiceGaleria = 0;
var modoModal = null;

function $(id){ return document.getElementById(id); }
/* Escapa para texto Y para atributos: comillas incluidas. Los títulos vienen
 * de la nube y se inyectan en alt="…", así que una comilla suelta rompería el
 * atributo y abriría la puerta a inyección. */
function escapar(t){
  return String(t)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

/* ============================================================
 * NUBE — lectura pública por REST de Realtime Database
 * ------------------------------------------------------------
 * NO se carga el SDK de Firebase en esta página: un solo fetch al nodo
 * público. Si la red, el nodo o el formato fallan, se conservan los valores
 * locales definidos arriba (CONFIG, SERVICIOS, GALERIA) y el HTML de
 * respaldo: la tarjeta nunca queda vacía.
 *
 * `window.KZ_RTDB_BASE` permite apuntar a un servidor de pruebas. En
 * producción no existe y se usa la instancia real.
 * ============================================================ */
var RTDB_BASE = (typeof window !== 'undefined' && window.KZ_RTDB_BASE)
  ? String(window.KZ_RTDB_BASE).replace(/\/+$/, '')
  : 'https://el-titi-menu-default-rtdb.firebaseio.com';
var RUTA_NUBE = RTDB_BASE + '/deicy/contenido.json';
var TIEMPO_MAX_MS = 6000;

/** Solo rutas de assets o URLs http(s). Bloquea javascript:, data:, vbscript: y «..» */
function srcSegura(s){
  var u = txt(s);
  if (!u) return '';
  if (u.indexOf('..') !== -1) return '';            // nada de salir de la carpeta
  if (/^assets\/[A-Za-z0-9._\-\/]+$/.test(u)) return u;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
  return '';
}
function txt(s, max){
  var t = String(s == null ? '' : s).trim();
  return max ? t.slice(0, max) : t;
}
function digitos(s){ return String(s == null ? '' : s).replace(/\D/g, ''); }
function listaTexto(a, max){
  return (Array.isArray(a) ? a : [])
    .map(function(x){ return txt(x, 120); })
    .filter(Boolean)
    .slice(0, max || 12);
}
function leerRuta(obj, ruta){
  var partes = String(ruta).split('.'), v = obj;
  for (var i = 0; i < partes.length && v != null; i++) v = v[partes[i]];
  return v;
}

/**
 * Valida y normaliza el documento de la nube. Devuelve un objeto parcial
 * SOLO con lo que passó la validación, o null si el documento no sirve.
 * Nunca lanza y nunca deja un campo en estado inválido.
 */
function normalizarNube(doc){
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  var out = {};

  if (doc.marca && txt(doc.marca.nombre)) out.nombre = txt(doc.marca.nombre, 120);
  if (doc.identidad) {
    if (txt(doc.identidad.cargo))        out.cargo = txt(doc.identidad.cargo, 120);
    if (txt(doc.identidad.credenciales)) out.credenciales = txt(doc.identidad.credenciales, 160);
    if (txt(doc.identidad.lema))         out.lema = txt(doc.identidad.lema, 160);
  }
  if (doc.inicio) {
    out.inicio = {
      ctaTexto:       txt(doc.inicio.ctaTexto, 60),
      ctaMensaje:     txt(doc.inicio.ctaMensaje, 200),
      agendarTexto:   txt(doc.inicio.agendarTexto, 60),
      agendarMensaje: txt(doc.inicio.agendarMensaje, 200),
      logoAlt:        txt(doc.inicio.logoAlt, 120)
    };
  }
  if (doc.contacto) {
    var w = digitos(doc.contacto.whatsapp);
    if (/^\d{10,13}$/.test(w)) out.whatsapp = w;
    var t = digitos(doc.contacto.telefono);
    if (/^\d{7,10}$/.test(t)) out.telefono = t;
    var es = digitos(doc.contacto.whatsappEscombros);
    if (/^\d{10,13}$/.test(es)) out.whatsappEscombros = es;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(txt(doc.contacto.email))) out.email = txt(doc.contacto.email);
  }
  if (doc.portal) {
    if (/^https?:\/\/[^\s"'<>]+$/i.test(txt(doc.portal.url))) out.portal = txt(doc.portal.url);
    out.portalInfo = {
      nombre:      txt(doc.portal.nombre, 60),
      descripcion: txt(doc.portal.descripcion, 200),
      nota:        txt(doc.portal.nota, 200)
    };
  }
  if (doc.horario) {
    var dias = Array.isArray(doc.horario.atencionDias)
      ? doc.horario.atencionDias.map(Number).filter(function(n){ return n >= 0 && n <= 6; })
      : null;
    var desde = Number(doc.horario.atencionDesde);
    var hasta = Number(doc.horario.atencionHasta);
    out.horario = {
      dias:    txt(doc.horario.dias, 80),
      hora:    txt(doc.horario.hora, 80),
      nota:    txt(doc.horario.nota, 160),
      portal:  txt(doc.horario.portal, 80),
      porteria:txt(doc.horario.porteria, 80),
      atencionDias:  (dias && dias.length) ? dias : [1,2,3,4,5],
      atencionDesde: (Number.isInteger(desde) && desde >= 0 && desde <= 23) ? desde : 9,
      atencionHasta: (Number.isInteger(hasta) && hasta >= 1 && hasta <= 24) ? hasta : 18
    };
  }
  if (doc.emergencias) {
    out.emergencias = {
      titulo:      txt(doc.emergencias.titulo, 80),
      descripcion: txt(doc.emergencias.descripcion, 400),
      nota:        txt(doc.emergencias.nota, 200)
    };
  }

  if (Array.isArray(doc.servicios)) {
    var sv = doc.servicios.filter(function(s){
      return s && s.activo !== false && txt(s.titulo);
    }).map(function(s){
      return {
        id:          txt(s.id) || 'servicio',
        icono:       txt(s.icono, 8) || '•',
        titulo:      txt(s.titulo, 80),
        descripcion: txt(s.descripcion, 200),
        puntos:      listaTexto(s.puntos)
      };
    });
    if (sv.length) out.servicios = sv;
  }

  if (Array.isArray(doc.galeria)) {
    var gl = doc.galeria.filter(function(g){
      return g && g.activo !== false && srcSegura(g.src) && txt(g.titulo);
    }).map(function(g){
      return {
        id:          txt(g.id) || 'aviso',
        src:         srcSegura(g.src),
        titulo:      txt(g.titulo, 90),
        descripcion: txt(g.descripcion, 200)
      };
    });
    if (gl.length) out.galeria = gl;
  }

  return Object.keys(out).length ? out : null;
}
/** Aplica el documento normalizado sobre las variables de contenido. */
function aplicarNube(n){
  if (!n) return false;
  if (n.nombre)       CONFIG.nombre = n.nombre;
  if (n.cargo)        CONFIG.cargo = n.cargo;
  if (n.credenciales) CONFIG.credenciales = n.credenciales;
  if (n.lema)         CONFIG.lema = n.lema;
  if (n.whatsapp)     CONFIG.whatsapp = n.whatsapp;
  if (n.telefono)     CONFIG.telefono = n.telefono;
  if (n.whatsappEscombros) CONFIG.whatsappEscombros = n.whatsappEscombros;
  if (n.email)        CONFIG.email = n.email;
  if (n.portal)       CONFIG.portal = n.portal;
  if (n.portalInfo)   CONFIG.portalInfo = n.portalInfo;
  if (n.inicio)       CONFIG.inicio = n.inicio;
  if (n.horario)      CONFIG.horario = n.horario;
  if (n.emergencias)  CONFIG.emergencias = n.emergencias;
  if (n.servicios)    SERVICIOS = n.servicios;
  if (n.galeria)      GALERIA = n.galeria;
  return true;
}

function pintarTexto(id, valor){
  var el = $(id);
  if (el && valor != null && valor !== '') el.textContent = valor;
}

/** Vuelve a pintar todo lo que depende del contenido, sin recargar. */
function repintar(){
  pintarTexto('c-nombre', CONFIG.nombre);
  pintarTexto('c-cargo', CONFIG.cargo);
  pintarTexto('c-credenciales', CONFIG.credenciales);
  pintarTexto('c-lema', '“' + CONFIG.lema + '”');
  pintarTexto('f-nombre', CONFIG.nombre);
  pintarTexto('f-cargo', CONFIG.cargo);
  pintarTexto('f-frase', '“' + CONFIG.lema + '”');

  var logo = $('logoHero');
  if (logo && CONFIG.inicio && CONFIG.inicio.logoAlt) logo.setAttribute('alt', CONFIG.inicio.logoAlt);

  // Enlaces de WhatsApp
  var was = document.querySelectorAll('[data-wa]');
  for (var i = 0; i < was.length; i++) {
    var el = was[i];
    var tipo = el.getAttribute('data-wa');
    var num = (tipo === 'escombros') ? (CONFIG.whatsappEscombros || CONFIG.whatsapp) : CONFIG.whatsapp;
    var clave = el.getAttribute('data-wa-texto');
    var msg = clave ? leerRuta(CONFIG, clave) : el.getAttribute('data-wa-mensaje');
    if (!msg) msg = 'Hola Deicy, necesito asesoría';
    el.setAttribute('href', 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg));
    var etiqueta = el.querySelector('span:not(.icono-accion), .accion-label');
    if (clave === 'inicio.ctaTexto' && etiqueta && CONFIG.inicio && CONFIG.inicio.ctaTexto) {
      etiqueta.textContent = CONFIG.inicio.ctaTexto;
    }
  }

  // Teléfono
  var tels = document.querySelectorAll('[data-tel]');
  for (var j = 0; j < tels.length; j++) tels[j].setAttribute('href', 'tel:+57' + CONFIG.telefono);

  // Correo
  var mails = document.querySelectorAll('[data-mail]');
  for (var k = 0; k < mails.length; k++) mails[k].setAttribute('href', 'mailto:' + CONFIG.email);

  // Portal
  var portales = document.querySelectorAll('[data-portal]');
  for (var m = 0; m < portales.length; m++) portales[m].setAttribute('href', CONFIG.portal);

  // Horario
  var lista = $('lista-horario');
  if (lista && CONFIG.horario) {
    lista.innerHTML = '';
    var lineas = [
      '📅 ' + CONFIG.horario.dias + ' · ' + CONFIG.horario.hora,
      '🖥️ ' + CONFIG.horario.portal,
      '🚨 ' + CONFIG.horario.porteria
    ];
    for (var n = 0; n < lineas.length; n++) {
      var li = document.createElement('li');
      li.textContent = lineas[n];
      lista.appendChild(li);
    }
  }

  // Emergencias
  if (CONFIG.emergencias) {
    pintarTexto('emerg-titulo', CONFIG.emergencias.titulo);
    pintarTexto('emerg-desc', CONFIG.emergencias.descripcion);
    pintarTexto('emerg-nota', CONFIG.emergencias.nota);
  }

  pintarEstado();

  // Si hay una ventana abierta, se repinta con los datos nuevos.
  if (modoModal === 'servicios') abrirServicios();
  else if (modoModal === 'galeria') { if (indiceGaleria >= GALERIA.length) indiceGaleria = 0; pintarCarousel(); }
  else if (modoModal === 'sobre') abrirSobre();
}

/** Lee la nube. Silencioso al fallar: se queda lo local. */
function cargarNube(){
  if (typeof fetch !== 'function') return Promise.resolve(false);
  var control = null;
  var temporizador = null;
  if (typeof AbortController === 'function') {
    control = new AbortController();
    temporizador = setTimeout(function(){ try { control.abort(); } catch (e) {} }, TIEMPO_MAX_MS);
  }
  var opciones = { cache: 'no-cache' };
  if (control) opciones.signal = control.signal;

  return fetch(RUTA_NUBE, opciones)
    .then(function(r){
      if (temporizador) clearTimeout(temporizador);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function(doc){
      var n = normalizarNube(doc);
      if (!n) return false;
      aplicarNube(n);
      repintar();
      return true;
    })
    .catch(function(){
      if (temporizador) clearTimeout(temporizador);
      return false;
    });
}

function abrirModal(){ $('overlay').classList.add('activo'); document.body.style.overflow='hidden'; }
function cerrarModal(){ $('overlay').classList.remove('activo'); document.body.style.overflow=''; modoModal=null; }

/* ── Servicios (acordeón) ── */
function abrirServicios(){
  modoModal = 'servicios';
  var html = '<div class="modal-icono" aria-hidden="true">📋</div><h3>Servicios y trámites</h3><div class="acordeon" style="margin-top:12px">';
  SERVICIOS.forEach(function(s){
    var msg = 'Hola Deicy, necesito información sobre ' + s.titulo;
    var puntos = s.puntos.map(function(p){ return '<li>'+escapar(p)+'</li>'; }).join('');
    html += '<div class="acordeon-item">' +
      '<button class="acordeon-cab" type="button" aria-expanded="false"><span>'+s.icono+' '+escapar(s.titulo)+'</span><span class="chev">▾</span></button>' +
      '<div class="acordeon-cuerpo" hidden><p class="desc">'+escapar(s.descripcion)+'</p><ul class="puntos">'+puntos+'</ul>' +
      '<a class="boton" style="margin-top:4px" href="https://wa.me/'+CONFIG.whatsapp+'?text='+encodeURIComponent(msg)+'" target="_blank" rel="noopener">Consultar por WhatsApp</a></div></div>';
  });
  html += '</div>';
  $('modalBody').innerHTML = html;
  $('modalBody').querySelectorAll('.acordeon-cab').forEach(function(cab){
    cab.addEventListener('click', function(){
      var cuerpo = cab.nextElementSibling;
      var abierto = cuerpo.hasAttribute('hidden') === false;
      cuerpo.hidden = abierto;
      cab.setAttribute('aria-expanded', String(!abierto));
      cab.querySelector('.chev').textContent = abierto ? '▾' : '▴';
    });
  });
  abrirModal(); $('btnCerrar').focus();
}

/* ── Galería (carrusel modal) ── */
function pintarCarousel(){
  var g = GALERIA[indiceGaleria];
  var dots = '';
  GALERIA.forEach(function(_, i){ dots += '<span class="'+(i===indiceGaleria?'activo':'')+'"></span>'; });
  $('modalBody').innerHTML =
    '<div class="carrusel" id="carrusel">' +
    '<div class="carrusel-marco">' +
    '<img class="carrusel-img" src="'+escapar(srcSegura(g.src))+'" alt="'+escapar(g.titulo)+'" loading="lazy" decoding="async">' +
    '<button class="carrusel-nav prev" id="carPrev" type="button" aria-label="Anterior">‹</button>' +
    '<button class="carrusel-nav next" id="carNext" type="button" aria-label="Siguiente">›</button>' +
    '</div>' +
    '<div class="carrusel-cont">'+(indiceGaleria+1)+' / '+GALERIA.length+'</div>' +
    '<div class="carrusel-titulo">'+escapar(g.titulo)+'</div>' +
    '<div class="carrusel-desc">'+escapar(g.descripcion)+'</div>' +
    '<div class="carrusel-dots">'+dots+'</div></div>';
  $('carPrev').addEventListener('click', function(){ mover(-1); });
  $('carNext').addEventListener('click', function(){ mover(1); });
  var touchX = 0;
  var marco = $('carrusel');
  marco.addEventListener('touchstart', function(e){ touchX = e.touches[0].clientX; }, {passive:true});
  marco.addEventListener('touchend', function(e){
    var diff = touchX - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 40) mover(diff > 0 ? 1 : -1);
  }, {passive:true});
}
function mover(dir){
  indiceGaleria = (indiceGaleria + dir + GALERIA.length) % GALERIA.length;
  pintarCarousel();
}
function abrirGaleria(){
  modoModal = 'galeria';
  indiceGaleria = 0;
  pintarCarousel();
  abrirModal(); $('btnCerrar').focus();
}

/* ── Sobre Deicy ── */
function abrirSobre(){
  modoModal = 'sobre';
  $('modalBody').innerHTML =
    '<div class="modal-icono" aria-hidden="true">👤</div><h3>Sobre Deicy</h3>' +
    '<p class="desc">'+escapar(CONFIG.nombre)+'</p>' +
    '<ul class="puntos">' +
    '<li>'+escapar(CONFIG.cargo)+'</li>' +
    // Las credenciales se separan con «·»: una sola fuente de verdad.
    String(CONFIG.credenciales).split('·').map(function(c){ return txt(c); }).filter(Boolean)
      .map(function(c){ return '<li>'+escapar(c)+'</li>'; }).join('') +
    '</ul>' +
    '<p class="desc">“'+escapar(CONFIG.lema)+'”</p>';
  abrirModal(); $('btnCerrar').focus();
}

/* ── Compartir / vCard ── */
function compartir(){
  var url = 'https://konfiozinc.github.io/deicy-buitrago/';
  if (navigator.share) {
    navigator.share({ title: CONFIG.nombre + ' · ' + CONFIG.cargo, text: CONFIG.lema, url: url }).catch(function(){});
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(function(){ alert('✅ Enlace copiado'); }).catch(function(){ prompt('Copia el enlace:', url); });
  } else { prompt('Copia el enlace:', url); }
}
function guardarContacto(){
  var v = 'BEGIN:VCARD\nVERSION:3.0\nFN:' + CONFIG.nombre + '\nN:Buitrago Arismendy;Deicy Yolima;;;\nTITLE:' + CONFIG.cargo + '\nTEL;TYPE=CELL,VOICE:+57' + CONFIG.telefono + '\nEMAIL:' + CONFIG.email + '\nURL:' + CONFIG.portal + '\nNOTE:' + CONFIG.lema + '\nEND:VCARD';
  var blob = new Blob([v], { type:'text/vcard;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'Deicy_Buitrago.vcf';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1200);
}

/* ── Horario dinámico (Colombia) ── */
function horaBogota(){
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Bogota' }));
}
function estadoAtencion(){
  var bog = horaBogota();
  var dia = bog.getDay(), hora = bog.getHours();
  // Horario configurable desde el panel; si no llega de la nube, el de siempre.
  var h = CONFIG.horario || {};
  var dias = (Array.isArray(h.atencionDias) && h.atencionDias.length) ? h.atencionDias : [1,2,3,4,5];
  var desde = (typeof h.atencionDesde === 'number') ? h.atencionDesde : 9;
  var hasta = (typeof h.atencionHasta === 'number') ? h.atencionHasta : 18;
  var abierto = dias.indexOf(dia) !== -1 && hora >= desde && hora < hasta;
  var nombres = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  var prox = dia, vueltas = 0;
  do { prox = (prox + 1) % 7; vueltas++; } while (dias.indexOf(prox) === -1 && vueltas <= 7);
  return { abierto: abierto, prox: nombres[prox], desde: desde };
}
function pintarEstado(){
  var e = estadoAtencion();
  var badge = $('badgeEstado'), txt = $('estadoTexto'), prox = $('proxTexto');
  badge.className = 'badge-estado ' + (e.abierto ? 'abierto' : 'cerrado');
  txt.textContent = e.abierto ? 'Atención administrativa disponible' : 'Atención administrativa cerrada';
  prox.textContent = e.abierto ? '' : 'Próxima atención: ' + e.prox + ' 9:00 a.m.';
}

document.addEventListener('DOMContentLoaded', function(){
  $('c-nombre').textContent = CONFIG.nombre;
  $('c-cargo').textContent = CONFIG.cargo;
  $('c-credenciales').textContent = CONFIG.credenciales;
  $('c-lema').textContent = '“' + CONFIG.lema + '”';
  $('btnServicios').addEventListener('click', abrirServicios);
  $('btnGaleria').addEventListener('click', abrirGaleria);
  $('btnSobre').addEventListener('click', abrirSobre);
  $('btnCompartir').addEventListener('click', compartir);
  $('btnVcard').addEventListener('click', guardarContacto);
  $('btnCerrar').addEventListener('click', cerrarModal);
  $('overlay').addEventListener('click', function(e){ if (e.target === this) cerrarModal(); });
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape') { cerrarModal(); }
    else if (modoModal === 'galeria') {
      if (e.key === 'ArrowLeft') mover(-1);
      if (e.key === 'ArrowRight') mover(1);
    }
  });
  $('anio').textContent = new Date().getFullYear();
  pintarEstado();
  setInterval(pintarEstado, 60000);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function(){ navigator.serviceWorker.register('service-worker.js').catch(function(){}); });
  }

  // Contenido editable: si la nube responde, se repinta; si no, queda lo local.
  cargarNube();
});
