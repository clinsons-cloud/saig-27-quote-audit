"""Read and write the local quote template. Stdlib only, no network or macro execution."""
import io
import json
import posixpath
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006/relationships"
HEADER = {
    "项目": ["项目名称", "依据计价方式", "依据税率（%）", "报价计价方式", "报价税率（%）", "手填税额", "手填合计", "手填大写"],
    "价格表": ["物料号", "物料", "材质", "单位", "单价"],
    "点位清单": ["清单号", "点位", "物料号", "宽度mm", "高度mm", "数量"],
    "待核报价": ["清单号", "点位", "物料号", "物料", "材质", "单位", "宽度mm", "高度mm", "数量", "单价", "手填行金额"],
}
KEYS = {
    "价格表": ["sku", "title", "material", "unit", "price"],
    "点位清单": ["code", "spot", "sku", "w", "h", "qty"],
    "待核报价": ["code", "spot", "sku", "title", "material", "unit", "w", "h", "qty", "price", "amount"],
}

def tag(namespace, name):
    return "{%s}%s" % (namespace, name)

def xml(archive, path):
    data = archive.read(path)
    if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        raise ValueError("工作簿包含不支持的 XML 声明")
    return ET.fromstring(data)

def string_cell(cell, shared, where):
    if cell.find(tag(MAIN, "f")) is not None:
        raise ValueError(where + "含公式，请将该单元格粘贴为值后再导入")
    t = cell.get("t", "n")
    val = cell.findtext(tag(MAIN, "v"), "")
    if t == "s":
        return shared[int(val)].strip()
    if t == "inlineStr":
        return "".join(x.text or "" for x in cell.iter(tag(MAIN, "t"))).strip()
    if t in ("n", "str"):
        return val.strip()
    raise ValueError(where + "须填写文字或数字")

def sheet_rows(tree, shared, name):
    by_row = {}
    headers = HEADER[name]
    for cell in tree.iter(tag(MAIN, "c")):
        addr = cell.get("r", "")
        match = re.fullmatch(r"([A-Z]+)([1-9]\d{0,6})", addr)
        if not match:
            raise ValueError(name + "包含无效单元格地址")
        col, row = match.groups()
        if len(col) != 1 or ord(col) - 65 >= len(headers):
            continue
        value = string_cell(cell, shared, name + " " + addr)
        if value:
            offset = int(row)
            if offset > 301:
                raise ValueError(name + "最多 300 条明细，请将数据连续放在表头下方")
            by_row.setdefault(offset, [""] * len(headers))[ord(col) - 65] = value
    if by_row.pop(1, None) != headers:
        raise ValueError(name + "的表头不匹配，请使用下发的模板")
    return [by_row[k] for k in sorted(by_row)]

def read_xlsx(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 160 or sum(e.file_size for e in entries) > 12 * 1024**2:
            raise ValueError("工作簿解压后过大")
        workbook = xml(archive, "xl/workbook.xml")
        relationships = xml(archive, "xl/_rels/workbook.xml.rels")
        rels = {rel.get("Id"): rel for rel in relationships.findall(tag(PKG, "Relationship"))}
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            for item in xml(archive, "xl/sharedStrings.xml").findall(tag(MAIN, "si")):
                shared.append("".join(node.text or "" for node in item.iter(tag(MAIN, "t"))))
        sheets = {}
        for sheet in workbook.iter(tag(MAIN, "sheet")):
            name = sheet.get("name")
            if name not in HEADER:
                continue
            relation = rels[sheet.get(tag(REL, "id"))]
            dest = relation.get("Target")
            path = dest[1:] if dest.startswith("/") else posixpath.normpath("xl/" + dest)
            if relation.get("TargetMode") == "External" or not path.startswith("xl/worksheets/"):
                raise ValueError("工作表必须内嵌在文件中")
            sheets[name] = sheet_rows(xml(archive, path), shared, name)
    if any(key not in sheets for key in ("项目", "价格表", "点位清单")):
        raise ValueError("请保留项目、价格表、点位清单三个工作表")
    if len(sheets["项目"]) != 1:
        raise ValueError("项目表须填写一行项目资料")
    name, mode, rate, quote_mode, quote_rate, tax, total, upper = sheets["项目"][0]
    def records(key):
        return [dict(zip(KEYS[key], row)) for row in sheets.get(key, [])]
    basis = dict(rate=rate, mode=mode, points=records("点位清单"), prices=records("价格表"))
    rows = records("待核报价")
    for row in rows:
        row["amount"] = row["amount"] or None
    quote = dict(mode=quote_mode or mode, rate=quote_rate or rate, tax=tax or None,
                 total=total or None, upper=upper or None, rows=rows)
    return dict(version="FN27/1", name=name, basis=basis, quote=quote)

def workbook_bytes(doc):
    basis = doc["basis"]
    quote = doc["quote"]
    sheet_data = {
        "项目": [[doc["name"], basis["mode"], basis["rate"], quote["mode"], quote["rate"],
                 quote["tax"], quote["total"], quote["upper"]]],
        "价格表": [[r[k] for k in KEYS["价格表"]] for r in basis["prices"]],
        "点位清单": [[r[k] for k in KEYS["点位清单"]] for r in basis["points"]],
        "待核报价": [[r[k] for k in KEYS["待核报价"]] for r in quote["rows"]],
    }
    ctype = "http://schemas.openxmlformats.org/package/2006/content-types"
    book = ET.Element("workbook", xmlns=MAIN, attrib={"xmlns:r": REL})
    book_sheets = ET.SubElement(book, "sheets")
    docrels = ET.Element("Relationships", xmlns=PKG)
    bookrels = ET.Element("Relationships", xmlns=PKG)
    types = ET.Element("Types", xmlns=ctype)
    ET.SubElement(types, "Default", Extension="rels", ContentType="application/vnd.openxmlformats-package.relationships+xml")
    ET.SubElement(types, "Default", Extension="xml", ContentType="application/xml")
    mime = "application/vnd.openxmlformats-officedocument.spreadsheetml."
    ET.SubElement(types, "Override", PartName="/xl/workbook.xml", ContentType=mime+"sheet.main+xml")
    ET.SubElement(docrels, "Relationship", Id="rId1", Target="xl/workbook.xml", Type=REL+"/officeDocument")
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for i, (name, rows) in enumerate(sheet_data.items(), 1):
            rid = "rId%d" % i
            part = "worksheets/sheet%d.xml" % i
            ET.SubElement(book_sheets, "sheet", name=name, sheetId=str(i), attrib={"r:id": rid})
            ET.SubElement(bookrels, "Relationship", Id=rid, Type=REL+"/worksheet", Target=part)
            ET.SubElement(types, "Override", PartName="/xl/"+part, ContentType=mime+"worksheet+xml")
            sheet = ET.Element("worksheet", xmlns=MAIN)
            view = ET.SubElement(ET.SubElement(sheet, "sheetViews"), "sheetView", workbookViewId="0")
            ET.SubElement(view, "pane", ySplit="1", topLeftCell="A2", activePane="bottomLeft", state="frozen")
            cols = ET.SubElement(sheet, "cols")
            for column, heading in enumerate(HEADER[name], 1):
                width = "24" if heading in ("物料", "材质", "点位") else "16"
                if heading in ("项目名称", "手填大写"):
                    width = "42"
                ET.SubElement(cols, "col", min=str(column), max=str(column), width=width, customWidth="1")
            body = ET.SubElement(sheet, "sheetData")
            for rn, row in enumerate([HEADER[name], *rows], 1):
                line = ET.SubElement(body, "row", r=str(rn))
                for cn, item in enumerate(row):
                    if item is not None and item != "":
                        cell = ET.SubElement(line, "c", r=chr(65+cn)+str(rn), t="inlineStr")
                        ET.SubElement(ET.SubElement(cell,"is"),"t").text = str(item)
            z.writestr("xl/"+part, ET.tostring(sheet, encoding="utf-8"))
        for path, tree in (("[Content_Types].xml",types),("_rels/.rels",docrels),
                           ("xl/workbook.xml",book),("xl/_rels/workbook.xml.rels",bookrels)):
            z.writestr(path, ET.tostring(tree, encoding="utf-8"))
    return output.getvalue()

if __name__ == "__main__":
    data = sys.stdin.buffer.read(4 * 1024**2 + 1)
    try:
        if sys.argv[1] == "read":
            result = read_xlsx(data)
            sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode())
        else:
            sys.stdout.buffer.write(workbook_bytes(json.loads(data)))
    except ValueError as exc:
        sys.stdout.buffer.write(json.dumps({"error": str(exc)}, ensure_ascii=False).encode())
        sys.exit(2)
    except (KeyError, IndexError, ET.ParseError, OSError, RuntimeError, zipfile.BadZipFile):
        sys.stdout.buffer.write('{"error":"无法读取此工作簿。请使用未加密的 .xlsx 模板。"}'.encode())
        sys.exit(2)

