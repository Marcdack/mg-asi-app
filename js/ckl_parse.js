// Liest Checklisten-Vorlagen aus myASI (Word, Kästchen = w14:checkbox) in ein einheitliches Fragenschema.
// Läuft im Browser (App) und im Test. Keine fremde Bibliothek.
// Ergebnis je Vorlage: { checkboxen, kopf, zeilen, fragen:[{ nr, text, abschnitt, antwort:[{cb,l}], optionen:[{cb,l}],
//   feld:{tr,tc}|null, bemerk:{tr,tc}|null, massnahme }] }
// cb = Index des Kästchens in Dokumentreihenfolge (gleiche Zählung wie beim Befüllen).
// tr = Index der Tabellenzeile in Dokumentreihenfolge (alle w:tr), tc = Index der Zelle in der Zeile.
const CklParse = (() => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
  // Antwortwörter (Spaltenköpfe oder Beschriftung direkt hinter dem Kästchen): schließen sich gegenseitig aus
  const ANTWORT = /^(ja|nein|n\.? ?z\.?|n\.? ?e\.?|nicht zutreffend|nicht erforderlich|nicht beantwortet|unklar|entfällt|trifft zu|trifft nicht zu|vorhanden|nicht vorhanden|i\.? ?o\.?|n\.? ?i\.? ?o\.?|teilweise|erledigt|offen)$/i;
  const ZUSATZ = /maßnahme|bemerkung|mängel|antwort|hinweis|erläuterung|kommentar/i;
  const KOPF = /^(kunde|kunden-nr\.?|fachkraft für arbeitssicherheit\/firma|beratung mit|betriebsteil|datum)\s*:?$/i;

  const kind = (el, name) => [...el.childNodes].filter(n => n.nodeType === 1 && n.namespaceURI === W && n.localName === name);
  const istCb = n => n.nodeType === 1 && n.localName === 'sdt' && n.namespaceURI === W &&
    [...n.childNodes].some(c => c.localName === 'sdtPr' && c.getElementsByTagNameNS(W14, 'checkbox').length);
  // Zeilen/Zellen auch dann finden, wenn sie in Inhaltssteuerelementen stecken (tbl > sdt > tr, tr > sdt > tc)
  function unter(el, name) {
    const out = [];
    for (const c of el.childNodes) {
      if (c.nodeType !== 1 || c.namespaceURI !== W) continue;
      if (c.localName === name) out.push({ el: c, cbSdt: null });
      else if (c.localName === 'sdt') {
        const inhalt = kind(c, 'sdtContent')[0];
        if (!inhalt) continue;
        const sub = unter(inhalt, name);
        if (istCb(c)) sub.forEach(x => { x.cbSdt = c; });
        out.push(...sub);
      }
    }
    return out;
  }
  const clean = s => s.replace(/[☐☒■□]/g, ' ').replace(/\s+/g, ' ').trim();

  function parse(doc) {
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    const alleCb = [...doc.getElementsByTagNameNS(W, 'sdt')].filter(s => s.getElementsByTagNameNS(W14, 'checkbox').length);
    const cbIdx = new Map(alleCb.map((s, i) => [s, i]));
    const trIdx = new Map([...doc.getElementsByTagNameNS(W, 'tr')].map((t, i) => [t, i]));

    // Absatz → Tokens (Text / Kästchen). Verschachtelte Tabellen werden ausgelassen (eigene Zeilen).
    function absaetze(root) {
      const out = []; let cur = null;
      const neu = () => { cur = []; out.push(cur); };
      (function walk(n) {
        for (const c of n.childNodes) {
          if (c.nodeType !== 1) continue;
          if (c.localName === 'tbl' || c.localName === 'Fallback') continue;
          if (istCb(c)) { if (!cur) neu(); cur.push({ cb: cbIdx.get(c) }); continue; }
          if (c.localName === 'p') { neu(); walk(c); cur = null; continue; }
          if (c.localName === 't') { if (!cur) neu(); cur.push({ s: c.textContent }); continue; }
          if (c.localName === 'tab' || c.localName === 'br' || c.localName === 'cr') { if (!cur) neu(); cur.push({ s: ' ' }); continue; }
          if (c.localName === 'rPr' || c.localName === 'pPr' || c.localName === 'sdtPr' || c.localName === 'tcPr' || c.localName === 'instrText') continue;
          walk(c);
        }
      })(root);
      // benachbarte Texte zusammenfassen
      return out.map(p => p.reduce((a, t) => { if (t.s !== undefined && a.length && a[a.length - 1].s !== undefined) a[a.length - 1].s += t.s; else a.push({ ...t }); return a; }, []))
        .filter(p => p.length);
    }
    const ptext = p => clean(p.filter(t => t.s !== undefined).map(t => t.s).join(''));

    const zeilen = [];      // {tr, zellen:[{tc,col,ps}]} oder Absatz außerhalb von Tabellen {tr:null}
    (function sammeln(n) {
      for (const c of n.childNodes) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 'tbl') {
          let tabKopf = false;
          for (const { el: tr } of unter(c, 'tr')) {
            let col = 0;
            const zellen = unter(tr, 'tc').map(({ el: tc, cbSdt }, i) => {
              const span = +((tc.getElementsByTagNameNS(W, 'gridSpan')[0] || { getAttributeNS: () => 1 }).getAttributeNS(W, 'val') || 1);
              const z = { tc: i, col, span, ps: cbSdt ? [[{ cb: cbIdx.get(cbSdt) }]] : absaetze(tc), leer: false };
              z.leer = !z.ps.some(p => p.some(t => t.cb !== undefined || clean(t.s || '')));
              z.vmerge = !!tc.getElementsByTagNameNS(W, 'vMerge').length && !(tc.getElementsByTagNameNS(W, 'vMerge')[0].getAttributeNS(W, 'val'));
              col += span; return z;
            });
            const texte = zellen.map(z => z.ps.map(ptext).join(' ').trim());
            if (texte.some(t => KOPF.test(t))) tabKopf = true;
            zeilen.push({ tr: trIdx.get(tr), zellen, kopf: tabKopf });
            for (const { el: tc } of unter(tr, 'tc')) for (const inner of tc.getElementsByTagNameNS(W, 'tbl')) if (inner.parentNode === tc) sammeln({ childNodes: [inner] });
          }
        } else if (c.localName === 'p' || c.localName === 'sdt') {
          const ps = absaetze({ childNodes: [c] });
          const kopfAbs = !ps.some(p => p.some(t => t.cb !== undefined)) && /(kunde|kunden-nr\.|beratung mit|betriebsteil)\s*:/i.test(ps.map(ptext).join(' '));
          if (ps.length) zeilen.push({ tr: null, zellen: [{ tc: 0, col: 0, span: 1, ps, leer: false }], kopf: kopfAbs });
        }
      }
    })(body);

    const fragen = [];
    let kopfZeile = null;   // {col: label}
    let abschnitt = '', vorText = '', kopf = false;
    for (const z of zeilen) {
      const hatCb = z.zellen.some(c => c.ps.some(p => p.some(t => t.cb !== undefined)));
      const texte = z.zellen.map(c => c.ps.map(ptext).filter(Boolean).join(' / '));
      if (z.kopf) { kopf = true; continue; }
      if (!hatCb) {
        const nichtLeer = texte.filter(Boolean);
        if (!nichtLeer.length) continue;
        // Spaltenkopf mit Antwortwörtern (Ja / Nein / …)
        const antw = z.zellen.filter((c, i) => ANTWORT.test(texte[i]));
        if (antw.length) {
          kopfZeile = {};
          z.zellen.forEach((c, i) => { if (texte[i]) kopfZeile[c.col] = texte[i]; });
          const titel = texte.find(t => t && !ANTWORT.test(t) && !ZUSATZ.test(t) && !/^(nr\.?|lfd\. ?nr\.?|frage|beschreibung)$/i.test(t));
          if (titel) abschnitt = titel;
          continue;
        }
        const gesamt = nichtLeer.join(' ');
        // Eingabefeld: Bezeichnung mit Doppelpunkt, daneben oder darin Platz für die Angabe
        if (z.tr !== null && /:/.test(gesamt) && gesamt.length < 260) {
          const li = texte.findIndex(Boolean);
          const leerNach = z.zellen.findIndex((c, i) => i > li && c.leer && !c.vmerge);
          fragen.push({ nr: '', text: gesamt, abschnitt, antwort: [], optionen: [], feld: { tr: z.tr, tc: leerNach >= 0 ? leerNach : z.zellen[li].tc, anhaengen: leerNach < 0 }, bemerk: null, massnahme: '' });
          vorText = gesamt; continue;
        }
        if (gesamt.length <= 160) {
          const nr = /^\d+(\.\d+)*\.?$|^[IVX]+\.$/.test(texte[0] || '') ? texte[0] : '';
          abschnitt = nr && nichtLeer.length > 1 ? `${nr} ${nichtLeer.slice(1).join(' ')}` : gesamt;
          vorText = gesamt;
        }
        continue;
      }
      // Zeile mit Kästchen = eine Frage
      const q = { nr: '', text: '', abschnitt, antwort: [], optionen: [], feld: null, bemerk: null, massnahme: '' };
      const textTeile = [], unbeschriftet = [];
      let ersteCbCol = Infinity, letzteCbCol = -1;
      z.zellen.forEach(c => { if (c.ps.some(p => p.some(t => t.cb !== undefined))) { ersteCbCol = Math.min(ersteCbCol, c.col); letzteCbCol = Math.max(letzteCbCol, c.col); } });
      z.zellen.forEach((c, ci) => {
        const kopfL = kopfZeile ? (kopfZeile[c.col] || '') : '';
        if (!c.ps.some(p => p.some(t => t.cb !== undefined))) {
          const t = texte[ci];
          if (c.col > letzteCbCol && kopfL && ZUSATZ.test(kopfL)) {      // Maßnahme- / Bemerkungsspalte
            if (t) q.massnahme = t; else if (!q.bemerk) q.bemerk = { tr: z.tr, tc: c.tc };
            return;
          }
          if (c.col > letzteCbCol && !t && !q.bemerk && z.tr !== null && kopfZeile && Object.values(kopfZeile).some(v => ZUSATZ.test(v))) { q.bemerk = { tr: z.tr, tc: c.tc }; return; }
          if (t) textTeile.push(t);
          return;
        }
        for (const p of c.ps) {
          const vor = [];
          for (let i = 0; i < p.length; i++) {
            const t = p[i];
            if (t.cb === undefined) { continue; }
            // Beschriftung = Text direkt hinter dem Kästchen bis zum nächsten Kästchen
            let l = '';
            for (let j = i + 1; j < p.length && p[j].cb === undefined; j++) l += p[j].s;
            l = clean(l);
            const eintrag = { cb: t.cb, l };
            if (!l) { eintrag.l = kopfL && !ZUSATZ.test(kopfL) ? kopfL : ''; if (!eintrag.l) unbeschriftet.push(eintrag); }
            (ANTWORT.test(eintrag.l) ? q.antwort : q.optionen).push(eintrag);
          }
          // Text vor dem ersten Kästchen des Absatzes gehört zur Frage
          const iErst = p.findIndex(t => t.cb !== undefined);
          const pre = clean(p.slice(0, iErst < 0 ? p.length : iErst).filter(t => t.s !== undefined).map(t => t.s).join(''));
          if (iErst < 0) { if (pre) textTeile.push(pre); }
          else if (pre) vor.push(pre);
          if (vor.length) textTeile.push(...vor);
        }
      });
      // Unbeschriftete Kästchen: Antwortspalten des letzten Spaltenkopfs der Reihe nach
      if (unbeschriftet.length) {
        const vergeben = new Set(q.antwort.map(a => a.l).filter(Boolean));
        const ks = kopfZeile ? Object.entries(kopfZeile).filter(([, v]) => ANTWORT.test(v) && !vergeben.has(v)).sort((a, b) => a[0] - b[0]).map(x => x[1]) : [];
        const std = ks.length >= unbeschriftet.length ? ks : (unbeschriftet.length === 2 ? ['Ja', 'Nein'] : unbeschriftet.length === 3 ? ['Ja', 'Nein', 'n. z.'] : []);
        unbeschriftet.forEach((x, i) => { x.l = std[i] || ''; });
        q.optionen = q.optionen.filter(o => !(unbeschriftet.includes(o) && ANTWORT.test(o.l)));
        unbeschriftet.forEach(x => { if (ANTWORT.test(x.l) && !q.antwort.includes(x)) q.antwort.push(x); });
        q.antwort.sort((a, b) => a.cb - b.cb);
      }
      if (textTeile.length && /^\(?\d+(\.\d+)*\.?\)?$|^[IVX]+\.$/.test(textTeile[0])) q.nr = textTeile.shift().replace(/\.$/, '');
      // „2 | Gefährdungsbeurteilung / Sind die Verkehrswege …?“: erster kurzer Absatz ohne Fragezeichen = Abschnitt
      if (q.nr && textTeile.length > 1 && textTeile[0].length < 70 && !/\?$/.test(textTeile[0])) { abschnitt = `${q.nr} ${textTeile.shift().replace(/:$/, '')}`; q.abschnitt = abschnitt; }
      q.text = textTeile.join(' / ');
      if (!q.text) q.text = vorText || abschnitt || '';
      fragen.push(q);
    }
    return { checkboxen: alleCb.length, zugeordnet: fragen.reduce((n, q) => n + q.antwort.length + q.optionen.length, 0), kopf, fragen };
  }

  return { parse, W, W14, ANTWORT, VERSION: 1 };
})();
if (typeof module !== 'undefined') module.exports = CklParse;
