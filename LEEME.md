# Lector

Lector de libros en voz alta para iPhone (VoiceOver) y Android (TalkBack). Local: las voces se guardan en el teléfono y funcionan sin internet. Es una aplicación web que se instala desde el navegador («Añadir a pantalla de inicio»).

Estado: **fase 1, prueba de voces**. La aplicación completa (biblioteca, capítulos, marcadores...) se construye cuando esté elegida la voz. El estado al día está en `ESTADO.md`.

Dirección: https://gmpulvett.github.io/lector/

## Qué hay en cada carpeta

- `index.html`, `css/`, `js/`: la página de la prueba.
  - `js/normalizar.js`: prepara el texto para leerlo (números, horas, abreviaturas, rayas de diálogo) y lo parte en frases y bloques.
  - `js/motor.js`: habla con los dos trabajadores en segundo plano (motor de voz y fonetizador).
  - `js/reproductor.js`: cola de lectura sobre un solo elemento de audio, para que siga con la pantalla bloqueada y responda a los cascos.
  - `js/descargas.js`, `js/almacen.js`: descarga de voces y guardado en la base de datos del teléfono.
  - `js/informe.js`: registro que el usuario comparte como informe.
- `motor/`: motor de voz sherpa-onnx en WebAssembly y su trabajador.
- `fonetizador/`: piper-phonemize (espeak-ng) en WebAssembly, solo con los datos de español.
- `voces/`: modelos de voz troceados en partes de 20 megas (`voces/modelos.json` es el índice).
- `sw.js`: servicio sin conexión. Guarda la aplicación en la base de datos del teléfono.
- `herramientas/montar.py`: vuelve a montar `motor/`, `fonetizador/` y `voces/` a partir de las descargas originales.
- `pruebas/`: pruebas automáticas (ver abajo).

## Pruebas

Hacen falta Node 22 y Playwright con Chromium.

```
node pruebas/normalizar.prueba.mjs          # normalizador de texto y plan de lectura
node pruebas/servidor.mjs 8765 .            # servidor local (dejarlo abierto)
node pruebas/pagina.mjs                     # la página entera: descarga, lectura, mando, informe, sin conexión
node pruebas/banco.mjs SALIDA modelo:voz    # sintetiza el texto de ejemplo y guarda los WAV
```

Lo que no se puede probar sin un teléfono de verdad: pantalla bloqueada, botones de los cascos, VoiceOver y TalkBack. Para eso está el botón «Compartir el informe» de la propia página.

## Publicar

La web sale de la rama `gh-pages`. Se sube lo mismo a `main` y a `gh-pages`. Al cambiar archivos de `motor/` o `fonetizador/` hay que subir `VERSION` en `sw.js`.
