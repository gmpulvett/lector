# Licencias de lo que no es nuestro

## Programas

- **sherpa-onnx 2.0.4** (motor de voz, carpeta `motor/`). Apache-2.0. https://github.com/k2-fsa/sherpa-onnx
  Usa ONNX Runtime (MIT).
- **piper-phonemize 1.6.1 con espeak-ng** (fonetizador, carpeta `fonetizador/`). GPL-3.0. Código fuente:
  https://github.com/csukuangfj/piper-phonemize y https://github.com/espeak-ng/espeak-ng
  Solo lo usan las voces Piper. Mientras forme parte de la aplicación, quien la comparta debe ofrecer el código
  (este repositorio es público, así que se cumple).

- **pdf.js 4.10.38** (lectura de PDF, carpeta `lib/pdfjs/`). Mozilla. Apache-2.0. https://github.com/mozilla/pdf.js
  Los archivos son los de la distribución oficial (`pdfjs-dist`, versión «legacy»), con la extensión cambiada de `.mjs` a `.js`.
- **Tesseract.js 7.0.0 y tesseract.js-core 6.1.2** (reconocimiento de texto de páginas escaneadas, carpeta `lib/tesseract/`).
  Apache-2.0. https://github.com/naptha/tesseract.js y https://github.com/naptha/tesseract.js-core
  Datos del idioma español (`spa.traineddata`, variante «best_int») del paquete `@tesseract.js-data/spa` (https://github.com/naptha/tessdata), Apache-2.0.
- **fflate 0.8.4** (descompresión de EPUB, docx y ODT, carpeta `lib/fflate/`). MIT. https://github.com/101arrowz/fflate

## Voces

- **Supertonic 3** (diez voces). Supertone Inc., https://huggingface.co/Supertone/supertonic-3 (versión de 8 bits preparada por sherpa-onnx). Licencia OpenRAIL-M: uso libre, también comercial, con restricciones de uso dañino; hay que conservar la licencia al redistribuir.
- **Piper Daniela** (Argentina). https://huggingface.co/larcanio/piper-voices, con datos de https://www.openslr.org/61/. CC BY-SA 4.0 (datos).
- **Piper Claude** (México). https://huggingface.co/spaces/HirCoir/Piper-TTS-Spanish. Apache-2.0.
- **Piper Ald** (México). Datos de rmcpantoja/Ald_Mexican_Spanish_speech_dataset. Unlicense (datos).
- **Piper Davefx** (España). Datos de https://github.com/NabuCasa/voice-datasets. CC0 (datos).
- **Piper Sharvard** (España, dos voces). Datos de https://datashare.ed.ac.uk/handle/10283/574. CC BY 3.0 (datos).
- **Piper Miro** (España). https://huggingface.co/OpenVoiceOS/pipertts_es-ES_miro. CC BY-NC-SA 4.0: **solo uso no comercial**.

Todos los modelos Piper se han tomado de https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models

## Código propio

Sin licencia decidida todavía (lo decide Daniel).
