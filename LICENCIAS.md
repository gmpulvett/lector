# Licencias de lo que no es nuestro

## Programas

- **sherpa-onnx 2.0.4** (motor de voz, carpeta `motor/`). Apache-2.0. https://github.com/k2-fsa/sherpa-onnx
  Usa ONNX Runtime (MIT).
- **piper-phonemize 1.6.1 con espeak-ng** (fonetizador, carpeta `fonetizador/`). GPL-3.0. Código fuente:
  https://github.com/csukuangfj/piper-phonemize y https://github.com/espeak-ng/espeak-ng
  Solo lo usan las voces Piper. Mientras forme parte de la aplicación, quien la comparta debe ofrecer el código
  (este repositorio es público, así que se cumple).

## Voces

| Voz | Origen | Licencia |
|-----|--------|----------|
| Supertonic 3 (diez voces) | Supertone Inc., https://huggingface.co/Supertone/supertonic-3 (versión de 8 bits preparada por sherpa-onnx) | OpenRAIL-M: uso libre, también comercial, con restricciones de uso dañino; hay que conservar la licencia al redistribuir |
| Piper Daniela (Argentina) | https://huggingface.co/larcanio/piper-voices, datos de https://www.openslr.org/61/ | CC BY-SA 4.0 (datos) |
| Piper Claude (México) | https://huggingface.co/spaces/HirCoir/Piper-TTS-Spanish | Apache-2.0 |
| Piper Ald (México) | datos de rmcpantoja/Ald_Mexican_Spanish_speech_dataset | Unlicense (datos) |
| Piper Davefx (España) | datos de https://github.com/NabuCasa/voice-datasets | CC0 (datos) |
| Piper Sharvard (España, dos voces) | datos de https://datashare.ed.ac.uk/handle/10283/574 | CC BY 3.0 (datos) |
| Piper Miro (España) | https://huggingface.co/OpenVoiceOS/pipertts_es-ES_miro | CC BY-NC-SA 4.0: **solo uso no comercial** |

Todos los modelos Piper se han tomado de https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models

## Código propio

Sin licencia decidida todavía (lo decide Daniel).
