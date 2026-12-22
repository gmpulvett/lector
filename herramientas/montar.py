#!/usr/bin/env python3
"""Monta en el repositorio las piezas que no son nuestras: motor de voz, fonetizador y voces.

De dónde sale cada cosa (todo descargas públicas de GitHub):
  Motor (sherpa-onnx 2.0.4, Apache-2.0), compilado a WebAssembly por sus autores:
    https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-wasm-simd-2.0.4-sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2
  Fonetizador (piper-phonemize 1.6.1 con espeak-ng, GPL-3.0), compilado a WebAssembly:
    https://github.com/csukuangfj/piper-phonemize/releases/download/wasm/piper-phonemize-v1.6.1-wasm-browser.zip
  Voces:
    https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/<nombre>.tar.bz2

Uso:  python3 herramientas/montar.py CARPETA_DE_TRABAJO
  CARPETA_DE_TRABAJO contiene motor/, fonetizador/ y modelos/ ya descomprimidos.
"""
import hashlib, json, os, re, shutil, struct, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRABAJO = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/lector-trabajo'
TAM_PARTE = 20 * 1024 * 1024  # cada voz se sube en trozos de 20 megas

def quitar_paquete(js):
    """Quita del pegamento de Emscripten la carga del paquete .data (los archivos los ponemos nosotros)."""
    i = js.index('if(!Module["expectedDataFileDownloads"])')
    j = js.index('})})();', i) + len('})})();')
    meta = js[js.index('loadPackage({', i) + len('loadPackage('):j - len(')})();')]
    return js[:i] + js[j:], json.loads(re.sub(r'([{,])(\w+):', r'\1"\2":', meta))

# ---------- Motor ----------
origen = os.path.join(TRABAJO, 'motor', 'sherpa-onnx-wasm-simd-2.0.4-sherpa-onnx-supertonic-3-tts-int8-2026-05-11')
destino = os.path.join(RAIZ, 'motor')
os.makedirs(destino, exist_ok=True)
js, _ = quitar_paquete(open(os.path.join(origen, 'sherpa-onnx-wasm-main-tts.js'), encoding='utf-8').read())
open(os.path.join(destino, 'sherpa-onnx-wasm-main-tts.js'), 'w', encoding='utf-8').write(js)
shutil.copy(os.path.join(origen, 'sherpa-onnx-wasm-main-tts.wasm'), destino)
shutil.copy(os.path.join(origen, 'sherpa-onnx-tts.js'), destino)
print('motor:', {f: os.path.getsize(os.path.join(destino, f)) for f in sorted(os.listdir(destino))})

# ---------- Fonetizador (solo lo necesario para español) ----------
origen = os.path.join(TRABAJO, 'fonetizador', 'browser')
destino = os.path.join(RAIZ, 'fonetizador')
os.makedirs(destino, exist_ok=True)
js, meta = quitar_paquete(open(os.path.join(origen, 'piper-phonemize-wasm-main.js'), encoding='utf-8').read())
open(os.path.join(destino, 'piper-phonemize-wasm-main.js'), 'w', encoding='utf-8').write(js)
shutil.copy(os.path.join(origen, 'piper-phonemize-wasm-main.wasm'), destino)
shutil.copy(os.path.join(origen, 'piper-phonemize.js'), destino)
datos = open(os.path.join(origen, 'piper-phonemize-wasm-main.data'), 'rb').read()
quiero = re.compile(r'/(es_dict|en_dict|phondata|phonindex|phontab|intonations)$|/lang/roa/es(-419)?$|/lang/gmw/en(-US)?$')
indice, cuerpo = [], b''
for f in meta['files']:
    if quiero.search(f['filename']):
        trozo = datos[f['start']:f['end']]
        indice.append({'nombre': f['filename'], 'inicio': len(cuerpo), 'fin': len(cuerpo) + len(trozo)})
        cuerpo += trozo
cab = json.dumps(indice, ensure_ascii=False).encode('utf-8')
open(os.path.join(destino, 'espeak-es.bin'), 'wb').write(struct.pack('<I', len(cab)) + cab + cuerpo)
print('fonetizador:', {f: os.path.getsize(os.path.join(destino, f)) for f in sorted(os.listdir(destino))})

# ---------- Voces ----------
MODELOS = [
    # id, familia, carpeta, [(archivo origen, nombre en el motor)], datos
    ('supertonic3', 'supertonic', 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11',
     [(n, n) for n in ['duration_predictor.int8.onnx', 'text_encoder.int8.onnx', 'vector_estimator.int8.onnx',
                       'vocoder.int8.onnx', 'tts.json', 'unicode_indexer.bin', 'voice.bin']],
     {'nombre': 'Supertonic 3', 'frecuencia': 44100, 'licencia': 'OpenRAIL-M (Supertone)'}),
    ('piper-daniela', 'piper', 'vits-piper-es_AR-daniela-high',
     [('es_AR-daniela-high.onnx', 'modelo.onnx'), ('tokens.txt', 'tokens.txt')],
     {'nombre': 'Piper Daniela', 'frecuencia': 22050, 'espeak': 'es-419', 'licencia': 'CC BY-SA 4.0 (datos)'}),
    ('piper-claude', 'piper', 'vits-piper-es_MX-claude-high',
     [('es_MX-claude-high.onnx', 'modelo.onnx'), ('tokens.txt', 'tokens.txt')],
     {'nombre': 'Piper Claude', 'frecuencia': 22050, 'espeak': 'es-419', 'licencia': 'Apache-2.0'}),
    ('piper-ald', 'piper', 'vits-piper-es_MX-ald-medium',
     [('es_MX-ald-medium.onnx', 'modelo.onnx'), ('tokens.txt', 'tokens.txt')],
     {'nombre': 'Piper Ald', 'frecuencia': 22050, 'espeak': 'es-419', 'licencia': 'Unlicense (datos)'}),
    ('piper-davefx', 'piper', 'vits-piper-es_ES-davefx-medium',
     [('es_ES-davefx-medium.onnx', 'modelo.onnx'), ('tokens.txt', 'tokens.txt')],
     {'nombre': 'Piper Davefx', 'frecuencia': 22050, 'espeak': 'es', 'licencia': 'CC0 (datos)'}),
    ('piper-sharvard', 'piper', 'vits-piper-es_ES-sharvard-medium',
     [('es_ES-sharvard-medium.onnx', 'modelo.onnx'), ('tokens.txt', 'tokens.txt')],
     {'nombre': 'Piper Sharvard', 'frecuencia': 22050, 'espeak': 'es', 'licencia': 'CC BY 3.0 (datos)'}),
    ('piper-miro', 'piper', 'vits-piper-es_ES-miro-high',
     [('es_ES-miro-high.onnx', 'modelo.onnx'), ('tokens.txt', 'tokens.txt')],
     {'nombre': 'Piper Miro', 'frecuencia': 22050, 'espeak': 'es', 'licencia': 'CC BY-NC-SA 4.0 (solo uso no comercial)'}),
]
solo = set(a for a in sys.argv[2:])
catalogo = {}
for mid, familia, carpeta, archivos, extra in MODELOS:
    dest = os.path.join(RAIZ, 'voces', mid)
    hacer = not solo or mid in solo
    if hacer:
        shutil.rmtree(dest, ignore_errors=True)
        os.makedirs(dest, exist_ok=True)
    lista, total = [], 0
    for origen_nombre, nombre in archivos:
        b = open(os.path.join(TRABAJO, 'modelos', carpeta, origen_nombre), 'rb').read()
        partes = []
        for k in range(0, max(1, len(b)), TAM_PARTE):
            trozo = b[k:k + TAM_PARTE]
            ruta = f'voces/{mid}/{nombre}.p{k // TAM_PARTE:02d}'
            if hacer:
                open(os.path.join(RAIZ, ruta), 'wb').write(trozo)
            partes.append({'ruta': ruta, 'bytes': len(trozo), 'sha256': hashlib.sha256(trozo).hexdigest()})
        lista.append({'nombre': nombre, 'bytes': len(b), 'partes': partes})
        total += len(b)
    catalogo[mid] = dict(extra, familia=familia, bytes=total, archivos=lista)
    print(mid, round(total / 1e6, 1), 'MB', sum(len(a['partes']) for a in lista), 'partes')
json.dump(catalogo, open(os.path.join(RAIZ, 'voces', 'modelos.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('listo')
