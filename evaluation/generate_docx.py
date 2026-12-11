import json
import sys
from pathlib import Path
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

fixture = json.loads((Path(__file__).parent / "fixtures/demo.json").read_text())
out = Path(sys.argv[1])
word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
content_types = '''<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>'''
relationships = '''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>'''
lines = [(fixture[key], False) for key in ("name", "email", "phone")]
for title, contents in fixture["sections"].items():
    if contents:
        lines.append((title.title(), True))
        lines.extend((line, False) for line in contents.splitlines())
xml = [f'<w:document xmlns:w="{word}"><w:body>']
for line, heading in lines:
    style = '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' if heading else ''
    xml.append(f'<w:p>{style}<w:r><w:t>{escape(line)}</w:t></w:r></w:p>')
xml.append('</w:body></w:document>')
with ZipFile(out / "kai-sen-resume.docx", "w", compression=ZIP_DEFLATED) as package:
    package.writestr("[Content_Types].xml", content_types)
    package.writestr("_rels/.rels", relationships)
    package.writestr("word/document.xml", "".join(xml))
with ZipFile(out / "malformed.docx", "w", compression=ZIP_DEFLATED) as package:
    package.writestr("[Content_Types].xml", content_types)
    package.writestr("word/document.xml", f'<w:document xmlns:w="{word}"><w:p><w:t>unclosed')
