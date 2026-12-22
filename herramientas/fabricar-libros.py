#!/usr/bin/env python3
"""Fabrica los libros de prueba (carpeta pruebas/libros) a partir de pruebas/libros/libro.json.
Hace falta: reportlab, python-docx, odfpy y Pillow. Uso: python3 herramientas/fabricar-libros.py"""
import json, os, zipfile, io, textwrap, html
from xml.sax.saxutils import escape

AQUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(AQUI, 'pruebas', 'libros')
L = json.load(open(os.path.join(D, 'libro.json'), encoding='utf-8'))
TIT, AUT, CAPS = L['titulo'], L['autor'], L['capitulos']

def guardar(nombre, datos, modo='wb'):
    with open(os.path.join(D, nombre), modo) as f: f.write(datos)
    print(f'{nombre}: {os.path.getsize(os.path.join(D, nombre))} bytes')

# ---------- TXT ----------
def txt(ancho=None, sin_blancos=False):
    out = [TIT.upper(), '', AUT, '', '']
    for c in CAPS:
        out += [c['titulo'], '']
        for p in c['parrafos']:
            if ancho: out += textwrap.wrap(p, ancho)
            else: out.append(p)
            if not sin_blancos: out.append('')
        out.append('')
    return '\n'.join(out)
guardar('libro.txt', txt().encode('utf-8'))
guardar('libro-1252.txt', txt().replace('\n', '\r\n').encode('cp1252'))
guardar('libro-lineas-cortadas.txt', txt(ancho=64).encode('utf-8'))
guardar('libro-utf16.txt', b'\xff\xfe' + txt().encode('utf-16-le'))
guardar('libro-sin-capitulos.txt', '\n\n'.join(p for c in CAPS for p in c['parrafos'] * 6).encode('utf-8'))

# ---------- Markdown ----------
md = [f'# {TIT}', '', f'*{AUT}*', '']
for c in CAPS:
    md += [f'## {c["titulo"]}', '']
    for p in c['parrafos']: md += [p.replace('Aurelia', '**Aurelia**', 1), '']
guardar('libro.md', '\n'.join(md).encode('utf-8'))

# ---------- HTML ----------
def cuerpo_html(caps, nivel='h2'):
    out = []
    for i, c in enumerate(caps):
        out.append(f'<{nivel} id="cap{i+1}">{html.escape(c["titulo"])}</{nivel}>')
        for p in c['parrafos']: out.append(f'<p>{html.escape(p)}</p>')
    return '\n'.join(out)
pagina = f'''<!doctype html><html lang="es"><head><meta charset="utf-8"><title>{html.escape(TIT)}</title>
<style>p{{margin:1em}}</style><script>var x = "esto no se lee";</script></head><body>
<nav><a href="#cap1">Ir al capítulo 1</a></nav>
<h1>{html.escape(TIT)}</h1><p class="autor">{html.escape(AUT)}</p>
{cuerpo_html(CAPS)}
<footer>Pie de página que no es del libro</footer></body></html>'''
guardar('libro.html', pagina.encode('utf-8'))

# ---------- EPUB 3 (con nav) y EPUB 2 (con NCX) ----------
def xhtml(titulo, cuerpo):
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="es"><head><title>{escape(titulo)}</title></head>
<body>{cuerpo}</body></html>'''
def epub(version3=True, un_solo_archivo=False):
    b = io.BytesIO()
    z = zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED)
    z.writestr(zipfile.ZipInfo('mimetype'), 'application/epub+zip', zipfile.ZIP_STORED)
    z.writestr('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/contenido.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
    manifiesto, espina, puntos = [], [], []
    z.writestr('OEBPS/texto/portada.xhtml', xhtml(TIT, f'<h1>{escape(TIT)}</h1><p>{escape(AUT)}</p>'))
    manifiesto.append('<item id="portada" href="texto/portada.xhtml" media-type="application/xhtml+xml"/>'); espina.append('<itemref idref="portada"/>')
    if un_solo_archivo:
        cuerpo = ''.join(f'<h2 id="c{i+1}">{escape(c["titulo"])}</h2>' + ''.join(f'<p>{escape(p)}</p>' for p in c['parrafos']) for i, c in enumerate(CAPS))
        z.writestr('OEBPS/texto/todo.xhtml', xhtml(TIT, cuerpo))
        manifiesto.append('<item id="todo" href="texto/todo.xhtml" media-type="application/xhtml+xml"/>'); espina.append('<itemref idref="todo"/>')
        puntos = [(c['titulo'], f'texto/todo.xhtml#c{i+1}') for i, c in enumerate(CAPS)]
    else:
        for i, c in enumerate(CAPS):
            cuerpo = f'<h2>{escape(c["titulo"])}</h2>' + ''.join(f'<p>{escape(p)} <sup><a href="#n1">1</a></sup></p>' if k == 0 else f'<p>{escape(p)}</p>' for k, p in enumerate(c['parrafos']))
            z.writestr(f'OEBPS/texto/cap{i+1}.xhtml', xhtml(c['titulo'], cuerpo))
            manifiesto.append(f'<item id="cap{i+1}" href="texto/cap{i+1}.xhtml" media-type="application/xhtml+xml"/>'); espina.append(f'<itemref idref="cap{i+1}"/>')
            puntos.append((c['titulo'], f'texto/cap{i+1}.xhtml'))
    if version3:
        nav = xhtml('Índice', '<nav epub:type="toc"><h1>Índice</h1><ol>' + ''.join(f'<li><a href="{h}">{escape(t)}</a></li>' for t, h in puntos) + '</ol></nav>')
        z.writestr('OEBPS/nav.xhtml', nav)
        manifiesto.append('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>')
    else:
        ncx = '<?xml version="1.0" encoding="utf-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap>' + ''.join(f'<navPoint id="p{i}" playOrder="{i+1}"><navLabel><text>{escape(t)}</text></navLabel><content src="{h}"/></navPoint>' for i, (t, h) in enumerate(puntos)) + '</navMap></ncx>'
        z.writestr('OEBPS/indice.ncx', ncx)
        manifiesto.append('<item id="ncx" href="indice.ncx" media-type="application/x-dtbncx+xml"/>')
    opf = f'''<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="{'3.0' if version3 else '2.0'}" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">prueba-lector</dc:identifier><dc:title>{escape(TIT)}</dc:title><dc:creator>{escape(AUT)}</dc:creator><dc:language>es</dc:language></metadata>
<manifest>{''.join(manifiesto)}</manifest><spine{'' if version3 else ' toc="ncx"'}>{''.join(espina)}</spine></package>'''
    z.writestr('OEBPS/contenido.opf', opf)
    z.close()
    return b.getvalue()
guardar('libro.epub', epub(True))
guardar('libro-epub2.epub', epub(False))
guardar('libro-un-archivo.epub', epub(True, un_solo_archivo=True))

# ---------- FB2 ----------
fb2 = f'''<?xml version="1.0" encoding="utf-8"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0"><description><title-info><author><first-name>Aurelia</first-name><last-name>Montenegro</last-name></author><book-title>{escape(TIT)}</book-title><lang>es</lang></title-info></description><body>''' + ''.join(f'<section><title><p>{escape(c["titulo"])}</p></title>' + ''.join(f'<p>{escape(p)}</p>' for p in c['parrafos']) + '</section>' for c in CAPS) + '</body></FictionBook>'
guardar('libro.fb2', fb2.encode('utf-8'))

# ---------- RTF ----------
def rtf_txt(s):
    out = []
    for ch in s:
        o = ord(ch)
        if ch in '\\{}': out.append('\\' + ch)
        elif o < 128: out.append(ch)
        elif o < 256: out.append("\\'%02x" % o)
        else: out.append('\\u%d?' % (o if o < 32768 else o - 65536))
    return ''.join(out)
rtf = '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Times New Roman;}}{\\info{\\title ' + rtf_txt(TIT) + '}{\\author ' + rtf_txt(AUT) + '}}\\f0\\fs24 '
rtf += '{\\b\\fs36 ' + rtf_txt(TIT) + '}\\par\\par '
for c in CAPS:
    rtf += '{\\b\\fs30 ' + rtf_txt(c['titulo']) + '}\\par '
    for p in c['parrafos']: rtf += rtf_txt(p) + '\\par '
rtf += '}'
guardar('libro.rtf', rtf.encode('ascii'))

# ---------- DOCX ----------
import docx
d = docx.Document()
d.core_properties.title = TIT; d.core_properties.author = AUT
d.add_heading(TIT, 0); d.add_paragraph(AUT)
for c in CAPS:
    d.add_heading(c['titulo'], 1)
    for p in c['parrafos']: d.add_paragraph(p)
t = d.add_table(rows=2, cols=2); t.cell(0, 0).text = 'Año'; t.cell(0, 1).text = 'Préstamos'; t.cell(1, 0).text = '1923'; t.cell(1, 1).text = '412'
b = io.BytesIO(); d.save(b); guardar('libro.docx', b.getvalue())
# DOCX sin estilos de título: los capítulos solo se reconocen por el texto.
d = docx.Document()
for c in CAPS:
    d.add_paragraph(c['titulo'])
    for p in c['parrafos']: d.add_paragraph(p)
b = io.BytesIO(); d.save(b); guardar('libro-sin-estilos.docx', b.getvalue())

# ---------- ODT ----------
from odf.opendocument import OpenDocumentText
from odf.text import H, P
from odf import dc
o = OpenDocumentText()
o.meta.addElement(dc.Title(text=TIT)); o.meta.addElement(dc.Creator(text=AUT))
o.text.addElement(H(outlinelevel=1, text=TIT))
for c in CAPS:
    o.text.addElement(H(outlinelevel=2, text=c['titulo']))
    for p in c['parrafos']: o.text.addElement(P(text=p))
b = io.BytesIO(); o.save(b); guardar('libro.odt', b.getvalue())

# ---------- PDF con texto ----------
from reportlab.lib.pagesizes import A5
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
pdfmetrics.registerFont(TTFont('Serif', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'))
pdfmetrics.registerFont(TTFont('SerifB', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'))

def partir(palabras, fuente, tam, ancho, guiones):
    """Líneas justas de ancho; con guiones=True corta alguna palabra larga a final de línea."""
    lineas, actual = [], ''
    for w in palabras:
        prueba = (actual + ' ' + w).strip()
        if pdfmetrics.stringWidth(prueba, fuente, tam) <= ancho: actual = prueba; continue
        if guiones and len(w) >= 8 and pdfmetrics.stringWidth(actual + ' ' + w[:4] + '-', fuente, tam) <= ancho:
            corte = 4
            while corte + 3 < len(w) and pdfmetrics.stringWidth(actual + ' ' + w[:corte + 1] + '-', fuente, tam) <= ancho: corte += 1
            lineas.append((actual + ' ' + w[:corte] + '-').strip()); actual = w[corte:]
        else:
            lineas.append(actual); actual = w
    if actual: lineas.append(actual)
    return lineas

def pdf(con_indice=False, guiones=True, cabeceras=True):
    b = io.BytesIO()
    c = canvas.Canvas(b, pagesize=A5)
    c.setTitle(TIT); c.setAuthor(AUT)
    W, H_ = A5; margen = 50; ancho = W - 2 * margen
    estado = {'pag': 0, 'y': 0}
    def nueva():
        if estado['pag']: c.showPage()
        estado['pag'] += 1; estado['y'] = H_ - 70
        if cabeceras and estado['pag'] > 1:
            c.setFont('Serif', 8); c.drawCentredString(W / 2, H_ - 30, TIT if estado['pag'] % 2 else AUT)
            c.drawCentredString(W / 2, 25, str(estado['pag']))
    nueva()
    c.setFont('SerifB', 22); c.drawCentredString(W / 2, H_ / 2 + 20, TIT); c.setFont('Serif', 12); c.drawCentredString(W / 2, H_ / 2 - 10, AUT)
    for i, cap in enumerate(CAPS):
        nueva()
        if con_indice: c.bookmarkPage(f'cap{i}'); c.addOutlineEntry(cap['titulo'], f'cap{i}', 0)
        c.setFont('SerifB', 16); c.drawString(margen, estado['y'], cap['titulo']); estado['y'] -= 34
        for p in cap['parrafos'] * 3:   # tres veces, para que haya saltos de página dentro del capítulo
            lineas = partir(p.split(), 'Serif', 10.5, ancho - 14, guiones)
            for k, l in enumerate(lineas):
                if estado['y'] < 55: nueva()
                c.setFont('Serif', 10.5); c.drawString(margen + (14 if k == 0 else 0), estado['y'], l); estado['y'] -= 15
    c.save()
    return b.getvalue()
guardar('libro.pdf', pdf())
guardar('libro-con-indice.pdf', pdf(con_indice=True))

# ---------- PDF escaneado (páginas como imágenes) ----------
from PIL import Image, ImageDraw, ImageFont, ImageFilter
def escaneado(paginas=3):
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf', 34)
    fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 46)
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=A5); W, H_ = A5
    for n in range(paginas):
        cap = CAPS[n]
        im = Image.new('L', (1240, 1754), 246); d = ImageDraw.Draw(im); y = 150
        d.text((130, y), cap['titulo'], font=fb, fill=20); y += 110
        for p in cap['parrafos']:
            for k, l in enumerate(textwrap.wrap(p, 52)):
                d.text((130 + (40 if k == 0 else 0), y), l, font=f, fill=25); y += 52
            y += 26
        d.text((600, 1650), str(n + 1), font=f, fill=25)
        im = im.rotate(0.4, fillcolor=246).filter(ImageFilter.GaussianBlur(0.6))
        t = io.BytesIO(); im.save(t, 'JPEG', quality=70); t.seek(0)
        from reportlab.lib.utils import ImageReader
        c.drawImage(ImageReader(t), 0, 0, W, H_); c.showPage()
    c.save(); return b.getvalue()
guardar('libro-escaneado.pdf', escaneado())
