// PDF-Vorlagen für Kundendokumente: Das Original-PDF bleibt unverändert, nur der Text wird in die Formularfelder gesetzt.
// Platzhalter stehen im Inhalt der Formularfelder ({{Feld}} wie in Word, auch mehrere: „{{Krankenhaus Name}}, Tel. {{Krankenhaus Telefon}}“).
// Ohne Platzhalter gilt der Name des Formularfelds. Ein PDF ohne Formularfelder wird unverändert übergeben.
const KdPdf = (() => {
  const MUSTER = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let geladen = null;
  function lib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    return geladen = geladen || new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'vendor/pdf-lib/pdf-lib.min.js';
      s.onload = () => res(window.PDFLib);
      s.onerror = () => { geladen = null; s.remove(); rej(new Error('PDF-Programmteil nicht geladen (einmal mit Netz öffnen).')); };
      document.head.appendChild(s);
    });
  }
  // Textfelder mit Inhalt, Lage, Seite, Schriftgröße und Ausrichtung
  async function lesen(blob) {
    const P = await lib(), { PDFName, PDFDict } = P;
    let doc;
    try { doc = await P.PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false }); }
    catch (err) { throw new Error(/encrypt/i.test(err.message) ? 'PDF ist geschützt.' : 'PDF nicht lesbar.'); }
    const felder = [];
    if (doc.catalog.lookup(PDFName.of('AcroForm'))) {
      const seiten = doc.getPages();
      const annots = seiten.map(s => { const a = s.node.Annots(); return a ? a.asArray().map(r => doc.context.lookup(r)) : []; });
      for (const f of doc.getForm().getFields()) {
        if (!(f instanceof P.PDFTextField)) {
          if (f instanceof P.PDFButton) continue;
          throw new Error('Nur Textfelder werden unterstützt, keine Kästchen oder Auswahllisten.');
        }
        const inhalt = (f.getText() || '').trim();
        const da = (f.acroField.getDefaultAppearance() || '').match(/([\d.]+)\s+Tf/);
        for (const w of f.acroField.getWidgets()) {
          const seite = annots.findIndex(a => a.includes(w.dict));
          if (seite < 0) throw new Error(`Formularfeld „${f.getName()}“ liegt auf keiner Seite.`);
          felder.push({ inhalt: inhalt.includes('{{') ? inhalt : `{{${f.getName()}}}`, r: w.getRectangle(), seite, gr: da && +da[1] ? +da[1] : 0, ausr: f.getAlignment(), mehr: f.isMultiline() });
        }
      }
      for (const s of seiten) {   // Formular entfernen, das Ergebnis ist ein gewöhnliches PDF
        const a = s.node.Annots(); if (!a) continue;
        for (let i = a.size() - 1; i >= 0; i--) { const d = a.lookup(i); if (d instanceof PDFDict && d.get(PDFName.of('Subtype')) === PDFName.of('Widget')) a.remove(i); }
      }
      doc.catalog.delete(PDFName.of('AcroForm'));
    }
    return { P, doc, felder };
  }
  // Teile zwischen Kommas entfallen, wenn alle ihre Platzhalter leer sind („Tel.“ ohne Nummer)
  function text(inhalt, wert) {
    return inhalt.split(', ').map(t => {
      const namen = [...t.matchAll(MUSTER)].map(m => m[1]);
      if (namen.length && !namen.some(n => wert(n))) return '';
      return t.replace(MUSTER, (_, n) => wert(n));
    }).filter(Boolean).join(', ').replace(/\s+/g, ' ').trim();
  }
  function umbrechen(t, breite, max) {
    const z = []; let a = '';
    for (const w of t.split(' ')) { const n = a ? a + ' ' + w : w; if (a && breite(n) > max) { z.push(a); a = w; } else a = n; }
    return a ? [...z, a] : z;
  }
  // Liefert {blob, eng:[Texte, die auch verkleinert nicht passen]}
  // logo: {png, w, h, platz:[x, y, breite, höhe] in Punkt von unten links, rechts}
  async function fuellen(blob, wert, logo) {
    const { P, doc, felder } = await lesen(blob);
    if (!felder.length && !logo) return { blob, eng: [] };
    const font = await doc.embedFont(P.StandardFonts.Helvetica), eng = [], messen = document.createElement('canvas').getContext('2d');
    for (const f of felder) {
      const t = text(f.inhalt, wert);
      if (!t) continue;
      let std = true; try { font.encodeText(t); } catch (_) { std = false; }   // z. B. ł, ş: nicht in der Standardschrift
      const breite = (s, g) => { if (std) return font.widthOfTextAtSize(s, g); messen.font = '100px Arial, Helvetica, sans-serif'; return messen.measureText(s).width * g / 100; };
      const { x, y, width: b, height: h } = f.r;
      const start = f.gr || Math.min(12, h * 0.75), klein = Math.min(start, Math.max(5.5, start * 0.55));
      let g = start, zeilen;
      for (;; g -= 0.25) {   // Schrift verkleinern, bis der Text ins Feld passt
        zeilen = f.mehr ? umbrechen(t, s => breite(s, g), b) : [t];
        if (zeilen.every(s => breite(s, g) <= b) && (zeilen.length === 1 || zeilen.length * g * 1.2 <= h)) break;
        if (g - 0.25 < klein) { eng.push(t); break; }
      }
      const seite = doc.getPage(f.seite);
      let grund = f.mehr ? y + h - g : y + (h - g * 0.72) / 2;   // mehrzeilig oben beginnend, sonst mittig
      for (const z of zeilen) {
        const bz = breite(z, g), zx = x + (f.ausr === 1 ? Math.max(0, (b - bz) / 2) : f.ausr === 2 ? Math.max(0, b - bz) : 0);
        if (std) seite.drawText(z, { x: zx, y: grund, size: g, font, color: P.rgb(0, 0, 0) });
        else {   // Zeichen außerhalb der Standardschrift als scharfes Bild einsetzen statt sie zu verfälschen
          const m = 6, c = document.createElement('canvas'); c.width = Math.ceil(bz * m) + m * 2; c.height = Math.ceil(g * 1.4 * m);
          const k = c.getContext('2d'); k.font = `${g * m}px Arial, Helvetica, sans-serif`; k.textBaseline = 'alphabetic'; k.fillText(z, 0, g * m);
          const png = await doc.embedPng(c.toDataURL('image/png'));
          seite.drawImage(png, { x: zx, y: grund - (c.height / m - g), width: c.width / m, height: c.height / m });
        }
        grund -= g * 1.2;
      }
    }
    if (logo) {
      const [x, y, b, h] = logo.platz, [lb, lh] = Logo.passend(logo, b, h);
      doc.getPage(0).drawImage(await doc.embedPng(logo.png), { x: logo.rechts ? x + b - lb : x, y: y + (h - lh) / 2, width: lb, height: lh });
    }
    return { blob: new Blob([await doc.save()], { type: 'application/pdf' }), eng };
  }
  async function platzhalter(blob) { return (await lesen(blob)).felder.flatMap(f => [...f.inhalt.matchAll(MUSTER)].map(m => m[1])); }
  return { lib, platzhalter, fuellen, _test: { text } };
})();
