# Estado del Lector (para retomar el trabajo)

Actualizado el 22/12/2026. Fase 1: **prueba de voces, versión 1**. Hecha y probada en simulador. Falta la prueba en un iPhone real (iPhone 14 Pro Max) con VoiceOver y cascos.

## Qué pidió Daniel

Un lector de libros en voz alta para iPhone (VoiceOver) y Android (TalkBack), como ElevenReader pero local, mejor organizado y muy accesible. En repositorio aparte del programa de ajedrez. Primero **solo la prueba de voces**; después parar y esperar su OK. Con el OK, construir la aplicación completa sin parar: biblioteca única, «Añadir libro» (PDF también escaneado, EPUB, Word, TXT, HTML...), recientes (10), «Sigue leyendo», opciones de cada libro (compartir, cambiar nombre, terminado, eliminar con confirmación), terminados, reproducir y pausa, 15 segundos atrás y adelante, capítulos detectados solos y lista de capítulos, posición recordada por libro, voz fija para todos, velocidad, temporizador de apagado, marcadores, búsqueda en el libro, tiempo restante, corregir la pronunciación de una palabra, menú arriba ampliable, todo etiquetado y fluido, tema oscuro. Su mensaje llegó cortado al final («Todo s...»): pedirle el final cuando dé el OK.

Todo se hace en la nube. No publicar nada nuevo sin que Daniel lo pida.

## Qué se ha averiguado

- **Voces del sistema** (las de VoiceOver): una aplicación web no puede usar las voces de Siri ni las descargadas de alta calidad; desde iOS 18 hay informes de que ni siquiera salen Mónica y Paulina, solo las robóticas (Eloquence). La página las lista y deja probarlas, pero no se cuenta con ellas.
- **Voces locales que sí funcionan en una aplicación web** (probadas aquí con un reconocedor de voz para medir si se entienden):
  - Supertonic 3 (Supertone, abril de 2026): 10 voces (5 mujeres, 5 hombres), 44,1 kHz, 145 megas en total, versión de 8 bits. La más natural. Es más lenta y a veces pronuncia mal una palabra (visto: «fingir» dicho «finguir»). Lee mal las cifras por su cuenta: por eso el texto se le pasa siempre con los números en letra.
  - Piper (7 voces): Claude (México), Sharvard mujer y hombre (España), Miro (España), Dave (España), Ald (México), Daniela (Argentina). Usan espeak-ng para pronunciar: nunca se saltan ni inventan nada. Daniela pesa 114 megas, es unas siete veces más lenta que las demás y es la que peor se entiende.
  - Kokoro (3 voces en español): funciona con este mismo motor, pero en el navegador va al doble del tiempo real en la máquina de pruebas; no es viable en un teléfono sin aceleración. No se incluye. El motor ya la admite (`familia: 'kokoro'`).
- **Velocidad en WebAssembly** (máquina de pruebas, un núcleo lento; un iPhone 14 Pro debería ir bastante más rápido): Piper normal, 4,5 veces más rápido que el tiempo real; Supertonic con 8 pasos, 0,85 veces; Daniela, 0,6 veces. Si Supertonic no llega a tiempo real, la página baja sola a 6 y luego a 5 pasos y lo apunta en el informe.
- El motor web de sherpa-onnx es de un solo hilo. Si la voz elegida va justa, la mejora posible es pasar a onnxruntime-web con varios hilos (hace falta aislar la página con cabeceras desde el servicio sin conexión) o WebGPU (iOS 26).

## Límites conocidos de una aplicación web en iPhone (lo que la prueba quiere confirmar)

- Con la pantalla bloqueada el sistema solo mantiene viva la página mientras suena un elemento de audio. Por eso todo sale por un único `<audio>` y, cuando no hay voz que decir, suena un relleno casi mudo.
- Tras una pausa de más de medio minuto con la pantalla bloqueada, iOS suele dormir la página y el botón de los cascos ya no la despierta. Solución aplicada: la pausa mantiene el relleno casi mudo hasta 10 minutos; después suelta y hay que abrir la aplicación.
- En Safari (no en el icono) los datos se borran a los 7 días sin uso. La aplicación debe usarse siempre desde el icono de la pantalla de inicio.
- Sin auriculares no hay nada especial. El volumen de VoiceOver baja mientras suena audio si tiene activada la atenuación.

## Lo aprendido en «Ajedrez en vivo» con el iPhone de Daniel (aplicado aquí)

Sale del registro de cambios de `gmpulvett/Torneos` (versiones 18 a 20, 47, 53, 56 a 58 y 77). Su iPhone llevaba iOS 18.7 el 20/12/2026.

- Al arrancar el sonido, el iPhone cambia de modo de audio: se para entre 0,1 y 0,7 segundos, corta lo que VoiceOver iba a decir, VoiceOver repite a veces el toque (un segundo toque unos 550 ms después) y deja su cursor fuera del botón («web»). Un doble toque con el cursor ahí cae en el centro de la página.
- Devolver el foco demasiado pronto no sirve (versiones 56 y 57). Sí sirvió (versión 77, «funciona genial») devolverlo cuando el sonido ya avanza de verdad, más un respiro de 350 ms.
- La sesión de audio (`navigator.audioSession.type = 'playback'`) se fija una sola vez y justo antes del primer sonido; repetirlo en cada toque reinicia el sonido del teléfono.
- Cambiar el texto de un botón o mover cosas en la pantalla mientras VoiceOver habla puede cortarle.

Cómo se ha aplicado en la prueba de voces:
- `Reproductor.vigilarArranque()`: promesa `enArranque` mientras el sonido arranca en frío; apunta «arranque del sonido: N ms» en el informe.
- Mientras arranca (solo iPhone y iPad) no se atienden más toques en voces ni en Pausa («toque no atendido» en el informe), los avisos hablados esperan a que termine y, al terminar, el foco vuelve al botón pulsado si sigue en él o en ninguna parte.
- La sesión de audio se fija con el primer toque en una voz, no al abrir la página.
- El botón de una voz no cambia de texto durante la descarga (dice «Descargando.»); el porcentaje se ve pintado en el botón y escrito en la línea de detalle, y se dice al 25, 50 y 75 por ciento. `pintar()` solo escribe lo que cambia.
- Avisos hablados como en Ajedrez en vivo: zona propia (`#aviso`, `role="status"`), cada aviso entra como un párrafo nuevo; en Android queda fija dentro de la pantalla y el aviso sale como pronto 200 ms después del toque (TalkBack puede no decir lo que cambia fuera de lo visible). El mismo texto queda a la vista en `#estado`, que ya no es zona viva.
- Android: no se pide `viewport-fit=cover` (guion en la cabecera de `index.html`); en Samsung Internet las barras del teléfono tapaban los botones de abajo en Ajedrez en vivo (su versión 82).
- Ajedrez en vivo no usa el mando de cascos (mediaSession): de eso no hay experiencia previa en el iPhone de Daniel.
- SIN COMPROBAR con VoiceOver real: si aun así VoiceOver se pierde en el primer toque, mirar en el informe las líneas «arranque del sonido» y «toque».

## Cómo está hecho

Ver `LEEME.md`. Puntos que no se deben deshacer sin motivo:
- Voces y aplicación guardadas en IndexedDB, no en la caché del navegador: el servicio sin conexión de Ajedrez en vivo (mismo sitio, gmpulvett.github.io) borra las cachés ajenas.
- Un solo `<audio>`; nada de Web Audio (se queda mudo al volver de segundo plano en iOS 18 y 26).
- El texto se normaliza antes de cualquier voz (`js/normalizar.js`): números, horas, fechas, abreviaturas, rayas de diálogo.
- Se sintetiza frase a frase y se agrupa en bloques de 10 a 20 segundos, con pausas propias (0,42 s entre frases, 0,95 s entre partes).
- El volumen de cada voz está igualado a mano en `js/catalogo.js` (`ganancia`).

## Publicación

- Repositorio: `gmpulvett/lector`, público, creado por Daniel el 22/12/2026 (GitHub no deja crearlo desde la nube). Web: https://gmpulvett.github.io/lector/
- Se sube lo mismo a `main` y a `gh-pages`. Las voces ocupan 562 megas: subirlas modelo a modelo.
- Desde la nube no se llega a gmpulvett.github.io: la publicación se comprueba con `gh run list -R gmpulvett/lector` y con WebFetch.
- Antes de existir el repositorio se le dio a Daniel una página de muestras (artefacto «Muestras de voces del lector», del 22/12/2026): la parte uno leída por las 17 voces, en MP3, hecha con `lector-trabajo/pruebas/muestras.py` y `lector-trabajo/muestras-pagina/`. Solo sirve para oír cómo suenan.
- Otra aplicación suya, Diccionario Pro, se publicó dentro de `gmpulvett/Torneos` (carpeta `diccionario/`). Para el lector pidió repositorio aparte; además, meter 562 megas de voces en el repositorio de Ajedrez en vivo alargaría cada publicación de esa aplicación. No hacerlo sin que él lo pida.

## Comprobaciones del 22/12/2026 (tarde)

- Las 17 muestras, pasadas por un reconocedor de voz frase a frase: Supertonic, sin errores en las diez voces; Piper, entre 1 y 4 de cada 100 palabras dudosas (Daniela, 9). Los fallos de Piper se repiten en consonantes suaves entre vocales («guiaba», «grave») y en «San Telmo».
- No hay forma de cruzar las voces Piper con la vía nativa: el paquete de sherpa-onnx 2.0.4 para Python tampoco trae espeak-ng.
- Lectura entera con Supertonic en la máquina de pruebas (más lenta que el tiempo real y con otros trabajos a la vez): llega al final; dos esperas al principio (6 y 27 segundos) y luego ninguna.
- Al cambiar de voz o saltar, el motor termina primero la frase que estaba sintetizando (no se puede cortar): con Supertonic en un aparato lento se notan varios segundos. Mejora posible: frases más cortas para Supertonic o reiniciar el motor.
- `pruebas/pagina.mjs` pasa con iPhone 13 y con Pixel 7 simulados (tercer argumento). Tenía una comprobación que fallaba una de cada cinco veces por mirar el reloj a destiempo; corregida.

## Pendiente

1. Que Daniel pruebe y envíe el informe (botón «Compartir el informe»). En el informe mirar: «PÁGINA ABIERTA» inesperado (el sistema cerró la página), líneas «reloj» (programa parado), «hueco» y «espera», «boton» (acciones de cascos recibidas), factor de síntesis con la página oculta y si Supertonic bajó de pasos.
2. Decidir voz (o dos: una de respaldo ligera).
3. Con su OK, la aplicación completa. Ideas ya vistas para entonces: lectura de PDF con pdf.js, EPUB con un descompresor propio, OCR local para PDF escaneado (pesado: valorar), diccionario de pronunciación sobre el normalizador, acortar las frases para Supertonic (menos espera al saltar), quitar del repositorio las voces que no se elijan.
4. Licencia del código propio (lo decide Daniel). Miro es solo para uso no comercial.
