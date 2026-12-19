// Gerador mínimo de .xlsx (zip sem compressão). Só escreve.
// folhas: [{nome, colunas: [{titulo, tipo: 'texto'|'data'|'n0'|'n1'|'n2', largura?}], linhas: [[...]]}]

const enc = new TextEncoder();
const TAB = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) c = TAB[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(ficheiros) {
  const partes = [], central = [];
  let pos = 0, tamCentral = 0;
  for (const [nome, texto] of ficheiros) {
    const n = enc.encode(nome), d = enc.encode(texto), crc = crc32(d);
    const campos = (v, o) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true);
      v.setUint16(o + 6, 0, true); v.setUint16(o + 8, 0x21, true); // 1980-01-01
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, d.length, true); v.setUint32(o + 18, d.length, true);
      v.setUint16(o + 22, n.length, true);
    };
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true); campos(l, 4);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); campos(c, 6); c.setUint32(42, pos, true);
    partes.push(l, n, d); central.push(c, n);
    pos += 30 + n.length + d.length; tamCentral += 46 + n.length;
  }
  const f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, ficheiros.length, true); f.setUint16(10, ficheiros.length, true);
  f.setUint32(12, tamCentral, true); f.setUint32(16, pos, true);
  return new Blob([...partes, ...central, f], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const esc = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const letra = (i) => (i >= 26 ? letra(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
const ESTILO = { texto: 0, cab: 1, data: 2, n0: 3, n1: 4, n2: 5 };
const serie = (d) => Date.parse(d + 'T00:00:00Z') / 86400000 + 25569;

function celula(v, tipo, ref) {
  if (v === null || v === undefined || v === '') return '';
  if (tipo === 'data') return `<c r="${ref}" s="2"><v>${serie(v)}</v></c>`;
  if (typeof v === 'number') return `<c r="${ref}" s="${ESTILO[tipo]}"><v>${v}</v></c>`;
  return `<c r="${ref}" s="${ESTILO[tipo]}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function folhaXml({ colunas, linhas }) {
  const fim = `${letra(colunas.length - 1)}${linhas.length + 1}`;
  const cab = colunas.map((c, i) => celula(c.titulo, 'cab', `${letra(i)}1`)).join('');
  const corpo = linhas.map((l, j) => `<row r="${j + 2}">${l.map((v, i) => celula(v, colunas[i].tipo, `${letra(i)}${j + 2}`)).join('')}</row>`).join('');
  const cols = colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura ?? Math.max(11, c.titulo.length + 3)}" customWidth="1"/>`).join('');
  return `${XML}<worksheet xmlns="${NS}"><dimension ref="A1:${fim}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData><row r="1">${cab}</row>${corpo}</sheetData><autoFilter ref="A1:${fim}"/></worksheet>`;
}

export function criarXlsx(folhas) {
  const ids = folhas.map((_, i) => i + 1);
  const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>${ids.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${CT}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${folhas.map((f, i) => `<sheet name="${esc(f.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ids.map((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('')}<Relationship Id="rId${ids.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="#,##0.0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE4E8EC"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>${[164, 3, 165, 4].map((n) => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...folhas.map((f, i) => [`xl/worksheets/sheet${i + 1}.xml`, folhaXml(f)]),
  ]);
}
