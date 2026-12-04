'use strict';
/**
 * Panel de administración — DEICY BUITRAGO
 * ============================================================================
 * Edita la tarjeta completa: identidad, inicio, servicios, galería y contacto.
 *
 * DIFERENCIA CLAVE CON SNOOPY (a6345f9)
 * -------------------------------------
 * Snoopy guarda con `set()` el documento ENTERO en cada guardado. Aquí NO.
 * Cada pestaña guarda SOLO sus módulos con `update()` sobre la raíz del nodo:
 * `update()` fusiona hijos y no toca las claves que no se envían. Así:
 *   · Guardar Servicios no puede borrar Contacto ni Galería.
 *   · Guardar Galería no puede borrar Servicios.
 * El único `set()` permitido es sobre una sección completa ya validada y
 * destinada a reemplazo (p. ej. el array entero de servicios).
 *
 * REGLAS QUE NO SE PUEDEN ROMPER
 * ------------------------------
 *  1. El `id` de un servicio o de una imagen NO se edita desde la interfaz:
 *     las URL de la galería y los anclas dependen de él.
 *  2. Todo texto que venga de la nube se escapa antes de entrar en innerHTML.
 *  3. Nunca se escribe si la sesión no está autorizada.
 * ============================================================================
 */
(function () {

  var cfg = window.ADMIN_CONFIG;

  // Qué módulos del documento guarda cada pestaña.
  var MODULOS_POR_SECCION = {
    identidad: ['marca', 'identidad'],
    inicio: ['inicio'],
    servicios: ['servicios'],
    galeria: ['galeria'],
    contacto: ['contacto', 'horario', 'emergencias', 'portal']
  };

  var NOMBRE_SECCION = {
    identidad: 'Identidad',
    inicio: 'Inicio',
    servicios: 'Servicios',
    galeria: 'Galería',
    contacto: 'Contacto'
  };

  var DIAS = [
    { v: 1, t: 'Lun' }, { v: 2, t: 'Mar' }, { v: 3, t: 'Mié' }, { v: 4, t: 'Jue' },
    { v: 5, t: 'Vie' }, { v: 6, t: 'Sáb' }, { v: 0, t: 'Dom' }
  ];

  var auth = null;
  var db = null;
  var DOC = null;
  var seccionActiva = 'identidad';
  var sinConexion = false;
  var guardando = false;
  var temporizadorToast = null;
  var sucio = { identidad: false, inicio: false, servicios: false, galeria: false, contacto: false };

  /* ─────────────────────────── utilidades ─────────────────────────── */

  function $(id) { return document.getElementById(id); }
  function clonar(o) { return JSON.parse(JSON.stringify(o)); }
  function texto(s) { return String(s == null ? '' : s).trim(); }
  function soloDigitos(s) { return texto(s).replace(/\D/g, ''); }

  /** Escapa para insertar en HTML. */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /** Solo permite rutas relativas de assets o URLs http(s). Bloquea javascript:, data:, etc. */
  function urlImagenSegura(s) {
    var u = texto(s);
    if (!u) return '';
    if (/^assets\/[A-Za-z0-9._\-\/]+$/.test(u)) return u;
    if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
    return '';
  }

  function toast(t) {
    var el = $('toast');
    el.textContent = t;
    el.classList.add('visible');
    clearTimeout(temporizadorToast);
    temporizadorToast = setTimeout(function () { el.classList.remove('visible'); }, 2800);
  }

  function estado(t, tipo) {
    var e = $('estado');
    e.textContent = t || '';
    e.className = 'estado' + (tipo ? ' ' + tipo : '');
  }

  function marcarSucio() {
    sucio[seccionActiva] = true;
    estado('Cambios sin guardar en ' + NOMBRE_SECCION[seccionActiva], '');
    pintarIndicadoresSucio();
  }

  function pintarIndicadoresSucio() {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      t.setAttribute('data-sucio', sucio[t.getAttribute('data-tab')] ? '1' : '0');
    }
    var pendientes = Object.keys(sucio).filter(function (k) { return sucio[k]; });
    $('estadoGlobal').textContent = pendientes.length
      ? 'Sin guardar: ' + pendientes.map(function (k) { return NOMBRE_SECCION[k]; }).join(', ')
      : '';
  }

  function hoyISO() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ─────────────────────────── firebase ─────────────────────────── */

  /**
   * Configuración efectiva de Firebase.
   * En pruebas se puede sustituir `databaseURL` para apuntar al namespace que
   * el emulador tiene configurado (solo así se aplican las Security Rules).
   * En producción window.KZ_EMULADOR no existe y se usa cfg.firebase tal cual.
   */
  function configFirebase() {
    var base = cfg.firebase;
    if (window.KZ_EMULADOR && window.KZ_EMULADOR.databaseURL) {
      base = JSON.parse(JSON.stringify(base));
      base.databaseURL = window.KZ_EMULADOR.databaseURL;
    }
    return base;
  }

  function iniciarFirebase() {
    if (typeof firebase === 'undefined') {
      $('loginError').textContent = 'No se pudo cargar Firebase. Revisa tu conexión y recarga.';
      return false;
    }
    try {
      if (!firebase.apps.length) firebase.initializeApp(configFirebase());
    } catch (e) {
      // ya inicializada por otra instancia: se reutiliza
    }
    auth = firebase.auth();
    db = firebase.database();

    // Solo en pruebas: emuladores locales. En producción KZ_EMULADOR no existe.
    if (window.KZ_EMULADOR) {
      try {
        if (window.KZ_EMULADOR.auth) auth.useEmulator(window.KZ_EMULADOR.auth);
        if (window.KZ_EMULADOR.database) db.useEmulator(window.KZ_EMULADOR.database.host, window.KZ_EMULADOR.database.port);
      } catch (e) { /* emulador ya conectado */ }
    }
    return true;
  }

  function emailAutorizado(email) {
    var e = texto(email).toLowerCase();
    var lista = (cfg.adminEmails || []).map(function (x) { return texto(x).toLowerCase(); });
    return lista.indexOf(e) !== -1;
  }

  /* ─────────────────────────── carga ─────────────────────────── */

  function cargar() {
    estado('Cargando contenido…');
    var semilla = null;

    // 1) La semilla local es la BASE.
    return leerRespaldo()
      .catch(function () { return {}; })          // sin semilla se puede seguir
      .then(function (s) { semilla = s; })
      // 2) Lo que haya en la nube pisa módulo a módulo.
      .then(function () { return db.ref(cfg.ruta).once('value'); })
      .then(function (snap) {
        sinConexion = false;
        return fusionar(semilla, snap.val());
      })
      .catch(function () {
        sinConexion = true;                        // sin red: solo la semilla
        return fusionar(semilla, null);
      })
      .then(function (doc) {
        DOC = doc;
        pintar();
        estado(sinConexion
          ? 'Modo local (sin conexión): puedes revisar, pero no guardar'
          : 'Contenido cargado', sinConexion ? '' : 'ok');
        Object.keys(sucio).forEach(function (k) { sucio[k] = false; });
        pintarIndicadoresSucio();
      })
      .catch(function (e) {
        estado('No se pudo cargar: ' + e.message, 'error');
      });
  }

  function leerRespaldo() {
    return fetch(cfg.respaldo, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('no se pudo leer ' + cfg.respaldo);
        return r.json();
      });
  }

  /**
   * Mezcla recursiva: los objetos se combinan clave a clave y los arrays se
   * sustituyen enteros (una galería nueva reemplaza a la anterior, no se
   * concatena). `nube` tiene prioridad; `undefined`/`null` no pisa nada.
   */
  function mezclar(base, nube) {
    if (nube === undefined || nube === null) return base;
    if (Array.isArray(base) || Array.isArray(nube)) return nube;
    if (typeof base === 'object' && typeof nube === 'object') {
      var salida = clonar(base);
      Object.keys(nube).forEach(function (k) {
        salida[k] = (k in base) ? mezclar(base[k], nube[k]) : nube[k];
      });
      return salida;
    }
    return nube;
  }

  /**
   * Documento efectivo = semilla local + lo que haya en la nube encima.
   *
   * NO se descarta un documento por no tener `schemaVersion`: eso era lo que
   * hacía que el primer guardado parcial se ignorara al recargar. Si la nube
   * trae un módulo, ese módulo manda; si no lo trae, se conserva el de la
   * semilla, de modo que el panel siempre muestra un estado completo y
   * coherente aunque el nodo esté a medio poblar.
   */
  function fusionar(semilla, nube) {
    var base = (semilla && typeof semilla === 'object' && !Array.isArray(semilla)) ? semilla : {};
    var encima = (nube && typeof nube === 'object' && !Array.isArray(nube)) ? nube : {};
    return normalizar(mezclar(base, encima));
  }

  /** Garantiza la forma completa del documento. Nunca lanza. */
  function normalizar(doc) {
    var d = (doc && typeof doc === 'object') ? clonar(doc) : {};
    d.schemaVersion = Number(d.schemaVersion) || 1;
    d.actualizado = texto(d.actualizado) || hoyISO();

    d.marca = d.marca || {};
    d.marca.nombre = texto(d.marca.nombre);
    d.marca.konfioTexto = texto(d.marca.konfioTexto) || 'KONFÍO ZINC';
    d.marca.konfioUrl = texto(d.marca.konfioUrl) || 'https://konfiozinc.github.io';

    d.identidad = d.identidad || {};
    ['cargo', 'credenciales', 'lema'].forEach(function (k) { d.identidad[k] = texto(d.identidad[k]); });

    d.inicio = d.inicio || {};
    ['ctaTexto', 'ctaMensaje', 'agendarTexto', 'agendarMensaje', 'logoAlt'].forEach(function (k) {
      d.inicio[k] = texto(d.inicio[k]);
    });

    d.contacto = d.contacto || {};
    ['telefono', 'whatsapp', 'whatsappEscombros'].forEach(function (k) {
      d.contacto[k] = soloDigitos(d.contacto[k]);
    });
    // El teléfono fijo se retiró del modelo: ya no existe. Se limpia si un
    // documento antiguo lo trae, para que no vuelva a guardarse.
    delete d.contacto.fijo;
    d.contacto.email = texto(d.contacto.email);

    d.horario = d.horario || {};
    ['dias', 'hora', 'nota', 'portal', 'porteria'].forEach(function (k) { d.horario[k] = texto(d.horario[k]); });
    d.horario.atencionDias = Array.isArray(d.horario.atencionDias)
      ? d.horario.atencionDias.map(Number).filter(function (n) { return n >= 0 && n <= 6; })
      : [1, 2, 3, 4, 5];
    d.horario.atencionDesde = Number.isInteger(Number(d.horario.atencionDesde)) ? Number(d.horario.atencionDesde) : 9;
    d.horario.atencionHasta = Number.isInteger(Number(d.horario.atencionHasta)) ? Number(d.horario.atencionHasta) : 18;

    d.emergencias = d.emergencias || {};
    ['titulo', 'descripcion', 'nota'].forEach(function (k) { d.emergencias[k] = texto(d.emergencias[k]); });

    d.portal = d.portal || {};
    ['nombre', 'descripcion', 'nota', 'url'].forEach(function (k) { d.portal[k] = texto(d.portal[k]); });

    d.redes = Array.isArray(d.redes) ? d.redes : [];

    d.servicios = (Array.isArray(d.servicios) ? d.servicios : []).map(function (s, i) {
      return {
        id: texto(s && s.id) || ('servicio-' + (i + 1)),
        icono: texto(s && s.icono) || '•',
        titulo: texto(s && s.titulo),
        descripcion: texto(s && s.descripcion),
        puntos: (Array.isArray(s && s.puntos) ? s.puntos : []).map(texto).filter(Boolean),
        activo: (s && s.activo) !== false
      };
    });

    d.galeria = (Array.isArray(d.galeria) ? d.galeria : []).map(function (g, i) {
      return {
        id: texto(g && g.id) || ('aviso-' + (i + 1)),
        src: urlImagenSegura(g && g.src),
        titulo: texto(g && g.titulo),
        descripcion: texto(g && g.descripcion),
        activo: (g && g.activo) !== false
      };
    });

    // Quita undefined para que el SDK de Firebase no proteste.
    return JSON.parse(JSON.stringify(d));
  }

  /* ─────────────────────────── pintar ─────────────────────────── */

  function pintar() {
    // Campos simples
    var campos = document.querySelectorAll('[data-campo]');
    for (var i = 0; i < campos.length; i++) {
      var ruta = campos[i].getAttribute('data-campo').split('.');
      var v = DOC;
      for (var j = 0; j < ruta.length && v != null; j++) v = v[ruta[j]];
      campos[i].value = (v === undefined || v === null) ? '' : v;
    }
    pintarDias();
    pintarServicios();
    pintarGaleria();
  }

  function pintarDias() {
    var cont = $('chips-dias');
    cont.innerHTML = '';
    DIAS.forEach(function (d) {
      var lab = document.createElement('label');
      lab.className = 'chip';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = String(d.v);
      cb.checked = DOC.horario.atencionDias.indexOf(d.v) !== -1;
      cb.addEventListener('change', function () {
        var marcados = [];
        var todos = cont.querySelectorAll('input[type=checkbox]');
        for (var k = 0; k < todos.length; k++) if (todos[k].checked) marcados.push(Number(todos[k].value));
        DOC.horario.atencionDias = marcados;
        marcarSucio();
      });
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(' ' + d.t));
      cont.appendChild(lab);
    });
  }

  /** Botón auxiliar. */
  function boton(txt, etiqueta, accion, clase) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-mini ' + (clase || 'btn-sec');
    b.textContent = txt;
    if (etiqueta) b.setAttribute('aria-label', etiqueta);
    b.addEventListener('click', accion);
    return b;
  }

  function campo(etiqueta, valor, alCambiar, opciones) {
    opciones = opciones || {};
    var wrap = document.createElement('div');
    var id = 'f' + Math.random().toString(36).slice(2, 9);
    var lab = document.createElement('label');
    lab.setAttribute('for', id);
    lab.textContent = etiqueta;
    var inp = document.createElement(opciones.area ? 'textarea' : 'input');
    inp.id = id;
    inp.value = valor == null ? '' : valor;
    if (opciones.area) inp.rows = opciones.rows || 3;
    if (opciones.max) inp.maxLength = opciones.max;
    if (opciones.soloLectura) inp.readOnly = true;
    if (opciones.tipo) inp.type = opciones.tipo;
    if (opciones.placeholder) inp.placeholder = opciones.placeholder;
    inp.addEventListener('input', function () { alCambiar(inp.value); });
    wrap.appendChild(lab);
    wrap.appendChild(inp);
    if (opciones.ayuda) {
      var p = document.createElement('p');
      p.className = 'aviso';
      p.textContent = opciones.ayuda;
      wrap.appendChild(p);
    }
    return wrap;
  }

  function moverEnLista(arr, i, dir) {
    var j = i + dir;
    if (j < 0 || j >= arr.length) return false;
    var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    return true;
  }

  /* ── Servicios ── */
  function pintarServicios() {
    var cont = $('lista-servicios');
    cont.innerHTML = '';
    if (!DOC.servicios.length) {
      cont.innerHTML = '<p class="aviso">No hay servicios. Añade el primero.</p>';
      return;
    }
    DOC.servicios.forEach(function (s, i) {
      var caja = document.createElement('div');
      caja.className = 'item' + (s.activo ? '' : ' inactivo');

      var cab = document.createElement('header');
      var fuerte = document.createElement('strong');
      fuerte.textContent = (s.icono ? s.icono + ' ' : '') + (s.titulo || '(sin título)');
      cab.appendChild(fuerte);

      var acc = document.createElement('div');
      acc.className = 'acciones';
      acc.appendChild(boton('↑', 'Subir', function () { if (moverEnLista(DOC.servicios, i, -1)) { pintarServicios(); marcarSucio(); } }));
      acc.appendChild(boton('↓', 'Bajar', function () { if (moverEnLista(DOC.servicios, i, 1)) { pintarServicios(); marcarSucio(); } }));
      acc.appendChild(boton(s.activo ? 'Ocultar' : 'Mostrar', s.activo ? 'Ocultar de la tarjeta' : 'Mostrar en la tarjeta', function () {
        s.activo = !s.activo; pintarServicios(); marcarSucio();
      }));
      acc.appendChild(boton('Eliminar', 'Eliminar este servicio', function () {
        if (!confirm('¿Eliminar el servicio «' + (s.titulo || s.id) + '»?\n\nSe quitará de la tarjeta al guardar.')) return;
        DOC.servicios.splice(i, 1); pintarServicios(); marcarSucio();
      }, 'btn-peligro'));
      cab.appendChild(acc);
      caja.appendChild(cab);

      caja.appendChild(campo('Identificador (no editable)', s.id, function () { }, { soloLectura: true, ayuda: 'Fijo: el enlace y el orden dependen de él.' }));
      caja.appendChild(campo('Icono', s.icono, function (v) { s.icono = v; marcarSucio(); }, { max: 8, ayuda: 'Un emoji.' }));
      caja.appendChild(campo('Título', s.titulo, function (v) { s.titulo = v; marcarSucio(); }, { max: 80 }));
      caja.appendChild(campo('Descripción', s.descripcion, function (v) { s.descripcion = v; marcarSucio(); }, { max: 200 }));
      caja.appendChild(campo('Puntos (uno por línea)', s.puntos.join('\n'), function (v) {
        s.puntos = v.split('\n').map(texto).filter(Boolean);
        marcarSucio();
      }, { area: true, rows: 4, ayuda: 'Cada línea es un punto de la lista.' }));

      cont.appendChild(caja);
    });
  }

  /* ── Galería ── */
  function pintarGaleria() {
    var cont = $('lista-galeria');
    cont.innerHTML = '';
    var totalBytes = 0;

    if (!DOC.galeria.length) {
      cont.innerHTML = '<p class="aviso">No hay avisos en la galería.</p>';
    }

    DOC.galeria.forEach(function (g, i) {
      var caja = document.createElement('div');
      caja.className = 'item' + (g.activo ? '' : ' inactivo');

      var cab = document.createElement('header');
      var fuerte = document.createElement('strong');
      fuerte.textContent = g.titulo || '(sin título)';
      cab.appendChild(fuerte);

      var acc = document.createElement('div');
      acc.className = 'acciones';
      acc.appendChild(boton('↑', 'Subir', function () { if (moverEnLista(DOC.galeria, i, -1)) { pintarGaleria(); marcarSucio(); } }));
      acc.appendChild(boton('↓', 'Bajar', function () { if (moverEnLista(DOC.galeria, i, 1)) { pintarGaleria(); marcarSucio(); } }));
      acc.appendChild(boton(g.activo ? 'Ocultar' : 'Mostrar', g.activo ? 'Ocultar del carrusel' : 'Mostrar en el carrusel', function () {
        g.activo = !g.activo; pintarGaleria(); marcarSucio();
      }));
      acc.appendChild(boton('Eliminar', 'Quitar esta imagen de la galería', function () {
        if (!confirm('¿Quitar «' + (g.titulo || g.id) + '» de la galería?\n\nSolo se elimina la referencia; el archivo no se borra.')) return;
        DOC.galeria.splice(i, 1); pintarGaleria(); marcarSucio();
      }, 'btn-peligro'));
      cab.appendChild(acc);
      caja.appendChild(cab);

      // Vista previa
      var vista = document.createElement('div');
      vista.className = 'vista-img';
      var url = urlImagenSegura(g.src);
      if (url) {
        var im = document.createElement('img');
        im.src = url;
        im.alt = 'Vista previa de ' + (g.titulo || 'la imagen');
        im.loading = 'lazy';
        vista.appendChild(im);
      } else {
        var sin = document.createElement('div');
        sin.className = 'sin';
        sin.textContent = 'Sin imagen';
        vista.appendChild(sin);
      }
      caja.appendChild(vista);

      caja.appendChild(campo('Dirección de la imagen', g.src, function (v) {
        var limpia = urlImagenSegura(v);
        g.src = limpia || v;
        marcarSucio();
      }, { max: 300, ayuda: 'Ruta de assets/… o una URL https de Cloudinary.' }));

      // Subida a Cloudinary (deshabilitada mientras el preset no esté confirmado)
      if (cfg.cloudinary && cfg.cloudinary.presetConfirmado) {
        var inp = document.createElement('input');
        inp.type = 'file';
        // Solo los formatos que acepta el preset. `accept` es una ayuda, no una
        // barrera: la comprobación de verdad la hace validarArchivo().
        inp.accept = formatosPermitidos().join(',');
        inp.style.marginTop = '.5rem';
        inp.addEventListener('change', function () {
          var f = inp.files && inp.files[0];
          if (!f) return;
          // Se valida ANTES de tocar la red: si no cumple, no sale ni un byte.
          var problema = validarArchivo(f);
          if (problema) {
            inp.value = '';
            estado(problema, 'error');
            toast(problema);
            return;
          }
          toast('Subiendo imagen…');
          subirCloudinary(f).then(function (u) {
            g.src = u; pintarGaleria(); marcarSucio(); toast('Imagen subida');
          }).catch(function (e) { toast('Error al subir: ' + e.message); });
        });
        caja.appendChild(inp);

        var pie = document.createElement('p');
        pie.className = 'aviso';
        pie.textContent = 'Máximo ' + limiteMB() + ' MB · formatos ' +
          formatosPermitidos().map(function (t) { return t.replace('image/', '').toUpperCase(); }).join(', ') + '.';
        caja.appendChild(pie);
      } else {
        var nota = document.createElement('p');
        nota.className = 'aviso';
        nota.textContent = 'Subida a Cloudinary deshabilitada: falta crear el preset «' +
          (cfg.cloudinary && cfg.cloudinary.uploadPreset ? cfg.cloudinary.uploadPreset : '?') +
          '». Mientras tanto se puede pegar una dirección.';
        caja.appendChild(nota);
      }

      caja.appendChild(campo('Título', g.titulo, function (v) { g.titulo = v; marcarSucio(); }, { max: 90 }));
      caja.appendChild(campo('Descripción', g.descripcion, function (v) { g.descripcion = v; marcarSucio(); }, { max: 200 }));

      cont.appendChild(caja);
    });

    $('info-galeria').textContent =
      DOC.galeria.filter(function (g) { return g.activo; }).length + ' avisos visibles de ' +
      DOC.galeria.length + '. El peso de los archivos se mide con la batería de pruebas.';
  }

  /* ─────────────────────────── cloudinary ─────────────────────────── */

  /** Tamaño máximo por archivo, en bytes, tomado de la configuración. */
  function limiteBytes() {
    var mb = Number(cfg.cloudinary && cfg.cloudinary.limiteMB);
    if (!isFinite(mb) || mb <= 0) mb = 10;
    return mb * 1024 * 1024;
  }
  function limiteMB() {
    return Math.round(limiteBytes() / (1024 * 1024));
  }
  function formatosPermitidos() {
    var f = cfg.cloudinary && cfg.cloudinary.formatos;
    return (Array.isArray(f) && f.length)
      ? f
      : ['image/jpeg', 'image/png', 'image/webp'];
  }

  /**
   * Comprueba un archivo ANTES de subirlo. Devuelve el motivo del rechazo, o
   * null si es válido.
   *
   * Los límites son los del preset de Cloudinary (10 MB · JPG/PNG/WebP). Se
   * validan en el cliente para no gastar red ni cuota con un archivo que el
   * servicio va a rechazar igualmente. La copia de seguridad real la ejerce el
   * propio preset; esto es la primera barrera.
   */
  function validarArchivo(archivo) {
    if (!archivo) return 'No se seleccionó ningún archivo.';

    var tipos = formatosPermitidos();
    if (tipos.indexOf(archivo.type) === -1) {
      var legibles = tipos.map(function (t) { return t.replace('image/', '').toUpperCase(); }).join(', ');
      return 'Formato no permitido («' + (archivo.type || 'desconocido') + '»). Usa ' + legibles + '.';
    }
    if (!archivo.size) return 'El archivo está vacío.';
    if (archivo.size > limiteBytes()) {
      var mb = (archivo.size / (1024 * 1024)).toFixed(1);
      return 'La imagen pesa ' + mb + ' MB y el máximo son ' + limiteMB() + ' MB.';
    }
    return null;
  }

  function subirCloudinary(archivo) {
    if (!cfg.cloudinary || !cfg.cloudinary.presetConfirmado) {
      return Promise.reject(new Error('el preset de Cloudinary aún no está confirmado'));
    }
    // Segunda barrera: aunque alguien llame a esta función directamente,
    // no se sube nada que incumpla los límites.
    var problema = validarArchivo(archivo);
    if (problema) return Promise.reject(new Error(problema));

    var datos = new FormData();
    datos.append('file', archivo);
    datos.append('upload_preset', cfg.cloudinary.uploadPreset);
    if (cfg.cloudinary.carpeta) datos.append('folder', cfg.cloudinary.carpeta);
    return fetch('https://api.cloudinary.com/v1_1/' + cfg.cloudinary.cloudName + '/image/upload', {
      method: 'POST', body: datos
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.secure_url) {
          throw new Error((d && d.error && d.error.message) || 'Cloudinary rechazó la imagen');
        }
        return urlImagenSegura(d.secure_url) || d.secure_url;
      });
  }

  /* ─────────────────────────── recoger ─────────────────────────── */

  function recoger() {
    var campos = document.querySelectorAll('[data-campo]');
    for (var i = 0; i < campos.length; i++) {
      var ruta = campos[i].getAttribute('data-campo').split('.');
      var obj = DOC;
      for (var j = 0; j < ruta.length - 1; j++) obj = obj[ruta[j]];
      var clave = ruta[ruta.length - 1];
      var valor = campos[i].value;
      if (clave === 'atencionDesde' || clave === 'atencionHasta') valor = Number(valor);
      obj[clave] = valor;
    }
    DOC.contacto.telefono = soloDigitos(DOC.contacto.telefono);
    DOC.contacto.whatsapp = soloDigitos(DOC.contacto.whatsapp);
    DOC.contacto.whatsappEscombros = soloDigitos(DOC.contacto.whatsappEscombros);
    DOC.contacto.email = texto(DOC.contacto.email);
    DOC.portal.url = texto(DOC.portal.url);
  }

  /* ─────────────────────────── validación ─────────────────────────── */

  function validarSeccion(sec) {
    var e = [];

    if (sec === 'identidad') {
      if (!texto(DOC.marca.nombre)) e.push('Falta el nombre completo.');
      if (!texto(DOC.identidad.cargo)) e.push('Falta el cargo.');
      if (texto(DOC.identidad.lema).length > 160) e.push('El lema no puede pasar de 160 caracteres.');
    }

    if (sec === 'inicio') {
      if (!texto(DOC.inicio.ctaTexto)) e.push('Falta el texto del botón de WhatsApp.');
      if (!texto(DOC.inicio.ctaMensaje)) e.push('Falta el mensaje que se escribe solo al abrir WhatsApp.');
    }

    if (sec === 'servicios') {
      var activos = DOC.servicios.filter(function (s) { return s.activo; });
      if (!activos.length) e.push('Debe quedar al menos un servicio visible.');
      var vistos = {};
      DOC.servicios.forEach(function (s, i) {
        var n = i + 1;
        if (!texto(s.id)) e.push('Servicio ' + n + ': falta el identificador.');
        if (vistos[s.id]) e.push('Servicio ' + n + ': identificador repetido («' + s.id + '»).');
        vistos[s.id] = true;
        if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(s.id)) e.push('Servicio ' + n + ': el identificador debe ser minúsculas, números y guiones.');
        if (!texto(s.titulo)) e.push('Servicio ' + n + ': falta el título.');
        if (texto(s.titulo).length > 80) e.push('Servicio ' + n + ': el título es demasiado largo.');
        if (s.descripcion.length > 200) e.push('Servicio ' + n + ': la descripción pasa de 200 caracteres.');
        if (s.puntos.length > 12) e.push('Servicio ' + n + ': demasiados puntos (máximo 12).');
        s.puntos.forEach(function (p) {
          if (p.length > 120) e.push('Servicio ' + n + ': un punto pasa de 120 caracteres.');
        });
      });
    }

    if (sec === 'galeria') {
      var act = DOC.galeria.filter(function (g) { return g.activo; });
      if (!act.length) e.push('Debe quedar al menos un aviso visible.');
      var vistosG = {};
      DOC.galeria.forEach(function (g, i) {
        var n = i + 1;
        if (!texto(g.id)) e.push('Aviso ' + n + ': falta el identificador.');
        if (vistosG[g.id]) e.push('Aviso ' + n + ': identificador repetido («' + g.id + '»).');
        vistosG[g.id] = true;
        if (!urlImagenSegura(g.src)) {
          e.push('Aviso ' + n + ': la dirección de la imagen no es válida (usa assets/… o una URL https).');
        }
        if (!texto(g.titulo)) e.push('Aviso ' + n + ': falta el título.');
        if (g.descripcion.length > 200) e.push('Aviso ' + n + ': la descripción pasa de 200 caracteres.');
      });
    }

    if (sec === 'contacto') {
      if (!/^\d{10,13}$/.test(DOC.contacto.whatsapp)) e.push('El WhatsApp principal debe tener entre 10 y 13 dígitos (con 57 al inicio).');
      if (!/^\d{7,10}$/.test(DOC.contacto.telefono)) e.push('El teléfono debe tener entre 7 y 10 dígitos.');
      if (DOC.contacto.whatsappEscombros && !/^\d{10,13}$/.test(DOC.contacto.whatsappEscombros)) {
        e.push('El WhatsApp de escombros debe tener entre 10 y 13 dígitos, o quedar vacío.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(DOC.contacto.email)) e.push('El correo electrónico no parece válido.');
      var desde = Number(DOC.horario.atencionDesde), hasta = Number(DOC.horario.atencionHasta);
      if (!Number.isInteger(desde) || desde < 0 || desde > 23) e.push('La hora de apertura debe estar entre 0 y 23.');
      if (!Number.isInteger(hasta) || hasta < 1 || hasta > 24) e.push('La hora de cierre debe estar entre 1 y 24.');
      if (desde >= hasta) e.push('La hora de apertura debe ser menor que la de cierre.');
      if (!DOC.horario.atencionDias.length) e.push('Marca al menos un día de atención.');
      if (!texto(DOC.horario.dias)) e.push('Faltan los días de atención.');
      if (!texto(DOC.horario.hora)) e.push('Falta la hora de atención.');
      if (!texto(DOC.emergencias.titulo)) e.push('Falta el título de emergencias.');
      if (DOC.portal.url && !/^https?:\/\/[^\s"'<>]+$/i.test(DOC.portal.url)) e.push('La dirección del portal debe empezar por http:// o https://');
    }

    return e;
  }

  /* ─────────────────────────── guardado ─────────────────────────── */

  function guardarSeccion() {
    if (guardando) return;                       // protección contra doble envío
    if (!DOC) { estado('El contenido todavía se está cargando. Espera un segundo.', 'error'); return; }
    if (sinConexion) { estado('Sin conexión: no se puede guardar', 'error'); toast('No hay conexión con el servidor'); return; }
    if (!auth || !auth.currentUser || !emailAutorizado(auth.currentUser.email)) {
      estado('La sesión no está autorizada para escribir', 'error');
      return;
    }

    recoger();
    var sec = seccionActiva;
    var errores = validarSeccion(sec);
    if (errores.length) {
      estado(errores[0], 'error');
      toast(errores.length === 1 ? errores[0] : errores.length + ' cosas por corregir');
      return;
    }

    // Solo los módulos de ESTA pestaña + la versión del esquema y la fecha.
    // `schemaVersion` va SIEMPRE: sin él, el documento parcial no se reconocía
    // al recargar y el panel volvía a la semilla (pérdida de datos).
    var payload = {
      schemaVersion: DOC.schemaVersion || 1,
      actualizado: hoyISO()
    };
    MODULOS_POR_SECCION[sec].forEach(function (m) { payload[m] = DOC[m]; });

    guardando = true;
    $('btnGuardar').disabled = true;
    estado('Guardando ' + NOMBRE_SECCION[sec] + '…');

    db.ref(cfg.ruta).update(JSON.parse(JSON.stringify(payload)))
      .then(function () {
        DOC.actualizado = payload.actualizado;
        if (payload.schemaVersion) DOC.schemaVersion = payload.schemaVersion;
        sucio[sec] = false;
        pintarIndicadoresSucio();
        estado('Guardado ✓ publicado', 'ok');
        toast(NOMBRE_SECCION[sec] + ' publicado');
      })
      .catch(function (e) {
        estado('No se pudo guardar: ' + e.message, 'error');
        toast('Error al guardar');
      })
      .then(function () {
        guardando = false;
        $('btnGuardar').disabled = false;
      });
  }

  function descargarCopia() {
    if (!DOC) { toast('Espera: el contenido aún carga'); return; }
    recoger();
    var blob = new Blob([JSON.stringify(DOC, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'deicy-contenido-' + hoyISO() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ─────────────────────────── contraseña ─────────────────────────── */

  function abrirClave() {
    $('claveError').textContent = ''; $('claveOk').textContent = '';
    $('formClave').reset(); $('modalClave').hidden = false; $('clave-actual').focus();
  }
  function cerrarClave() { $('modalClave').hidden = true; }

  function cambiarClave(ev) {
    if (ev) ev.preventDefault();
    var err = $('claveError'), ok = $('claveOk');
    err.textContent = ''; ok.textContent = '';
    var actual = $('clave-actual').value;
    var nueva = $('clave-nueva').value;
    var rep = $('clave-repetir').value;
    var u = auth && auth.currentUser;

    if (!u) { err.textContent = 'No hay sesión iniciada.'; return; }
    if (nueva.length < 8) { err.textContent = 'La contraseña nueva debe tener al menos 8 caracteres.'; return; }
    if (nueva !== rep) { err.textContent = 'La contraseña nueva y la repetición no coinciden.'; return; }

    $('btnCambiarClave').disabled = true;
    var cred = firebase.auth.EmailAuthProvider.credential(u.email, actual);
    u.reauthenticateWithCredential(cred)
      .then(function () { return u.updatePassword(nueva); })
      .then(function () {
        ok.textContent = 'Contraseña cambiada.';
        setTimeout(cerrarClave, 1400);
      })
      .catch(function (e) {
        err.textContent = traducirErrorAuth(e);
      })
      .then(function () { $('btnCambiarClave').disabled = false; });
  }

  function traducirErrorAuth(e) {
    var c = (e && e.code) || '';
    if (c === 'auth/wrong-password' || c === 'auth/invalid-credential') return 'La contraseña actual no es correcta.';
    if (c === 'auth/weak-password') return 'La contraseña nueva es demasiado débil.';
    if (c === 'auth/too-many-requests') return 'Demasiados intentos. Espera unos minutos.';
    if (c === 'auth/requires-recent-login') return 'Vuelve a entrar y prueba otra vez.';
    if (c === 'auth/network-request-failed') return 'Sin conexión. Revisa tu red.';
    return (e && e.message) || 'No se pudo completar la operación.';
  }

  /* ─────────────────────────── sesión ─────────────────────────── */

  function entrar(ev) {
    if (ev) ev.preventDefault();
    var email = texto($('email').value);
    var clave = $('password').value;
    var err = $('loginError');
    err.textContent = '';

    if (!email || !clave) { err.textContent = 'Escribe tu correo y tu contraseña.'; return; }
    if (!emailAutorizado(email)) {
      err.textContent = 'Ese correo no está autorizado para editar esta tarjeta.';
      return;
    }

    $('btnEntrar').disabled = true;
    auth.signInWithEmailAndPassword(email, clave)
      .then(function () { $('password').value = ''; })
      .catch(function (e) { err.textContent = traducirErrorAuth(e); })
      .then(function () { $('btnEntrar').disabled = false; });
  }

  function salir() {
    if (Object.keys(sucio).some(function (k) { return sucio[k]; })) {
      if (!confirm('Hay cambios sin guardar. ¿Salir igualmente?')) return;
    }
    auth.signOut();
  }

  /* ─────────────────────────── arranque ─────────────────────────── */

  function pintarBotonesGuardar() {
    $('btnGuardar').textContent = 'Guardar ' + NOMBRE_SECCION[seccionActiva];
  }

  function cambiarTab(nombre) {
    if (!NOMBRE_SECCION[nombre]) return;
    // Recoge lo escrito en la pestaña anterior antes de cambiar.
    if (DOC) recoger();
    seccionActiva = nombre;
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-selected', tabs[i].getAttribute('data-tab') === nombre ? 'true' : 'false');
    }
    var secs = document.querySelectorAll('.seccion');
    for (var j = 0; j < secs.length; j++) {
      secs[j].classList.toggle('activa', secs[j].id === 'sec-' + nombre);
    }
    pintarBotonesGuardar();
    estado(sucio[nombre] ? 'Cambios sin guardar en ' + NOMBRE_SECCION[nombre] : '');
  }

  function enganchar() {
    $('formLogin').addEventListener('submit', entrar);
    $('btnSalir').addEventListener('click', salir);
    $('btnClave').addEventListener('click', abrirClave);
    $('btnCancelarClave').addEventListener('click', cerrarClave);
    $('formClave').addEventListener('submit', cambiarClave);
    $('btnGuardar').addEventListener('click', guardarSeccion);
    $('btnDescargar').addEventListener('click', descargarCopia);

    $('btnAddServicio').addEventListener('click', function () {
      if (!DOC) return;
      var n = 1;
      var ids = DOC.servicios.map(function (s) { return s.id; });
      while (ids.indexOf('servicio-' + n) !== -1) n++;
      DOC.servicios.push({ id: 'servicio-' + n, icono: '•', titulo: 'Nuevo servicio', descripcion: '', puntos: [], activo: true });
      pintarServicios(); marcarSucio();
    });

    $('btnAddGaleria').addEventListener('click', function () {
      if (!DOC) return;
      var n = 1;
      var ids = DOC.galeria.map(function (g) { return g.id; });
      while (ids.indexOf('aviso-' + n) !== -1) n++;
      DOC.galeria.push({ id: 'aviso-' + n, src: '', titulo: 'Nuevo aviso', descripcion: '', activo: true });
      pintarGaleria(); marcarSucio();
    });

    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (t) {
        t.addEventListener('click', function () { cambiarTab(t.getAttribute('data-tab')); });
      })(tabs[i]);
    }

    // Aviso al cerrar con cambios pendientes.
    window.addEventListener('beforeunload', function (e) {
      if (Object.keys(sucio).some(function (k) { return sucio[k]; })) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    });
  }

  function arrancar() {
    enganchar();
    pintarBotonesGuardar();
    if (!iniciarFirebase()) return;

    auth.onAuthStateChanged(function (user) {
      if (user) {
        if (!emailAutorizado(user.email)) {
          $('loginError').textContent = 'Ese correo no está autorizado para editar esta tarjeta.';
          auth.signOut();
          return;
        }
        $('login').style.display = 'none';
        $('panel').style.display = 'block';
        $('quien').textContent = user.email;
        cargar();
      } else {
        $('login').style.display = '';
        $('panel').style.display = 'none';
        DOC = null;
        var campoEmail = $('email');
        if (!campoEmail.value) campoEmail.focus();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();
})();
