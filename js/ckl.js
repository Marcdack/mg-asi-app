// Checklisten aus myASI in der Begehung (Handy und PC, auch offline).
// Katalog: einmal aus Drive myASI/_Vorlagen_myASI einlesen (Word-Vorlagen, CklParse), gespeichert als myASI/_app/checklisten_katalog.json
// und im Gerät. In der Begehung: Vorauswahl aus den Kundendaten, Zugriff auf alle Listen, Antworten, Bemerkung, Mangel, Foto je Frage.
// Beim Abgleich wird je Liste das Original-Word befüllt: Prüflisten nach 040_Begehungen/<Datum>, GfB-Checklisten nach 050_Gefährdungsbeurteilungen.
// Die App schreibt nie nach myASI.
const Ckl = (() => {
  let api;
  const KATALOG = 'checklisten_katalog.json';
  const FORMAT = 'mg-asi-checklisten/1';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
  const ORDNER = { wurzel: '_Vorlagen_myASI', pruef: '01_ASD_Dokumente', gfb: '02_ASD_Basis-Checklisten-GfB' };
  // Prüflisten aus „ASD-Dokumente“ (mit Marco abgestimmt 21.12.2026)
  const PRUEF = [
    { re: /^Organisation des Arbeitsschutzes/i, kurz: 'Organisation des Arbeitsschutzes' },
    { re: /^Checkliste Arbeitsstätte/i, kurz: 'Arbeitsstätte' },
    { re: /^Checkliste Brandschutz \(2026/i, kurz: 'Brandschutz' },
    { re: /^Checkliste Gefahrstoffe/i, kurz: 'Gefahrstoffe' },
    { re: /Checkliste Homeoffice/i, kurz: 'Homeoffice' },
    { re: /^Checkliste Unfallprotokoll/i, kurz: 'Unfallprotokoll / Unfallanalyse' },
    { re: /^GfB-MuSchG/i, kurz: 'Mutterschutz (MuSchG)' },
    { re: /^GfB-JArbSchG/i, kurz: 'Jugendarbeitsschutz (JArbSchG)' }
  ];
  // Vorauswahl: Stichwörter in Branche, Betreuungsbereichen, GfB-Namen aus myASI, Firmenname → Listen (Name enthält Muster)
  const REGELN = [
    { re: /lkw|güter|spedition|fuhr|logistik|transport|sattel|7,5/i, liste: /Stückguttransport|Ladungssicherung|Be- und Entladen von Stückgütern/i, grund: 'LKW / Güterkraftverkehr' },
    { re: /kep|paket|kurier|zustell/i, liste: /\bKEP\b/i, grund: 'KEP / Zustellung' },
    { re: /\bbus\b|omnibus|\bkom\b|linienverkehr|reiseverkehr|personenbeförderung/i, liste: /Linienverkehr|Gelegenheits|mit KOM/i, grund: 'Omnibus / Personenbeförderung' },
    { re: /schüler/i, liste: /Schülerbeförderung/i, grund: 'Schülerbeförderung' },
    { re: /taxi|mietwagen/i, liste: /Taxi/i, grund: 'Taxi / Mietwagen' },
    { re: /krankenfahrt|rollstuhl|behindert|fahrdienst/i, liste: /Krankenfahrten|Rollstuhl|Treppen|Beeinträchtigungen|Fahrdienst/i, grund: 'Kranken- und Fahrdienst' },
    { re: /fahrschul/i, liste: /Fahrschule/i, grund: 'Fahrschule' },
    { re: /werkstatt|betriebshof|kfz|instandhaltung|reparatur/i, liste: /Werkstatt/i, grund: 'Werkstatt / Betriebshof' },
    { re: /büro|bildschirm|verwaltung|disposition|kasse/i, liste: /Büro/i, grund: 'Büro / Bildschirm' },
    { re: /bestatt/i, liste: /Bestatter|Thanatopraktiker/i, grund: 'Bestatter' },
    { re: /fähr/i, liste: /Fährbetrieb/i, grund: 'Fährbetrieb' },
    { re: /fischer|kutter|krabben|muschel/i, liste: /Fischerei|Hochsee|Muschel/i, grund: 'Fischerei' },
    { re: /autokran|ladekran|\bkran/i, liste: /Ladekran/i, grund: 'Kran' },
    { re: /container|abroll|absetz|entsorg|abfall/i, liste: /Abroll/i, grund: 'Container / Entsorgung' },
    { re: /kipper|sand|kies|erdbau|schüttgut|baustoff/i, liste: /Kipper/i, grund: 'Kipper / Schüttgut' },
    { re: /silo/i, liste: /Silo/i, grund: 'Silofahrzeuge' },
    { re: /tank|gefahrgut|ggvs|adr/i, liste: /Gefahrgut/i, grund: 'Gefahrgut / Tank' },
    { re: /kühl|tiefkühl|frische/i, liste: /Kühl/i, grund: 'Kühltransporte' },
    { re: /milch/i, liste: /Milch/i, grund: 'Milchtransporte' },
    { re: /lebensmittel/i, liste: /Lebensmittel-Tank|Kühl/i, grund: 'Lebensmittel' },
    { re: /tier|vieh|pferd|reit/i, liste: /Tiere|Reittier/i, grund: 'Tiere' },
    { re: /beton/i, liste: /Fahrbetonmischer/i, grund: 'Beton' },
    { re: /stapler/i, liste: /Mitnahmestapler/i, grund: 'Stapler' },
    { re: /förderband|förderanlage/i, liste: /Förderbänder/i, grund: 'Förderbänder' },
    { re: /e-fahrzeug|elektrofahrzeug|ladesäule|e-auto/i, liste: /E-Fahrzeugen/i, grund: 'E-Fahrzeuge' },
    { re: /reinigung|gebäudereinig/i, liste: /Reinigungskraft/i, grund: 'Reinigung' },
    { re: /werkstatt|tankstelle|wasch|lackier|gefahrstoff|chemie|reinigung/i, liste: /^Gefahrstoffe$/i, grund: 'Tätigkeiten mit Gefahrstoffen wahrscheinlich' },
    { re: /homeoffice|mobiles arbeiten|telearbeit/i, liste: /^Homeoffice$/i, grund: 'Homeoffice' },
    { re: /azubi|auszubild|jugendlich|ausbildung/i, liste: /JArbSchG/i, grund: 'Jugendliche / Auszubildende' }
  ];
  const IMMER = [/^Organisation des Arbeitsschutzes$/i, /^Arbeitsstätte$/i, /^Brandschutz$/i];

  const e = s => api.e(s);
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
  const kurzName = datei => datei.replace(/\.docx$/i, '').replace(/^Checkliste-GfB-Standard-\s*/i, '').replace(/^(Ergänzung|Basis)\s*-\s*/i, '')
    .replace(/\s+(ASD|BBG|IV)\b/g, '').replace(/\s+/g, ' ').trim();

  // ---------- Katalog ----------
  async function katalog(neuAusDrive) {
    const c = await DB.setting('cklKatalog');
    if (c && !neuAusDrive) return c;
    if (!navigator.onLine) return c || null;
    if (!neuAusDrive && !(await Drive.bereit())) return null;   // beim bloßen Öffnen nie ein Anmeldefenster
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const f = (await Drive.list(`name='${KATALOG}' and '${app}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc'))[0];
    if (!f) return c || null;
    if (c && c._modified === f.modifiedTime) return c;
    const j = await Drive.readJson(f.id);
    j._modified = f.modifiedTime;
    if (j.format !== FORMAT) throw new Error('Checklisten-Katalog hat ein unbekanntes Format.');
    j._geladen = new Date().toISOString(); j._driveId = f.id;
    await DB.setting('cklKatalog', j);
    return j;
  }
  const listeVon = (kat, id) => kat && kat.listen.find(l => l.id === id);

  // Vorlagen aus Drive einlesen (am besten am PC: lädt ca. 90 Word-Dateien). Unveränderte Vorlagen werden übernommen.
  async function einlesen() {
    if (!navigator.onLine) throw new Error('Braucht Netz.');
    await Drive.signIn(true);
    const alt = (await DB.setting('cklKatalog')) || { listen: [] };
    const wurzel = await Drive.findFolder(ORDNER.wurzel, CONFIG.rootFolderId);
    if (!wurzel) throw new Error(`Ordner myASI/${ORDNER.wurzel} nicht gefunden.`);
    const dateien = [];
    for (const g of ['pruef', 'gfb']) {
      const dir = await Drive.findFolder(ORDNER[g], wurzel);
      if (!dir) throw new Error(`Ordner ${ORDNER.wurzel}/${ORDNER[g]} nicht gefunden.`);
      const fs = await Drive.list(`'${dir}' in parents and trashed=false and name contains '.docx'`, 'files(id,name,modifiedTime)');
      for (const f of fs) {
        if (g === 'pruef') { const p = PRUEF.find(x => x.re.test(f.name)); if (p) dateien.push({ f, gruppe: 'pruef', kurz: p.kurz }); }
        else dateien.push({ f, gruppe: 'gfb', kurz: kurzName(f.name) });
      }
    }
    const listen = [], fehler = [];
    let i = 0;
    for (const { f, gruppe, kurz } of dateien) {
      Busy.text(`Vorlagen einlesen: ${++i} von ${dateien.length} (${kurz}) …`);
      const a = alt.listen.find(l => l.id === f.id && l.geaendert === f.modifiedTime && l.parser === CklParse.VERSION);
      if (a) { listen.push(a); continue; }
      try {
        const doc = await dokument(await Drive.blob(f.id));
        const r = CklParse.parse(doc);
        if (!r.fragen.length) { fehler.push(`${kurz}: keine Fragen erkannt`); continue; }
        listen.push({ id: f.id, name: kurz, datei: f.name, gruppe, art: gruppe === 'pruef' ? 'Prüfliste' : /Ergänzung/i.test(f.name) ? 'GfB-Ergänzung' : 'GfB-Basis',
          geaendert: f.modifiedTime, parser: CklParse.VERSION, checkboxen: r.checkboxen, zugeordnet: r.zugeordnet, kopf: r.kopf, fragen: r.fragen });
        if (r.zugeordnet !== r.checkboxen) fehler.push(`${kurz}: ${r.checkboxen - r.zugeordnet} Kästchen ohne Frage`);
      } catch (err) { fehler.push(`${kurz}: ${err.message || err}`); }
    }
    listen.sort((a, b) => (a.gruppe === b.gruppe ? 0 : a.gruppe === 'pruef' ? -1 : 1) || a.art.localeCompare(b.art) || a.name.localeCompare(b.name, 'de'));
    const kat = { format: FORMAT, erstellt: new Date().toISOString(), quelle: `myASI/${ORDNER.wurzel}`, hinweis: 'cb = Index des Kästchens (w14:checkbox) in Dokumentreihenfolge; tr/tc = Tabellenzeile in Dokumentreihenfolge / Zelle', fehler, listen };
    Busy.text('Katalog in Drive speichern …');
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const f = (await Drive.list(`name='${KATALOG}' and '${app}' in parents and trashed=false`, 'files(id)'))[0];
    kat._driveId = await Drive.upload(KATALOG, 'application/json', new Blob([JSON.stringify(kat)], { type: 'application/json' }), app, f ? f.id : undefined);
    kat._geladen = kat.erstellt;
    await DB.setting('cklKatalog', kat);
    return kat;
  }

  async function dokument(blob) {
    const ein = await Zip.lesen(blob);
    const di = ein.find(x => x.name === 'word/document.xml');
    if (!di) throw new Error('keine Word-Datei');
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(di.data), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Word-Datei nicht lesbar');
    return doc;
  }

  // ---------- Vorauswahl ----------
  function kundenText(k) {
    const t = [k.branche, k.bereiche, k.name, k.umfang, k.betriebsgruppe];
    (k.bereicheListe || []).forEach(b => { t.push(b.name); (b.gfb || []).forEach(g => t.push(g)); });
    if (k.gfb && Array.isArray(k.gfb.namen)) t.push(...k.gfb.namen);
    return [...new Set(t.filter(Boolean).map(x => String(x).trim()))].join(' · ');
  }
  function vorschlag(k, kat) {
    if (!kat) return [];
    const txt = kundenText(k || {}), out = new Map();
    const add = (l, grund) => { if (!out.has(l.id)) out.set(l.id, { id: l.id, name: l.name, gruende: [] }); const x = out.get(l.id); if (!x.gruende.includes(grund)) x.gruende.push(grund); };
    for (const l of kat.listen) if (l.gruppe === 'pruef' && IMMER.some(r => r.test(l.name))) add(l, 'Grundprüfung bei jeder Begehung');
    for (const r of REGELN) {
      const m = txt.match(r.re); if (!m) continue;
      for (const l of kat.listen) if (r.liste.test(l.name)) add(l, `${r.grund} (Kundendaten: „${m[0]}“)`);
    }
    if (k && /jugend|azubi/i.test(String(k.beschaeftigte || ''))) for (const l of kat.listen) if (/JArbSchG/.test(l.name)) add(l, 'Jugendliche laut Stammdaten');
    return [...out.values()];
  }

  // ---------- Daten im Besuch ----------
  const leer = () => ({ w: {}, t: {}, f: {}, n: {}, m: {}, fotos: {} });
  function stand(b) { b.ckl = b.ckl || { listen: [], d: {} }; return b.ckl; }
  function beantwortet(l, d, qi) {
    const q = l.fragen[qi];
    return [...q.antwort, ...q.optionen].some(o => d.w[o.cb]) || !!(d.f[qi] || '').trim();
  }
  function fortschritt(l, d) {
    const n = l.fragen.length, a = l.fragen.filter((q, i) => beantwortet(l, d, i)).length;
    return { n, a, m: Object.values(d.m).filter(Boolean).length };
  }

  // Abschnitt im Besuch
  async function besuchBlock(b, k, zu) {
    // Ist Drive nicht erreichbar, muss die Begehung trotzdem aufgehen
    const kat = await katalog().catch(err => { console.warn('Checklisten-Katalog', err); return null; });
    const s = stand(b);
    if (!kat) return `<h3>Checklisten aus myASI</h3><div class="card"><p class="mut">Noch kein Checklisten-Katalog im Gerät.</p>
      <button type="button" class="btn" data-act="cklLaden">Katalog aus Drive laden</button>
      <p class="mut">Gibt es den Katalog in Drive noch nicht, am PC unter Einstellungen > „Checklisten-Vorlagen“ einlesen.</p></div>`;
    const listen = s.listen.map(id => listeVon(kat, id)).filter(Boolean);
    const vs = s.listen.length ? [] : vorschlag(k, kat);
    return `<h3>Checklisten aus myASI (${listen.length})</h3>
      ${!listen.length && vs.length ? `<div class="hint">Vorschlag für diesen Kunden: ${vs.map(v => e(v.name)).join(', ')}. „Checklisten auswählen“ übernimmt ihn.</div>` : ''}
      ${listen.map(l => listeHtml(l, s.d[l.id] || leer(), zu, b)).join('')}
      <p><a class="btn pri" href="#cklwahl/${e(b.id)}">Checklisten auswählen</a></p>
      ${b.status === 'synchronisiert' && listen.length ? '<p class="mut">Änderungen gehen beim nächsten Abgleich nach Drive, die Word-Dateien werden neu erzeugt.</p>' : ''}`;
  }

  function listeHtml(l, d, zu, b) {
    const f = fortschritt(l, d);
    let abs = null, html = '';
    l.fragen.forEach((q, qi) => {
      if (q.abschnitt !== abs) { abs = q.abschnitt; if (abs) html += `<div class="ckl-abs">${e(abs)}</div>`; }
      html += frageHtml(l, q, qi, d, zu);
    });
    return `<details class="sec" data-ckllist="${e(l.id)}"><summary>${e(l.name)} <span class="mut" data-cklstand="${e(l.id)}">(${f.a}/${f.n}${f.m ? `, ${f.m} Mangel` : ''})</span>
      <span class="badge">${e(l.art)}</span></summary><div class="body">${html}
      ${`<p><button type="button" class="btn del" data-act="cklWeg" data-l="${e(l.id)}">Liste aus dieser Begehung entfernen</button></p>`}</div></details>`;
  }

  function frageHtml(l, q, qi, d, zu) {
    const dis = '';   // Antworten bleiben änderbar (wie die Gesprächs-Checkliste); zu sperrt nur neue Fotos
    const ref = `${l.id}~${qi}`;
    const antw = q.antwort.length ? `<div class="seg" role="group" aria-label="Antwort">${q.antwort.map(o => `<button type="button" data-act="cklA" data-r="${e(ref)}" data-cb="${o.cb}" aria-pressed="${!!d.w[o.cb]}" ${dis}>${e(o.l || '?')}</button>`).join('')}</div>` : '';
    const opt = q.optionen.map(o => `<label class="chk"><input type="checkbox" data-cklo="${e(ref)}" data-cb="${o.cb}" ${d.w[o.cb] ? 'checked' : ''} ${dis}> ${e(o.l || '(ohne Text)')}</label>
      ${/:\s*$/.test(o.l) ? `<input type="text" data-cklt="${e(ref)}" data-cb="${o.cb}" value="${e(d.t[o.cb] || '')}" placeholder="Angabe" ${d.w[o.cb] ? '' : 'hidden'} ${dis}>` : ''}`).join('');
    const feld = q.feld ? `<input type="text" data-cklf="${e(ref)}" value="${e(d.f[qi] || '')}" placeholder="Angabe" ${dis}>` : '';
    const nF = (d.fotos[qi] || []).length;
    return `<div class="ckl-q ${d.m[qi] ? 'mangel' : ''}" data-cklq="${e(ref)}">
      <div class="q">${q.nr ? `<b>${e(q.nr)}</b> ` : ''}${e(q.text)}</div>
      ${antw}${opt ? `<div class="ckl-opt">${opt}</div>` : ''}${feld}
      ${q.feld ? '' : `<div class="row ckl-zus">
        <input type="text" class="grow" data-ckln="${e(ref)}" value="${e(d.n[qi] || '')}" placeholder="Bemerkung" ${dis}>
        <button type="button" class="btn ${d.m[qi] ? 'warn' : ''}" data-act="cklM" data-r="${e(ref)}" aria-pressed="${!!d.m[qi]}" title="als Mangel / Feststellung markieren" ${dis}>Mangel</button>
        ${zu ? (nF ? `<span class="mut">📷 ${nF}</span>` : '') : `<label class="btn" title="Foto zu dieser Frage">📷${nF ? ' ' + nF : ''}<input type="file" accept="image/*" capture="environment" hidden data-act="foto" data-kamera="1" data-cklref="${e(ref)}"></label><label class="btn" title="Foto aus der Galerie zu dieser Frage">Galerie<input type="file" accept="image/*" multiple hidden data-act="foto" data-cklref="${e(ref)}"></label>`}
      </div>`}
      ${nF ? `<div class="prthumbs">${d.fotos[qi].map(fid => `<span class="fthumbw"><img data-fthumb="${e(fid)}" data-foto="${e(fid)}" alt="Foto" title="antippen: öffnen oder aus der App entfernen"></span>`).join('')}</div>` : ''}
      ${q.massnahme && d.m[qi] ? `<div class="mut">Maßnahme laut Vorlage: ${e(q.massnahme)}</div>` : ''}</div>`;
  }

  // Auswahlansicht
  const views = {
    async cklwahl(besuchId) {
      const b = await DB.get('besuche', besuchId);
      if (!b) return '<p>Besuch nicht gefunden.</p>';
      const k = await DB.get('kunden', b.kundeId);
      let kat = await katalog();
      if (!kat) return `<h2>Checklisten auswählen</h2><div class="hint">Noch kein Katalog im Gerät.</div><button class="btn" data-act="cklLaden">Katalog aus Drive laden</button>`;
      const s = stand(b);
      const gewaehlt = new Set(s.listen);
      const vs = vorschlag(k, kat);
      const vsIds = new Set(vs.map(v => v.id));
      const vor = s.listen.length ? gewaehlt : vsIds;     // erste Auswahl = Vorschlag
      const zeile = (l, grund) => `<label class="chk ckl-wahl" data-such="${e((l.name + ' ' + l.art).toLowerCase())}"><input type="checkbox" name="ckl" value="${e(l.id)}" ${vor.has(l.id) ? 'checked' : ''}>
        <span class="grow">${e(l.name)} <span class="mut">${e(l.art)} · ${l.fragen.length} Fragen${(s.d[l.id] && fortschritt(l, s.d[l.id]).a) ? ' · begonnen' : ''}</span>${grund ? `<br><span class="mut">${e(grund)}</span>` : ''}</span></label>`;
      const gruppen = [['Prüflisten', l => l.gruppe === 'pruef'], ['GfB-Basis-Checklisten', l => l.art === 'GfB-Basis'], ['GfB-Ergänzungen', l => l.art === 'GfB-Ergänzung']];
      return `<h2>Checklisten auswählen</h2>
        <p class="mut">${e(k ? k.name : '?')} · Begehung ${api.datumDE(b.datum)}</p>
        <form id="cklForm" data-besuch="${e(b.id)}">
          <h3>Vorschlag aus den Kundendaten (${vs.length})</h3>
          <div class="card list">${vs.map(v => zeile(listeVon(kat, v.id), v.gruende.join('; '))).join('') || '<span class="mut">Keine Treffer in den Kundendaten. Bitte aus allen Listen wählen.</span>'}</div>
          <p class="mut">Grundlage: ${e(kundenText(k || {}) || 'keine Angaben')}</p>
          <h3>Alle Listen (${kat.listen.length})</h3>
          <input type="search" id="cklSuche" placeholder="Suchen, z. B. Gefahrgut, Büro, Ladung" autocomplete="off">
          ${gruppen.map(([t, fn]) => { const ls = kat.listen.filter(fn).filter(l => !vsIds.has(l.id)); return ls.length ? `<details class="sec ckl-gr" ${t === 'Prüflisten' ? 'open' : ''}><summary>${e(t)} (${ls.length})</summary><div class="body list">${ls.map(l => zeile(l)).join('')}</div></details>` : ''; }).join('')}
          <div class="row" style="margin-top:12px"><button class="btn pri" type="submit">Übernehmen</button><a class="btn" href="#besuch/${e(b.id)}">Abbrechen</a></div>
        </form>
        <p class="mut">Katalog vom ${new Date(kat.erstellt).toLocaleDateString('de-DE')}, ${kat.listen.length} Listen.</p>`;
    }
  };

  async function aendern(besuchId, fn) {
    const b = await DB.get('besuche', besuchId);
    fn(stand(b)); b.geaendert = new Date().toISOString();
    if (b.status === 'synchronisiert') b.ckGeaendert = true;
    await DB.put('besuche', b);
    return b;
  }
  const besuchId = () => decodeURIComponent((location.hash.split('/')[1] || ''));
  const teile = ref => { const i = ref.lastIndexOf('~'); return [ref.slice(0, i), +ref.slice(i + 1)]; };
  async function standAktualisieren(lid, b) {
    const kat = await katalog(); const l = listeVon(kat, lid); if (!l) return;
    const f = fortschritt(l, b.ckl.d[lid] || leer());
    const el = document.querySelector(`[data-cklstand="${CSS.escape(lid)}"]`);
    if (el) el.textContent = `(${f.a}/${f.n}${f.m ? `, ${f.m} Mangel` : ''})`;
  }

  async function aktion(t) {
    switch (t.dataset.act) {
      case 'cklLaden': {
        try { const k = await Busy.lauf('Checklisten-Katalog laden …', () => katalog(true)); api.toast(k ? `Katalog geladen: ${k.listen.length} Listen.` : 'Kein Katalog in Drive. Am PC unter Einstellungen > „Checklisten-Vorlagen“ einlesen.', 6000); }
        catch (err) { api.toast(err.message || String(err), 7000); }
        api.render(); return true;
      }
      case 'cklEinlesen': {
        if (!confirm('Alle Checklisten-Vorlagen aus myASI/_Vorlagen_myASI einlesen? Lädt ca. 90 Word-Dateien aus Drive (am besten am PC mit WLAN).')) return true;
        try {
          const k = await Busy.lauf('Vorlagen einlesen …', einlesen);
          api.toast(`${k.listen.length} Listen eingelesen.${k.fehler.length ? ` ${k.fehler.length} Hinweise, siehe unten.` : ''}`, 7000);
        } catch (err) { console.error(err); api.toast(err.message || String(err), 8000); }
        api.render(); return true;
      }
      case 'cklA': {
        const [lid, qi] = teile(t.dataset.r), cb = +t.dataset.cb;
        const kat = await katalog(); const q = listeVon(kat, lid).fragen[qi];
        const b = await aendern(besuchId(), s => { const d = s.d[lid] = s.d[lid] || leer(); const war = !!d.w[cb]; q.antwort.forEach(o => { d.w[o.cb] = false; }); d.w[cb] = !war; });
        const d = b.ckl.d[lid];
        t.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(!!d.w[+x.dataset.cb])));
        await standAktualisieren(lid, b); return true;
      }
      case 'cklM': {
        const [lid, qi] = teile(t.dataset.r);
        await aendern(besuchId(), s => { const d = s.d[lid] = s.d[lid] || leer(); d.m[qi] = !d.m[qi]; });
        api.render(); return true;
      }
      case 'cklWeg': {
        const lid = t.dataset.l;
        const b = await DB.get('besuche', besuchId());
        const kat = await katalog(); const l = listeVon(kat, lid);
        if (l && b.ckl.d[lid] && fortschritt(l, b.ckl.d[lid]).a && !confirm(`„${l.name}“ mit allen Antworten aus dieser Begehung entfernen?`)) return true;
        await aendern(b.id, s => { s.listen = s.listen.filter(x => x !== lid); delete s.d[lid]; });
        api.render(); return true;
      }
    }
    return false;
  }

  async function eingabe(el) {
    const ref = el.dataset.cklo || el.dataset.cklt || el.dataset.cklf || el.dataset.ckln;
    if (!ref) return;
    const [lid, qi] = teile(ref);
    const b = await aendern(besuchId(), s => {
      const d = s.d[lid] = s.d[lid] || leer();
      if (el.dataset.cklo) { d.w[+el.dataset.cb] = el.checked; const ft = el.closest('.ckl-opt').querySelector(`[data-cklt][data-cb="${el.dataset.cb}"]`); if (ft) ft.hidden = !el.checked; }
      else if (el.dataset.cklt) d.t[+el.dataset.cb] = el.value;
      else if (el.dataset.cklf) d.f[qi] = el.value;
      else d.n[qi] = el.value;
    });
    await standAktualisieren(lid, b);
  }

  async function auswahlSpeichern(form) {
    const ids = [...form.querySelectorAll('input[name="ckl"]:checked')].map(x => x.value);
    const b = await DB.get('besuche', form.dataset.besuch);
    const s = stand(b);
    const kat = await katalog();
    const weg = s.listen.filter(id => !ids.includes(id) && s.d[id] && listeVon(kat, id) && fortschritt(listeVon(kat, id), s.d[id]).a);
    if (weg.length && !confirm(`Begonnene Listen abwählen und Antworten verwerfen? ${weg.map(id => listeVon(kat, id).name).join(', ')}`)) return;
    await aendern(b.id, st => {
      st.listen = ids;
      for (const id of Object.keys(st.d)) if (!ids.includes(id)) delete st.d[id];
    });
    api.toast(`${ids.length} Checkliste(n) in der Begehung.`);
    location.hash = 'besuch/' + b.id;
  }

  // Foto zu einer Frage verknüpfen (aus dem Foto-Dialog der Begehung)
  async function fotoVerknuepfen(besuchId_, ref, fotoId) {
    const [lid, qi] = teile(ref);
    await aendern(besuchId_, s => { const d = s.d[lid] = s.d[lid] || leer(); (d.fotos[qi] = d.fotos[qi] || []).push(fotoId); });
  }

  // Ausschnitt eines Fotos hängt an denselben Fragen wie das Foto (js/vof.js)
  const fotoMitnehmen = (besuchId_, vonId, neuId) => aendern(besuchId_, s => {
    for (const d of Object.values(s.d || {})) for (const l of Object.values(d.fotos || {})) if (l.includes(vonId)) l.push(neuId);
  });

  // Gelöschtes Foto aus allen Fragen der Begehung entfernen
  Foto.nachLoeschen.push(async f => {
    if (!f.besuchId) return;
    const b = await DB.get('besuche', f.besuchId);
    if (!b || !b.ckl || !b.ckl.d) return;
    let geaendert = false;
    for (const d of Object.values(b.ckl.d)) for (const qi of Object.keys(d.fotos || {})) {
      const n = d.fotos[qi].filter(id => id !== f.id); if (n.length !== d.fotos[qi].length) { d.fotos[qi] = n; geaendert = true; }
    }
    if (geaendert) await DB.put('besuche', b);
  });
  function init(a) {
    api = a;
    document.addEventListener('change', ev => { const el = ev.target; if (el.matches && el.matches('[data-cklo],[data-cklt],[data-cklf],[data-ckln]')) eingabe(el).catch(err => api.toast(err.message || String(err), 6000)); });
    document.addEventListener('input', ev => {
      if (ev.target.id !== 'cklSuche') return;
      const q = ev.target.value.toLowerCase().trim();
      document.querySelectorAll('#cklForm .ckl-gr').forEach(g => {
        let n = 0;
        g.querySelectorAll('[data-such]').forEach(x => { const an = !q || x.dataset.such.includes(q); x.hidden = !an; if (an) n++; });
        g.hidden = !!q && !n; if (q && n) g.open = true;
      });
    });
    document.addEventListener('submit', ev => { if (ev.target.id === 'cklForm') { ev.preventDefault(); ev.stopImmediatePropagation(); auswahlSpeichern(ev.target).catch(err => api.toast(err.message || String(err), 6000)); } }, true);
  }

  // Einstellungen > „Checklisten-Vorlagen“ (nur am PC als Kachel): Stand und Einlesen
  async function einstellungenHtml() {
    const kat = await DB.setting('cklKatalog'), zahl = g => kat.listen.filter(l => l.gruppe === g).length;
    return `<div class="card">
      <p>Aus diesen Vorlagen entstehen die Prüflisten in der Begehung und die GfB-Checklisten.</p>
      ${kat ? `<p>Stand ${new Date(kat.erstellt).toLocaleString('de-DE')}: ${kat.listen.length} Listen (${zahl('pruef')} Prüflisten, ${zahl('gfb')} GfB-Checklisten).</p>
        ${kat.fehler && kat.fehler.length ? `<details><summary>${kat.fehler.length} Hinweise beim Einlesen</summary><ul>${kat.fehler.map(x => `<li>${e(x)}</li>`).join('')}</ul></details>` : ''}` : '<p class="mut">Noch keine Vorlagen in diesem Gerät. „Alles abgleichen“ holt sie aus Drive.</p>'}
      <button type="button" class="btn" data-act="cklEinlesen">Vorlagen neu einlesen</button>
      <p class="mut">Nur nötig, wenn sich Word-Vorlagen in Drive unter myASI/${ORDNER.wurzel} geändert haben oder neue dazugekommen sind. Einmal am PC genügt, die anderen Geräte bekommen den neuen Stand über „Alles abgleichen“.</p></div>`;
  }

  // ---------- Abgleich: Word befüllen und ablegen ----------
  const kinder = (el, name) => [...el.childNodes].filter(n => n.nodeType === 1 && n.namespaceURI === W && n.localName === name);
  const text = el => [...el.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('').trim();
  function run(doc, txt, vorlageRun) {
    const r = doc.createElementNS(W, 'w:r');
    const rpr = vorlageRun && [...vorlageRun.childNodes].find(n => n.localName === 'rPr');
    if (rpr) r.appendChild(rpr.cloneNode(true));
    const t = doc.createElementNS(W, 'w:t');
    t.setAttribute('xml:space', 'preserve'); t.textContent = txt;
    r.appendChild(t); return r;
  }
  // Zellen einer Zeile, auch in Inhaltssteuerelementen (gleiche Zählung wie CklParse)
  function zellen(tr) {
    const out = [];
    (function f(el) { for (const c of el.childNodes) { if (c.nodeType !== 1 || c.namespaceURI !== W) continue; if (c.localName === 'tc') out.push(c); else if (c.localName === 'sdt') { const i = kinder(c, 'sdtContent')[0]; if (i) f(i); } } })(tr);
    return out;
  }
  function inZelle(doc, tc, wert, anhaengen) {
    const ps = [...tc.getElementsByTagNameNS(W, 'p')];
    const p = anhaengen ? ps[ps.length - 1] : ps[0];
    const vr = tc.getElementsByTagNameNS(W, 'r')[0];
    if (p) p.appendChild(run(doc, (anhaengen ? ' ' : '') + wert, vr));
    else { const pn = doc.createElementNS(W, 'w:p'); pn.appendChild(run(doc, wert, vr)); tc.appendChild(pn); }
  }

  // Individual- und SVG-Kunden ohne ASD-Vertrag (Marco 30.12.2026): In den ausgefüllten Checklisten darf nichts von ASD stehen.
  // Entfernt die Logos im Kopf, den Datenschutzverweis der ASD-Vorlage in der Fußzeile und die Dateieigenschaften der Vorlage. ASD-Kunden: Original unverändert.
  const neutralName = s => String(s || '').replace(/\s*\b(ASD|BBG|IV)\b/g, '').replace(/^\s*-\s*/, '').replace(/\s+/g, ' ').trim();
  function neutral(ein, titel) {
    const enc = new TextEncoder(), dec = new TextDecoder(), R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', bilder = new Set();
    for (const x of ein.filter(x => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(x.name))) {
      const d = new DOMParser().parseFromString(dec.decode(x.data), 'application/xml'); let neu = false;
      if (/header|footer/.test(x.name)) {
        const mitBild = el => ['blip', 'imagedata'].some(n => el.getElementsByTagNameNS('*', n).length);
        for (const el of [...d.getElementsByTagNameNS('*', 'AlternateContent'), ...d.getElementsByTagNameNS(W, 'drawing'), ...d.getElementsByTagNameNS(W, 'pict'), ...d.getElementsByTagNameNS(W, 'object')]) {
          if (!d.documentElement.contains(el) || !mitBild(el)) continue;
          for (const b of el.getElementsByTagName('*')) for (const a of ['embed', 'link', 'id']) { const r = b.getAttributeNS(R, a); if (r) bilder.add(x.name + '|' + r); }
          el.remove(); neu = true;
        }
      }
      for (const p of [...d.getElementsByTagNameNS(W, 'p')]) {
        const ts = [...p.getElementsByTagNameNS(W, 't')].filter(t => { let n = t.parentNode; while (n && n.localName !== 'p') n = n.parentNode; return n === p; });
        const s = ts.map(t => t.textContent).join('');
        if (/footer/.test(x.name) && /Datenschutzbestimmungen/.test(s)) { ts.forEach(t => { t.textContent = ''; }); neu = true; }
        else if (/\bASD\b/.test(s)) throw new Error(`In der Vorlage „${titel}“ steht „ASD“ im Text. Für Individual-Kunden so nicht verwendbar, bitte im Chat melden.`);
      }
      if (neu) { let s = new XMLSerializer().serializeToString(d); if (!s.startsWith('<?xml')) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + s; x.data = enc.encode(s); }
      const s = dec.decode(x.data), o = s.replace(/ASD_(?=\w)/g, 'AS_').replace(/_ASD\b/g, '_AS');   // Namen von Textmarken (AZ_ASD, ASD_LOGO), auch in Feldern
      if (o !== s) x.data = enc.encode(o);
    }
    // Verknüpfungen der entfernten Logos und danach nicht mehr verwendete Bilder
    for (const x of ein.filter(x => /^word\/_rels\/(header|footer)\d*\.xml\.rels$/.test(x.name))) {
      const teil = 'word/' + x.name.slice(11, -5), d = new DOMParser().parseFromString(dec.decode(x.data), 'application/xml');
      for (const r of [...d.getElementsByTagNameNS('*', 'Relationship')]) if (bilder.has(teil + '|' + r.getAttribute('Id'))) r.remove();
      x.data = enc.encode(new XMLSerializer().serializeToString(d));
    }
    const rels = ein.filter(x => /\.rels$/.test(x.name)).map(x => dec.decode(x.data)).join('');
    const x = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])), jetzt = new Date().toISOString().slice(0, 19) + 'Z';
    for (const y of ein) {
      if (y.name === 'docProps/core.xml') y.data = enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(titel)}</dc:title><dc:creator>Marco Guddack</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${jetzt}</dcterms:created></cp:coreProperties>`);
      if (y.name === 'docProps/app.xml') y.data = enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"/>');
    }
    return ein.filter(y => !/^word\/media\//.test(y.name) || rels.includes(y.name.slice(5)));
  }

  async function wordFuellen(l, d, kopf, fotoNamen, ohneAsd) {
    const ein = await Zip.lesen(await Drive.blob(l.id));
    const di = ein.find(x => x.name === 'word/document.xml');
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(di.data), 'application/xml');
    const sdts = [...doc.getElementsByTagNameNS(W, 'sdt')].filter(s => s.getElementsByTagNameNS(W14, 'checkbox').length);
    if (sdts.length !== l.checkboxen) throw new Error(`Vorlage „${l.name}“ hat sich geändert (${sdts.length} statt ${l.checkboxen} Kästchen). Bitte Vorlagen neu einlesen.`);
    const trs = [...doc.getElementsByTagNameNS(W, 'tr')];
    // Freitexte und Angaben zuerst (Zeilen-/Zellenbezug vor Änderungen auflösen)
    const zuSchreiben = [];
    l.fragen.forEach((q, qi) => {
      if (q.feld && (d.f[qi] || '').trim()) { const tc = zellen(trs[q.feld.tr] || doc)[q.feld.tc]; if (tc) zuSchreiben.push([tc, d.f[qi].trim(), q.feld.anhaengen]); }
      if (q.bemerk && (d.n[qi] || '').trim()) { const tc = zellen(trs[q.bemerk.tr] || doc)[q.bemerk.tc]; if (tc) zuSchreiben.push([tc, d.n[qi].trim(), false]); }
    });
    zuSchreiben.forEach(([tc, w, a]) => inZelle(doc, tc, w, a));
    sdts.forEach((s, i) => {
      const an = !!d.w[i];
      const cb = s.getElementsByTagNameNS(W14, 'checkbox')[0];
      const chk = cb.getElementsByTagNameNS(W14, 'checked')[0];
      if (chk) chk.setAttributeNS(W14, 'w14:val', an ? '1' : '0');
      const st = cb.getElementsByTagNameNS(W14, an ? 'checkedState' : 'uncheckedState')[0];
      const code = (st && st.getAttributeNS(W14, 'val')) || (an ? '2612' : '2610');
      const inhalt = kinder(s, 'sdtContent')[0];
      const t = inhalt && inhalt.getElementsByTagNameNS(W, 't')[0];
      if (t) t.textContent = String.fromCodePoint(parseInt(code, 16));
      const ft = (d.t[i] || '').trim();
      if (an && ft) {   // Angabe hinter „Sonstiges:“: vor dem nächsten Kästchen im selben Absatz
        let n = s.nextSibling, letzter = null;
        while (n && !(n.nodeType === 1 && n.localName === 'sdt' && n.getElementsByTagNameNS(W14, 'checkbox').length)) { if (n.nodeType === 1 && n.localName === 'r') letzter = n; n = n.nextSibling; }
        if (s.parentNode && s.parentNode.localName === 'p') s.parentNode.insertBefore(run(doc, ' ' + ft, letzter), n);
      }
    });
    // Kopf: Tabelle (Wert in die leere Zelle darunter) oder Textfelder (Wert hinter die Bezeichnung)
    const werte = { 'Kunde': kopf.kunde, 'Kunden-Nr.': kopf.nr, 'Fachkraft für Arbeitssicherheit/Firma': kopf.sifa, 'Beratung mit': kopf.beratungMit, 'Betriebsteil': kopf.betriebsteil, 'Datum': kopf.datum };
    const gefuellt = new Set();
    for (const tbl of [...doc.getElementsByTagNameNS(W, 'tbl')].slice(0, 2)) {
      const z = kinder(tbl, 'tr').map(tr => zellen(tr));
      if (!z.some(r => r.some(tc => /^Kunde:$/.test(text(tc))))) continue;
      z.forEach((r, ri) => r.forEach((tc, ci) => {
        const lab = text(tc); const wert = werte[lab.replace(/:\s*$/, '')];
        if (!wert || !lab.endsWith(':')) return;
        gefuellt.add(lab.replace(/:\s*$/, ''));
        const unten = z[ri + 1] && z[ri + 1][ci];
        const vm = unten && unten.getElementsByTagNameNS(W, 'vMerge').length;
        if (unten && !vm && !text(unten)) inZelle(doc, unten, wert, false); else inZelle(doc, tc, wert, true);
      }));
      break;
    }
    // Absätze (auch in Textfeldern), deren Text genau „Bezeichnung:“ ist: Wert ans Absatzende
    for (const pEl of [...doc.getElementsByTagNameNS(W, 'p')]) {
      if (pEl.getElementsByTagNameNS(W, 'p').length) continue;
      const roh = [...pEl.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('').trim();
      const lab = roh.replace(/:\s*$/, ''), wert = werte[lab];
      if (!wert || !roh.endsWith(':') || gefuellt.has(lab)) continue;
      const rs = pEl.getElementsByTagNameNS(W, 'r');
      pEl.appendChild(run(doc, ' ' + wert, rs[rs.length - 1]));
    }
    // Ergänzende Angaben am Ende: Bemerkungen ohne eigene Spalte, Mängel, Fotos
    const zeilen = [];
    l.fragen.forEach((q, qi) => {
      const n = (d.n[qi] || '').trim(), m = !!d.m[qi], fs = (d.fotos[qi] || []).map(id => fotoNamen[id]).filter(Boolean);
      const nOhneSpalte = n && !q.bemerk;
      if (!nOhneSpalte && !m && !fs.length) return;
      let titel = `${q.nr ? q.nr + ' ' : ''}${q.text.split(' / ')[0].replace(/:\s*$/, '')}`;
      if (titel.length > 160) titel = titel.slice(0, 160).replace(/\s+\S*$/, '') + ' …';
      zeilen.push(`${m ? 'MANGEL: ' : ''}${titel}${nOhneSpalte ? ': ' + n : ''}${fs.length ? ` (Foto ${fs.join(', ')})` : ''}`);
    });
    if (zeilen.length) {
      const body = doc.getElementsByTagNameNS(W, 'body')[0];
      const sect = kinder(body, 'sectPr')[0] || null;
      const abs = (txt, fett) => { const p = doc.createElementNS(W, 'w:p'); const r = run(doc, txt); if (fett) { const rpr = doc.createElementNS(W, 'w:rPr'); rpr.appendChild(doc.createElementNS(W, 'w:b')); r.insertBefore(rpr, r.firstChild); } p.appendChild(r); body.insertBefore(p, sect); };
      abs('Ergänzende Angaben aus der Begehung', true);
      zeilen.forEach(z => abs(z));
    }
    let xml = new XMLSerializer().serializeToString(doc);
    if (!xml.startsWith('<?xml')) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + xml;
    di.data = new TextEncoder().encode(xml);
    return Zip.schreiben(ohneAsd ? neutral(ein, l.name) : ein);
  }

  // Ergebnis für die Begehungsdatei (JSON): nur beantwortete Fragen; Mängel für Bericht, GfB und BA
  function export_(b, kat, fotoNamen, ohneAsd) {
    const s = stand(b);
    return s.listen.map(id => {
      const l = listeVon(kat, id); if (!l) return null;
      const d = s.d[id] || leer();
      const fragen = l.fragen.map((q, qi) => {
        const antwort = q.antwort.filter(o => d.w[o.cb]).map(o => o.l).join(', ');
        const optionen = q.optionen.filter(o => d.w[o.cb]).map(o => o.l + ((d.t[o.cb] || '').trim() ? ' ' + d.t[o.cb].trim() : ''));
        const x = { nr: q.nr, abschnitt: q.abschnitt, frage: q.text, antwort, optionen, angabe: (d.f[qi] || '').trim(), bemerkung: (d.n[qi] || '').trim(), mangel: !!d.m[qi],
          fotos: (d.fotos[qi] || []).map(fid => fotoNamen[fid]).filter(Boolean), massnahmeVorlage: q.massnahme || '' };
        return (x.antwort || x.optionen.length || x.angabe || x.bemerkung || x.mangel || x.fotos.length) ? x : null;
      }).filter(Boolean);
      return { id, name: l.name, art: l.art, datei: ohneAsd ? neutralName(l.datei) : l.datei, fragenGesamt: l.fragen.length, beantwortet: fragen.length, docxId: (b.cklDocx || {})[id] || null, fragen };
    }).filter(Boolean);
  }

  async function abgleich(b, k, kid, begDir, fotoNamen) {
    const s = stand(b);
    if (!s.listen.length) return [];
    const kat = await katalog();
    if (!kat) throw new Error('Checklisten-Katalog fehlt im Gerät.');
    b.cklDocx = b.cklDocx || {};
    const sifa = (await DB.setting('gfbSifa')) || 'Marco Guddack';
    const kopf = { kunde: k.name, nr: k.nr || '', sifa, beratungMit: b.teilnehmer || '', betriebsteil: (b.bereiche || []).filter(x => x !== 'Allgemein').join(', '), datum: api.datumDE(b.datum) };
    let gfbDir = null, i = 0;
    for (const id of s.listen) {
      const l = listeVon(kat, id); if (!l) continue;
      Busy.text(`Abgleich: Checkliste ${++i} von ${s.listen.length} (${l.name}) …`);
      const blob = await wordFuellen(l, s.d[id] || leer(), kopf, fotoNamen, k.typ !== 'asd');
      const dir = l.gruppe === 'gfb' ? (gfbDir = gfbDir || await Drive.ensureFolder('050_Gefährdungsbeurteilungen', kid)) : begDir;
      const name = `Checkliste_${san(l.name)}_${b.datum}${b.kennung ? '_' + b.kennung : ''}.docx`;
      b.cklDocx[id] = await Drive.upload(name, DOCX, blob, dir, b.cklDocx[id] || undefined);
    }
    return export_(b, kat, fotoNamen, k.typ !== 'asd');
  }

  return { views, aktion, init, katalog, einlesen, vorschlag, besuchBlock, einstellungenHtml, fotoVerknuepfen, fotoMitnehmen, abgleich, wordFuellen, neutral, neutralName, export: export_, _test: { kundenText, fortschritt } };
})();
