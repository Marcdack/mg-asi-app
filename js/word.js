// Word-Dokumente ohne Vorlage (Arial 10 pt, A4 hoch), gemeinsam für Regal-/Leiterprüfung (js/pr.js) und Baustellen (js/bau.js).
// Bausteine liefern WordprocessingML als Text. dokument() sammelt die Bilder; fertig(teile, fusszeile) liefert die Datei als Blob.
const Word = (() => {
  const x = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.c ? `<w:color w:val="${o.c}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  const par = (inhalt, o = {}) => `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${o.brk ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after ?? 60}"/>${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${inhalt}</w:p>`;
  const txt = (t, o = {}) => par(run(t, o), o);
  const titel = (t, o = {}) => par(run(t, { b: 1, sz: o.sz || 24 }), { before: o.before ?? 200, after: 80, keep: 1, brk: o.brk });
  // zeilen: [[zelle,...]], zelle = string | {t, b, fill, xml}
  // stil: linie (Farbe oder 'none'), kopf (Farbe), sz (Schrift in halben Punkt), rand (seitlicher Zellrand), hoehe (Mindesthöhe je Zeile)
  function tabelle(breiten, kopf, zeilen, stil = {}) {
    const zelle = (z, w, kopfZ) => {
      const o = typeof z === 'object' && z ? z : { t: z };
      const fill = o.fill || (kopfZ ? stil.kopf || 'D9E2E3' : '');
      const inhalt = o.xml || String(o.t ?? '').split('\n').map(l => par(run(l, { b: o.b || kopfZ, sz: stil.sz }), { after: 0, keep: o.keep, jc: o.jc })).join('');
      return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.span > 1 ? `<w:gridSpan w:val="${o.span}"/>` : ''}${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}${stil.hoehe ? '<w:vAlign w:val="center"/>' : ''}</w:tcPr>${inhalt || '<w:p/>'}</w:tc>`;
    };
    const b = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => stil.linie === 'none' ? `<w:${s} w:val="nil"/>` : `<w:${s} w:val="single" w:sz="4" w:color="${stil.linie || '8C9A9C'}"/>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${breiten.reduce((a, c) => a + c, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${b}</w:tblBorders><w:tblCellMar><w:top w:w="30" w:type="dxa"/><w:left w:w="${stil.rand || 70}" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="${stil.rand || 70}" w:type="dxa"/></w:tblCellMar></w:tblPr>
      <w:tblGrid>${breiten.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>
      ${kopf ? `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${kopf.map((z, i) => zelle(z, breiten[i], true)).join('')}</w:tr>` : ''}
      ${zeilen.map(r => { let c = 0; return `<w:tr><w:trPr><w:cantSplit/>${stil.hoehe ? `<w:trHeight w:val="${stil.hoehe}" w:hRule="atLeast"/>` : ''}</w:trPr>${r.map(z => { const n = (z && z.span) || 1, w = breiten.slice(c, c + n).reduce((a, v) => a + v, 0); c += n; return zelle(z, w); }).join('')}</w:tr>`; }).join('')}</w:tbl>`;
  }
  // Verzeichnis am Ende eines Dokuments: die letzten Zeilen bleiben bei der folgenden Unterschrift, damit sie nicht allein auf einer Seite steht
  const verzeichnis = (breiten, kopf, zeilen) => tabelle(breiten, zeilen.length < 7 ? kopf.map(t => ({ t, keep: 1 })) : kopf, zeilen.map((r, i) => r.map(t => ({ t, keep: i >= zeilen.length - 6 }))));
  const kv = zeilen => tabelle([3200, 6438], null, zeilen.map(([a, b]) => [{ t: a, b: 1, fill: 'EEF3F3' }, b]));

  function dokument() {
    const bilder = [];
    const bild = (blob, w, h, maxB, maxH, name) => {
      const f = Math.min(maxB / w, maxH / h), cx = Math.round(w * f), cy = Math.round(h * f), nr = bilder.length + 1;
      const rid = `rIdBild${nr}`;
      bilder.push({ rid, datei: `media/bild${nr}.${blob.type === 'image/png' ? 'png' : 'jpg'}`, blob });
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${nr}" name="${x(name)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${nr}" name="${x(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    };
    const masse = async b => { const m = await createImageBitmap(b); const r = { w: m.width, h: m.height }; if (m.close) m.close(); return r; };
    async function fertig(B, fusszeile, o = {}) {   // o.quer: A4 quer, nutzbare Breite 14570. o.sz: Grundschrift in halben Punkt. o.formular: Seite im Stil der Formulare (siehe Formular). o.kopf: [Art, „Bereich | Dokument“] (js/kopf.js)
      const fz = '<w:rPr><w:color w:val="566A6C"/><w:sz w:val="16"/></w:rPr>', feld = c => `<w:r>${fz}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${fz}<w:instrText xml:space="preserve"> ${c} </w:instrText></w:r><w:r>${fz}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${fz}<w:t>1</w:t></w:r><w:r>${fz}<w:fldChar w:fldCharType="end"/></w:r>`;
      const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
      const fuss = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run(`${fusszeile} · Seite `, { sz: 16, c: '566A6C' })}${feld('PAGE')}${o.formular ? run(' von ', { sz: 16, c: '566A6C' }) + feld('NUMPAGES') : ''}</w:p></w:ftr>`;
      const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${B.join('')}<w:sectPr><w:footerReference w:type="default" r:id="rIdFuss"/>${o.quer ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>'}${o.formular ? '<w:pgMar w:top="1247" w:right="1020" w:bottom="964" w:left="1247" w:header="397" w:footer="397" w:gutter="0"/>' : '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>'}</w:sectPr></w:body></w:document>`;
      const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="${o.sz || 20}"/><w:szCs w:val="${o.sz || 20}"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="${o.formular ? 240 : 252}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`;
      const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdFuss" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${bilder.map(b => `<Relationship Id="${b.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${b.datei}"/>`).join('')}</Relationships>`;
      const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`;
      const root = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
      const ein = [{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: root }, { name: 'word/_rels/document.xml.rels', data: rels },
        { name: 'word/document.xml', data: doc }, { name: 'word/styles.xml', data: styles }, { name: 'word/footer1.xml', data: fuss }];
      for (const b of bilder) ein.push({ name: 'word/' + b.datei, data: new Uint8Array(await b.blob.arrayBuffer()) });
      if (o.kopf) await Kopf.einsetzen(ein, ...o.kopf);
      return Zip.schreiben(ein);
    }
    return { bild, masse, fertig, bilder };
  }
  // Bausteine im gemeinsamen Stil der Formulare (Marco 24. und 30.12.2026: Bestellungen, PSA-Plan, Prüfprotokoll PSAgA): Arial 11 pt,
  // graue Linien, mehrspaltige Tabellen 9 pt. Nutzbare Breite 9638 (17 cm). Dazu fertig(B, fuss, { formular: 1, sz: 22 }).
  const F = { linie: 'A6A6A6', kopf: 'D9D9D9', hell: 'F2F2F2', gruen: 'E2EFDA', rot: 'FF9B9B', gelb: 'FFE699' };
  const cm = l => l.map(b => Math.round(b * 567));
  const Formular = {
    F,
    kopf: (t, grund) => par(run(t, { b: 1, sz: 32 }), { after: 40 }) + txt('Grundlage: ' + grund, { sz: 18, c: '595959', after: 120 }),
    titel: t => par(run(t, { b: 1, sz: 24 }), { before: 180, after: 60, keep: 1 }),
    daten: z => tabelle(cm([6.6, 10.4]), null, z.map(([a, b]) => [{ t: a, b: 1, fill: F.hell }, b]), { linie: F.linie, hoehe: 390 }),
    // zeilen: Liste von Zellen oder ein Text = graue Zwischenzeile über alle Spalten
    raster: (breiten, kopf, zeilen, hoehe = 340) => tabelle(cm(breiten), kopf, zeilen.map(r => typeof r === 'string' ? [{ t: r, b: 1, fill: F.hell, span: breiten.length, keep: 1 }] : r), { linie: F.linie, kopf: F.kopf, sz: 18, rand: 60, hoehe }),
    klein: t => txt(t, { sz: 18, before: 60, after: 60 }),
    punkte: l => l.map(t => txt('• ' + t, { after: 40 })).join('')
  };
  return { x, run, par, txt, titel, tabelle, verzeichnis, kv, dokument, Formular };
})();
