// Utilidades de sonido: recortar silencios, igualar volumen y empaquetar en WAV.

// Quita el silencio del principio y del final. Devuelve una vista del mismo búfer.
export function recortarSilencio(muestras, frecuencia, umbral = 0.006) {
  const n = muestras.length;
  let ini = 0;
  let fin = n - 1;
  while (ini < n && Math.abs(muestras[ini]) < umbral) ini++;
  while (fin > ini && Math.abs(muestras[fin]) < umbral) fin--;
  if (ini >= fin) return muestras.subarray(0, 0);
  const margen = Math.round(frecuencia * 0.02);
  ini = Math.max(0, ini - margen);
  fin = Math.min(n - 1, fin + margen * 2);
  return muestras.subarray(ini, fin + 1);
}

export function medir(muestras) {
  let pico = 0;
  let suma = 0;
  for (let i = 0; i < muestras.length; i++) {
    const v = muestras[i];
    const a = v < 0 ? -v : v;
    if (a > pico) pico = a;
    suma += v * v;
  }
  return { pico, rms: muestras.length ? Math.sqrt(suma / muestras.length) : 0 };
}

// WAV de 16 bits, mono. ganancia: multiplicador de volumen. silencioFinal: segundos añadidos al final.
export function aWav(muestras, frecuencia, { ganancia = 1, silencioFinal = 0, silencioInicial = 0 } = {}) {
  const antes = Math.round(frecuencia * silencioInicial);
  const despues = Math.round(frecuencia * silencioFinal);
  const n = antes + muestras.length + despues;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const escribir = (pos, s) => { for (let i = 0; i < s.length; i++) v.setUint8(pos + i, s.charCodeAt(i)); };
  escribir(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); escribir(8, 'WAVE'); escribir(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, frecuencia, true); v.setUint32(28, frecuencia * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); escribir(36, 'data'); v.setUint32(40, n * 2, true);
  const pcm = new Int16Array(buf, 44, n);
  // Entrada y salida suaves (5 ms) para que no haya chasquidos entre trozos.
  const rampa = Math.min(Math.round(frecuencia * 0.005), muestras.length >> 1);
  for (let i = 0; i < muestras.length; i++) {
    let x = muestras[i] * ganancia;
    if (i < rampa) x *= i / rampa;
    else if (i >= muestras.length - rampa) x *= (muestras.length - 1 - i) / rampa;
    // Limitador suave: los picos por encima de 0,8 se redondean en vez de recortarse en seco.
    if (x > 0.8) x = 0.8 + 0.2 * Math.tanh((x - 0.8) / 0.2);
    else if (x < -0.8) x = -0.8 - 0.2 * Math.tanh((-x - 0.8) / 0.2);
    pcm[antes + i] = x < 0 ? x * 32768 : x * 32767;
  }
  return { blob: new Blob([buf], { type: 'audio/wav' }), duracion: n / frecuencia, bytes: buf.byteLength };
}

// Sonido casi mudo (ruido de un solo paso, inaudible) para mantener despierta la reproducción.
export function wavCasiMudo(segundos = 20, frecuencia = 22050) {
  const n = Math.round(segundos * frecuencia);
  const m = new Float32Array(n);
  let semilla = 12345;
  for (let i = 0; i < n; i++) {
    semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
    m[i] = ((semilla >> 16) & 1 ? 1 : -1) / 32768;
  }
  return aWav(m, frecuencia).blob;
}
