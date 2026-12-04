// Configuración del panel de administración — DEICY BUITRAGO
//
// Mismo patrón que Postres Snoopy (commit a6345f9) y SAMEM: proyecto Firebase
// compartido `el-titi-menu` con un namespace propio (`deicy`). Las imágenes van
// a Cloudinary, NUNCA a Firebase Storage (regla de la agencia).
//
// La apiKey de Firebase es pública por diseño (va en el cliente de cualquier app
// web) y está en la lista blanca de .githooks/pre-commit. La protección real está
// en las Security Rules del nodo /deicy/contenido.
window.ADMIN_CONFIG = {
  nombre: 'Deicy Buitrago',
  ruta: 'deicy/contenido',          // nodo RTDB (NO Firestore)
  respaldo: 'data/contenido.json',  // documento de arranque si el nodo está vacío
  color: '#1A2B5C',

  // Correos con permiso de escritura. DEBE coincidir EXACTAMENTE con la regla
  // .write de /deicy/contenido en las rules.
  //   · Agencia (acceso de respaldo): konfiozinc@gmail.com
  //   · Propietaria de la tarjeta:   deicybuitragoph@gmail.com
  // Si se añade o retira un correo aquí, hay que hacerlo también en las rules;
  // si no, el panel dejará entrar a alguien que la base rechazará al guardar.
  adminEmails: ['konfiozinc@gmail.com', 'deicybuitragoph@gmail.com'],

  // ── Cloudinary ──────────────────────────────────────────────────────────
  // Preset propio de Deicy, NO el de Snoopy/El Titi. Creado en Cloudinary el
  // 2026-12-04 y verificado con sondeo de unsigned (sondear-presets.mjs).
  //
  // Límites que el panel comprueba ANTES de subir nada (ver validarArchivo en
  // admin.js). Deben coincidir con la configuración real del preset:
  //   · Formatos permitidos: JPG, PNG y WebP
  //   · Tamaño máximo por archivo: 10 MB
  cloudinary: {
    cloudName: 'f07x0wga',
    uploadPreset: 'deicy-galeria',
    carpeta: 'deicy/galeria',        // carpeta exclusiva de Deicy
    presetConfirmado: true,          // verificado: el preset existe (unsigned)
    limiteMB: 10,                    // rechazo local antes de tocar la red
    formatos: ['image/jpeg', 'image/png', 'image/webp']
  },

  // ── Firebase (proyecto compartido) ──────────────────────────────────────
  firebase: {
    apiKey: 'AIzaSyDHWE3OJMspi_z0CKPv8mjvjI7igum98rs',
    authDomain: 'el-titi-menu.firebaseapp.com',
    databaseURL: 'https://el-titi-menu-default-rtdb.firebaseio.com',
    projectId: 'el-titi-menu',
    storageBucket: 'el-titi-menu.firebasestorage.app',
    messagingSenderId: '903648110789',
    appId: '1:903648110789:web:6ac58748862dfeb5a568ac'
  }
};
