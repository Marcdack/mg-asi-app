// Sicherheitsdatenblätter (PDF) im Gerät auslesen (Modul Gefahrstoffe, Marco 23.12.2026).
// Grundlage: Arbeitsanweisung SDB-Import GSV-2026.2. Übernommen wird nur, was im Sicherheitsdatenblatt steht:
//   Abschnitt 1 (Produkt, Lieferant, Artikel-Nr., UFI), Kopf (Version, Datum), Abschnitt 2 (Einstufung, Kennzeichnung),
//   dazu für das Blatt Zusatzdaten: Verwendung (1.2), Lagerklasse (7), AGW (8), Flammpunkt (9), UN-Nummer (14), WGK (15).
// Es wird nicht eingestuft. Kurzbezeichnungen (z. B. „Flam. Liq. 2“) sind die feste CLP-Schreibweise zum H-Satz in Abschnitt 2.1.
// Was nicht eindeutig erkannt wird, bleibt leer und steht in „offen“. pdf.js wird erst bei Bedarf geladen (ca. 1,8 MB, danach offline).
const Sdb = (() => {
  const CACHE = 'mg-asi-pdf-1', BASIS = 'vendor/pdfjs/', DATEIEN = [BASIS + 'pdf.min.mjs', BASIS + 'pdf.worker.min.mjs'];
  const abs = p => new URL(p, location.href).href;
  const NETZ = 'PDF-Leser nicht geladen. Bitte einmal mit Netz öffnen.';
  let lib = null, defekt = null;   // defekt: Versprechen, das nur bei einem Fehler des Hintergrundprozesses abbricht
  async function laden() {
    if (lib) return lib;
    if ('caches' in self) {   // für die Nutzung ohne Netz; der Service Worker liefert daraus
      try {
        const c = await caches.open(CACHE);
        for (const d of DATEIEN) if (!(await c.match(abs(d)))) { const r = await fetch(abs(d), { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status)); await c.put(abs(d), r); }
      } catch (err) { console.warn('PDF-Leser nicht für offline gespeichert', err); }
    }
    let m;
    try { m = await import(abs(DATEIEN[0])); }
    catch (err) { throw new Error(NETZ); }
    // ein Hintergrundprozess für alle Dateien: schneller, und nach dem ersten Laden kein weiterer Netzzugriff
    const w = new Worker(abs(DATEIEN[1]), { type: 'module' });
    defekt = new Promise((_, ab) => { w.addEventListener('error', () => { lib = null; m.GlobalWorkerOptions.workerPort = null; ab(new Error(NETZ)); }); });
    defekt.catch(() => {});
    m.GlobalWorkerOptions.workerPort = w;
    return (lib = m);
  }

  // ---------- Text mit Lage ----------
  // Zeile: { t: Text, x: [x-Position je Zeichen], s: Seite }
  function zeilen(items, s) {
    const stuecke = items.filter(i => i.str && i.str.trim()).map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 10 }));
    const reihen = [];
    for (const i of stuecke.sort((a, b) => b.y - a.y || a.x - b.x)) {
      const r = reihen.find(r => Math.abs(r.y - i.y) < Math.min(r.h, i.h) * 0.45);
      if (r) r.i.push(i); else reihen.push({ y: i.y, h: i.h, i: [i] });
    }
    return reihen.map(r => {
      let t = '', ende = null; const x = [];
      for (const i of r.i.sort((a, b) => a.x - b.x)) {
        if (ende !== null) { const l = i.x - ende; if (l > i.h * 1.2) { t += '   '; x.push(ende, ende, ende); } else if (l > i.h * 0.12 && !/\s$/.test(t)) { t += ' '; x.push(ende); } }
        for (let n = 0; n < i.str.length; n++) { t += i.str[n]; x.push(i.x + i.w * n / i.str.length); }
        ende = i.x + i.w;
      }
      return { t: t.replace(/[\u00a0\t]/g, ' '), x, s };
    });
  }
  async function text(daten, pdfjs) {
    const auf = (pdfjs || await laden()).getDocument({ data: daten, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
    const doc = await (pdfjs ? auf : Promise.race([auf, defekt]));
    try {
      const out = [];
      for (let s = 1; s <= doc.numPages; s++) {
        const p = await doc.getPage(s);
        out.push(...zeilen((await p.getTextContent()).items, s));
        p.cleanup();
      }
      return { seiten: doc.numPages, zeilen: out };
    } finally { await doc.destroy(); }
  }

  // ---------- H-Sätze und Kurzbezeichnungen (CLP Anhang I, III und VI) ----------
  // [Kurzbezeichnung, Kategorie oder Liste der möglichen Kategorien]
  const KLASSE = {
    H200: ['Unst. Expl.', ''], H201: ['Expl.', '1.1'], H202: ['Expl.', '1.2'], H203: ['Expl.', '1.3'], H204: ['Expl.', '1.4'], H205: ['Expl.', '1.5'],
    H206: ['Desen. Expl.', '1'], H207: ['Desen. Expl.', ['2', '3']], H208: ['Desen. Expl.', '4'],
    H220: ['Flam. Gas', ['1A', '1']], H221: ['Flam. Gas', ['1B', '2']], H222: ['Aerosol', '1'], H223: ['Aerosol', '2'], H224: ['Flam. Liq.', '1'], H225: ['Flam. Liq.', '2'], H226: ['Flam. Liq.', '3'],
    H228: ['Flam. Sol.', ['1', '2']], H240: ['Self-react./Org. Perox.', ['A']], H241: ['Self-react./Org. Perox.', ['B']], H242: ['Self-react./Org. Perox.', ['C', 'D', 'E', 'F']],
    H250: ['Pyr. Liq./Sol.', '1'], H251: ['Self-heat.', '1'], H252: ['Self-heat.', '2'], H260: ['Water-react.', '1'], H261: ['Water-react.', ['2', '3']],
    H270: ['Ox. Gas', '1'], H271: ['Ox. Liq./Sol.', '1'], H272: ['Ox. Liq./Sol.', ['2', '3']], H280: ['Press. Gas', ''], H281: ['Press. Gas (Ref. Liq.)', ''], H290: ['Met. Corr.', '1'],
    H300: ['Acute Tox.', ['1', '2']], H310: ['Acute Tox.', ['1', '2']], H330: ['Acute Tox.', ['1', '2']], H301: ['Acute Tox.', '3'], H311: ['Acute Tox.', '3'], H331: ['Acute Tox.', '3'],
    H302: ['Acute Tox.', '4'], H312: ['Acute Tox.', '4'], H332: ['Acute Tox.', '4'], H304: ['Asp. Tox.', '1'], H314: ['Skin Corr.', ['1A', '1B', '1C', '1']], H315: ['Skin Irrit.', '2'],
    H317: ['Skin Sens.', ['1A', '1B', '1']], H318: ['Eye Dam.', '1'], H319: ['Eye Irrit.', '2'], H334: ['Resp. Sens.', ['1A', '1B', '1']], H335: ['STOT SE', '3'], H336: ['STOT SE', '3'],
    H340: ['Muta.', ['1A', '1B']], H341: ['Muta.', '2'], H350: ['Carc.', ['1A', '1B']], H351: ['Carc.', '2'], H360: ['Repr.', ['1A', '1B']], H361: ['Repr.', '2'], H362: ['Lact.', ''],
    H370: ['STOT SE', '1'], H371: ['STOT SE', '2'], H372: ['STOT RE', '1'], H373: ['STOT RE', '2'],
    H400: ['Aquatic Acute', '1'], H410: ['Aquatic Chronic', '1'], H411: ['Aquatic Chronic', '2'], H412: ['Aquatic Chronic', '3'], H413: ['Aquatic Chronic', '4'], H420: ['Ozone', '1'],
    EUH380: ['ED HH', '1'], EUH381: ['ED HH', '2'], EUH430: ['ED ENV', '1'], EUH431: ['ED ENV', '2'], EUH440: ['PBT', ''], EUH441: ['vPvB', ''], EUH450: ['PMT', ''], EUH451: ['vPvM', '']
  };
  const H = /\b(EUH) ?(\d{3})([A-Z])?(?![\d])|\bH ?(\d{3})(FD|Fd|Df|fd|F|D|f|d|i)?(?![\dA-Za-z])/g;
  const basis = c => c.replace(/^(E?U?H\d{3}).*/, '$1');
  function codes(ls) {   // [{c, z: Zeilenindex, x: Position}]
    const out = [];
    ls.forEach((l, z) => { for (const m of l.t.matchAll(H)) out.push({ c: m[1] ? 'EUH' + m[2] + (m[3] || '') : 'H' + m[4] + (m[5] || ''), z, x: l.x[m.index], i: m.index, n: m[0].length }); });
    return out;
  }
  const dazu = (liste, c) => { if (liste.includes(c)) return; const b = basis(c), suf = c.slice(b.length); if (suf && liste.some(x => basis(x) === b) && [...suf].every(z => liste.some(x => basis(x) === b && x.slice(b.length).includes(z)))) return; if (!suf && liste.some(x => basis(x) === b)) return; liste.push(c); };

  // Kategorie aus dem Text links (sonst rechts) vom H-Satz lesen; nur wenn der H-Satz mehrere zulässt
  function kategorie(ls, alle, nr, erlaubt) {
    const k = alle[nr], bis = nr + 1 < alle.length && alle[nr + 1].z > k.z ? alle[nr + 1].z : Math.min(ls.length, k.z + 3);
    let li = '', re = '';
    for (let z = k.z; z < Math.max(bis, k.z + 1); z++) {
      const l = ls[z]; let a = '', b = '';
      for (let n = 0; n < l.t.length; n++) if (l.x[n] < k.x - 1) a += l.t[n]; else b += l.t[n];
      li = /-\s*$/.test(li) ? li.replace(/-\s*$/, '') + a.trimStart() : li + ' ' + a; re += ' ' + b;
    }
    for (const t of [li, re]) {
      const m = [...t.replace(/1272\/2008/g, '').matchAll(/(?:Kat(?:egorie|\.)?|Cat(?:egory|\.)?|Typ|Tox\.|Corr\.|Sens\.|Gas|Sol\.|Liq\.|Muta\.|Carc\.|Repr\.|react\.|Perox\.|Expl\.|wirk\.|Repr|Karz\.)\s*:?\s*([1-4]\s?[A-C]?|[A-F])(?![\w.])/g)].map(x => x[1].replace(/\s/g, ''));
      const da = m.filter(x => erlaubt.includes(x));
      if (new Set(da).size === 1) return da[0];
    }
    return null;
  }
  function einstufung(ls, hinweise) {
    const alle = codes(ls), teile = [];
    alle.forEach((k, nr) => {
      const b = basis(k.c), kl = KLASSE[b];
      if (!kl || teile.some(t => t.c === k.c)) return;
      let kat = kl[1];
      if (Array.isArray(kat)) { const da = kategorie(ls, alle, nr, kat); if (!da) hinweise.push(`Kategorie zu ${k.c} nicht eindeutig erkannt`); kat = da || (kat.length === 1 ? kat[0] : '?'); }
      let name = kl[0];
      if (name.includes('/Sol.')) { const t = ls[k.z].t + ' ' + ((ls[k.z + 1] || {}).t || ''); const fl = /flüssig|\bLiq/i.test(t), fe = /feststoff|\bSol\./i.test(t); if (fl !== fe) name = fl ? name.replace('/Sol.', '') : name.replace('Liq./', ''); }
      teile.push({ c: k.c, k: `${name} ${kat}`.trim() });
    });
    if (alle.some(k => k.c === 'H229') && !teile.some(t => t.k.startsWith('Aerosol'))) teile.unshift({ c: 'H229', k: 'Aerosol 3' });
    return teile.map(t => teile.filter(x => x.k === t.k).length > 1 ? `${t.k} (${t.c})` : t.k);
  }

  // Piktogramme aus den H-Sätzen: CLP Anhang I und Rangfolge nach Artikel 26. Nur wenn das SDB die Piktogramme nur als Bild zeigt.
  function piktogramme(h, clp) {
    const hat = (...n) => h.some(c => n.includes(+c.replace(/\D/g, '')) && !c.startsWith('EUH')), p = new Set();
    if (hat(200, 201, 202, 203, 240, 241) || clp.includes('Expl. 1.4')) p.add('GHS01');
    if (hat(220, 222, 223, 224, 225, 226, 228, 241, 242, 250, 251, 252, 260, 261, 206, 207, 208) || clp.includes('Flam. Gas 1B')) p.add('GHS02');
    if (hat(270, 271, 272)) p.add('GHS03');
    if (hat(280, 281)) p.add('GHS04');
    if (hat(290, 314, 318)) p.add('GHS05');
    if (hat(300, 301, 310, 311, 330, 331)) p.add('GHS06');
    if (hat(304, 334, 340, 341, 350, 351, 360, 361, 370, 371, 372, 373)) p.add('GHS08');
    if (hat(400, 410, 411)) p.add('GHS09');
    const aetz = hat(314, 318), resp = hat(334);
    if (!p.has('GHS06') && (hat(302, 312, 332, 335, 336, 420) || (hat(315, 319) && !aetz && !resp) || (hat(317) && !resp))) p.add('GHS07');
    return [...p].sort();
  }

  // ---------- Auswertung ----------
  const DATUM = /(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})|(\d{4})-(\d{2})-(\d{2})/;
  function datum(s) {
    const m = String(s || '').match(DATUM); if (!m) return '';
    const [j, mo, t] = m[4] ? [m[4], m[5], m[6]] : [m[3], m[2], m[1]];
    const d = new Date(Date.UTC(+j, +mo - 1, +t));
    return d.getUTCMonth() === +mo - 1 && d.getUTCDate() === +t && +j > 1990 && +j < 2100 ? d.toISOString().slice(0, 10) : '';
  }
  const sauber = s => String(s || '').replace(/[\u00ad\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim();
  const LEERWERT = /^(-+|n\.?a\.?|nicht (anwendbar|verfügbar|relevant|bestimmt|zutreffend)|keine|entfällt|k\.?\s?a\.?)\.?$/i;
  // Wert hinter einer Beschriftung in derselben Zeile, sonst in der nächsten
  function wert(ls, re) {
    for (let i = 0; i < ls.length; i++) {
      const m = ls[i].t.match(re); if (!m) continue;
      let v = sauber(ls[i].t.slice(m.index + m[0].length).replace(/^\s*[:.]?\s*/, ''));
      if (!v && ls[i + 1] && !/:\s*$/.test(ls[i + 1].t)) v = sauber(ls[i + 1].t);
      v = sauber(v.split(/\s{3,}/)[0]);
      if (v && !LEERWERT.test(v)) return v;
    }
    return '';
  }
  const RECHTSFORM = /\b(GmbH|AG|KGaA|KG|SE|OHG|e\.\s?K\.|N\.?V\.?|B\.?V\.?|S\.?A\.?S?|S\.?p\.?A\.?|S\.?r\.?l\.?|Ltd\.?|Limited|Inc\.?|LLC|Corp\.?|Co\.|A\/S|AB|Oy|ApS|Sp\.\s?z)(?=[\s,;.)]|$)/;

  function abschnitte(ls) {
    const a = {}; let nr = 0, erwartet = 1;
    for (const l of ls) {
      const m = l.t.match(/^\W*(?:ABSCHNITT|SECTION|Abschnitt)\s*(\d{1,2})\b/i) || l.t.match(/^\W*(\d{1,2})\s*[.:]?\s+(?=Bezeichnung des Stoff|Stoff-?\/|Mögliche Gefahren|Zusammensetzung|Erste.Hilfe|Maßnahmen zur Brand|Maßnahmen bei unb|Handhabung und Lag|Begrenzung und|Physikalische und|Stabilität und|Toxikologische Ang|Umweltbezogene Ang|Hinweise zur Ents|Angaben zum Transp|Rechtsvorschriften|Sonstige Angaben)/i);
      if (m && +m[1] >= erwartet && +m[1] <= 16 && +m[1] <= erwartet + 2) { nr = +m[1]; erwartet = nr + 1; a[nr] = []; continue; }
      (a[nr] = a[nr] || []).push(l);
    }
    return a;
  }
  function unter(ls, nr) {   // 2 -> {1:[…], 2:[…]}
    const u = {}; let k = 0;
    for (const l of ls || []) {
      const m = l.t.match(new RegExp(`^\\W*${nr}\\.(\\d)\\.?(?!\\d)[\\s:]*`));
      if (m && +m[1] >= k) { k = +m[1]; u[k] = u[k] || []; u[k].push({ ...l, kopf: true, rest: l.t.slice(m[0].length) }); continue; }
      (u[k] = u[k] || []).push(l);
    }
    return u;
  }

  function auswerten({ seiten, zeilen: ls }, datei = '') {
    const voll = ls.map(l => l.t).join('\n'), r = { datei, seiten, hinweise: [], offen: [], gueltig: false };
    const buchst = (voll.match(/[A-Za-zÄÖÜäöüß]/g) || []).length;
    if (buchst < 200 * Math.min(seiten, 2)) {
      const nurListe = buchst > 40;
      return { ...r, hand: !nurListe, grund: nurListe ? 'Dokument nicht als vollständiges Sicherheitsdatenblatt erkannt. Keine Übernahme in das Gefahrstoffverzeichnis.' : 'Kein lesbarer Text im PDF (vermutlich eingescannt).' };
    }
    const a = abschnitte(ls);
    if (!a[1] || !a[2]) return { ...r, grund: 'Dokument nicht als vollständiges Sicherheitsdatenblatt erkannt (Abschnitt 1 oder 2 fehlt). Keine Übernahme in das Gefahrstoffverzeichnis.' };
    const kopfzeilen = ls.filter(l => l.s === 1), kopf = kopfzeilen.map(l => l.t).join('\n');
    const u1 = unter(a[1], 1), u2 = unter(a[2], 2);
    const ueberschrift = /Produktidentifikator|Bezeichnung des Stoff|Unternehmens|Einzelheiten zum Lieferanten/i;

    // Produkt (1.1)
    const l11 = u1[1] || a[1];
    let name = wert(l11, /^\W*(Handelsname(?!n)|Produktname|Produktbezeichnung|Bezeichnung des (Stoffes|Gemisch(e)?s)|Name des Produkts?|Handelsname\s*\/\s*Bezeichnung)\s*:?/i);
    if (/^oder\b/i.test(name)) name = '';
    if (!name) { const z = l11.find(l => !l.kopf && l.t.trim() && !/^[^:]{2,60}:\s*/.test(l.t.trim()) && !ueberschrift.test(l.t)); name = z ? sauber(z.t) : ''; }
    if (!name) name = sauber(((l11[0] || {}).rest || '').replace(/^Produktidentifikator\s*:?/i, ''));
    r.name = name;
    // verstümmelte Schrift erkennen: kaum Vokale oder Steuerzeichen
    if (name && (/[\ufffd\ue000-\uf8ff]/.test(name) || !/[aeiouyäöü]/i.test(name.replace(/[^A-Za-zäöü]/g, '')) && name.replace(/[^A-Za-z]/g, '').length > 5)) { r.hinweise.push('Produktname im PDF nicht sauber lesbar'); r.offen.push('Produktname'); }

    // Lieferant (1.3)
    const l13 = (u1[3] || []).filter(l => !l.kopf);
    const ohneLabel = t => sauber(t.replace(/^[^:]{1,60}:\s*/, '').split(/\s{3,}/)[0]);
    const mitForm = l13.map(l => ({ l, v: ohneLabel(l.t) })).find(x => RECHTSFORM.test(x.v) && !/@|www\./.test(x.v));
    let her = mitForm ? mitForm.v : wert(l13, /^\W*(Firma|Firmenname|Hersteller\/Lieferant|Lieferant|Hersteller|Name des Hersteller\S*|Unternehmen|Lieferantenname)\s*:?/i);
    if (!her) { const z = l13.find(l => l.t.trim() && !/:\s*$/.test(l.t)); her = z ? ohneLabel(z.t) : ''; }
    r.hersteller = her.replace(/^[-–•\s]+/, '');

    // Artikel-Nr. und UFI
    const vorne = [...l11, ...kopfzeilen];
    const art = wert(vorne, /(?:^|\s)(Artikel-?\s?(nummer|nr\.?)|Produktnummer|Produktcode|Produkt-?Nr\.?|Materialnummer|Material-?Nr\.?|Art\.-?\s?Nr\.?|Bestell-?(nummer|Nr\.?)|Produkt-Code)\s*:?/i);
    const ufi = ([...(a[1] || []), ...(a[2] || [])].map(l => l.t).join('\n').match(/\b(?=[A-Z0-9-]*\d)[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/) || [''])[0];
    r.ufi = ufi;
    const artikel = art.replace(/\s+Seite\b.*$/i, '');
    r.artikelNr = /^[\w][\w .\/-]{1,30}$/.test(artikel) && /\d/.test(artikel) ? artikel : '';
    r.artikel = [r.artikelNr, ufi && 'UFI ' + ufi].filter(Boolean).join(' / ');

    // Version und Datum (Kopf der ersten Seite)
    const ALT = /Ersetzt|Vorherige|letzten Ausgabe|ersten Ausgabe|Druckdatum[^\n]*?\d{4}|Druckdatum/;
    let version = '', dat = '';
    const tab = kopfzeilen.findIndex(l => /^\W*Version\s+(Überarbeitet am|Revisionsdatum)/i.test(l.t));
    if (tab >= 0 && kopfzeilen[tab + 1]) {   // Spaltenkopf „Version  Überarbeitet am:“, Werte in der Zeile darunter
      const m = kopfzeilen[tab + 1].t.match(/^\W*([\d.]+)\s+(\d{1,2}\.\d{1,2}\.\d{4})/);
      if (m) { version = m[1]; dat = datum(m[2]); }
    }
    const kopfOhneAlt = kopf.split('\n').map(z => z.replace(/(Ersetzt|Vorherige|Datum der (letzten|ersten) Ausgabe|Datum \/ Vorherige)[^\n]*?(\d{1,2}[.\/]\d{1,2}[.\/]\d{4}|:\s*[\d.,]+)/gi, ' ')).join('\n');
    const kd = '\\s*:?\\s*(?:am\\s*)?:?\\s*(\\d{1,2}[.\\/]\\d{1,2}[.\\/]\\d{4}|\\d{4}-\\d{2}-\\d{2})';
    if (!dat) for (const w of ['[Üü]berarbeitet(?: am)?', 'Überarbeitungsdatum', 'Überarbeitung', 'Revisionsdatum', 'Datum der Überarbeitung', 'Bearbeitungsdatum', 'geändert am', 'Stand(?: vom)?', 'Ausgabedatum', 'Erstellt am', 'Erstellungsdatum', 'Ausstellungsdatum', 'Datum']) {
      const m = kopfOhneAlt.match(new RegExp(w + kd, 'i')); if (m && (dat = datum(m[1]))) break;
    }
    if (!version) {
      const m = kopfOhneAlt.match(/(?:Versions?(?:nummer|-?Nr\.?)?|Revisions?(?:nummer|-?Nr\.?)?|Fassung|Rev\.)\s*(?:\(\w+\))?\s*:?\s*(\d+(?:[.,]\d+)*)(?![\d.]*\.\d{4})/i) || kopfOhneAlt.match(/(?:^|\s)V\s?(\d{1,3}\.\d+)\b/m);
      if (m) version = m[1];
    }
    r.version = version; r.datum = dat;
    if (!version && !dat) return { ...r, grund: 'Dokument nicht als vollständiges Sicherheitsdatenblatt erkannt (kein Versions- oder Datumsstand). Keine Übernahme in das Gefahrstoffverzeichnis.' };
    if (!dat) r.offen.push('SDB-Datum');

    // Rechtsrahmen
    r.recht = /ChemV|Chemikalienverordnung|813\.11/.test(kopf) ? 'CH (ChemV)' : /1907\/2006|2020\/878|2015\/830|REACH/i.test(kopf + '\n' + a[1].concat(a[2]).map(l => l.t).join('\n')) ? 'EU (REACH)' : 'Sonstiges';

    // Einstufung (2.1) und Kennzeichnung (2.2)
    const l21 = u2[1] || [], l22 = u2[2] || [], t21 = l21.map(l => l.t).join(' ').replace(/\s+/g, ' '), t22 = l22.map(l => l.t).join('\n');
    const unlesbar = !l21.length;
    const c21 = codes(l21), c22 = codes(l22), hs = [];
    for (const k of c21) dazu(hs, k.c);
    for (const k of c22) dazu(hs, k.c);
    r.h = hs;
    const nichtE = /nicht (als gefährlich )?(eingestuft|einzustufen|einstufungspflichtig|gefährlich|kennzeichnungspflichtig)|keine gefährliche[rn]? (Substanz|Stoff|Mischung|Gemisch)|kein(en)? gefährliche[rsn]? (Stoff|Gemisch)|(keine|entfällt|ohne) Einstufung|nicht die Kriterien|Einstufung\s*:?\s*(entfällt|keine)/i.test(t21);
    const gefahr = hs.filter(c => KLASSE[basis(c)] || c === 'H229');
    if (c21.some(k => KLASSE[basis(k.c)] || k.c === 'H229')) r.clp = einstufung(l21, r.hinweise);
    else if (nichtE && !gefahr.length) r.clp = ['Nicht eingestuft'];
    else if (gefahr.length) { r.clp = einstufung(l22, r.hinweise); r.hinweise.push('Kurzbezeichnungen aus den H-Sätzen in Abschnitt 2.2, weil Abschnitt 2.1 keine H-Sätze nennt'); }
    else { r.clp = []; r.offen.push('CLP-Einstufung'); r.hinweise.push(unlesbar ? 'Abschnitt 2.1 nicht gefunden' : 'Einstufung in Abschnitt 2.1 nicht erkannt'); }
    const nicht = r.clp[0] === 'Nicht eingestuft';
    if (r.clp.some(x => x.includes('?'))) r.offen.push('CLP-Einstufung');

    // Signalwort
    const m = t22.match(/Signalw[oö]rt(?:er)?[^\n]*?(Gefahr|Achtung|kein|entfällt)\b/i) || t22.match(/Signalw[oö]rt[^\n]*\n[^\n]*?\b(Gefahr|Achtung|kein|entfällt)\b/i);
    const ohneWort = gefahr.every(c => /^(H412|H413|H362|H401|EUH.*)$/.test(c));
    r.signal = m ? (/gefahr/i.test(m[1]) ? 'Gefahr' : /achtung/i.test(m[1]) ? 'Achtung' : 'kein') : nicht || (gefahr.length && ohneWort) || /kein(e)? Signalwort/i.test(t22) ? 'kein' : '';
    if (!r.signal) r.offen.push('Signalwort');

    // Piktogramme
    const g = [...new Set([...t22.matchAll(/GHS ?0?([1-9])\b/g)].map(x => 'GHS0' + x[1]))].sort();
    r.ghs = g.length ? g : piktogramme(gefahr, r.clp);
    if (!g.length && r.ghs.length) r.hinweise.push('Piktogramme den H-Sätzen zugeordnet (CLP Anhang I, Art. 26), im SDB nur als Bild');

    // CMR 1A/1B nur nach Einstufung des Produkts
    const cmr = hs.some(c => /^H(340|350|360)/.test(c));
    r.cmr = cmr ? 'Ja' : r.clp.length ? 'Nein' : 'Unklar';

    // Zusatzdaten
    const t = n => (a[n] || []).map(l => l.t).join('\n');
    const z = r.zusatz = {};
    const ver = wert((u1[2] || []).filter(l => !l.kopf), /^\W*((Relevante )?identifizierte Verwendungen|Vorgesehene Verwendung|Produktverwendung|Verwendung des Stoff\S*( ?\/ ?des( Gemisch\S*)?)?|Verwendungszweck|Empfohlene Verwendung\S*|Verwendung)\s*:?/i);
    if (ver && ver.length < 160 && !/abgeraten|^(des )?Gemisch/i.test(ver)) z.verwendung = ver.replace(/^Nur für gewerbliche Anwender\s*[.,;]+\s*/i, '').replace(/\.$/, '');
    const lgk = (t(7) + '\n' + t(15)).match(/(?:Lagerklasse|\bLGK\b)[^\n]*?(?::|\bLGK)\s*\(?(?:LGK\s*)?((?:1|2A|2B|3|4\.1\s?A|4\.1\s?B|4\.2|4\.3|5\.1\s?[ABC]|5\.2|6\.1\s?[ABCD]|6\.2|7|8\s?A|8\s?B|10|11|12|13))(?![\d.])(?![A-Za-z])/i);
    if (lgk) z.lgk = lgk[1].replace(/\s/g, '').toUpperCase();
    const t15 = t(15) + '\n' + t(12), w = t15.match(/WGK\s*:?\s*([123])\b/) || t15.match(/Wassergefährdungsklasse[^\n]*?[:\s]([123])\b\s*(?:[-–:(,]|$|schwach|deutlich|stark|wasser)/im);
    if (w) z.wgk = 'WGK ' + w[1]; else if (/(Wassergefährdungsklasse|WGK)[^\n]*(nicht wassergefährdend|\bnwg\b)/i.test(t15)) z.wgk = 'nwg'; else if (/allgemein wassergefährdend|\bawg\b/.test(t15)) z.wgk = 'awg';
    const un = t(14).match(/\bUN[ -]?(?:Nr\.?|Nummer)?\s*:?\s*(\d{4})\b/) || t(14).match(/14\.1[^\n]*\n(?:[^\n]*\n)?\W*(?:UN\s*)?(\d{4})\b/);
    if (un) z.un = 'UN ' + un[1]; else if (/kein (Gefahrgut|gefährliches (Gut|Transportgut))|nicht als Gefahrgut|kein Gefahrgut/i.test(t(14))) z.un = 'kein Gefahrgut';
    const fl = t(9).replace(/über\s+(?=\d)/gi, '> ').match(/Flammpunkt[^\n\d]*?([<>≥≤~]?\s*=?\s*-?\d+(?:[.,]\d+)?)\s*(?:-\s*<?\s*\d+\s*)?°\s*C/i);
    if (fl) { z.flamm = sauber(fl[1]).replace('.', ','); z.flammZahl = parseFloat(fl[1].replace(/[^\d.,-]/g, '').replace(',', '.')); }
    if (/TRGS\s?900/.test(t(8)) && /AGW|Arbeitsplatzgrenzwert/.test(t(8)) && /\d\s*(mg\/m|ppm|ml\/m)/.test(t(8))) z.agw = 'ja';
    const t3 = t(3);
    r.cas = [...new Set((t3 + '\n' + l11.map(l => l.t).join('\n')).match(/\b\d{2,7}-\d{2}-\d\b/g) || [])].filter(casOk);
    r.iso = hs.includes('EUH204') || /isocyanat/i.test(t3);

    // Hinweise
    if (r.recht !== 'EU (REACH)') r.hinweise.push(r.recht.startsWith('CH') ? 'Schweizer SDB (ChemV), kein EU-SDB: deutsches SDB nach REACH anfordern' : 'Rechtsrahmen nicht erkannt: EU-SDB nach REACH anfordern');
    if (dat && dat < '2021-01-01') r.hinweise.push('SDB-Stand vor 2021 (vor VO (EU) 2020/878), aktuelles SDB anfordern');
    if (!r.name) r.offen.push('Produktname');
    if (!r.hersteller) r.offen.push('Hersteller/Lieferant');
    r.offen = [...new Set(r.offen)]; r.gueltig = true;
    return r;
  }
  function casOk(c) { const z = c.replace(/-/g, ''); let s = 0; for (let i = 0; i < z.length - 1; i++) s += +z[i] * (z.length - 1 - i); return s % 10 === +z[z.length - 1]; }

  async function lesen(blob, datei) {
    const u8 = new Uint8Array(await blob.arrayBuffer());
    if (new TextDecoder('latin1').decode(u8.subarray(0, 1024)).indexOf('%PDF') < 0) return { datei, gueltig: false, hinweise: [], offen: [], grund: 'Keine PDF-Datei.' };
    let t;
    try { t = await text(u8); }
    catch (err) { if (/PDF-Leser/.test(err.message)) throw err; return { datei, gueltig: false, hinweise: [], offen: [], grund: /password/i.test(err.name + err.message) ? 'PDF ist mit einem Kennwort geschützt.' : 'PDF nicht lesbar.' }; }
    return auswerten(t, datei);
  }
  return { lesen, auswerten, text, abschnitte, piktogramme, codes, basis, KLASSE, laden, datum };
})();
if (typeof module !== 'undefined') module.exports = Sdb;
