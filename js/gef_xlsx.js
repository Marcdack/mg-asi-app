// Gefahrstoffverzeichnis als Excel-Datei lesen und schreiben (Modul Gefahrstoffe).
// Aufbau immer aus den Vorlagen in Drive (_Module/03_Gefahrstoffe/10_Vorlagen): lang = Struktur GSV-2026.2 (18 Spalten, 5 Blätter),
// kurz = 9 Spalten auf einem Blatt. Geändert werden nur einzelne Zellen; Formate, Formeln, Listen und fremde Blätter bleiben.
// Passt der Aufbau einer eingelesenen Datei nicht, wird sie abgelehnt und nicht verändert.
const GefXlsx = (() => {
  const S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
  const DML = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const LANG = ['ID', 'Produkt-/Handelsname', 'Hersteller/Lieferant', 'Artikel-Nr. / UFI', 'SDB-Version', 'SDB-Datum', 'SDB-Rechtsrahmen', 'Signalwort', 'GHS-Piktogramme', 'Piktogramme (Bild)', 'CLP-Einstufung', 'H-/EUH-Sätze', 'CMR 1A/1B', 'Arbeitsbereich(e) mit Exposition', 'Mengenbereich', 'Mengenbezug', 'SDB-Verweis (Datei/Link)', 'Prüfhinweis'];
  const KURZ = ['Produkt-/Handelsname', 'Hersteller/Lieferant', 'SDB-Stand / Revision', 'CLP-Einstufung (Gefahrenklasse/-kategorie) / gefährliche Eigenschaften', 'H-/EUH-Sätze', 'CMR 1A/1B', 'Arbeitsbereich', 'Mengenbereich', 'SDB-Verweis / Dateiname'];
  const ZUSATZ = ['ID', 'Produkt (automatisch)', 'Tätigkeit / Verwendung', 'Lagerort', 'Lagerklasse TRGS 510', 'WGK', 'UN-Nr.', 'Flammpunkt °C', 'AGW vorhanden'];
  const PROTOKOLL = ['Datum', 'ID', 'Produkt', 'Vorgang', 'SDB-Stand alt', 'SDB-Stand neu', 'Geänderte Felder', 'Quelldatei', 'Bemerkung'];
  // Feld -> Spalte
  const SP_LANG = { id: 1, name: 2, hersteller: 3, artikel: 4, version: 5, datum: 6, recht: 7, signal: 8, ghs: 9, clp: 11, h: 12, cmr: 13, bereich: 14, menge: 15, bezug: 16, datei: 17 };
  const SP_KURZ = { name: 1, hersteller: 2, stand: 3, clp: 4, h: 5, cmr: 6, bereich: 7, menge: 8, datei: 9 };
  const SP_ZUSATZ = { verwendung: 3, lagerort: 4, lgk: 5, wgk: 6, un: 7, flamm: 8, agw: 9, baStand: 11, bemerkung: 15 };
  const FEHLER = 'Die Excel-Datei hat nicht den Aufbau der Vorlage (lang GSV-2026.2 oder kurz mit 9 Spalten). Sie wurde nicht verändert.';
  const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const bst = n => { let s = ''; while (n) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s; };
  const spNr = ref => [...ref.replace(/\d+/g, '')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);
  const seriell = iso => Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000) + 25569;
  const ausSeriell = n => { const d = new Date(Math.round((n - 25569) * 86400000)); return n > 20000 && n < 80000 ? d.toISOString().slice(0, 10) : ''; };
  const de = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('.') : '';
  const stand = r => [r.version && 'Version ' + r.version, de(r.datum)].filter(Boolean).join(' / ');
  function ausStand(s) {   // „Version 9.0 / 08.06.2026“ -> {version, datum}
    const d = norm(s).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/), rest = norm(s).replace(d ? d[0] : '', ''), v = rest.match(/(\d+(?:[.,]\d+)*)/);
    return { version: v ? v[1] : '', datum: d ? `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : '' };
  }

  // ---------- Paket ----------
  class Mappe {
    constructor(ein) { this.ein = ein; this.docs = new Map(); }
    hat(n) { return this.ein.some(x => x.name === n); }
    doc(n) {
      if (this.docs.has(n)) return this.docs.get(n);
      const x = this.ein.find(x => x.name === n); if (!x) return null;
      const d = new DOMParser().parseFromString(new TextDecoder().decode(x.data), 'application/xml');
      if (d.getElementsByTagName('parsererror').length) throw new Error('Excel-Datei nicht lesbar.');
      this.docs.set(n, d); return d;
    }
    neu(n, xml) { const d = new DOMParser().parseFromString(xml, 'application/xml'); this.ein.push({ name: n, data: new Uint8Array() }); this.docs.set(n, d); return d; }
    beziehungen(n) {   // {id: Ziel}
      const d = this.doc(relPfad(n)), out = {};
      if (d) for (const r of d.getElementsByTagNameNS(PR, 'Relationship')) if (r.getAttribute('TargetMode') !== 'External') out[r.getAttribute('Id')] = { ziel: aufloesen(n, r.getAttribute('Target')), typ: r.getAttribute('Type') || '' };
      return out;
    }
    beziehungDazu(n, typ, ziel) {
      const p = relPfad(n), d = this.doc(p) || this.neu(p, `<Relationships xmlns="${PR}"/>`), da = this.beziehungen(n);
      for (const [id, r] of Object.entries(da)) if (r.ziel === ziel) return id;
      let i = 1; while (da['rId' + i]) i++;
      const r = d.createElementNS(PR, 'Relationship'); r.setAttribute('Id', 'rId' + i); r.setAttribute('Type', R + '/' + typ); r.setAttribute('Target', '/' + ziel);
      d.documentElement.appendChild(r); return 'rId' + i;
    }
    async blob() {
      const te = new TextEncoder();
      for (const x of this.ein) if (this.docs.has(x.name)) {
        let s = new XMLSerializer().serializeToString(this.docs.get(x.name));
        if (!s.startsWith('<?xml')) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s;
        x.data = te.encode(s);
      }
      // Dateieigenschaften: Verfasser Marco statt des Programms, mit dem die Vorlage gebaut wurde
      for (const x of this.ein) {
        if (x.name === 'docProps/core.xml') x.data = te.encode(new TextDecoder().decode(x.data).replace(/openpyxl/g, 'Marco Guddack'));
        if (x.name === 'docProps/app.xml') x.data = te.encode(new TextDecoder().decode(x.data).replace(/<Application>[^<]*<\/Application>/, '<Application>Microsoft Excel</Application>'));
      }
      return new Blob([await Zip.schreiben(this.ein)], { type: MIME });
    }
  }
  const relPfad = n => n.replace(/([^/]+)$/, '_rels/$1.rels');
  function aufloesen(von, ziel) {
    if (ziel.startsWith('/')) return ziel.slice(1);
    const p = von.split('/').slice(0, -1);
    for (const t of ziel.split('/')) if (t === '..') p.pop(); else if (t !== '.') p.push(t);
    return p.join('/');
  }

  // ---------- Blatt ----------
  class Blatt {
    constructor(m, name, pfad) {
      this.m = m; this.name = name; this.pfad = pfad; this.d = m.doc(pfad);
      if (!this.d) throw new Error('Excel-Datei nicht lesbar.');
      this.sd = this.d.getElementsByTagNameNS(S, 'sheetData')[0];
      this.zeilen = new Map();
      for (const r of this.sd.children) this.zeilen.set(+r.getAttribute('r'), r);
    }
    zelle(z, sp) { const r = this.zeilen.get(z); if (!r) return null; const ref = bst(sp) + z; for (const c of r.children) if (c.getAttribute('r') === ref) return c; return null; }
    wert(z, sp) {
      const c = this.zelle(z, sp); if (!c) return '';
      const t = c.getAttribute('t'), v = [...c.children].find(x => x.localName === 'v');
      if (t === 'inlineStr') { const i = [...c.children].find(x => x.localName === 'is'); return i ? text(i) : ''; }
      if (!v || v.textContent === '') return '';
      if (t === 's') return this.m.strings()[+v.textContent] ?? '';
      if (t === 'str' || t === 'e') return v.textContent;
      if (t === 'b') return v.textContent === '1' ? 'WAHR' : 'FALSCH';
      return +v.textContent;
    }
    text(z, sp) { return norm(this.wert(z, sp)); }
    datum(z, sp) { const w = this.wert(z, sp); if (typeof w === 'number') return ausSeriell(w); return Sdb.datum(w); }
    zeile(z, muster) {   // vorhandene oder neue Zeile, Format der Zellen aus der Musterzeile
      let r = this.zeilen.get(z);
      if (!r) {
        r = this.d.createElementNS(S, 'row'); r.setAttribute('r', z);
        const nach = [...this.zeilen.keys()].filter(n => n > z).sort((a, b) => a - b)[0];
        this.sd.insertBefore(r, nach ? this.zeilen.get(nach) : null); this.zeilen.set(z, r);
      }
      const mu = this.zeilen.get(muster);
      if (mu && mu !== r) for (const c of mu.children) { const sp = spNr(c.getAttribute('r')); if (!this.zelle(z, sp) && c.hasAttribute('s')) this.anlegen(z, sp).setAttribute('s', c.getAttribute('s')); }
      return r;
    }
    anlegen(z, sp) {
      const r = this.zeilen.get(z) || this.zeile(z), c = this.d.createElementNS(S, 'c'); c.setAttribute('r', bst(sp) + z);
      r.insertBefore(c, [...r.children].find(x => spNr(x.getAttribute('r')) > sp) || null); r.removeAttribute('spans');
      return c;
    }
    setze(z, sp, w) {
      const c = this.zelle(z, sp) || this.anlegen(z, sp);
      if ([...c.children].some(x => x.localName === 'f')) return this.zwischenwert(z, sp, w);   // Formeln nie überschreiben
      while (c.firstChild) c.firstChild.remove();
      c.removeAttribute('t');
      if (w === '' || w === null || w === undefined) return;
      if (typeof w === 'number') { const v = this.d.createElementNS(S, 'v'); v.textContent = String(w); c.appendChild(v); return; }
      c.setAttribute('t', 'inlineStr');
      const i = this.d.createElementNS(S, 'is'), t = this.d.createElementNS(S, 't');
      t.textContent = String(w).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      i.appendChild(t); c.appendChild(i);
    }
    // Ergebnis einer Formel mitschreiben, damit Vorschauen (z. B. Drive) ohne Neuberechnung stimmen
    zwischenwert(z, sp, w) {
      const c = this.zelle(z, sp), f = c && [...c.children].find(x => x.localName === 'f'); if (!f) return;
      for (const x of [...c.children]) if (x !== f) x.remove();
      const v = this.d.createElementNS(S, 'v'); v.textContent = String(w ?? '');
      if (typeof w === 'number') c.removeAttribute('t'); else c.setAttribute('t', 'str');
      c.appendChild(v);
    }
    hoehe(z, min) {   // Zeilenhöhe nach längstem Text schätzen
      const br = {}; for (const c of this.d.getElementsByTagNameNS(S, 'col')) for (let i = +c.getAttribute('min'); i <= Math.min(+c.getAttribute('max'), 30); i++) br[i] = +c.getAttribute('width');
      let n = 1; const r = this.zeilen.get(z);
      for (const c of r.children) { const sp = spNr(c.getAttribute('r')); if ([...c.children].some(x => x.localName === 'f')) continue; n = Math.max(n, umbruch(String(this.wert(z, sp)), (br[sp] || 9) * 0.95)); }
      const pt = Math.max(min, n * 15 + 3); r.setAttribute('ht', pt); r.setAttribute('customHeight', '1');
    }
    verschieben(ab, um) {   // Zeilen ab „ab“ nach unten, mit verbundenen Zellen
      for (const z of [...this.zeilen.keys()].filter(z => z >= ab).sort((a, b) => b - a)) {
        const r = this.zeilen.get(z); this.zeilen.delete(z); r.setAttribute('r', z + um);
        for (const c of r.children) c.setAttribute('r', c.getAttribute('r').replace(/\d+/, z + um));
        this.zeilen.set(z + um, r);
      }
      for (const m of this.d.getElementsByTagNameNS(S, 'mergeCell')) { const ref = m.getAttribute('ref'); if (+ref.match(/\d+/)[0] >= ab) m.setAttribute('ref', ref.replace(/\d+/g, n => +n + um)); }
    }
    umfang() { const e = this.d.getElementsByTagNameNS(S, 'dimension')[0]; if (!e) return; const [a, b = a] = e.getAttribute('ref').split(':'); const max = Math.max(...this.zeilen.keys(), +b.match(/\d+/)[0]); e.setAttribute('ref', `${a}:${b.replace(/\d+/, max)}`); }
  }
  const text = n => [...n.getElementsByTagNameNS(S, 't')].filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  function umbruch(s, breite) { let n = 0; for (const abs of s.split('\n')) { let l = 0; n++; for (const w of abs.split(' ')) { if (l && l + 1 + w.length > breite) { n++; l = 0; } l += (l ? 1 : 0) + w.length; while (l > breite) { n++; l -= breite; } } } return n; }
  Mappe.prototype.strings = function () {
    if (this._s) return this._s;
    const d = this.doc('xl/sharedStrings.xml');
    return (this._s = d ? [...d.getElementsByTagNameNS(S, 'si')].map(text) : []);
  };

  // ---------- Öffnen und Aufbau prüfen ----------
  // Beliebige Excel-Datei zum Lesen öffnen, liefert eine Funktion Blattname → Blatt (genutzt von js/mpl.js)
  async function blaetter(blob) {
    let ein;
    try { ein = await Zip.lesen(blob); } catch (_) { throw new Error('Keine lesbare Excel-Datei (.xlsx).'); }
    const m = new Mappe(ein), wb = m.doc('xl/workbook.xml');
    if (!wb) throw new Error('Keine lesbare Excel-Datei (.xlsx).');
    const rel = m.beziehungen('xl/workbook.xml'), blaetter = {};   // Name → Pfad
    for (const s of wb.getElementsByTagNameNS(S, 'sheet')) { const z = rel[s.getAttributeNS(R, 'id')]; if (z && /worksheet$/.test(z.typ)) blaetter[s.getAttribute('name')] = z.ziel; }
    const blatt = n => blaetter[n] ? new Blatt(m, n, blaetter[n]) : null;
    return Object.assign(blatt, { m, namen: Object.keys(blaetter) });
  }
  async function oeffnen(blob) {
    const blatt = await blaetter(blob), { m, namen } = blatt;
    const passt = (b, z, kopf) => b && kopf.every((t, i) => b.text(z, i + 1) === t);
    const ein8 = blatt('Einstellungen');
    if (ein8 && ein8.text(8, 3).startsWith('GSV-')) {
      if (ein8.text(8, 3) !== 'GSV-2026.2') throw new Error(`Strukturversion ${ein8.text(8, 3)} wird nicht unterstützt. ${FEHLER}`);
      const zu = blatt('Zusatzdaten'), pr = blatt('Änderungsprotokoll');
      const vz = namen.filter(n => !['Einstellungen', 'Zusatzdaten', 'Änderungsprotokoll', 'Hinweise', 'Spaltenbeschreibung', 'Anleitung Einstellungen'].includes(n)).map(blatt).find(b => passt(b, 4, LANG));
      if (!vz || !passt(zu, 3, ZUSATZ) || !passt(pr, 2, PROTOKOLL)) throw new Error(FEHLER);
      return { form: 'lang', m, vz, zu, pr, ein: ein8, hin: blatt('Hinweise') };
    }
    for (const n of namen) {
      const b = blatt(n);
      for (let z = 1; z <= 20; z++) if (passt(b, z, KURZ)) return { form: 'kurz', m, vz: b, kopf: z };
    }
    throw new Error(FEHLER);
  }
  const FUSS = /^(Rot markierte|Rechtsgrundlage)/;
  function fuss(w) { for (const z of [...w.vz.zeilen.keys()].sort((a, b) => a - b)) if (z > w.kopf && FUSS.test(w.vz.text(z, 1))) return z; return Infinity; }

  // Inhalt: { form, kopf:{}, zeilen:[{z, …}], zusatz:{id:{z, …}}, listen:{}, intervall }
  function lesen(w) {
    const lang = w.form === 'lang', b = w.vz, sp = lang ? SP_LANG : SP_KURZ, zeilen = [], ende = lang ? Infinity : fuss(w), zusatz = {};
    for (const z of [...b.zeilen.keys()].sort((a, c) => a - c)) {
      if (z <= (lang ? 4 : w.kopf) || z >= ende) continue;
      const r = { z };
      for (const [f, s] of Object.entries(sp)) r[f] = lang && f === 'datum' ? b.datum(z, s) : b.text(z, s);
      if (!lang) Object.assign(r, ausStand(r.stand));
      else r.version = r.version.replace(',', '.');
      if (Object.entries(r).some(([f, v]) => f !== 'z' && f !== 'id' && v)) zeilen.push(r);
    }
    const kopf = lang ? { unternehmen: w.ein.text(3, 3), standort: w.ein.text(4, 3), verantwortlich: w.ein.text(5, 3), sifa: w.ein.text(7, 3) }
      : { unternehmen: b.text(3, 2), standort: b.text(3, 5), verantwortlich: b.text(4, 2) };
    const listen = { bereich: ['Lager', 'Werkstatt', 'Produktion', 'Labor', 'Reinigung', 'Instandhaltung'], menge: ['< 1 kg/L', '1 bis 10 kg/L', '10 bis 100 kg/L', '100 bis 1.000 kg/L', '> 1.000 kg/L'], bezug: ['max. vorhandene Menge', 'Jahresverbrauch'] };
    if (lang) {
      for (const [n, s] of [['bereich', 2], ['menge', 3], ['bezug', 4]]) { const l = []; for (let z = 13; z <= 72; z++) if (w.ein.text(z, s)) l.push(w.ein.text(z, s)); else break; if (l.length) listen[n] = l; }
      for (const z of w.zu.zeilen.keys()) if (z > 3 && w.zu.text(z, 1)) { const r = { z }; for (const [f, s] of Object.entries(SP_ZUSATZ)) r[f] = w.zu.text(z, s); zusatz[w.zu.text(z, 1)] = r; }
    }
    return { form: w.form, logo: logoAnker(w).length > 0, kopf, zeilen, zusatz, listen, intervall: lang ? +w.ein.wert(9, 3) || 3 : 3 };
  }

  // Text der Formel in Spalte R (Prüfhinweis)
  function pruefhinweis(r, intervall) {
    if (!r.name) return '';
    const alt = r.datum && (Date.now() - Date.parse(r.datum)) / 86400000 > intervall * 365;
    return (r.id ? '' : 'ID fehlt; ') + (r.clp ? '' : 'Einstufung fehlt; ') + (r.bereich ? '' : 'Arbeitsbereich fehlt; ') + (r.menge ? '' : 'Mengenbereich fehlt; ') + (r.bezug ? '' : 'Mengenbezug fehlt; ') + (r.datei ? '' : 'SDB-Verweis fehlt; ')
      + (!r.recht ? 'SDB-Rechtsrahmen fehlt; ' : r.recht !== 'EU (REACH)' ? 'kein EU-SDB; ' : '') + (!r.datum ? 'SDB-Datum fehlt; ' : alt ? 'SDB älter als Prüfintervall; ' : '')
      + (r.cmr === 'Ja' ? 'CMR: Expositionsverzeichnis § 10a prüfen; ' : r.cmr === 'Unklar' ? 'CMR unklar; ' : '');
  }

  // ---------- Schreiben ----------
  // plan: { kopf, stand (ISO), aendern:[{z, felder}], neu:[felder], zusatz:[{id, name, felder}], protokoll:[{…}] }
  // felder: name, hersteller, artikel, version, datum, recht, signal, ghs, clp, h, cmr, bereich, menge, bezug, datei (und id)
  async function schreiben(w, plan) {
    const lang = w.form === 'lang', b = w.vz, sp = lang ? SP_LANG : SP_KURZ, erste = lang ? 5 : w.kopf + 1;
    const vorher = lesen(w), fassung = [];
    const eintragen = (z, f) => {
      const o = { ...f };
      if (!lang && ('version' in o || 'datum' in o)) { const alt = ausStand(b.text(z, sp.stand)); o.stand = stand({ version: o.version ?? alt.version, datum: o.datum ?? alt.datum }); }
      b.zeile(z, erste);
      for (const [k, v] of Object.entries(o)) { if (!sp[k]) continue; b.setze(z, sp[k], lang && k === 'datum' && v ? seriell(v) : v); }
      fassung.push(z);
    };
    for (const a of plan.aendern) eintragen(a.z, a.felder);
    if (plan.neu.length) {
      let z = Math.max(erste - 1, ...vorher.zeilen.map(r => r.z)) + 1;
      if (lang && z + plan.neu.length - 1 > 1000) throw new Error('Das Verzeichnis ist voll (Formeln bis Zeile 1000).');
      if (!lang) { const f = fuss(w), frei = f - 1 - z; if (plan.neu.length > frei) b.verschieben(f, plan.neu.length - frei); }
      for (const f of plan.neu) {
        eintragen(z, f);
        // Kurzform: die Vorlage hat nur in den ersten Zeilen Rahmen, neue Produkte sehen überall gleich aus
        if (!lang) for (const c of b.zeilen.get(erste).children) if (c.hasAttribute('s')) { const q = spNr(c.getAttribute('r')); (b.zelle(z, q) || b.anlegen(z, q)).setAttribute('s', c.getAttribute('s')); }
        z++;
      }
    }
    for (const z of new Set(fassung)) b.hoehe(z, lang ? 30 : 15);
    b.umfang();

    const k = plan.kopf || {};
    if (lang) {
      const e = w.ein;
      for (const [f, z] of [['unternehmen', 3], ['standort', 4], ['verantwortlich', 5], ['sifa', 7]]) if (k[f] && k[f] !== e.text(z, 3)) e.setze(z, 3, k[f]);
      if (plan.stand) e.setze(6, 3, seriell(plan.stand));
      b.zwischenwert(2, 1, `Unternehmen: ${e.text(3, 3)}   |   Standort: ${e.text(4, 3)}   |   Verantwortlich: ${e.text(5, 3)}`);
      if (plan.stand) b.zwischenwert(2, 17, seriell(plan.stand));
      const zu = w.zu;
      for (const x of plan.zusatz) {
        let z = [...zu.zeilen.keys()].find(n => n > 3 && zu.text(n, 1) === x.id);
        if (!z) { z = 4; while (zu.text(z, 1)) z++; zu.zeile(z, 4); zu.setze(z, 1, x.id); }
        zu.zwischenwert(z, 2, x.name);
        for (const [f, v] of Object.entries(x.felder)) if (SP_ZUSATZ[f] && v) zu.setze(z, SP_ZUSATZ[f], v);
        zu.hoehe(z, 15);
      }
      zu.umfang();
      const p = w.pr; let z = 3; while ([1, 2, 3, 4].some(s => p.text(z, s))) z++;
      const muster = p.zeilen.has(3) && p.zelle(3, 1) && p.zelle(3, 1).hasAttribute('s') ? 3 : null;
      for (const x of plan.protokoll) {
        p.zeile(z, muster || z);
        if (!muster) for (let s = 1; s <= 9; s++) { const c = p.zelle(z, s) || p.anlegen(z, s), q = b.zelle(5, s === 1 ? 6 : 2); if (!c.hasAttribute('s') && q) c.setAttribute('s', q.getAttribute('s')); }
        [seriell(x.datum), x.id, x.name, x.vorgang, x.alt, x.neu, x.felder, x.datei, x.bemerkung].forEach((v, i) => p.setze(z, i + 1, v));
        p.hoehe(z, 15); z++;
      }
      p.umfang();
      const neu = lesen(w);
      for (const r of neu.zeilen) b.zwischenwert(r.z, 18, pruefhinweis(r, neu.intervall));
      bilder(w, neu.zeilen);
      const wb = w.m.doc('xl/workbook.xml'); let c = wb.getElementsByTagNameNS(S, 'calcPr')[0];
      if (c) c.setAttribute('fullCalcOnLoad', '1');
    } else {
      for (const [f, z, s] of [['unternehmen', 3, 2], ['standort', 3, 5], ['verantwortlich', 4, 2]]) if (k[f] && k[f] !== b.text(z, s)) b.setze(z, s, k[f]);
      if (plan.stand) b.setze(3, 8, de(plan.stand));
    }
    if (plan.logo !== undefined) logo(w, plan.logo);
    grautoene(w); beschreibung(w); if (lang) { anleitung(w); druckLang(w); } else druck(w);
    return w.m.blob();
  }

  // ---------- Grautöne statt Blau, Blatt „Spaltenbeschreibung“ (Marco 23.12.2026) ----------
  // Beides bei jedem Schreiben, damit auch ältere Verzeichnisse umgestellt werden. Ersetzt werden nur die Blautöne der Vorlagen,
  // eigene Farben des Betriebs bleiben. Gelb (Angaben des Betriebs) und Rot (fehlt) bleiben, sie haben eine Bedeutung.
  const GRAU = { '1F3864': '404040', '9BC2E6': 'BFBFBF', DDEBF7: 'E2E2E2', DCEAF7: 'F2F2F2', F7F9FA: 'F7F7F7' };
  function grautoene(w) {
    const st = w.m.doc('xl/styles.xml'); if (!st) return;
    for (const f of st.getElementsByTagNameNS(S, 'patternFill')) for (const c of f.children) { const v = (c.getAttribute('rgb') || '').toUpperCase(), g = GRAU[v.slice(-6)]; if (g) c.setAttribute('rgb', 'FF' + g); }
    if (w.hin) for (const z of w.hin.zeilen.keys()) if (w.hin.text(z, 1) === 'Farblogik' && w.hin.text(z, 2).startsWith('Blau:')) w.hin.setze(z, 2, 'Grau: Angaben aus dem Sicherheitsdatenblatt, Verwaltung und automatische Prüfung. Gelb: betriebliche Angaben, nur durch den Betrieb zu pflegen. Rot hinterlegt: fehlende Pflichtangabe.');
  }

  const BESCHR = 'Spaltenbeschreibung';
  const T = {
    name: 'Name des Produkts, wie er auf dem Etikett und im Sicherheitsdatenblatt (SDB) steht.',
    hersteller: 'Firma, die das Produkt herstellt oder liefert und das SDB bereitstellt. Ansprechpartner für ein neues SDB.',
    clp: 'Gefahrenklasse und Kategorie des Produkts in Kurzform nach der europäischen CLP-Verordnung. Beispiel: „Flam. Liq. 2“ bedeutet entzündbare Flüssigkeit, Kategorie 2. „Nicht eingestuft“ heißt, dass das SDB keine Einstufung als gefährlich nennt.',
    h: 'Nummern der Gefahrenhinweise. H2.. steht für physikalische Gefahren (z. B. Brand), H3.. für Gesundheitsgefahren, H4.. für Umweltgefahren. EUH sind ergänzende Hinweise. Beispiel: H225 = Flüssigkeit und Dampf leicht entzündbar. Der volle Wortlaut steht im SDB.',
    cmr: 'Gibt an, ob das Produkt als krebserzeugend, keimzellmutagen oder reproduktionstoxisch der Kategorie 1A oder 1B eingestuft ist. Bei „Ja“ gelten besondere Schutzpflichten. Bitte die Fachkraft für Arbeitssicherheit ansprechen.',
    bereich: 'Wo im Betrieb Beschäftigte mit dem Produkt in Kontakt kommen können, z. B. Werkstatt oder Lager.',
    menge: 'Ungefähre Menge des Produkts im Betrieb als Spanne, z. B. 1 bis 10 kg/L. Eine genaue Zahl ist nicht nötig.',
    datei: 'Dateiname oder Ablageort des zugehörigen SDB. Dort stehen alle Einzelheiten zu Gefahren, Schutzmaßnahmen und Erster Hilfe.',
  };
  const SDB = 'Sicherheitsdatenblatt', BETR = 'Betrieb', AUTO = 'automatisch';
  // [Überschrift, Erklärung, Herkunft, Pflichtangabe nach § 6 Abs. 12 GefStoffV]
  const TEXTE = {
    lang: [['Blatt „Gefahrstoffverzeichnis“', [
      [LANG[0], 'Laufende Nummer des Produkts. Sie bleibt gleich und verbindet die Tabellenblätter miteinander. Bitte nicht ändern.', AUTO],
      [LANG[1], T.name, SDB, 1], [LANG[2], T.hersteller, SDB],
      [LANG[3], 'Artikelnummer des Lieferanten und, falls vorhanden, der UFI. Der UFI ist ein 16-stelliger Code auf dem Etikett, mit dem der Giftnotruf die Rezeptur erkennt.', SDB],
      [LANG[4], 'Versionsnummer des vorliegenden SDB.', SDB], [LANG[5], 'Datum, an dem dieses SDB erstellt oder überarbeitet wurde. Ältere SDB sollten beim Lieferanten auf Aktualität geprüft werden.', SDB],
      [LANG[6], 'Recht, nach dem das SDB erstellt wurde. Für Betriebe in Deutschland soll hier „EU (REACH)“ stehen. Bei „CH (ChemV)“ liegt ein Schweizer SDB vor, dann bitte das deutsche anfordern.', SDB],
      [LANG[7], 'Kennzeichnung auf dem Etikett: „Gefahr“ steht für schwerwiegende, „Achtung“ für weniger schwerwiegende Gefahren. „kein“ bedeutet, dass kein Signalwort vorgeschrieben ist.', SDB],
      [LANG[8], 'Nummern der Gefahrensymbole (rot umrandete Rauten) auf dem Etikett. Die Bedeutung steht im Blatt „Hinweise“.', SDB],
      [LANG[9], 'Die gleichen Gefahrensymbole als Bild.', AUTO], [LANG[10], T.clp, SDB, 1], [LANG[11], T.h, SDB, 1], [LANG[12], T.cmr, SDB],
      [LANG[13], T.bereich, BETR, 1], [LANG[14], T.menge, BETR, 1], [LANG[15], 'Sagt, worauf sich die Menge bezieht: auf die höchstens vorhandene Menge oder auf den Verbrauch im Jahr.', BETR],
      [LANG[16], T.datei, SDB, 1], [LANG[17], 'Zeigt an, was noch fehlt oder geprüft werden sollte, z. B. eine fehlende Angabe oder ein altes SDB. Leer bedeutet, dass die automatische Prüfung nichts gefunden hat. Bitte nicht überschreiben.', AUTO]]],
    ['Blatt „Zusatzdaten“ (freiwillige Angaben)', [
      ['ID', 'Gleiche Nummer wie im Gefahrstoffverzeichnis.', AUTO], ['Produkt (automatisch)', 'Produktname, wird aus dem Gefahrstoffverzeichnis übernommen.', AUTO],
      ['Tätigkeit / Verwendung', 'Wofür das Produkt verwendet wird.', 'Sicherheitsdatenblatt oder Betrieb'], ['Lagerort', 'Wo das Produkt gelagert wird, z. B. Gefahrstoffschrank Halle 1.', BETR],
      ['Lagerklasse TRGS 510', 'Einteilung für die Lagerung. Sie zeigt, welche Produkte zusammen gelagert werden dürfen und welche getrennt werden müssen.', 'Sicherheitsdatenblatt, sonst aus der Einstufung abgeleitet'],
      ['WGK', 'Wassergefährdungsklasse: 1 = schwach, 2 = deutlich, 3 = stark wassergefährdend, nwg = nicht wassergefährdend, awg = allgemein wassergefährdend.', SDB],
      ['UN-Nr.', 'Vierstellige Nummer für den Transport als Gefahrgut. „kein Gefahrgut“, wenn das SDB dies so angibt.', SDB],
      ['Flammpunkt °C', 'Niedrigste Temperatur, bei der sich über der Flüssigkeit ein entzündbares Gemisch bilden kann. Je niedriger der Wert, desto leichter entzündbar.', SDB],
      ['AGW vorhanden', '„ja“, wenn für einen Inhaltsstoff ein Arbeitsplatzgrenzwert gilt, also eine Höchstkonzentration in der Luft am Arbeitsplatz. Die Werte stehen, soweit bekannt, in der Spalte Bemerkung.', 'Sicherheitsdatenblatt und TRGS 900'],
      ['Gefährdungsbeurteilung (Stand)', 'Datum der Gefährdungsbeurteilung für die Tätigkeit mit diesem Produkt.', BETR], ['Betriebsanweisung (Stand)', 'Datum der Betriebsanweisung für dieses Produkt.', BETR],
      ['Letzte Unterweisung', 'Datum, an dem die Beschäftigten zuletzt zu diesem Produkt unterwiesen wurden.', BETR],
      ['Substitutionsprüfung (Datum / Ergebnis)', 'Wann geprüft wurde, ob ein weniger gefährliches Produkt verwendet werden kann, und mit welchem Ergebnis.', BETR],
      ['Arbeitsmedizinische Vorsorge', 'Ob für die Tätigkeit arbeitsmedizinische Vorsorge vorgesehen ist. Bitte mit dem Betriebsarzt klären.', BETR],
      ['Bemerkung', 'Ergänzende Hinweise, z. B. Grenzwerte und Quellen.', 'verschieden']]],
    ['Weitere Blätter', [
      ['Einstellungen', 'Angaben zum Unternehmen und die Auswahllisten für die Tabelle.', BETR], ['Änderungsprotokoll', 'Zeigt, wann welches Produkt neu aufgenommen, aktualisiert oder entfernt wurde.', AUTO],
      ['Hinweise', 'Regeln zur Nutzung, Bedeutung der Gefahrensymbole und Rechtsgrundlagen.', 'feststehend'],
      ['Anleitung Einstellungen', 'Schritt für Schritt erklärt: Was im Blatt „Einstellungen“ eingetragen und geändert werden darf.', 'feststehend']]]],
    kurz: [['Blatt „Gefahrstoffverzeichnis“', [
      [KURZ[0], T.name, SDB, 1], [KURZ[1], T.hersteller, SDB], [KURZ[2], 'Version und Datum des vorliegenden SDB. Ältere SDB sollten beim Lieferanten auf Aktualität geprüft werden.', SDB],
      [KURZ[3], T.clp, SDB, 1], [KURZ[4], T.h, SDB, 1], [KURZ[5], T.cmr, SDB], [KURZ[6], T.bereich, BETR, 1], [KURZ[7], T.menge, BETR, 1], [KURZ[8], T.datei, SDB, 1]]]],
  };
  // Textblatt am Ende der Mappe anfügen. zeilen: [Art, …]; Art titel | text | gruppe gehen über die ganze Breite,
  // kopf | zeile haben eine Zelle je Spalte, bei breit und kopfbreit reicht die dritte bis zum Ende. Zelle: Text oder [Text, Format].
  function textblatt(w, name, breiten, zeilen) {
    const m = w.m, wb = m.doc('xl/workbook.xml'), blaetter = wb.getElementsByTagNameNS(S, 'sheets')[0];
    if ([...blaetter.children].some(b => b.getAttribute('name') === name)) return false;   // schon da, Ergänzungen des Betriebs bleiben
    const F = formate(w); if (!F) return false;
    const reihen = [], verb = [], summe = breiten.reduce((a, b) => a + b, 0), x = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    for (const [art, ...z] of zeilen) {
      const nr = reihen.length + 1, ganz = ['titel', 'text', 'gruppe'].includes(art);
      const zellen = breiten.map((_, i) => ganz ? [i ? '' : z[0], art] : Array.isArray(z[i]) ? z[i] : [z[i] ?? '', /^kopf/.test(art) ? 'kopf' : 'zelle']);
      const breit = /breit$/.test(art), rest = summe - breiten[0] - breiten[1];
      const n = Math.max(...zellen.map(([t], i) => umbruch(String(t), (ganz ? summe : breit && i === 2 ? rest : breiten[i]) * 0.92)));
      if (breit) verb.push(`C${nr}:${bst(breiten.length)}${nr}`);
      if (ganz) verb.push(`A${nr}:${bst(breiten.length)}${nr}`);
      reihen.push(`<row r="${nr}" ht="${art === 'titel' ? 24 : n * 13.5 + 5}" customHeight="1">${zellen.map(([t, f], i) => `<c r="${bst(i + 1)}${nr}" s="${F[f]}"${t === '' ? '/>' : ` t="inlineStr"><is><t xml:space="preserve">${x(t)}</t></is></c>`}`).join('')}</row>`);
    }
    let nr = 1; while (m.hat(`xl/worksheets/sheet${nr}.xml`)) nr++;
    const pfad = `xl/worksheets/sheet${nr}.xml`;
    m.neu(pfad, `<worksheet xmlns="${S}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${bst(breiten.length)}${reihen.length}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${breiten.map((b, i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"/>`).join('')}</cols><sheetData>${reihen.join('')}</sheetData><mergeCells count="${verb.length}">${verb.map(v => `<mergeCell ref="${v}"/>`).join('')}</mergeCells><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`);
    const ct = m.doc('[Content_Types].xml'), o = ct.createElementNS(CT, 'Override');
    o.setAttribute('PartName', '/' + pfad); o.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'); ct.documentElement.appendChild(o);
    const b = wb.createElementNS(S, 'sheet'); b.setAttribute('name', name);
    b.setAttribute('sheetId', 1 + Math.max(...[...blaetter.children].map(s => +s.getAttribute('sheetId'))));
    b.setAttributeNS(R, 'r:id', m.beziehungDazu('xl/workbook.xml', 'worksheet', pfad)); blaetter.appendChild(b);
    return true;
  }
  function formate(w) {   // Zellformate der Textblätter, je Mappe einmal angehängt
    if (w.formate) return w.formate;
    const st = w.m.doc('xl/styles.xml'); if (!st) return null;
    const dazu = (liste, xml) => {   // Format anhängen -> Index
      const l = st.getElementsByTagNameNS(S, liste)[0], d = new DOMParser().parseFromString(`<x xmlns="${S}">${xml}</x>`, 'application/xml');
      l.appendChild(st.importNode(d.documentElement.firstElementChild, true)); l.setAttribute('count', l.children.length); return l.children.length - 1;
    };
    const schrift = (gr, fett, farbe) => dazu('fonts', `<font>${fett ? '<b/>' : ''}<sz val="${gr}"/><color rgb="FF${farbe}"/><name val="${w.form === 'lang' ? 'Arial' : 'Carlito'}"/></font>`);
    const flaeche = f => dazu('fills', `<fill><patternFill patternType="solid"><fgColor rgb="FF${f}"/><bgColor indexed="64"/></patternFill></fill>`);
    const li = s => `<${s} style="thin"><color rgb="FFA6A6A6"/></${s}>`, rahmen = dazu('borders', `<border>${['left', 'right', 'top', 'bottom'].map(li).join('')}<diagonal/></border>`);
    const xf = (font, fill, border) => dazu('cellXfs', `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`);
    const norm10 = schrift(10, 0, '000000'), fett10 = schrift(10, 1, '000000');
    return (w.formate = { titel: xf(schrift(14, 1, 'FFFFFF'), flaeche('404040'), 0), text: xf(norm10, 0, 0), gruppe: xf(fett10, flaeche('BFBFBF'), rahmen), kopf: xf(fett10, flaeche('E2E2E2'), rahmen), fett: xf(fett10, 0, rahmen), zelle: xf(norm10, 0, rahmen), betrieb: xf(norm10, flaeche('FFF2CC'), rahmen) });
  }

  function beschreibung(w) {
    const z = [['titel', 'SPALTENBESCHREIBUNG'], ['text', 'Dieses Blatt erklärt, was in den einzelnen Spalten steht und woher die Angaben kommen. Gelb hinterlegt sind Angaben, die nur der Betrieb machen kann. „Pflicht“ kennzeichnet die Mindestangaben nach § 6 Abs. 12 Gefahrstoffverordnung (GefStoffV). SDB ist die Abkürzung für Sicherheitsdatenblatt. Rot hinterlegte Felder im Verzeichnis zeigen fehlende Angaben oder besondere Gefahren.']];
    for (const [titel, zeilen] of TEXTE[w.form]) {
      const sp = !/^Weitere/.test(titel);
      z.push(['gruppe', titel], ['kopf', sp ? 'Spalte' : '', sp ? 'Überschrift' : 'Blatt', 'Was steht hier?', 'Woher kommt die Angabe?', sp ? 'Pflicht' : '']);
      zeilen.forEach(([t, erkl, her, pf], i) => z.push(['zeile', sp ? bst(i + 1) : '', [t, 'fett'], erkl, [her, her === BETR ? 'betrieb' : 'zelle'], pf ? 'Pflicht' : '']));
    }
    textblatt(w, BESCHR, [9, 32, 82, 28, 13], z);
  }

  // Handlungsanleitung zum Blatt „Einstellungen“ der langen Form (Marco 23.12.2026). Zellen, Listenbereiche und Wirkungen
  // entsprechen den Formeln, Namen (L_…) und Gültigkeitslisten der Vorlage GSV-2026.2; bei einer neuen Struktur hier anpassen.
  const ANLEITUNG = (() => {
    const g = t => [t, 'betrieb'], f = t => [t, 'fett'], NEIN = 'Nein, bitte nicht ändern.', nurWahl = 'Nein. Nur auswählen, die Liste nicht ändern.';
    const schritt = (n, t, x) => ['breit', String(n), f(t), x];
    return [
      ['titel', 'ANLEITUNG ZUM BLATT „EINSTELLUNGEN“'],
      ['text', 'Im Blatt „Einstellungen“ stehen die Angaben zu Ihrem Unternehmen und die Auswahllisten für die anderen Blätter. Sie füllen es einmal am Anfang aus und ändern es nur, wenn sich im Betrieb etwas ändert. Gelb hinterlegt sind hier die Felder, die Sie selbst ausfüllen oder anpassen dürfen. SDB ist die Abkürzung für Sicherheitsdatenblatt.'],
      ['gruppe', '1. So gehen Sie vor'], ['kopfbreit', 'Schritt', 'Aufgabe', 'Was ist zu tun?'],
      schritt(1, 'Unternehmen eintragen', 'Blatt „Einstellungen“ öffnen. In C3 bis C5 Unternehmen, Standort und die verantwortliche Person eintragen, in C7 die Fachkraft für Arbeitssicherheit (SiFa) oder eine andere fachkundige Person.'),
      schritt(2, 'Arbeitsbereiche anpassen', 'In B13 bis B72 stehen Beispiele wie Lager oder Werkstatt. Durch die Bezeichnungen ersetzen, die in Ihrem Betrieb üblich sind, und fehlende Bereiche direkt darunter ergänzen.'),
      schritt(3, 'Mengenbereiche prüfen', 'Die fünf Mengenklassen in C13 bis C17 passen für die meisten Betriebe. Nur ändern, wenn Sie andere Klassen brauchen, am besten nach Rücksprache mit der SiFa.'),
      schritt(4, 'Verzeichnis ausfüllen', 'Zum Blatt „Gefahrstoffverzeichnis“ wechseln. In den gelben Spalten N, O und P eine Zelle anklicken, auf den kleinen Pfeil rechts neben der Zelle klicken und den passenden Eintrag auswählen.'),
      schritt(5, 'Kontrollieren', 'Spalte R „Prüfhinweis“ lesen. Dort steht, welche Angaben noch fehlen. Rot hinterlegte Felder sind noch auszufüllen.'),
      schritt(6, 'Stand aktualisieren', 'Nach eigenen Änderungen in C6 das aktuelle Datum eintragen und die Änderung im Blatt „Änderungsprotokoll“ festhalten. Datei speichern.'),
      ['gruppe', '2. Angaben zum Unternehmen (Zellen C3 bis C9)'], ['kopf', 'Zelle', 'Feld', 'Was trage ich ein?', 'Wo wirkt es sich aus?', 'Darf ich das ändern?'],
      ['zeile', 'C3', f('Unternehmen'), 'Vollständiger Firmenname, z. B. Muster Spedition GmbH.', 'Erscheint in der Kopfzeile des Gefahrstoffverzeichnisses.', g('Ja')],
      ['zeile', 'C4', f('Standort'), 'Anschrift oder Name des Standorts, für den dieses Verzeichnis gilt. Bei mehreren Standorten empfiehlt sich je Standort eine eigene Datei.', 'Erscheint in der Kopfzeile des Gefahrstoffverzeichnisses.', g('Ja')],
      ['zeile', 'C5', f('Verantwortlich'), 'Name der Person, die im Betrieb für das Verzeichnis zuständig ist und es aktuell hält, z. B. Betriebsleitung oder Gefahrstoffbeauftragte.', 'Erscheint in der Kopfzeile des Gefahrstoffverzeichnisses.', g('Ja')],
      ['zeile', 'C6', f('Stand (Datum)'), 'Datum der letzten Änderung in der Form TT.MM.JJJJ, z. B. 15.03.2027.', 'Erscheint oben rechts im Gefahrstoffverzeichnis. Wird das Verzeichnis durch Ihre SiFa aktualisiert, ist das Datum bereits gesetzt.', g('Ja, nach jeder eigenen Änderung')],
      ['zeile', 'C7', f('Fachkundige Person / SiFa'), 'Name der Person, die bei Gefahrstoffen fachkundig berät, in der Regel die Fachkraft für Arbeitssicherheit.', 'Steht nur in diesem Blatt und dient als Ansprechpartner.', g('Ja')],
      ['zeile', 'C8', f('Strukturversion'), 'Nichts eintragen. Der Wert GSV-2026.2 kennzeichnet den Aufbau der Datei.', 'Wird der Wert geändert oder gelöscht, kann das Verzeichnis später nicht mehr automatisch aktualisiert werden.', NEIN],
      ['zeile', 'C9', f('Prüfintervall SDB in Jahren'), 'Zahl der Jahre, nach denen ein SDB auf Aktualität geprüft werden soll. Voreingestellt sind 3 Jahre. Das ist eine interne Festlegung und keine gesetzliche Frist. Nur eine Zahl eintragen, ohne das Wort „Jahre“.', 'Ist ein SDB älter, erscheint in Spalte R „SDB älter als Prüfintervall“. Dann beim Lieferanten nach einer neuen Fassung fragen. Bleibt das Feld leer, wird jedes ältere SDB gemeldet.', g('Ja, nach Rücksprache mit der SiFa')],
      ['gruppe', '3. Auswahllisten (ab Zeile 13)'], ['kopf', 'Zellen', 'Liste', 'Was bedeuten die Einträge?', 'Wo wird die Liste verwendet?', 'Darf ich das ändern?'],
      ['zeile', 'B13 bis B72', f('Arbeitsbereiche'), 'Bereiche, in denen Beschäftigte mit Gefahrstoffen in Kontakt kommen können. Bis zu 60 Einträge sind möglich.', 'Gefahrstoffverzeichnis, Spalte N. Mehrere Bereiche mit Semikolon trennen, z. B. Lager; Werkstatt. Excel zeigt dann einen Hinweis, den Sie mit OK bestätigen können.', g('Ja, ändern und ergänzen')],
      ['zeile', 'C13 bis C17', f('Mengenbereiche'), 'Mengenklassen für die Menge im Betrieb. Feststoffe in kg, Flüssigkeiten in L. Die Klassen sind ein Vorschlag und nicht gesetzlich vorgegeben.', 'Gefahrstoffverzeichnis, Spalte O.', g('Ja, die fünf Texte dürfen geändert werden. Eine sechste Klasse in C18 erscheint nicht in der Auswahl.')],
      ['zeile', 'D13 bis D14', f('Mengenbezug'), '„max. vorhandene Menge“: so viel ist höchstens gleichzeitig im Betrieb. „Jahresverbrauch“: so viel wird in einem Jahr verbraucht.', 'Gefahrstoffverzeichnis, Spalte P.', nurWahl],
      ['zeile', 'E13 bis E15', f('CMR'), '„Ja“: Produkt ist als krebserzeugend, keimzellmutagen oder reproduktionstoxisch Kategorie 1A oder 1B eingestuft. „Nein“: ist es nicht. „Unklar“: muss noch geklärt werden.', 'Gefahrstoffverzeichnis, Spalte M. „Ja“ wird rot hinterlegt. „Ja“ und „Unklar“ lösen in Spalte R einen Prüfhinweis aus.', nurWahl],
      ['zeile', 'F13 bis F15', f('Signalwort'), '„Gefahr“, „Achtung“ oder „kein“, wie im SDB und auf dem Etikett angegeben.', 'Gefahrstoffverzeichnis, Spalte H.', nurWahl],
      ['zeile', 'G13 bis G15', f('SDB-Rechtsrahmen'), '„EU (REACH)“: europäisches SDB, für Betriebe in Deutschland richtig. „CH (ChemV)“: Schweizer SDB. „Sonstiges“: anderes Land.', 'Gefahrstoffverzeichnis, Spalte G. Bei allem außer „EU (REACH)“ erscheint in Spalte R „kein EU-SDB“. Dann beim Lieferanten das deutsche SDB anfordern.', nurWahl],
      ['zeile', 'H13 bis H15', f('Ja/Nein'), '„ja“: Es gibt einen Arbeitsplatzgrenzwert. „nein“: Es gibt keinen. „prüfen“: noch offen.', 'Zusatzdaten, Spalte I „AGW vorhanden“.', nurWahl],
      ['zeile', 'I13 bis I16', f('Vorsorge ArbMedVV'), 'Arbeitsmedizinische Vorsorge nach der Verordnung zur arbeitsmedizinischen Vorsorge. „Pflichtvorsorge“: Die Tätigkeit darf nur ausgeübt werden, wenn die Vorsorge stattgefunden hat. „Angebotsvorsorge“: Der Arbeitgeber muss sie anbieten, die Teilnahme ist freiwillig. Welche Vorsorge gilt, bitte mit dem Betriebsarzt klären.', 'Zusatzdaten, Spalte N.', nurWahl],
      ['zeile', 'J13 bis J36', f('Lagerklassen TRGS 510'), 'Einteilung der Gefahrstoffe für die Lagerung. Die Bedeutung der Kürzel steht unten in Abschnitt 5.', 'Zusatzdaten, Spalte E.', nurWahl],
      ['zeile', 'K13 bis K17', f('WGK'), 'Wassergefährdungsklasse: nwg = nicht wassergefährdend, WGK 1 = schwach, WGK 2 = deutlich, WGK 3 = stark, awg = allgemein wassergefährdend.', 'Zusatzdaten, Spalte F.', nurWahl],
      ['gruppe', '4. Beispiele und häufige Fragen'], ['kopfbreit', '', 'Frage', 'Antwort'],
      ...[['Wie ergänze ich einen Arbeitsbereich?', 'In Spalte B die erste leere Zelle unter dem letzten Eintrag anklicken, z. B. B19, den Namen eintippen, z. B. Waschhalle, und mit Enter bestätigen. Der neue Bereich steht sofort in der Auswahl der Spalte N. Bitte keine leere Zeile dazwischen lassen.'],
        ['Wie lösche ich einen Arbeitsbereich?', 'Den Eintrag überschreiben oder den letzten Eintrag an seine Stelle setzen, damit keine Lücke entsteht. Nur den Inhalt löschen (Taste Entf), nicht die ganze Zeile. Sonst verschwinden auch die Einträge der anderen Listen in dieser Zeile.'],
        ['Ich habe einen Eintrag umbenannt. Was passiert mit der Tabelle?', 'Bereits ausgewählte Einträge im Gefahrstoffverzeichnis ändern sich nicht von selbst. Bitte dort einmal neu auswählen.'],
        ['Kann ich auch etwas eintippen, das nicht in der Liste steht?', 'Ja, die meisten Felder lassen das ohne Warnung zu. Bitte trotzdem die Listeneinträge verwenden. Bei CMR und SDB-Rechtsrahmen arbeitet der Prüfhinweis nur mit der genauen Schreibweise richtig.'],
        ['Was darf ich auf keinen Fall tun?', 'Im Blatt „Einstellungen“ keine Zeilen oder Spalten einfügen, löschen oder verschieben. Das Blatt nicht umbenennen und nicht löschen. Die Strukturversion in C8 nicht ändern.'],
      ].map(([a, b]) => ['breit', '', f(a), b]),
      ['gruppe', '5. Bedeutung der Lagerklassen (TRGS 510)'], ['kopfbreit', 'Klasse', 'Hinweis', 'Kurz erklärt'],
      ...[['1', 'Explosive Gefahrstoffe'], ['2A', 'Gase (ohne Aerosolpackungen und Feuerzeuge)'], ['2B', 'Aerosolpackungen (Spraydosen) und Feuerzeuge'], ['3', 'Entzündbare Flüssigkeiten'],
        ['4.1A', 'Sonstige explosionsgefährliche Gefahrstoffe'], ['4.1B', 'Entzündbare feste Gefahrstoffe'], ['4.2', 'Pyrophore oder selbsterhitzungsfähige Gefahrstoffe, können sich an der Luft selbst entzünden'], ['4.3', 'Gefahrstoffe, die bei Berührung mit Wasser entzündbare Gase bilden'],
        ['5.1A', 'Stark oxidierende Gefahrstoffe'], ['5.1B', 'Oxidierende Gefahrstoffe'], ['5.1C', 'Ammoniumnitrat und ammoniumnitrathaltige Zubereitungen'], ['5.2', 'Organische Peroxide und selbstzersetzliche Gefahrstoffe'],
        ['6.1A', 'Brennbar, akut toxisch Kategorie 1 oder 2 (sehr giftig)'], ['6.1B', 'Nicht brennbar, akut toxisch Kategorie 1 oder 2 (sehr giftig)'], ['6.1C', 'Brennbar, akut toxisch Kategorie 3 (giftig) oder chronisch wirkend'], ['6.1D', 'Nicht brennbar, akut toxisch Kategorie 3 (giftig) oder chronisch wirkend'],
        ['6.2', 'Ansteckungsgefährliche Stoffe'], ['7', 'Radioaktive Stoffe'], ['8A', 'Brennbare ätzende Gefahrstoffe'], ['8B', 'Nicht brennbare ätzende Gefahrstoffe'],
        ['10', 'Brennbare Flüssigkeiten, die in keine der Klassen 1 bis 8 fallen'], ['11', 'Brennbare Feststoffe, die in keine der Klassen 1 bis 8 fallen'], ['12', 'Nicht brennbare Flüssigkeiten'], ['13', 'Nicht brennbare Feststoffe'],
      ].map(([a, b]) => ['breit', f(a), +a >= 10 ? 'ohne Klasse 1 bis 8' : a === '6.2' || a === '7' ? 'eigene Vorschriften' : '', b]),
      ['text', 'Eine Lagerklasse 9 gibt es nicht. Maßgeblich ist die Angabe im SDB. Welche Klassen zusammen gelagert werden dürfen, regelt die Zusammenlagerungstabelle der TRGS 510. Fragen dazu beantwortet Ihre Fachkraft für Arbeitssicherheit.'],
    ];
  })();
  function anleitung(w) {
    if (textblatt(w, 'Anleitung Einstellungen', [13, 32, 70, 48, 32], ANLEITUNG) && !w.ein.text(1, 4)) w.ein.setze(1, 4, 'Ausführliche Anleitung: Blatt „Anleitung Einstellungen“');
  }

  // Spalte „Piktogramme (Bild)“: bei jedem Schreiben neu gesetzt, Bilder aus dem Blatt Hinweise der Vorlage
  function bilder(w, zeilen) {
    const m = w.m, quelle = {};
    if (w.hin) {
      const z = Object.values(m.beziehungen(w.hin.pfad)).find(r => /\/drawing$/.test(r.typ));
      if (z) {
        const rel = m.beziehungen(z.ziel);
        for (const a of ankerListe(m.doc(z.ziel))) { const g = w.hin.text(a.zeile + 1, 1); if (/^GHS0\d$/.test(g) && rel[a.bild]) quelle[g] = rel[a.bild].ziel; }
      }
    }
    const da = Object.values(m.beziehungen(w.vz.pfad)).find(r => /\/drawing$/.test(r.typ));
    const noetig = zeilen.some(r => r.ghs);
    if (!da && (!noetig || !Object.keys(quelle).length)) return;
    const pfad = zeichnung(w);
    const d = m.doc(pfad), ids = [];
    for (const a of ankerListe(d)) if (a.spalte === 9 && a.zeile >= 4 && a.bild) a.el.remove();
    for (const c of d.getElementsByTagNameNS(XDR, 'cNvPr')) ids.push(+c.getAttribute('id') || 0);
    let id = Math.max(0, ...ids);
    for (const r of zeilen) {
      (String(r.ghs || '').match(/GHS0\d/g) || []).filter(g => quelle[g]).forEach((g, i) => {
        const x = 19050 + i * 342900, z = r.z - 1, rid = m.beziehungDazu(pfad, 'image', quelle[g]); id++;
        const f = new DOMParser().parseFromString(`<xdr:twoCellAnchor xmlns:xdr="${XDR}" xmlns:a="${DML}" xmlns:r="${R}" editAs="oneCell"><xdr:from><xdr:col>9</xdr:col><xdr:colOff>${x}</xdr:colOff><xdr:row>${z}</xdr:row><xdr:rowOff>19050</xdr:rowOff></xdr:from><xdr:to><xdr:col>9</xdr:col><xdr:colOff>${x + 323850}</xdr:colOff><xdr:row>${z}</xdr:row><xdr:rowOff>342900</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${g} ${r.id || z}" descr="${g}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>`, 'application/xml');
        d.documentElement.appendChild(d.importNode(f.documentElement, true));
      });
    }
  }
  // Zeichnungsebene des Verzeichnisblatts, bei Bedarf neu
  // ---------- Druck ----------
  const DANACH = ['rowBreaks', 'colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags', 'drawing', 'legacyDrawing', 'legacyDrawingHF', 'drawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];
  const RAND = { left: '0.25', right: '0.25', top: '0.4', bottom: '0.5', header: '0.2', footer: '0.25' }, BREITE_PT = (11.69 - 0.5) * 72;
  const kind = (b, n) => [...b.d.documentElement.children].find(x => x.localName === n);
  function element(b, n, attr = {}) {   // Reihenfolge im Blatt ist vorgeschrieben: pageMargins, pageSetup, headerFooter, dann der Rest
    let e = kind(b, n); const folge = ['pageMargins', 'pageSetup', 'headerFooter', ...DANACH];
    if (!e) { e = b.d.createElementNS(S, n); const spaeter = folge.slice(folge.indexOf(n) + 1); b.d.documentElement.insertBefore(e, [...b.d.documentElement.children].find(x => spaeter.includes(x.localName)) || null); }
    for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
    return e;
  }
  function anpassen(b, an) {   // Schalter „An Seite anpassen“; ohne Angabe nur lesen
    let sp = kind(b, 'sheetPr'), ps = sp && [...sp.children].find(x => x.localName === 'pageSetUpPr');
    if (an === undefined) return !!ps && /^(1|true)$/.test(ps.getAttribute('fitToPage') || '');
    if (!sp) { sp = b.d.createElementNS(S, 'sheetPr'); b.d.documentElement.insertBefore(sp, b.d.documentElement.firstElementChild); }
    if (!ps) { ps = b.d.createElementNS(S, 'pageSetUpPr'); sp.appendChild(ps); }
    ps.setAttribute('fitToPage', an ? '1' : '0');
  }
  function seite(b, attr) {
    element(b, 'pageMargins', RAND);
    const s = element(b, 'pageSetup');
    for (const k of ['scale', 'fitToWidth', 'fitToHeight', 'pageOrder']) s.removeAttribute(k);
    s.removeAttributeNS(R, 'id');   // alte Druckereinstellung würde die neue überstimmen
    for (const [k, v] of Object.entries({ paperSize: 9, orientation: 'landscape', ...attr })) s.setAttribute(k, v);
    if (!kind(b, 'headerFooter')) { const f = b.d.createElementNS(S, 'oddFooter'); f.textContent = '&L&A&RSeite &P von &N'; element(b, 'headerFooter').appendChild(f); }
  }
  const einBreit = b => { anpassen(b, true); seite(b, { fitToWidth: 1, fitToHeight: 0 }); };
  function druckname(w, b, name, wert) {   // Druckbereich oder Drucktitel; wert(alt) -> neuer Bezug ohne Blattname, mehrere als Liste
    const wb = w.m.doc('xl/workbook.xml'), blaetter = wb.getElementsByTagNameNS(S, 'sheets')[0], nr = String([...blaetter.children].findIndex(x => x.getAttribute('name') === b.name));
    let dn = wb.getElementsByTagNameNS(S, 'definedNames')[0];
    if (!dn) { dn = wb.createElementNS(S, 'definedNames'); let vor = blaetter.nextElementSibling; while (vor && ['functionGroups', 'externalReferences'].includes(vor.localName)) vor = vor.nextElementSibling; blaetter.parentNode.insertBefore(dn, vor); }
    let e = [...dn.children].find(x => x.getAttribute('name') === name && x.getAttribute('localSheetId') === nr);
    const neu = wert(e ? e.textContent : ''); if (!neu) return;
    if (!e) { e = wb.createElementNS(S, 'definedName'); e.setAttribute('name', name); e.setAttribute('localSheetId', nr); dn.appendChild(e); }
    e.textContent = [].concat(neu).map(r => `'${b.name.replace(/'/g, "''")}'!${r}`).join(',');
  }
  // Kurzform: A4 quer, eine Seite breit, Spaltenköpfe auf jeder Seite, Seitenzahl (Marco 23.12.2026). Die Vorlage hat keine
  // Druckeinstellung; hat der Betrieb selbst schon eine Anpassung an die Seite gewählt, bleibt sie.
  function druck(w) {
    if (anpassen(w.vz)) return;
    einBreit(w.vz);
    druckname(w, w.vz, '_xlnm.Print_Titles', alt => alt ? null : `$${w.kopf - 1}:$${w.kopf}`);
  }
  // Langform: 18 Spalten wären auf einer A4-Breite nur etwa 4 pt groß. Deshalb zwei Seiten nebeneinander, getrennt nach der
  // CLP-Einstufung, ID und Produktname auf beiden. Umgestellt werden nur Blätter mit den Seitenrändern der Vorlage (0,75 Zoll),
  // eigene Druckeinstellungen des Betriebs bleiben. Der Druckbereich folgt immer der Zahl der Zeilen.
  function druckLang(w) {
    const unberuehrt = b => { const r = kind(b, 'pageMargins'); return !r || +r.getAttribute('left') === 0.75; };
    const b = w.vz, TEIL = 11, letzte = (x, ab, sp) => Math.max(ab, ...[...x.zeilen.keys()].filter(z => z > ab && sp.some(s => x.text(z, s))));
    if (unberuehrt(b)) {
      const br = i => { const c = [...b.d.getElementsByTagNameNS(S, 'col')].find(c => +c.getAttribute('min') <= i && +c.getAttribute('max') >= i); return c ? (/^(1|true)$/.test(c.getAttribute('hidden') || '') ? 0 : +c.getAttribute('width')) : 9; };
      const summe = (v, n) => { let x = 0; for (let i = v; i <= n; i++) x += br(i); return x; };
      const breite = Math.max(summe(1, TEIL), summe(1, 2) + summe(TEIL + 1, LANG.length)) * 5.6;   // 1 Zeichen: Excel 5,25 pt, LibreOffice 5,54 pt; mit Reserve, sonst rutscht eine Spalte auf ein eigenes Blatt
      anpassen(b, false);
      seite(b, { scale: Math.max(40, Math.min(100, Math.floor(BREITE_PT / breite * 100) - 1)), pageOrder: 'overThenDown' });
      const u = element(b, 'colBreaks', { count: 1, manualBreakCount: 1 }); u.textContent = '';
      const k = b.d.createElementNS(S, 'brk'); for (const [n, v] of [['id', TEIL], ['max', 1048575], ['man', 1]]) k.setAttribute(n, v); u.appendChild(k);
      druckname(w, b, '_xlnm.Print_Titles', () => ['$A:$B', '$3:$4']);
    }
    // Hinweise: ohne feste Zeilenhöhe verrutschen je nach Programm die Piktogramme über den Text
    if (w.hin && unberuehrt(w.hin)) for (const [z, e] of w.hin.zeilen) if (z > 1 && z < 19 && !e.hasAttribute('ht') && w.hin.text(z, 2)) w.hin.hoehe(z, 15);
    // Einstellungen: nur bis zum letzten Listeneintrag drucken, nicht die leeren Zeilen für weitere Arbeitsbereiche
    druckname(w, w.ein, '_xlnm.Print_Area', alt => alt && !/!\$A\$1:\$K\$\d+$/.test(alt) ? null : `$A$1:$K$${Math.max(13, ...[...w.ein.zeilen.keys()].filter(z => z > 12 && z < 73 && [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].some(i => w.ein.text(z, i))))}`);
    for (const [x, titel] of [[w.zu, '$3:$3'], [w.pr, '$2:$2'], [w.ein], [w.hin]]) if (x && unberuehrt(x)) { einBreit(x); if (titel) druckname(w, x, '_xlnm.Print_Titles', alt => alt ? null : titel); }
    for (const [x, ab, sp, ende] of [[b, 5, [2], 'R'], [w.zu, 4, [1], 'O'], [w.pr, 3, [1, 2, 3, 4], 'I']]) {
      const n = letzte(x, ab, sp);
      druckname(w, x, '_xlnm.Print_Area', alt => { const m = alt.match(/!(\$[A-Z]+\$\d+:\$[A-Z]+\$)\d+$/); return alt && !m ? null : (m ? m[1] : `$A$1:$${ende}$`) + n; });
    }
  }

  function zeichnung(w) {
    const m = w.m, da = Object.values(m.beziehungen(w.vz.pfad)).find(r => /\/drawing$/.test(r.typ));
    let pfad = da && da.ziel;
    if (!pfad) {
      let i = 1; while (m.hat(`xl/drawings/drawing${i}.xml`)) i++;
      pfad = `xl/drawings/drawing${i}.xml`;
      m.neu(pfad, `<xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${DML}"/>`);
      const ct = m.doc('[Content_Types].xml'), o = ct.createElementNS(CT, 'Override');
      o.setAttribute('PartName', '/' + pfad); o.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.drawing+xml'); ct.documentElement.appendChild(o);
      const id = m.beziehungDazu(w.vz.pfad, 'drawing', pfad), d = w.vz.d, e = d.createElementNS(S, 'drawing');
      e.setAttributeNS(R, 'r:id', id);
      const nach = [...d.documentElement.children].find(x => ['legacyDrawing', 'legacyDrawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'].includes(x.localName));
      d.documentElement.insertBefore(e, nach || null);
    }
    return pfad;
  }
  // Kundenlogo rechts in der Titelzeile (dafür höher), erkennbar am Bildnamen; null entfernt es wieder
  const TITEL = { lang: 24, kurz: 27.95 }, LOGO = 'Kundenlogo', EMU = 12700;
  function logoAnker(w) {
    const da = Object.values(w.m.beziehungen(w.vz.pfad)).find(r => /\/drawing$/.test(r.typ));
    return da ? ankerListe(w.m.doc(da.ziel)).map(a => a.el).filter(el => [...el.getElementsByTagNameNS(XDR, 'cNvPr')].some(c => c.getAttribute('name') === LOGO)) : [];
  }
  function logo(w, l) {
    const m = w.m, b = w.vz, alt = logoAnker(w), z1 = b.zeilen.get(1);
    if (!l && !alt.length) return;
    alt.forEach(el => el.remove());
    if (z1) { z1.setAttribute('ht', l ? 50 : TITEL[w.form]); z1.setAttribute('customHeight', '1'); }
    if (!l) return;
    const sp = w.form === 'lang' ? LANG.length : KURZ.length;
    const col = [...b.d.getElementsByTagNameNS(S, 'col')].find(c => +c.getAttribute('min') <= sp && +c.getAttribute('max') >= sp);
    const spalte = ((col ? +col.getAttribute('width') : 9) * 7 + 5) * 9525;
    const [cx, cy] = Logo.passend(l, Math.min(5.3 * 360000, spalte - 4 * EMU), 44 * EMU).map(Math.round);
    const bildPfad = 'xl/media/kundenlogo.png', da = m.ein.find(x => x.name === bildPfad);
    if (da) da.data = l.png; else m.ein.push({ name: bildPfad, data: l.png });
    const ct = m.doc('[Content_Types].xml');
    if (![...ct.getElementsByTagNameNS(CT, 'Default')].some(x => /^png$/i.test(x.getAttribute('Extension')))) {
      const n = ct.createElementNS(CT, 'Default'); n.setAttribute('Extension', 'png'); n.setAttribute('ContentType', 'image/png'); ct.documentElement.insertBefore(n, ct.documentElement.firstChild);
    }
    const pfad = zeichnung(w), d = m.doc(pfad), rid = m.beziehungDazu(pfad, 'image', bildPfad);
    const id = 1 + Math.max(0, ...[...d.getElementsByTagNameNS(XDR, 'cNvPr')].map(c => +c.getAttribute('id') || 0));
    const f = new DOMParser().parseFromString(`<xdr:oneCellAnchor xmlns:xdr="${XDR}" xmlns:a="${DML}" xmlns:r="${R}"><xdr:from><xdr:col>${sp - 1}</xdr:col><xdr:colOff>${Math.round(Math.max(0, spalte - cx - 2 * EMU))}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${Math.round((50 * EMU - cy) / 2)}</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${LOGO}" descr="${LOGO}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`, 'application/xml');
    d.documentElement.appendChild(d.importNode(f.documentElement, true));
  }
  function ankerListe(d) {
    return d ? [...d.documentElement.children].filter(e => e.namespaceURI === XDR && /Anchor$/.test(e.localName)).map(el => {
      const von = el.getElementsByTagNameNS(XDR, 'from')[0], n = t => von ? +(von.getElementsByTagNameNS(XDR, t)[0] || {}).textContent : -1, bl = el.getElementsByTagNameNS(DML, 'blip')[0];
      return { el, spalte: n('col'), zeile: n('row'), bild: bl && bl.getAttributeNS(R, 'embed') };
    }) : [];
  }
  return { oeffnen, blaetter, lesen, schreiben, stand, ausStand, de, pruefhinweis, norm, MIME };
})();
