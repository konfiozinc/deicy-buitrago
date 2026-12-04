# Deicy Yolima Buitrago Arismendy — Tarjeta digital

Tarjeta digital profesional de **Deicy Buitrago**, Administradora de Propiedad
Horizontal. Centraliza canales de atención, servicios y trámites, horarios,
portal de autogestión **Aplicamos**, emergencias (portería 24/7) y una galería
de avisos.

- **WhatsApp / celular:** +57 305 485 5538
- **WhatsApp línea amiga (escombros):** +57 304 403 7188
- **Portal Aplicamos:** https://portal.aplicamos.co/login

## Estructura

```
Deicy Buitrago/
├── index.html            ← tarjeta pública
├── app.js                ← lógica de la tarjeta (+ lectura de la nube)
├── styles.css            ← estilos
├── service-worker.js     ← caché offline (v2)
├── manifest.json         ← PWA
├── admin.html            ← panel de administración (privado, noindex)
├── admin.js              ← lógica del panel
├── admin-config.js       ← configuración del panel (nodo, Cloudinary, correos)
├── data/
│   └── contenido.json    ← documento canónico de arranque (UTF-8)
├── assets/
│   ├── logo/             ← logo, iconos PWA, versión webp del hero
│   └── galeria/          ← avisos en WebP (450 KB en total)
├── pruebas/              ← batería de pruebas y reglas del emulador
└── .githooks/pre-commit  ← bloquea claves de API no conocidas
```

## Cómo se edita

1. Entrar a `admin.html` con una cuenta autorizada.
2. Hay cinco pestañas: **Identidad**, **Inicio**, **Servicios**, **Galería** y **Contacto**.
3. **Cada pestaña guarda solo lo suyo.** Guardar Servicios no toca Contacto ni Galería.
4. El botón del pie dice siempre qué se va a guardar.

El contenido vive en **Realtime Database** (`/deicy/contenido`, proyecto
compartido `el-titi-menu`). La tarjeta lo lee por REST; si la red falla, usa los
valores locales de `app.js` y el texto de respaldo del HTML.

## Galería

Los avisos están en **WebP** y suman **450.204 bytes (439,7 KB)**, por debajo del
objetivo de 500 KB de la agencia. Los originales PNG **no** están en el
repositorio: se conservan como respaldo fuera de los recursos públicos.

## Publicar

Sube el contenido a la raíz del repositorio y activa GitHub Pages (`main` / root).
La PWA requiere HTTPS.
