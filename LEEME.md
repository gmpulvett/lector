# Lector

Lector de libros en voz alta para iPhone y iPad (VoiceOver) y Android (TalkBack). Local: los libros y las voces se guardan en el teléfono y funcionan sin internet. Es una aplicación web que se instala desde el navegador («Añadir a pantalla de inicio»).

Estado: **versión 4, la aplicación completa**. El estado al día, las decisiones tomadas y lo que falta por comprobar en un teléfono real están en `ESTADO.md`.

Dirección: https://gmpulvett.github.io/lector/

## Qué hace

- Biblioteca única: añadir uno o varios libros (PDF, también escaneado; EPUB; Word docx; ODT; RTF; FB2; HTML; Markdown; texto), recientes, «Seguir leyendo», todos los libros, terminados.
- Lectura: reproducir y pausa, atrás y adelante, capítulos detectados automáticamente, velocidad, temporizador de apagado, marcadores, búsqueda dentro del libro, tiempo restante, posición recordada por libro.
- 17 voces locales en español (Supertonic 3 y Piper); la elegida vale para todos los libros. Corrección de la pronunciación de palabras.
- Sigue leyendo con la pantalla bloqueada, sin límite de tiempo, y responde a los botones de los cascos, también tras una pausa larga.

## Qué hay en cada carpeta

- `index.html`, `css/estilos.css`: la página y su aspecto (tema oscuro).
- `js/app.js`: arranque, barra de lectura, botones de los cascos y versiones nuevas.
- `js/navegacion.js`: paso de una pantalla a otra (cada pantalla es una dirección `#/…`) y adónde va el lector de pantalla.
- `js/ui.js`: botones, campos, avisos hablados (`decir`) y foco.
- `js/pantallas/`: `biblioteca.js` (biblioteca, todos, terminados, añadir), `lectura.js` (libro, capítulos, marcadores, buscar, opciones), `voces.js`, `ajustes.js` (menú, ajustes, pronunciación, ayuda e informe).
- `js/lector.js`: une un libro con la voz y el reproductor; posición, tiempo restante, temporizador, marcadores, búsqueda.
- `js/reproductor.js`: cola de lectura sobre un solo elemento de audio, para que siga con la pantalla bloqueada y responda a los cascos.
- `js/motor.js`: habla con los dos trabajadores en segundo plano (motor de voz y fonetizador).
- `js/normalizar.js`: prepara el texto para leerlo (números, romanos, horas, abreviaturas, rayas de diálogo), lo parte en frases y hace el plan de lectura de un libro entero.
- `js/libros.js`: biblioteca guardada en el teléfono (fichas, texto por capítulos, archivo original, reconocimientos a medias).
- `js/importar.js`, `js/importador.js`, `js/formatos/`: lectura de cada formato de libro, reparto en capítulos y cola de «añadir».
- `js/voces.js`, `js/catalogo.js`, `js/descargas.js`, `js/almacen.js`: voces, su descarga y su guardado.
- `js/ajustes.js`, `js/plataforma.js`, `js/servicio.js`, `js/informe.js`, `js/mando.js`, `js/cuento.js`, `js/version.js`: ajustes, diferencias entre aparatos, servicio sin conexión, registro para el informe, órdenes de lectura, cuento de ejemplo y número de versión.
- `motor/`: motor de voz sherpa-onnx en WebAssembly y su trabajador.
- `fonetizador/`: piper-phonemize (espeak-ng) en WebAssembly, solo con los datos de español.
- `lib/`: pdf.js (PDF), Tesseract (reconocimiento de texto en español) y fflate (archivos comprimidos: EPUB, docx, ODT).
- `voces/`: modelos de voz troceados en partes de 20 megas (`voces/modelos.json` es el índice).
- `sw.js`: servicio sin conexión. Guarda la aplicación en la base de datos del teléfono, por versiones enteras.
- `herramientas/`: montar los motores y las voces desde las descargas originales, y fabricar los libros de prueba.
- `pruebas/`: pruebas automáticas (ver abajo).

## Pruebas

Hacen falta Node 22 y Playwright con Chromium.

```
node pruebas/normalizar.prueba.mjs       # normalizador de texto
node pruebas/libro.prueba.mjs            # plan de lectura de un libro entero
node pruebas/formatos-nodo.prueba.mjs    # reparto en capítulos y formatos que no necesitan navegador
node pruebas/servicio.prueba.mjs         # el servicio sin conexión guarda todo lo necesario y la versión coincide
node pruebas/servidor.mjs 8765 .         # servidor local (dejarlo abierto para las siguientes)
node pruebas/formatos.mjs                # cada formato de libro, en un navegador
node pruebas/app.mjs iphone              # la aplicación entera (también: pixel, ipad, tableta)
node pruebas/app-pantallas.mjs           # todas las pantallas en ocho aparatos y dos tamaños de letra
node pruebas/app-extras.mjs              # casos menos habituales: muchos libros, descargas cortadas, recargas
node pruebas/app-escaneado.mjs           # PDF escaneados: parar, seguir, descartar
node pruebas/app-fondo.mjs               # libro de un millón de letras y lectura larga con la página oculta
node pruebas/app-aguante.mjs iphone 30 6 # aguante: 30 minutos de lectura oculta midiendo memoria y cortes, y 6 de pausa
node pruebas/app-sin-conexion.mjs        # sin conexión, paso de una versión a otra y actualización a medias
```

Lo que no se puede probar sin un teléfono de verdad: bloqueo real de la pantalla, botones de los cascos, VoiceOver y TalkBack hablando. Para eso está «Compartir el informe», en la Ayuda de la aplicación.

## Publicar

La web sale de la rama `gh-pages`. Se sube lo mismo a `main` y a `gh-pages`. **Con cada cambio hay que subir `VERSION` en `sw.js` y en `js/version.js`**; si cambia un archivo de `motor/`, `fonetizador/` o `lib/`, también `PESADO` en `sw.js`.
