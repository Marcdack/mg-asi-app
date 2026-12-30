// Erzeugt die Gesprächs-Checkliste einer Begehung als Word-Datei (.docx), ohne fremde Bibliothek.
// Aufbau: Kopfdaten, je Abschnitt eine Tabelle Frage | Angabe | Notiz. Leere Punkte werden mit „k. A.“ ausgewiesen.
const Docx = (() => {
  // ---- minimales ZIP (nur speichern, keine Kompression) ----
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(dateien) {
    const enc = new TextEncoder(), teile = [], zentral = []; let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const [name, text] of dateien) {
      const n = enc.encode(name), d = enc.encode(text), c = crc32(d);
      const kopf = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0)];
      teile.push(new Uint8Array(kopf), n, d);
      zentral.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
      off += kopf.length + n.length + d.length;
    }
    const zLen = zentral.reduce((s, x) => s + x.length, 0);
    const ende = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(dateien.length), ...u16(dateien.length), ...u32(zLen), ...u32(off), ...u16(0)]);
    return new Blob([...teile, ...zentral, ende], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  // ---- WordprocessingML ----
  const x = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const run = (t, fett, gr) => `<w:r><w:rPr>${fett ? '<w:b/>' : ''}${gr ? `<w:sz w:val="${gr}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  const absatz = (t, fett, gr, abstand = 80) => `<w:p><w:pPr><w:spacing w:after="${abstand}"/></w:pPr>${run(t, fett, gr)}</w:p>`;
  const zelle = (t, breite, fett, grau) => `<w:tc><w:tcPr><w:tcW w:w="${breite}" w:type="dxa"/>${grau ? '<w:shd w:val="clear" w:color="auto" w:fill="E6EEEF"/>' : ''}</w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${run(t, fett, 18)}</w:p></w:tc>`;
  const B = [4300, 2300, 3040];
  const tabelle = (zeilen, kopf = ['Frage', 'Angabe', 'Notiz']) => `<w:tbl><w:tblPr><w:tblW w:w="9640" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:color="999999"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>
    <w:tblGrid>${B.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>
    <w:tr><w:trPr><w:tblHeader/></w:trPr>${kopf.map((t, i) => zelle(t, B[i], true, true)).join('')}</w:tr>
    ${zeilen.map(z => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${zelle(z[0], B[0])}${zelle(z[1], B[1])}${zelle(z[2], B[2])}</w:tr>`).join('')}</w:tbl>`;

  const datumDE = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '';
  const uhr = d => d ? new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
  const antwort = p => !p.antwort ? 'k. A.' : p.typ === 'datum' ? datumDE(p.antwort) : String(p.antwort);

  // daten = Begehungsdatei (format mg-asi-begehung/1)
  async function checkliste(daten) {
    const k = daten.kunde || {};
    const kopf = [
      ['Kunde', `${k.name || ''}${k.nr ? ' (' + k.nr + ')' : ''}${k.typ === 'ind' ? ' (Individual-Kunde)' : ''}`],
      ['Datum', datumDE(daten.datum)], ['Zeit', `${uhr(daten.beginn)} bis ${uhr(daten.ende) || 'offen'}`],
      ['Anlass', daten.anlass || ''], ['Teilnehmer', daten.teilnehmer || ''], ['Begehung durch', 'Marco Guddack, Fachkraft für Arbeitssicherheit']
    ];
    const body = [
      absatz('Gesprächs-Checkliste zur Begehung', true, 32, 160),
      ...kopf.map(([a, b]) => `<w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${run(a + ': ', true, 20)}${run(b, false, 20)}</w:p>`),
      ...(daten.checkliste || []).map(s => absatz(s.abschnitt, true, 24, 80).replace('<w:spacing w:after="80"/>', '<w:keepNext/><w:spacing w:before="240" w:after="80"/>') +
        tabelle(s.punkte.map(p => [p.frage, antwort(p), p.notiz || '']))),
      ...((daten.feststellungen || []).length ? [absatz('Feststellungen vor Ort', true, 24, 80).replace('<w:spacing w:after="80"/>', '<w:keepNext/><w:spacing w:before="240" w:after="80"/>') +
        tabelle(daten.feststellungen.map(f => [`${f.nr}. ${f.bereich}: ${f.notiz || 'ohne Notiz'}${f.massnahme ? ` Maßnahme: ${f.massnahme}` : ''}`, [f.wer, f.sofort ? 'sofort' : f.frist ? 'bis ' + datumDE(f.frist) : ''].filter(Boolean).join(', ') || 'k. A.', (f.fotos || []).join(', ')]), ['Feststellung', 'Zuständig, Frist', 'Fotos'])] : []),
      ...(daten.notizen ? [absatz('Allgemeine Notizen', true, 24, 80).replace('<w:spacing w:after="80"/>', '<w:keepNext/><w:spacing w:before="240" w:after="80"/>'), ...daten.notizen.split('\n').map(z => absatz(z, false, 20, 40))] : []),
      absatz(' ', false, 16),
      absatz(`Checkliste Version ${daten.checklisteVersion || ''}. Stand ${new Date().toLocaleString('de-DE')}. „k. A.“ = im Gespräch keine Angabe.`, false, 16)
    ].join('');
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`;
    return Kopf.auf(zip([
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
      ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['word/document.xml', doc], ['word/styles.xml', styles]
    ]), Kopf.art(daten.kopf), 'Arbeitssicherheit | Gesprächs-Checkliste');
  }
  return { checkliste };
})();
