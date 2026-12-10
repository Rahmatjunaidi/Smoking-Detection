from __future__ import annotations

import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup, NavigableString, Tag


ROOT = Path(__file__).resolve().parent
HTML_PATH = ROOT / "Deployment-Guide.html"
DOCX_PATH = ROOT / "Deployment-Guide.docx"
LOGO_PATH = ROOT / "cover-logo.png"

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture"
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"
NS = {"w": W, "r": R}

for prefix, uri in (("w", W), ("r", R), ("wp", WP), ("a", A), ("pic", PIC)):
    ET.register_namespace(prefix, uri)


def el(parent, ns, name, attrs=None):
    node = ET.SubElement(parent, f"{{{ns}}}{name}")
    for key, value in (attrs or {}).items():
        node.set(f"{{{W}}}{key}", str(value))
    return node


def set_run_font(run, size=24, bold=False, color="000000", mono=False):
    props = ET.SubElement(run, f"{{{W}}}rPr")
    ET.SubElement(props, f"{{{W}}}rFonts", {f"{{{W}}}ascii": "Consolas" if mono else "Arial", f"{{{W}}}hAnsi": "Consolas" if mono else "Arial", f"{{{W}}}cs": "Consolas" if mono else "Arial"})
    ET.SubElement(props, f"{{{W}}}sz", {f"{{{W}}}val": str(size)})
    ET.SubElement(props, f"{{{W}}}szCs", {f"{{{W}}}val": str(size)})
    ET.SubElement(props, f"{{{W}}}color", {f"{{{W}}}val": color})
    if bold:
        ET.SubElement(props, f"{{{W}}}b")
        ET.SubElement(props, f"{{{W}}}bCs")
    return props


def text_run(parent, text, size=24, bold=False, color="000000", mono=False):
    run = ET.SubElement(parent, f"{{{W}}}r")
    set_run_font(run, size, bold, color, mono)
    t = ET.SubElement(run, f"{{{W}}}t", {"{http://www.w3.org/XML/1998/namespace}space": "preserve"})
    t.text = text
    return run


def paragraph(parent, text="", *, align=None, size=24, bold=False, color="000000", before=0, after=120, line=300, page_break_before=False):
    p = ET.SubElement(parent, f"{{{W}}}p")
    pp = ET.SubElement(p, f"{{{W}}}pPr")
    if align:
        ET.SubElement(pp, f"{{{W}}}jc", {f"{{{W}}}val": align})
    ET.SubElement(pp, f"{{{W}}}spacing", {f"{{{W}}}before": str(before), f"{{{W}}}after": str(after), f"{{{W}}}line": str(line), f"{{{W}}}lineRule": "auto"})
    if page_break_before:
        ET.SubElement(pp, f"{{{W}}}pageBreakBefore")
    if text:
        text_run(p, text, size, bold, color)
    return p


def append_inline(p, node, *, size=22, color="000000", mono=False, bold=False):
    if isinstance(node, NavigableString):
        if str(node):
            text_run(p, str(node), size, bold, color, mono)
        return
    if not isinstance(node, Tag):
        return
    if node.name == "br":
        run = ET.SubElement(p, f"{{{W}}}r")
        ET.SubElement(run, f"{{{W}}}br")
        return
    next_bold = bold or node.name in {"b", "strong"}
    next_mono = mono or node.name == "code"
    next_color = color
    if next_mono and color == "000000":
        next_color = "FFFFFF"
    for child in node.children:
        append_inline(p, child, size=size, color=next_color, mono=next_mono, bold=next_bold)


def para_from_tag(parent, tag, *, align=None, size=22, color="000000", before=0, after=120, line=300, bold=False, shade=None):
    p = ET.SubElement(parent, f"{{{W}}}p")
    pp = ET.SubElement(p, f"{{{W}}}pPr")
    if align:
        ET.SubElement(pp, f"{{{W}}}jc", {f"{{{W}}}val": align})
    ET.SubElement(pp, f"{{{W}}}spacing", {f"{{{W}}}before": str(before), f"{{{W}}}after": str(after), f"{{{W}}}line": str(line), f"{{{W}}}lineRule": "auto"})
    if shade:
        ET.SubElement(pp, f"{{{W}}}shd", {f"{{{W}}}fill": shade, f"{{{W}}}val": "clear"})
        ET.SubElement(pp, f"{{{W}}}ind", {f"{{{W}}}left": "140", f"{{{W}}}right": "140"})
    for child in tag.children:
        append_inline(p, child, size=size, color=color, bold=bold)
    return p


def add_image(parent, rel_id, cx=1_626_000, cy=770_000):
    p = ET.SubElement(parent, f"{{{W}}}p")
    pp = ET.SubElement(p, f"{{{W}}}pPr")
    ET.SubElement(pp, f"{{{W}}}jc", {f"{{{W}}}val": "center"})
    ET.SubElement(pp, f"{{{W}}}spacing", {f"{{{W}}}before": "180", f"{{{W}}}after": "240"})
    run = ET.SubElement(p, f"{{{W}}}r")
    drawing = ET.SubElement(run, f"{{{W}}}drawing")
    inline = ET.SubElement(drawing, f"{{{WP}}}inline", {"distT": "0", "distB": "0", "distL": "0", "distR": "0"})
    ET.SubElement(inline, f"{{{WP}}}extent", {"cx": str(cx), "cy": str(cy)})
    ET.SubElement(inline, f"{{{WP}}}docPr", {"id": "1", "name": "Logo Universitas Pembangunan Jaya", "descr": "Logo pada cover dokumen acuan"})
    frame = ET.SubElement(inline, f"{{{WP}}}cNvGraphicFramePr")
    ET.SubElement(frame, f"{{{A}}}graphicFrameLocks", {"noChangeAspect": "1"})
    graphic = ET.SubElement(inline, f"{{{A}}}graphic")
    data = ET.SubElement(graphic, f"{{{A}}}graphicData", {"uri": PIC})
    pic = ET.SubElement(data, f"{{{PIC}}}pic")
    nv = ET.SubElement(pic, f"{{{PIC}}}nvPicPr")
    ET.SubElement(nv, f"{{{PIC}}}cNvPr", {"id": "0", "name": "cover-logo.png"})
    ET.SubElement(nv, f"{{{PIC}}}cNvPicPr")
    fill = ET.SubElement(pic, f"{{{PIC}}}blipFill")
    ET.SubElement(fill, f"{{{A}}}blip", {f"{{{R}}}embed": rel_id})
    stretch = ET.SubElement(fill, f"{{{A}}}stretch")
    ET.SubElement(stretch, f"{{{A}}}fillRect")
    sp = ET.SubElement(pic, f"{{{PIC}}}spPr")
    xfrm = ET.SubElement(sp, f"{{{A}}}xfrm")
    ET.SubElement(xfrm, f"{{{A}}}off", {"x": "0", "y": "0"})
    ET.SubElement(xfrm, f"{{{A}}}ext", {"cx": str(cx), "cy": str(cy)})
    geom = ET.SubElement(sp, f"{{{A}}}prstGeom", {"prst": "rect"})
    ET.SubElement(geom, f"{{{A}}}avLst")


def add_table(parent, html_table):
    table = ET.SubElement(parent, f"{{{W}}}tbl")
    tbl_pr = ET.SubElement(table, f"{{{W}}}tblPr")
    ET.SubElement(tbl_pr, f"{{{W}}}tblW", {f"{{{W}}}w": "0", f"{{{W}}}type": "auto"})
    borders = ET.SubElement(tbl_pr, f"{{{W}}}tblBorders")
    no_border = "cover-authors" in html_table.get("class", [])
    for side in ("top", "left", "bottom", "right", "insideH", "insideV"):
        ET.SubElement(borders, f"{{{W}}}{side}", {f"{{{W}}}val": "nil" if no_border else "single", f"{{{W}}}sz": "4", f"{{{W}}}space": "0", f"{{{W}}}color": "000000"})
    for row_index, html_row in enumerate(html_table.find_all("tr", recursive=True)):
        tr = ET.SubElement(table, f"{{{W}}}tr")
        for cell_index, html_cell in enumerate(html_row.find_all(["th", "td"], recursive=False)):
            tc = ET.SubElement(tr, f"{{{W}}}tc")
            tcpr = ET.SubElement(tc, f"{{{W}}}tcPr")
            ET.SubElement(tcpr, f"{{{W}}}tcW", {f"{{{W}}}w": "0", f"{{{W}}}type": "auto"})
            if row_index == 0 and html_cell.name == "th":
                ET.SubElement(tcpr, f"{{{W}}}shd", {f"{{{W}}}fill": "E7E6E6", f"{{{W}}}val": "clear"})
            p = ET.SubElement(tc, f"{{{W}}}p")
            pp = ET.SubElement(p, f"{{{W}}}pPr")
            ET.SubElement(pp, f"{{{W}}}spacing", {f"{{{W}}}after": "50", f"{{{W}}}line": "240", f"{{{W}}}lineRule": "auto"})
            for child in html_cell.children:
                append_inline(p, child, size=20, bold=html_cell.name == "th")


def add_list(parent, tag):
    for idx, li in enumerate(tag.find_all("li", recursive=False), 1):
        p = ET.SubElement(parent, f"{{{W}}}p")
        pp = ET.SubElement(p, f"{{{W}}}pPr")
        ET.SubElement(pp, f"{{{W}}}spacing", {f"{{{W}}}after": "70", f"{{{W}}}line": "300", f"{{{W}}}lineRule": "auto"})
        if tag.name == "ul":
            numpr = ET.SubElement(pp, f"{{{W}}}numPr")
            ET.SubElement(numpr, f"{{{W}}}ilvl", {f"{{{W}}}val": "0"})
            ET.SubElement(numpr, f"{{{W}}}numId", {f"{{{W}}}val": "1"})
        else:
            text_run(p, f"{idx}. ", 22, bold=False)
        for child in li.children:
            append_inline(p, child, size=22)


def add_block(parent, node, *, rel_id):
    if isinstance(node, NavigableString) or not isinstance(node, Tag):
        return
    if node.name == "h1":
        p = para_from_tag(parent, node, align="center", size=28, bold=True, after=180, line=340)
        return
    if node.name == "h2":
        para_from_tag(parent, node, size=24, bold=True, before=220, after=90, line=300)
        return
    if node.name == "h3":
        para_from_tag(parent, node, size=22, bold=True, before=160, after=70, line=280)
        return
    if node.name == "p":
        if not node.get_text(strip=True) and node.find("img") is None:
            paragraph(parent, after=80)
            return
        para_from_tag(parent, node, size=22, after=100, line=300)
        return
    if node.name == "img" and "cover-logo" in node.get("class", []):
        add_image(parent, rel_id)
        return
    if node.name == "table":
        add_table(parent, node)
        paragraph(parent, after=50)
        return
    if node.name in {"ul", "ol"}:
        add_list(parent, node)
        return
    if node.name == "pre":
        p = ET.SubElement(parent, f"{{{W}}}p")
        pp = ET.SubElement(p, f"{{{W}}}pPr")
        ET.SubElement(pp, f"{{{W}}}spacing", {f"{{{W}}}before": "60", f"{{{W}}}after": "140", f"{{{W}}}line": "240", f"{{{W}}}lineRule": "auto"})
        ET.SubElement(pp, f"{{{W}}}shd", {f"{{{W}}}fill": "111827", f"{{{W}}}val": "clear"})
        ET.SubElement(pp, f"{{{W}}}ind", {f"{{{W}}}left": "160", f"{{{W}}}right": "160"})
        content = node.get_text().splitlines()
        for index, line in enumerate(content):
            if index:
                br = ET.SubElement(p, f"{{{W}}}r")
                ET.SubElement(br, f"{{{W}}}br")
            text_run(p, line or " ", 18, color="FFFFFF", mono=True)
        return
    if node.name == "div" and "note" in node.get("class", []):
        p = para_from_tag(parent, node, size=21, before=80, after=140, line=280, shade="F2F2F2")
        ppr = p.find("w:pPr", NS)
        borders = ET.SubElement(ppr, f"{{{W}}}pBdr")
        ET.SubElement(borders, f"{{{W}}}left", {f"{{{W}}}val": "single", f"{{{W}}}sz": "12", f"{{{W}}}space": "6", f"{{{W}}}color": "000000"})
        return
    if node.name == "div" and "toc" in node.get("class", []):
        for child in node.children:
            add_block(parent, child, rel_id=rel_id)
        return
    if node.name == "section" and "cover" in node.get("class", []):
        cover_map = {
            "cover-title": (28, True, 420),
            "cover-subtitle": (20, False, 300),
            "cover-authors-label": (22, True, 280),
            "cover-institution": (28, True, 360),
            "cover-year": (28, True, 320),
        }
        for child in node.children:
            if isinstance(child, Tag) and child.name == "div" and "cover-spacer" in child.get("class", []):
                for _ in range(4):
                    paragraph(parent, after=120)
            elif isinstance(child, Tag) and child.name == "img":
                add_image(parent, rel_id)
            elif isinstance(child, Tag) and child.name == "table":
                add_table(parent, child)
                paragraph(parent, after=200)
            elif isinstance(child, Tag) and child.name == "p":
                style = next((cover_map[c] for c in child.get("class", []) if c in cover_map), None)
                size, bold, line = style or (20, False, 300)
                para_from_tag(parent, child, align="center", size=size, bold=bold, after=220, line=line)
        page_p = paragraph(parent, after=0)
        ppr = page_p.find("w:pPr", NS)
        ET.SubElement(ppr, f"{{{W}}}pageBreakBefore")
        return
    if node.name == "div":
        for child in node.children:
            add_block(parent, child, rel_id=rel_id)


def main():
    soup = BeautifulSoup(HTML_PATH.read_text(encoding="utf-8"), "html.parser")
    body = soup.body
    document = ET.Element(f"{{{W}}}document")
    body_xml = ET.SubElement(document, f"{{{W}}}body")
    rel_id = "rId1"
    for child in body.children:
        add_block(body_xml, child, rel_id=rel_id)
    sect = ET.SubElement(body_xml, f"{{{W}}}sectPr")
    ET.SubElement(sect, f"{{{W}}}pgSz", {f"{{{W}}}w": "11906", f"{{{W}}}h": "16838"})
    ET.SubElement(sect, f"{{{W}}}pgMar", {f"{{{W}}}top": "1080", f"{{{W}}}right": "1247", f"{{{W}}}bottom": "1080", f"{{{W}}}left": "1247", f"{{{W}}}header": "0", f"{{{W}}}footer": "0", f"{{{W}}}gutter": "0"})

    styles = ET.fromstring(f'''<w:styles xmlns:w="{W}">
      <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="000000"/></w:rPr></w:rPrDefault>
      <w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
    </w:styles>''')
    content_types = ET.fromstring(f'''<Types xmlns="{CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>''')
    rels_root = ET.fromstring(f'''<Relationships xmlns="{REL}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/cover-logo.png"/><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>''')
    pkg_rels = ET.fromstring(f'''<Relationships xmlns="{REL}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>''')
    with zipfile.ZipFile(DOCX_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", ET.tostring(content_types, encoding="utf-8", xml_declaration=True))
        zf.writestr("_rels/.rels", ET.tostring(pkg_rels, encoding="utf-8", xml_declaration=True))
        zf.writestr("word/document.xml", ET.tostring(document, encoding="utf-8", xml_declaration=True))
        zf.writestr("word/styles.xml", ET.tostring(styles, encoding="utf-8", xml_declaration=True))
        zf.writestr("word/_rels/document.xml.rels", ET.tostring(rels_root, encoding="utf-8", xml_declaration=True))
        zf.write(LOGO_PATH, "word/media/cover-logo.png")
    print(f"Created {DOCX_PATH} ({DOCX_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
