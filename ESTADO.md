# Estado del Lector (para retomar el trabajo)

Actualizado el 22/12/2026. **Versión 2: la aplicación completa.** Hecha, auditada y probada en simulador (iPhone, iPad, Android y tabletas). Lo que solo se puede comprobar en un teléfono de verdad está al final, en «Sin comprobar en un aparato real».

## Qué pidió Daniel

Un lector de libros en voz alta para iPhone (VoiceOver) y Android (TalkBack), como ElevenReader pero local, mejor organizado y muy accesible. En repositorio aparte del programa de ajedrez. Primero la prueba de voces (versión 1); con su OK, la aplicación completa: biblioteca única, «Añadir libro» (PDF también escaneado, EPUB, Word, TXT, HTML...), recientes (10), «Sigue leyendo», opciones de cada libro (compartir, cambiar nombre, terminado, eliminar con confirmación), terminados, reproducir y pausa, 15 segundos atrás y adelante, capítulos detectados solos y lista de capítulos, posición recordada por libro, voz fija para todos, velocidad, temporizador de apagado, marcadores, búsqueda en el libro, tiempo restante, corregir la pronunciación de una palabra, menú arriba ampliable, todo etiquetado y fluido, tema oscuro.

El 22/12/2026 dio el OK: le gustaron las voces, se quedan las 17 (si alguna no le gusta, lo dirá para quitarla), máxima calidad, todo muy intuitivo y una auditoría al terminar (cascos, pantalla apagada, móvil en reposo, Android con TalkBack, iPhone con VoiceOver, iPad y tabletas). Su mensaje original llegó cortado al final («Todo s...») y no lo completó.

Todo se hace en la nube. La versión 2 se publica en la misma dirección por ser la entrega de lo pedido; a partir de ahí, no publicar nada nuevo sin que Daniel lo pida.

## La aplicación (versión 2)

Pantallas (cada una es una dirección, `#/…`; el gesto y el botón de «atrás» del teléfono funcionan):

- **Biblioteca** (`#/`): «Elegir la voz» si falta; «Seguir leyendo: título» con el punto exacto (abre y lee de un toque); «Añadir libro»; «Recientes» (los 10 últimos por actividad: leídos o añadidos); «Todos los libros» (si hay más de 10; orden alfabético, con buscador); «Libros terminados».
- **Añadir** (`#/anadir`): avance, resultados (un botón «Abrir …» por libro, un texto por archivo que no vale), parar, y los PDF escaneados que quedaron a medias (seguir o descartar).
- **Libro** (`#/libro/ID`): estado en un solo párrafo (capítulo, tanto por ciento, tiempo que queda del libro y del capítulo); atrás, reproducir o pausa, adelante; capítulo anterior y siguiente; capítulos; velocidad; temporizador; añadir marcador; marcadores; buscar; voz; corregir una pronunciación; opciones (compartir, cambiar el nombre, marcar como terminado, eliminar con confirmación).
- **Voces**, **Ajustes** (velocidad, segundos de salto, qué hacen los botones de pista de los cascos, tamaño de letra), **Corregir pronunciación**, **Ayuda** (con el informe técnico) y **Menú** (una lista: se amplía añadiendo una línea en `pantallaMenu`).

Decisiones tomadas (Daniel dijo «ya sabes cómo»; conviene contárselas y cambiarlas si no le gustan):

- Tocar un libro lo abre **sin** ponerlo a leer; «Seguir leyendo» sí lee de un toque. Solo hay un libro abierto a la vez: abrir otro para el anterior y guarda su sitio.
- Con un libro abierto hay una barra fija abajo (atrás, reproducir o pausa, adelante) en todas las pantallas. En la pantalla del libro esa barra es la de la propia pantalla (mismo aspecto, colocada en el orden de lectura justo después del estado).
- Botones de pista de los cascos: por defecto **saltan segundos** (lo más útil para repetir una frase sin perder el sitio); en Ajustes se cambia a capítulos. Los saltos de la pantalla de bloqueo usan los segundos que diga el sistema.
- Un cambio de capítulo se deshace con el botón contrario durante 20 segundos (vuelve al punto exacto).
- Al terminar un libro la propia voz dice «Fin del libro» y el libro pasa a terminados; si se vuelve a reproducir, empieza por el principio y vuelve a la biblioteca.
- El reconocimiento de un PDF escaneado espera mientras se está leyendo un libro (para no producir cortes).
- El mismo archivo añadido dos veces no se duplica.
- El informe técnico no lleva títulos ni nombres de archivo.
- No se muestra en pantalla el texto que se va leyendo (no se pidió; se puede añadir).

## Sin comprobar en un aparato real

Todo lo de abajo está construido con lo aprendido en el iPhone de Daniel con «Ajedrez en vivo» y con la prueba de voces, pero aquí solo se puede simular:

- VoiceOver y TalkBack de verdad: el orden de lectura, los nombres y adónde va el foco se han comprobado en el árbol de la página, no con el lector hablando.
- Pantalla bloqueada y móvil en reposo: comprobado con la página «oculta» simulada (temporizadores frenados y sin repintado) durante lecturas largas, cambios de capítulo, pausas, vuelta de una pausa larga y reconocimiento de PDF. No con un bloqueo real de iOS.
- Botones de los cascos: se han llamado las mismas funciones que llama el sistema. No se ha pulsado un casco.
- El selector de archivos del iPhone (qué tipos deja tocar), «Compartir» con archivos y la velocidad real de Supertonic con libros largos.
- Si algo falla en el teléfono: Ayuda, «Compartir el informe».

## Qué se ha averiguado

- **Voces del sistema** (las de VoiceOver): una aplicación web no puede usar las voces de Siri ni las descargadas de alta calidad; desde iOS 18 hay informes de que ni siquiera salen Mónica y Paulina, solo las robóticas (Eloquence). La versión 1 las listaba para probarlas; la aplicación ya no las ofrece.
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

Cómo se aplicó en la prueba de voces (en la versión 2 esto mismo vive en `js/app.js`, función `prepararArranque`; `js/ui.js`, funciones `decir` y `enfocar`; y `js/reproductor.js`):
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

- Voces, libros y la propia aplicación se guardan en IndexedDB, no en la caché del navegador: el servicio sin conexión de Ajedrez en vivo (mismo sitio, gmpulvett.github.io) borra las cachés ajenas. Bases: `lector-voces`, `lector-libros`, `lector-app`.
- Un solo `<audio>`; nada de Web Audio (se queda mudo al volver de segundo plano en iOS 18 y 26). Todas las órdenes de sonar pasan por `Reproductor.pedirSonido()`.
- El texto se normaliza antes de cualquier voz (`js/normalizar.js`): números, romanos, horas, fechas, abreviaturas, rayas de diálogo (también las escritas con guion).
- Se sintetiza frase a frase y se agrupa en bloques, con pausas propias. La posición de un libro es capítulo, párrafo y trozo (`{c, p, k}`), así sobrevive a cambios de voz, velocidad y pronunciación.
- El motor de voz (más de 500 megas de memoria) se suelta en las pausas largas y tras un minuto sin leer; se carga solo al seguir (`Lector.descansar`).
- El volumen de cada voz está igualado a mano en `js/catalogo.js` (`ganancia`).
- Servicio sin conexión (`sw.js`): cada versión se baja entera antes de usarse (nunca se mezclan dos); los archivos grandes (motor de voz, PDF, reconocedor) llevan marca propia (`PESADO`) y no se vuelven a bajar. **Al publicar cualquier cambio hay que subir `VERSION` en `sw.js` y en `js/version.js`** (la prueba `servicio.prueba.mjs` comprueba que coinciden y que la lista de archivos está completa). Si cambia un archivo grande, subir también `PESADO`.
- Una versión nueva se carga sola al abrir la aplicación si aún no se ha tocado nada; si ya se está usando, a la siguiente apertura. En la Ayuda, «Buscar versión nueva» la descarga y recarga al momento: es lo que hay que decirle a Daniel tras publicar un arreglo.
- Mínimos: iOS o iPadOS 16.4 y Chrome 91 (las voces usan WebAssembly con SIMD). Por debajo, la página lo dice.

## Ideas apuntadas, sin hacer

- Libros de Kindle sin protección (MOBI, AZW3) y Word antiguo (.doc): hoy la aplicación explica que no puede leerlos.
- Mostrar en pantalla el párrafo que se lee.
- Quitar el archivo original de un libro para ahorrar sitio (hoy se guarda para poder compartirlo).
- Kokoro y voces con varios hilos o WebGPU, si las actuales van justas en algún teléfono.

## Publicación

- Repositorio: `gmpulvett/lector`, público, creado por Daniel el 22/12/2026 (GitHub no deja crearlo desde la nube). Web: https://gmpulvett.github.io/lector/
- Se sube lo mismo a `main` y a `gh-pages`. Las voces ocupan 562 megas y ya están subidas (no cambian).
- Desde la nube no se llega a gmpulvett.github.io: la publicación se comprueba con `gh run list -R gmpulvett/lector` y con WebFetch.
- En iPhone, la aplicación instalada (icono) guarda sus libros y voces aparte de Safari. Hay que usarla siempre desde el icono.
