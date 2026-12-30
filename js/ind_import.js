// Individual-Kunden und Standorte aus einer Excel-Tabelle anlegen oder aktualisieren (ohne fremde Bibliothek).
// Ablauf: Vorlage herunterladen -> ausfüllen -> einlesen -> Vorschau (neu / geändert / unverändert / Fehler) -> Übernehmen.
// Übernehmen ändert nur die Kunden im Gerät und markiert sie für den Abgleich; Ordner und kunde.json legt der Abgleich an.
// Leere Zellen überschreiben nichts. Kunden werden nie gelöscht.
const IndImport = (() => {
  let api;
  const e = s => api.e(s);

  // Felder der Individual-Stammdaten (Reihenfolge = Spalten der Vorlage)
  const FELDER = [
    { k: 'name', t: 'Firmenname / Standortname', pflicht: true, b: 34, alias: ['firmenname', 'firma', 'name', 'standortname', 'standort', 'kunde'] },
    { k: 'haupt', t: 'Hauptstandort', b: 30, alias: ['hauptstandort', 'hauptkunde', 'gehört zu', 'gehoert zu'] },
    { k: 'anschrift', t: 'Straße und Hausnummer', b: 28, alias: ['straße und hausnummer', 'strasse und hausnummer', 'straße', 'strasse', 'anschrift', 'adresse'] },
    { k: 'plz', t: 'PLZ', b: 8, alias: ['plz', 'postleitzahl'] },
    { k: 'ort', t: 'Ort', b: 18, alias: ['ort', 'stadt'] },
    { k: 'ansprech', t: 'Ansprechpartner', b: 30, alias: ['ansprechpartner', 'ansprechpartnerin', 'kontakt', 'ansprechpartner/in'] },
    { k: 'telefon', t: 'Telefon', b: 18, alias: ['telefon', 'tel', 'tel.', 'telefonnummer'] },
    { k: 'email', t: 'E-Mail', b: 28, alias: ['e-mail', 'email', 'mail'] },
    { k: 'branche', t: 'Branche', b: 22, alias: ['branche', 'tätigkeit', 'taetigkeit'] },
    { k: 'beschaeftigte', t: 'Anzahl Beschäftigte', b: 12, alias: ['anzahl beschäftigte', 'anzahl beschaeftigte', 'beschäftigte', 'beschaeftigte', 'mitarbeiter', 'anzahl mitarbeiter'] },
    { k: 'bg', t: 'Berufsgenossenschaft', b: 22, alias: ['berufsgenossenschaft', 'bg', 'unfallversicherungsträger'] },
    { k: 'betriebsarzt', t: 'Betriebsarzt', b: 24, alias: ['betriebsarzt', 'betriebsärztin', 'betriebsarzt/ärztin', 'arbeitsmedizin'] },
    { k: 'umfang', t: 'Betreuungsumfang', b: 24, alias: ['betreuungsumfang', 'umfang', 'betreuung'] }
  ];
  const STAMM = FELDER.filter(f => f.k !== 'name' && f.k !== 'haupt');
  const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const schl = s => norm(s).toLowerCase();
  let vorschau = null;   // { datei, zeilen:[...], fehlerAllg }

  // ---------- Vorlage (.xlsx) ----------
  const x = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const spalte = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const zelle = (r, c, v, stil) => `<c r="${spalte(c)}${r}" t="inlineStr"${stil ? ` s="${stil}"` : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  function blatt(zeilen, breiten, fixieren) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fixieren ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ''}
<cols>${breiten.map((b, i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"${fixieren && ['plz', 'telefon'].includes(FELDER[i].k) ? ' style="2"' : ''}/>`).join('')}</cols>
<sheetData>${zeilen.map((z, r) => `<row r="${r + 1}">${z.map((v, c) => v == null || v === '' ? '' : zelle(r + 1, c, v, r === 0 && fixieren ? 1 : (z.fett ? 1 : 0))).join('')}</row>`).join('')}</sheetData></worksheet>`;
  }
  async function vorlage() {
    const hinweise = [
      ['Individual-Kunden per Tabelle anlegen'],
      ['Je Zeile ein Kunde bzw. ein Standort. Blatt „Kunden“ ausfüllen, Spaltenüberschriften nicht ändern.'],
      ['Hauptstandort leer lassen = die Zeile ist selbst der Hauptkunde.'],
      ['Hauptstandort ausgefüllt = die Zeile ist ein Standort dieses Hauptkunden. Der Name muss genau dem Firmennamen des Hauptkunden entsprechen (in dieser Tabelle oder schon in der App).'],
      ['Mehrere Ansprechpartner in dieselbe Zelle schreiben, getrennt durch Semikolon, z. B. „Max Muster (GF), 0421 123; Erika Beispiel (Lager)“.'],
      ['Erneutes Einlesen aktualisiert vorhandene Kunden (Zuordnung über Firmenname und Hauptstandort). Leere Zellen überschreiben nichts.'],
      ['Die App zeigt vor dem Übernehmen eine Vorschau. Kunden werden nie gelöscht, Firmennamen werden zu Ordnernamen in Drive.'],
      [''],
      ['Beispiel (nicht ins Blatt „Kunden“ übernehmen):'],
      Object.assign(FELDER.map(f => f.t), { fett: true }),
      ['Muster GmbH', '', 'Hafenstraße 1', '28217', 'Bremen', 'Max Muster (GF), 0421 000000', '0421 000000', 'info@example.de', 'Logistik', '40', 'BG Verkehr', 'Dr. Beispiel', 'Regelbetreuung'],
      ['Muster GmbH - Lager Nord', 'Muster GmbH', 'Lagerweg 5', '28239', 'Bremen', 'Erika Beispiel (Lager)', '', '', 'Lager', '12', 'BG Verkehr', 'Dr. Beispiel', 'Regelbetreuung']
    ];
    const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Kunden" sheetId="1" r:id="rId1"/><sheet name="Hinweise" sheetId="2" r:id="rId2"/></sheets></workbook>`;
    const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6EEEF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const blob = await Zip.schreiben([
      { name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels },
      { name: 'xl/workbook.xml', data: wb }, { name: 'xl/_rels/workbook.xml.rels', data: wbRels }, { name: 'xl/styles.xml', data: styles },
      { name: 'xl/worksheets/sheet1.xml', data: blatt([FELDER.map(f => f.t)], FELDER.map(f => f.b), true) },
      { name: 'xl/worksheets/sheet2.xml', data: blatt(hinweise, [34, 30, 28, 8, 18, 30, 18, 28, 22, 12, 22, 24, 24], false) }
    ]);
    return new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ---------- Einlesen (.xlsx oder .csv) -> Zeilen als Arrays ----------
  const xmlDoc = u8 => new DOMParser().parseFromString(new TextDecoder().decode(u8), 'application/xml');
  const kinder = (el, n) => [...el.getElementsByTagName('*')].filter(c => c.localName === n);
  async function xlsxZeilen(file) {
    const ein = await Zip.lesen(file);
    const hol = n => (ein.find(z => z.name === n) || {}).data;
    if (!hol('xl/workbook.xml')) throw new Error('Keine Excel-Datei (.xlsx). Bitte als Excel-Arbeitsmappe speichern.');
    const wb = xmlDoc(hol('xl/workbook.xml'));
    const blaetter = kinder(wb, 'sheet');
    const erstes = blaetter.find(s => schl(s.getAttribute('name')) === 'kunden') || blaetter[0];
    const rid = erstes.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || erstes.getAttribute('r:id');
    let pfad = 'xl/worksheets/sheet1.xml';
    const relsU8 = hol('xl/_rels/workbook.xml.rels');
    if (relsU8 && rid) {
      const r = kinder(xmlDoc(relsU8), 'Relationship').find(r => r.getAttribute('Id') === rid);
      if (r) { const t = r.getAttribute('Target'); pfad = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
    }
    const ss = hol('xl/sharedStrings.xml') ? kinder(xmlDoc(hol('xl/sharedStrings.xml')), 'si').map(si => kinder(si, 't').filter(t => !kinder(si, 'rPh').some(p => p.contains(t))).map(t => t.textContent).join('')) : [];
    const sh = hol(pfad); if (!sh) throw new Error('Tabellenblatt nicht gefunden.');
    const idx = ref => { const m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    return kinder(xmlDoc(sh), 'row').map(row => {
      const z = [];
      kinder(row, 'c').forEach((c, i) => {
        const t = c.getAttribute('t'), vEl = kinder(c, 'v')[0];
        let v = t === 'inlineStr' ? kinder(c, 't').map(n => n.textContent).join('') : vEl ? vEl.textContent : '';
        if (t === 's') v = ss[+v] ?? '';
        else if (t === 'b') v = v === '1' ? 'ja' : 'nein';
        else if (!t && /^-?\d+\.\d{8,}$/.test(v)) v = String(+(+v).toPrecision(12));
        const p = idx(c.getAttribute('r')); z[p >= 0 ? p : i] = v;
      });
      return Array.from(z, v => v ?? '');
    });
  }
  function csvZeilen(text) {
    text = text.replace(/^\uFEFF/, '');
    const kopf = text.split(/\r?\n/)[0] || '';
    const tr = (kopf.match(/;/g) || []).length >= (kopf.match(/,/g) || []).length ? ';' : ',';
    const zeilen = []; let z = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === tr) { z.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; z.push(f); zeilen.push(z); z = []; f = ''; }
      else f += ch;
    }
    if (f !== '' || z.length) { z.push(f); zeilen.push(z); }
    return zeilen;
  }

  // ---------- Vorschau ----------
  async function pruefen(file) {
    const roh = /\.csv$/i.test(file.name) ? csvZeilen(await file.text()) : await xlsxZeilen(file);
    const kopfNr = roh.findIndex(z => z.some(v => schl(v) === schl(FELDER[0].t) || FELDER[0].alias.includes(schl(v))));
    if (kopfNr < 0) throw new Error('Spalte „Firmenname“ nicht gefunden. Bitte die Vorlage aus der App verwenden.');
    const kopf = roh[kopfNr].map(schl);
    const pos = {}; FELDER.forEach(f => { const i = kopf.findIndex(h => h === schl(f.t) || f.alias.includes(h)); if (i >= 0) pos[f.k] = i; });
    const unbekannt = roh[kopfNr].filter((h, i) => norm(h) && !Object.values(pos).includes(i)).map(norm);

    const ans = await DB.setting('ansicht');
    const gel = new Set(((ans && ans.ausgeblendet && ans.ausgeblendet.geloescht) || []).map(x => x.key));
    const aus = new Set((ans && ans.ausgeblendet && ans.ausgeblendet.kunden) || []);
    const ind = (await DB.all('kunden')).filter(k => k.typ === 'ind' && !gel.has(api.kSchl(k)));
    const hauptVorh = ind.filter(k => !k.hauptId);

    const zeilen = [];
    roh.slice(kopfNr + 1).forEach((z, i) => {
      const d = { nr: kopfNr + i + 2 };
      FELDER.forEach(f => { d[f.k] = pos[f.k] != null ? norm(z[pos[f.k]]) : ''; });
      if (!FELDER.some(f => d[f.k])) return;   // Leerzeile
      if (d.name === 'Muster GmbH' || d.name === 'Muster GmbH - Lager Nord') return;   // Beispiel aus den Hinweisen
      d.name = api.sauber(d.name); d.haupt = api.sauber(d.haupt);
      zeilen.push(d);
    });
    const namenHaupt = new Set(zeilen.filter(d => !d.haupt).map(d => schl(d.name)));
    const gesehen = new Map();
    for (const d of zeilen) {
      d.fehler = []; d.hinweis = [];
      if (!d.name) d.fehler.push('Firmenname fehlt');
      if (d.haupt && schl(d.haupt) === schl(d.name)) d.fehler.push('Hauptstandort ist der Kunde selbst');
      const doppel = schl(d.haupt) + '|' + schl(d.name);
      if (gesehen.has(doppel)) d.fehler.push(`doppelt (auch Zeile ${gesehen.get(doppel)})`); else gesehen.set(doppel, d.nr);
      if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) d.hinweis.push('E-Mail sieht ungültig aus');
      if (d.beschaeftigte && !/^\d+([.,]\d+)?$/.test(d.beschaeftigte)) d.hinweis.push('Beschäftigte ist keine Zahl');
      if (d.plz && !/^\d{5}$/.test(d.plz)) d.hinweis.push('PLZ nicht fünfstellig');
      let hk = null;
      if (d.haupt) {
        hk = hauptVorh.find(k => schl(k.name) === schl(d.haupt));
        if (!hk && !namenHaupt.has(schl(d.haupt))) d.fehler.push(`Hauptstandort „${d.haupt}“ weder in der Tabelle noch in der App`);
        if (hk && aus.has(api.kSchl(hk))) d.hinweis.push('Hauptkunde ist in der App entfernt');
      }
      const vorh = d.name && (d.haupt ? (hk ? ind.find(k => k.hauptId === hk.id && schl(k.name) === schl(d.name)) : null)
        : hauptVorh.find(k => schl(k.name) === schl(d.name)));
      if (!d.haupt && !vorh && ind.some(k => k.hauptId && schl(k.name) === schl(d.name))) d.hinweis.push('gleichnamiger Standort vorhanden, wird als eigener Hauptkunde angelegt');
      d.vorhId = vorh ? vorh.id : null;
      d.aend = [];
      if (vorh) {
        for (const f of STAMM) if (d[f.k] && norm(vorh[f.k]) !== d[f.k]) d.aend.push({ f: f.t, alt: norm(vorh[f.k]), neu: d[f.k] });
        if (aus.has(api.kSchl(vorh))) d.hinweis.push('in der App entfernt, Änderungen werden trotzdem gespeichert');
      }
      d.status = d.fehler.length ? 'fehler' : !vorh ? 'neu' : d.aend.length ? 'geaendert' : 'gleich';
    }
    vorschau = { datei: file.name, zeilen, unbekannt, fehlend: FELDER.filter(f => pos[f.k] == null).map(f => f.t) };
  }

  async function uebernehmen() {
    if (!vorschau) return;
    const ok = vorschau.zeilen.filter(d => d.status === 'neu' || d.status === 'geaendert');
    if (!ok.length) { api.toast('Nichts zu übernehmen.'); return; }
    const jetzt = new Date().toISOString();
    const neueHaupt = new Map();
    // erst Hauptkunden, dann Standorte (brauchen die ID des Hauptkunden)
    for (const d of [...ok].sort((a, b) => !!a.haupt - !!b.haupt)) {
      let k = d.vorhId && await DB.get('kunden', d.vorhId);
      if (!k) {
        let hauptId;
        if (d.haupt) {
          const h = neueHaupt.get(schl(d.haupt)) || (await DB.all('kunden')).find(x => x.typ === 'ind' && !x.hauptId && schl(x.name) === schl(d.haupt));
          if (!h) continue;   // Hauptkunde hatte einen Fehler
          hauptId = h.id;
        }
        k = { id: DB.id('ind'), typ: 'ind', name: d.name, anschrift: '', ort: '', ansprech: '', erstellt: jetzt, driveFolderId: null, ausTabelle: true, ...(hauptId ? { hauptId } : {}) };
      }
      if (k.stammDriveId && !k.stammGeaendert && !k.stammBasis) k.stammBasis = Object.fromEntries(STAMM.map(f => [f.k, k[f.k] || '']));
      for (const f of STAMM) if (d[f.k]) k[f.k] = d[f.k];
      k.stammGeaendert = true; k.stammKonflikt = null;
      await DB.put('kunden', k);
      if (!d.haupt) neueHaupt.set(schl(d.name), k);
    }
    const n = { neu: ok.filter(d => d.status === 'neu').length, ge: ok.filter(d => d.status === 'geaendert').length };
    vorschau = null;
    api.toast(`${n.neu} angelegt, ${n.ge} aktualisiert. Abgleich mit Drive startet.`, 5000);
    location.hash = 'kunden/ind';
    if (navigator.onLine) api.sync();
  }

  // ---------- Ansicht ----------
  const STATUS = { neu: ['neu', 'ok'], geaendert: ['wird aktualisiert', ''], gleich: ['unverändert', ''], fehler: ['Fehler, wird übersprungen', 'warn'] };
  const views = {
    async 'ind-import'() {
      let h = `<h2>Individual-Kunden aus Excel</h2>
        <div class="card">
          <p>1. Vorlage herunterladen und ausfüllen (je Zeile ein Kunde oder Standort, Hinweise im zweiten Blatt).<br>
          2. Ausgefüllte Datei einlesen (.xlsx oder .csv).<br>
          3. Vorschau prüfen und übernehmen. Vorhandene Kunden werden aktualisiert, leere Zellen überschreiben nichts, gelöscht wird nichts.</p>
          <p><button class="btn" data-act="indVorlage" data-busy="Vorlage wird erstellt">Excel-Vorlage herunterladen</button>
          <label class="btn pri" style="margin-left:8px">Ausgefüllte Datei einlesen<input type="file" accept=".xlsx,.csv" data-act="indDatei" hidden></label></p>
        </div>`;
      if (!vorschau) return h;
      const v = vorschau, z = v.zeilen;
      const anz = s => z.filter(d => d.status === s).length;
      h += `<h3>Vorschau: ${e(v.datei)}</h3>
        <p><span class="badge ok">${anz('neu')} neu</span> <span class="badge">${anz('geaendert')} aktualisieren</span> <span class="badge">${anz('gleich')} unverändert</span> ${anz('fehler') ? `<span class="badge warn">${anz('fehler')} mit Fehler</span>` : ''}</p>
        ${v.fehlend.length ? `<p class="mut">Spalten nicht in der Datei: ${e(v.fehlend.join(', '))}</p>` : ''}
        ${v.unbekannt.length ? `<div class="hint">Spalten werden ignoriert, weil unbekannt: ${e(v.unbekannt.join(', '))}</div>` : ''}
        ${z.length ? '' : '<p class="mut">Die Tabelle enthält keine Kunden.</p>'}
        <div class="list">${z.map(d => `<div class="card" style="margin:6px 0">
          <div class="row"><b class="grow">${e(d.name || '(ohne Namen)')}</b><span class="badge ${STATUS[d.status][1]}">${STATUS[d.status][0]}</span></div>
          <div class="mut">Zeile ${d.nr} · ${d.haupt ? 'Standort von ' + e(d.haupt) : 'Hauptkunde'}${d.ort ? ' · ' + e([d.plz, d.ort].filter(Boolean).join(' ')) : ''}</div>
          ${d.fehler.map(f => `<div class="neg">${e(f)}</div>`).join('')}${d.hinweis.map(f => `<div class="mut">Hinweis: ${e(f)}</div>`).join('')}
          ${d.aend.length && d.status === 'geaendert' ? `<table class="kv"><tbody>${d.aend.map(a => `<tr><td>${e(a.f)}</td><td><s class="mut">${e(a.alt || 'leer')}</s> → ${e(a.neu)}</td></tr>`).join('')}</tbody></table>` : ''}
        </div>`).join('')}</div>
        <p><button class="btn pri" data-act="indUebernehmen" data-busy="Kunden werden übernommen" ${anz('neu') + anz('geaendert') ? '' : 'disabled'}>${anz('neu') + anz('geaendert')} Kunden übernehmen</button>
        <button class="btn" data-act="indVerwerfen" style="margin-left:8px">Verwerfen</button></p>`;
      return h;
    }
  };

  async function aktion(t) {
    const a = t.dataset.act;
    if (a === 'indVorlage') { api.speichern(await vorlage(), 'Individual-Kunden_Vorlage.xlsx'); api.toast('Vorlage wird heruntergeladen.'); return true; }
    if (a === 'indUebernehmen') { await uebernehmen(); return true; }
    if (a === 'indVerwerfen') { vorschau = null; api.render(); return true; }
    return false;
  }

  function init(a) {
    api = a;
    document.addEventListener('change', ev => {
      const t = ev.target;
      if (t.dataset.act !== 'indDatei' || !t.files[0]) return;
      const f = t.files[0]; t.value = '';
      Busy.lauf('Tabelle wird eingelesen und geprüft …', () => pruefen(f)).then(() => api.render()).catch(err => api.toast(err.message || String(err), 7000));
    });
  }

  return { views, aktion, init, FELDER, STAMM, _test: { pruefen, vorlage, csvZeilen, uebernehmen, get vorschau() { return vorschau; } } };
})();
