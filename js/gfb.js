// Modul Gefährdungsbeurteilung (Handy und PC).
// Ablauf: Kunde → Vorlage(n) aus myASI wählen (Basis und Ergänzungen, Vorschlag aus den Kundendaten) →
// Basis-Checkliste als Auswahlliste ausfüllen (vorbefüllt aus Kundendaten und letzter Checkliste) →
// Original-Word aus myASI direkt in der App befüllen, Ablage im Kundenordner 050_Gefährdungsbeurteilungen →
// Freigabepaket als Auftrag an Claude (GfB in myASI neu anlegen oder aktualisieren).
// Die App schreibt nie nach myASI. Claude überträgt erst nach ausdrücklichem Ja im Chat, je Paket.
// Vorlagen: (1) myASI/_app/gfb_checklisten.json (von Claude bereitgestellt, mit myASI-Vorlagen-IDs) und
// (2) der Checklisten-Katalog (Ckl, myASI/_app/checklisten_katalog.json, alle GfB-Checklisten aus _Vorlagen_myASI).
// Was in einer der beiden Quellen liegt, ist direkt wählbar. Anfordern nur für Vorlagen, die in Drive fehlen.
const GfB = (() => {
  let api;
  let cur = null;                       // geöffnetes Paket
  const SCHEMA_DATEI = 'gfb_checklisten.json';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';

  // Stichwörter → Vorlagen-IDs (myASI). Nur Vorschlag, Marco entscheidet.
  const REGELN = [
    { re: /büro|bildschirm|verwaltung|disposition|buchhaltung|rechnungswesen|auftragsabwicklung|zentrale|seminar|kasse/i, ids: [324], grund: 'Büro / Bildschirm' },
    { re: /lkw|stückgut|güter|spedition|sattel|auflieger|container|7,5|gliederzug|verladung/i, ids: [333, 593, 598], grund: 'LKW / Güterkraftverkehr' },
    { re: /kep|paket|kurier|zustell|postdienst/i, ids: [326, 511], grund: 'KEP / Zustellung' },
    { re: /transporter|sprinter|3,5 ?t|3,49|kleintransport|bis 3,5/i, ids: [511], grund: 'Transporter bis 3,5 t' },
    { re: /fahrschul|fahrlehrer|fahrschüler/i, ids: [400], grund: 'Fahrschule' },
    { re: /werkstatt|werksatt|betriebshof|kfz|instandhaltung/i, ids: [414], grund: 'Werkstatt / Betriebshof' },
    { re: /wasch|aufbereitung|fahrzeugpflege|reinigung von fahrzeug/i, ids: [267], grund: 'Waschanlage / Aufbereitung' },
    { re: /tankstelle/i, ids: [334], grund: 'Tankstelle' },
    { re: /taxi|mietwagen|carsharing/i, ids: [327], grund: 'Taxi / Mietwagen' },
    { re: /\bbus\b|kom|reisebus|omnibus|personenbeförderung|beförderung von personen|gelegenheitsverkehr/i, ids: [328], grund: 'Bus / Personenbeförderung' },
    { re: /schiff|binnen/i, ids: [321], grund: 'Binnenschifffahrt' },
    { re: /parkhaus|parkhäuser|tiefgarage/i, ids: [271], grund: 'Parkhaus' },
    { re: /bestatt/i, ids: [345], grund: 'Bestatter' },
    { re: /lager|stapler|kommission|hochregal/i, ids: [329], grund: 'Lager' }
  ];

  const e = s => api.e(s);
  const heute = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();

  // ---------- Daten ----------
  async function schema(neu) {
    const c = await DB.setting('gfbSchema');
    if (c && !neu) return c;
    if (!navigator.onLine) { if (c) return c; throw new Error('Vorlagen noch nicht im Gerät. Einmal mit Netz öffnen.'); }
    // Beim bloßen Öffnen nie ein Anmeldefenster (Marco 30.12.2026), nur über „Vorlagen laden“
    if (!neu && !(await Drive.bereit())) throw new Error('Vorlagen noch nicht im Gerät. Bitte bei Google anmelden.');
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const f = (await Drive.list(`name='${SCHEMA_DATEI}' and '${app}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc'))[0];
    if (!f) throw new Error(`${SCHEMA_DATEI} fehlt in myASI/_app. Claude muss die Vorlagen bereitstellen.`);
    const j = await Drive.readJson(f.id);
    if (!/^mg-asi-gfb-checklisten\//.test(j.format || '')) throw new Error('Vorlagendatei hat ein unbekanntes Format.');
    j._geladen = new Date().toISOString();
    await DB.setting('gfbSchema', j);
    return j;
  }
  // Vorlagen-ID: Zahl = myASI-Vorlage, „k-<DriveId>“ = Katalogliste ohne bekannte myASI-ID
  const idAus = x => /^\d+$/.test(String(x)) ? +x : String(x || '');
  const gleich = (a, b) => String(a) === String(b);
  // Name vergleichbar machen (Schema, Katalog und myASI-Vorlagenliste schreiben Namen leicht unterschiedlich)
  const norm = n => String(n || '').replace(/\.docx$/i, '').replace(/^Checkliste-GfB(-Standard)?-?\s*/i, '').replace(/^Checkliste-GfB_\d+_/i, '')
    .replace(/^(Ergänzung|Basis)\s*-\s*/i, '').replace(/\b(ASD|BBG|IV)\b/g, '').replace(/[_/\-–>]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

  // Katalogliste (CklParse-Schema) in das Formularschema des GfB-Moduls übersetzen
  function ausKatalog(l, id) {
    return {
      vorlageId: id, vorlage: l.name, driveId: l.id, checkboxen: l.checkboxen, art: l.art, _kat: l,
      fragen: l.fragen.map(q => {
        const labels = q.antwort.map(o => String(o.l || '').toLowerCase());
        const jn = q.antwort.length === 2 && labels.includes('ja') && labels.includes('nein');
        return {
          nr: q.nr || '', frage: q.text, abschnitt: q.abschnitt || '', feld: !!q.feld,
          optionen: q.optionen.map(o => ({ cb: o.cb, text: o.l, freitext: /:\s*$/.test(o.l || '') })),
          ...(jn ? { antwort: { ja: q.antwort[labels.indexOf('ja')].cb, nein: q.antwort[labels.indexOf('nein')].cb } } : {}),
          ...(!jn && q.antwort.length ? { bewertung: q.antwort.map(o => ({ cb: o.cb, text: o.l || '?' })) } : {})
        };
      })
    };
  }

  // Alle wählbaren Checklisten: Schema zuerst (hat myASI-IDs), dann GfB-Listen aus dem Katalog, die dort fehlen
  async function quellen(neuLaden) {
    let s = null, kat = null;
    try { s = await schema(neuLaden); } catch (err) { if (neuLaden) console.warn(err); }
    try { kat = await Ckl.katalog(!!neuLaden); } catch (err) { console.warn('Katalog', err); }
    if (!s && !kat) throw new Error('Keine Checklisten-Vorlagen im Gerät. Mit Netz „Vorlagen neu laden“ oder am PC unter Einstellungen > „Checklisten-Vorlagen“ einlesen.');
    const vorlagenAsd = (s && s.vorlagenAsd) || [];
    const liste = (s ? s.checklisten : []).map(c => ({ ...c, art: /^Ergänzung/i.test(c.vorlage) ? 'GfB-Ergänzung' : 'GfB-Basis' }));
    const belegt = new Set(liste.map(c => norm(c.vorlage)));
    for (const l of (kat ? kat.listen : []).filter(l => l.gruppe === 'gfb')) {
      const n = norm(l.datei || l.name);
      if (belegt.has(n)) continue;
      belegt.add(n);
      const va = vorlagenAsd.find(x => norm(x.name) === n);
      if (va && liste.some(c => gleich(c.vorlageId, va.id))) continue;
      liste.push(ausKatalog(l, va ? va.id : 'k-' + l.id));
    }
    liste.sort((a, b) => (a.art === b.art ? 0 : a.art === 'GfB-Basis' ? -1 : 1) || String(a.vorlage).localeCompare(String(b.vorlage), 'de'));
    return { s, kat, liste, vorlagenAsd, checklisten: liste, fehlend: vorlagenAsd.filter(x => !liste.some(c => gleich(c.vorlageId, x.id))) };
  }
  const ckVon = (q, id) => q.liste.find(c => gleich(c.vorlageId, id));

  async function alle() { return (await DB.setting('gfbPakete')) || {}; }
  // inhalt: Angaben geändert. Lag die Checkliste schon in Drive, wird sie beim nächsten Abgleich dort aktualisiert.
  async function sichern(p, inhalt = true) {
    if (inhalt) { p.geaendert = new Date().toISOString(); if (p.drive.json) p.driveOffen = p.geaendert; }
    const a = await alle(); a[p.id] = p; await DB.setting('gfbPakete', a);
  }

  // Checklisten von vor 0.6.42 haben noch kein driveOffen: dort zählt eine Änderung deutlich nach dem letzten Speichern in Drive.
  const offen = p => !!(p.drive && p.drive.json) && (p.driveOffen === undefined ? p.status === 'in Drive' && new Date(p.geaendert) - new Date(p.drive.am) > 60000 : !!p.driveOffen);
  // Abgleich (aus app.js): in Drive gespeicherte und danach geänderte Checklisten dort aktualisieren. Entwürfe, die noch nie
  // gespeichert wurden, bleiben wie in den anderen Modulen im Gerät.
  async function abgleich(kundenOrdnerApp) {
    const liste = Object.values(await alle()).filter(offen), fehler = [];
    let n = 0;
    for (const x of liste) {
      Busy.text(`Abgleich: GfB-Checkliste ${++n} von ${liste.length} …`);
      const p = cur && cur.id === x.id ? cur : x;
      try { await inDrive(p, kundenOrdnerApp); }
      catch (err) { console.error(err); await sichern(p, false);   // schon angelegte Dateien merken, sonst entstehen beim nächsten Mal Doppel
        fehler.push(`${x.kunde.name}: ${err.message || err}`); }
    }
    if (fehler.length) throw new Error(fehler.join('; '));
    return n;
  }

  function neu(k) {
    return {
      format: 'mg-asi-gfb-paket/1', id: DB.id('g'), kundeId: k.id,
      kunde: { typ: k.typ, nr: k.nr || '', name: k.name, myasiId: k.myasiId || null },
      modus: k.typ === 'asd' ? 'neu' : 'nur-drive', myasiGfb: '', bereich: '',
      kopf: { betriebsteil: '', beratungMit: '', datum: heute(), sifa: '' },
      vorlagen: [], anfordern: [], hinweis: '', status: 'Entwurf', drive: { docx: {} },
      erstellt: new Date().toISOString()
    };
  }

  function vorschlag(k, p, s) {
    const text = [k.bereiche, k.branche, k.name, p.bereich, p.kopf.betriebsteil].filter(Boolean).join(' ');
    const out = new Map();
    for (const r of REGELN) if (r.re.test(text)) for (const id of r.ids) if (!out.has(id)) out.set(id, r.grund);
    // M12 verweist auf Folgemodule
    const m12 = p.vorlagen.find(v => v.id === 511), ck = ckVon(s, 511);
    if (m12 && ck) for (const q of ck.fragen) for (const o of q.optionen) if (m12.w[o.cb]) {
      if (/kurier|zustell/i.test(o.text)) out.set(326, 'aus M12: Kurier / Zustellung');
      if (/ladung|material/i.test(o.text)) out.set(598, 'aus M12: Ladungssicherung');
    }
    for (const v of p.vorlagen) out.delete(idAus(v.id));
    return [...out].map(([id, grund]) => ({ id, grund, ck: ckVon(s, id), name: (ckVon(s, id) || {}).vorlage || (s.vorlagenAsd.find(x => x.id === id) || {}).name }));
  }

  // ---------- Ansichten ----------
  const views = {
    async gfb(arg) {
      if (!arg || arg.startsWith('-')) return uebersicht(arg);
      if (arg.startsWith('neu~')) {
        const k = await DB.get('kunden', arg.slice(4));
        if (!k) return '<p>Kunde nicht gefunden.</p>';
        cur = neu(k); cur.kopf.sifa = (await DB.setting('gfbSifa')) || '';
        if (k.bereiche) cur.bereich = String(k.bereiche).split(/[;,]/)[0].trim();
        await sichern(cur);
        history.replaceState(null, '', '#gfb/' + cur.id);
      } else if (!cur || cur.id !== arg) {
        cur = (await alle())[arg] || null;
        if (!cur) return '<p>Checkliste nicht gefunden. <a href="#gfb">Zur Übersicht</a></p>';
      }
      return editor();
    }
  };

  // Status der Liste: Nach „Paket angefordert“ zählt der Auftrag an Claude
  async function zeile(p, mitKunde) {
    const a = p.status === 'Paket angefordert' ? await Desktop.auftragZu('gfb-paket', 'paket', p.id, p.auftragId) : null;
    const st = a && { 'in-arbeit': 'Paket in Arbeit', erledigt: 'Paket erledigt', klaerung: 'Klärung nötig' }[a.status] || p.status;
    const kl = a && a.status === 'erledigt' ? 'ok' : a && a.status === 'klaerung' ? 'warn' : '';
    const vorl = p.vorlagen.map(v => e(kurz(v.name))).join(', ') || 'keine Vorlage', datum = api.datumDE(p.kopf.datum);
    return `<div class="lrow"><a href="#gfb/${e(p.id)}"><span class="grow">${mitKunde ? e(p.kunde.name) : datum + (p.bereich ? ' · ' + e(p.bereich) : '')}<br>
        <span class="mut">${mitKunde ? datum + ' · ' : ''}${vorl}</span></span>
        ${Pflicht.badge(p)}<span class="badge ${kl}">${e(st)}</span></a>${Vorgang.wegKnopf('gfbLoeschen', p.id)}</div>`;
  }
  async function uebersicht(arg) {
    const ps = Object.values(await alle()).sort((a, b) => b.geaendert.localeCompare(a.geaendert));
    const kunden = (await DB.all('kunden')).filter(k => !k.hauptId || true).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const zeilen = []; for (const p of ps) zeilen.push(await zeile(p, true));
    let s = null; try { s = await quellen(); } catch (err) { s = null; }
    const neu = () => `${s ? '' : `<div class="card"><p>Die Vorlagen sind noch nicht im Gerät. Einmal mit Netz laden, dafür ist die Google-Anmeldung nötig. Danach geht das Ausfüllen auch offline.</p>
        <button class="btn" data-act="gfbSchemaNeu">Vorlagen laden</button></div>`}<div class="card">
        <p class="mut">Kunde wählen. Danach Vorlage(n) aus myASI wählen und die Basis-Checkliste ausfüllen.</p>
        <div class="row"><select id="gfbKunde" data-pf="P" style="flex:1" ${kunden.some(k => k.id === Wf.fest()) ? 'disabled' : ''}><option value="">Kunde wählen …</option>
          ${kunden.map(k => `<option value="${e(k.id)}" ${k.id === Wf.fest() ? 'selected' : ''}>${e(k.name)}${k.typ === 'asd' ? ' (' + e(k.nr || '') + ')' : ' (Individual)'}</option>`).join('')}</select>
          <button class="btn pri" data-act="gfbNeu">Anlegen</button></div>${Vorgang.kundenLeer(kunden, kunden)}</div>`;
    const liste = () => `
      <div class="list card">${zeilen.join('') || '<span class="mut">keine</span>'}</div>
      <p class="mut">Entfernen nimmt die Checkliste nur aus diesem Gerät. In Drive gespeicherte Dateien bleiben.</p>`;
    const vorlagen = () => `<div class="card"><p>Vorlagen: ${s ? `${s.liste.length} GfB-Checklisten direkt wählbar${s.kat ? `, Katalog vom ${new Date(s.kat.erstellt).toLocaleDateString('de-DE')}` : ''}` : 'noch nicht geladen'}.
        <button class="btn" data-act="gfbSchemaNeu">Vorlagen neu laden</button></p></div>`;
    return Menue.seite('gfb', arg, 'Gefährdungsbeurteilung', [
      { id: 'neu', symbol: 'plus', titel: 'Neue Checkliste', klein: 'Kunde und Vorlage wählen', haupt: 1, html: neu },
      { id: 'liste', symbol: 'liste', titel: 'Checklisten im Gerät', klein: 'öffnen und fortsetzen', marke: ps.length, html: liste },
      { href: '#gfbm', symbol: 'haken', titel: 'GfB aus myASI', klein: 'ansehen' },
      { id: 'vorlagen', symbol: 'blatt', titel: 'Vorlagen', klein: s ? 'neu laden' : 'noch nicht geladen', html: vorlagen }]);
  }

  // Frage ohne Antwort, Bemerkung oder Angabe
  const offenF = (v, q, qi) => !String((v.n || {})[qi] || '').trim() && !(q.feld && String((v.f || {})[qi] || '').trim()) &&
    ![...q.optionen.map(o => o.cb), ...(q.antwort ? [q.antwort.ja, q.antwort.nein] : []), ...(q.bewertung || []).map(b => b.cb)].some(cb => v.w[cb]);
  const anzahlOffen = (v, ck) => ck ? ck.fragen.filter((q, qi) => offenF(v, q, qi)).length : 0;
  const luecken = (p, s) => !p.vorlagen.length ? [{ s: 'P', t: 'Mindestens eine Checkliste', z: '#gfbVorlageWahl', halt: true }] : p.vorlagen.map((v, vi) => {
    const ck = ckVon(s, v.id), n = anzahlOffen(v, ck); return n && { s: 'G', t: `${kurz(v.name)}: ${n} von ${ck.fragen.length} Fragen offen`, z: `[data-gfbopen="${vi}"] .ck.pflicht` };
  }).filter(Boolean);
  const kurz = n => String(n || '').replace(/^Ergänzung - /, 'Erg. ').replace(/ ASD$/, '');

  async function editor() {
    const p = cur, s = await quellen();
    const k = await DB.get('kunden', p.kundeId) || {};
    const asd = p.kunde.typ === 'asd';
    const vs = vorschlag(k, p, s);
    const vorhanden = new Set(p.vorlagen.map(v => String(v.id)));
    const jetztDa = p.anfordern.filter(id => ckVon(s, id) && !vorhanden.has(String(id)));
    const nochOffen = p.anfordern.filter(id => !ckVon(s, id));
    const nameVon = id => (ckVon(s, id) || {}).vorlage || (s.vorlagenAsd.find(x => gleich(x.id, id)) || {}).name || id;
    const wahl = arten => s.liste.filter(c => !vorhanden.has(String(c.vorlageId)) && arten.includes(c.art)).map(c => `<option value="${e(c.vorlageId)}">${e(c.vorlage)}</option>`).join('');
    const ap = (k.ansprechListe || []).map(x => x.name).filter(Boolean);
    return `<h2>GfB-Checkliste: ${e(p.kunde.name)}</h2>
      <p><span class="badge ${asd ? '' : 'ind'}">${asd ? 'ASD-Kunde ' + e(p.kunde.nr) : 'Individual-Kunde, nichts nach myASI'}</span> <span class="badge">${e(p.status)}</span></p>
      <details class="sec" open><summary>1. Rahmen</summary><div class="body">
        ${asd ? `<div class="f"><span>Ziel in myASI</span>
        <div class="seg" role="group">${[['neu', 'Neue GfB anlegen'], ['aktualisieren', 'Bestehende GfB aktualisieren']].map(([v, t]) => `<button type="button" data-act="gfbSeg" data-gfbset="modus" data-v="${v}" aria-pressed="${p.modus === v}">${t}</button>`).join('')}</div></div>
        ${p.modus === 'aktualisieren' ? `<label class="f"><span>Welche GfB in myASI (Name oder Nummer)</span><input type="text" data-gfb="myasiGfb" value="${e(p.myasiGfb)}" placeholder="z. B. Büro / Kasse oder 198498"></label>` : ''}` : ''}
        <label class="f"><span>Betreuungsbereich</span><input type="text" data-gfb="bereich" value="${e(p.bereich)}" list="gfbBereiche"></label>
        <datalist id="gfbBereiche">${String(k.bereiche || '').split(/[;,]/).map(x => x.trim()).filter(Boolean).map(x => `<option value="${e(x)}">`).join('')}</datalist>
        <label class="f"><span>Betriebsteil</span><input type="text" data-gfb="kopf.betriebsteil" value="${e(p.kopf.betriebsteil)}"></label>
        <label class="f"><span>Beratung mit</span><input type="text" data-gfb="kopf.beratungMit" value="${e(p.kopf.beratungMit)}" list="gfbAP"></label>
        <datalist id="gfbAP">${ap.map(x => `<option value="${e(x)}">`).join('')}</datalist>
        <label class="f"><span>Datum</span><input type="date" data-pf="P" data-gfb="kopf.datum" value="${e(p.kopf.datum)}"></label>
        <label class="f"><span>Fachkraft für Arbeitssicherheit / Firma</span><input type="text" data-gfb="kopf.sifa" value="${e(p.kopf.sifa)}" placeholder="Name / Firma (wird gemerkt)"></label>
      </div></details>
      <details class="sec" open><summary>2. Vorlagen aus myASI (${p.vorlagen.length})</summary><div class="body">
        ${p.vorlagen.map(v => `<div class="row"><span class="grow">${e(v.name)}</span><button class="btn del" data-act="gfbVorlageWeg" data-id="${e(v.id)}">entfernen</button></div>`).join('') || '<p class="mut">Noch keine Vorlage gewählt.</p>'}
        ${jetztDa.length ? `<div class="hint"><b>Angeforderte Vorlagen sind jetzt da.</b>${jetztDa.map(id => `<div class="row" style="margin-top:6px"><span class="grow">${e(nameVon(id))}</span><button class="btn pri" data-act="gfbVorlage" data-id="${e(ckVon(s, id).vorlageId)}" data-anf="${e(id)}">übernehmen</button></div>`).join('')}</div>` : ''}
        ${vs.length ? `<h3>Vorschlag</h3>${vs.map(x => `<div class="row"><span class="grow">${e(x.name || x.id)} <span class="mut">(${e(x.grund)})</span></span>
          ${x.ck ? `<button class="btn" data-act="gfbVorlage" data-id="${e(x.id)}">übernehmen</button>` : `<button class="btn" data-act="gfbAnfordern" data-id="${e(x.id)}">fehlt, anfordern</button>`}</div>`).join('')}` : ''}
        <h3>Weitere Vorlage (${s.liste.filter(c => !vorhanden.has(String(c.vorlageId))).length} verfügbar)</h3>
        <div class="row"><select id="gfbVorlageWahl" ${p.vorlagen.length ? '' : 'data-pf="P" data-pfleer="1"'} style="flex:1"><option value="">Checkliste wählen …</option>
          <optgroup label="GfB-Basis-Checklisten">${wahl(['GfB-Basis'])}</optgroup><optgroup label="GfB-Ergänzungen">${wahl(['GfB-Ergänzung'])}</optgroup></select>
          <button class="btn" data-act="gfbVorlageAdd">hinzufügen</button></div>
        ${s.fehlend.filter(x => !p.anfordern.some(a => gleich(a, x.id))).length ? `<details style="margin-top:10px"><summary class="mut">Vorlage fehlt in der Liste? (${s.fehlend.length} myASI-Vorlagen noch nicht in Drive)</summary>
          <div class="row" style="margin-top:8px"><select id="gfbAnfWahl" style="flex:1"><option value="">myASI-Vorlage wählen …</option>
          ${s.fehlend.filter(x => !p.anfordern.some(a => gleich(a, x.id))).map(x => `<option value="${x.id}">${e((x.gruppe ? x.gruppe.replace(/^Eigene ASD DL Standards \/ /, '') + ': ' : '') + x.name)}</option>`).join('')}</select>
          <button class="btn" data-act="gfbAnfAdd">anfordern</button></div>
          <p class="mut">Anfordern legt sofort einen Auftrag an. Claude lädt die Word-Vorlage beim nächsten „Aufträge abarbeiten“ aus myASI nach Drive (_Vorlagen_myASI) und liest den Katalog neu ein. Danach erscheint sie hier unter „Angeforderte Vorlagen sind jetzt da“.</p></details>` : ''}
        ${nochOffen.length ? `<p class="mut">Angefordert, noch nicht in Drive: ${nochOffen.map(id => e(nameVon(id))).join(', ')}. Weiter mit „Aufträge abarbeiten“ im Chat.</p>` : ''}
      </div></details>
      ${p.vorlagen.map((v, vi) => checkliste(v, vi, ckVon(s, v.id))).join('')}
      <details class="sec" open><summary>${p.vorlagen.length + 3}. Abschluss</summary><div class="body">
        <label class="f"><span>Hinweis an Claude (optional)</span><textarea data-gfb="hinweis" rows="3" placeholder="z. B. Fotos der Begehung vom … berücksichtigen">${e(p.hinweis)}</textarea></label>
        <p><button class="btn pri" data-act="gfbDrive">Speichern und nach Drive (Word erzeugen)</button></p>
        ${p.drive.json ? `<p class="mut">Gespeichert in ${e(p.drive.pfad || '050_Gefährdungsbeurteilungen')}: ${Object.entries(p.drive.docx || {}).map(([vid, id]) => `<a href="https://drive.google.com/file/d/${e(id)}/view" target="_blank" rel="noopener">${e(kurz((p.vorlagen.find(v => String(v.id) === vid) || {}).name || vid))}.docx</a> ${Pdf.knopf(id)}`).join(' ')}${p.drive.am ? ' · ' + new Date(p.drive.am).toLocaleString('de-DE') : ''}</p>` : ''}
        <p><button class="btn ye" data-act="gfbPaket" ${p.drive.json ? '' : 'disabled'}>Freigabepaket an Claude</button></p>
        <p class="mut">${asd
          ? 'Claude erstellt daraus die GfB nach myASI-Schema (Fotos, Begehungsbericht, Checklisten, Stammdaten), legt sie in 050 ab und überträgt nach deinem Ja im Chat: Checkliste hochladen, GfB anlegen oder aktualisieren, zurücklesen. Leistung ist ein eigener Vorgang.'
          : 'Individual-Kunde: Claude erstellt die GfB nur als Datei in 050, nichts geht nach myASI.'}</p>
      </div></details>`;
  }

  function checkliste(v, vi, ck) {
    if (!ck) return `<details class="sec"><summary>${vi + 3}. ${e(v.name)}</summary><div class="body"><p class="mut">Checkliste nicht im Gerät.</p></div></details>`;
    const zahl = Object.values(v.w).filter(Boolean).length;
    return `<details class="sec" ${v._zu ? '' : 'open'} data-gfbopen="${vi}"><summary>${vi + 3}. ${e(ck.vorlage)} <span class="mut">(${zahl} angekreuzt, ${anzahlOffen(v, ck)} von ${ck.fragen.length} Fragen offen)</span><span data-pfsum="G"></span></summary><div class="body">
      <p><button class="btn" data-act="gfbLetzte" data-vi="${vi}">Aus letzter Checkliste dieses Kunden übernehmen</button></p>
      ${(() => { let abs = null; return ck.fragen.map((q, qi) => { let h = ''; if (q.abschnitt && q.abschnitt !== abs) { abs = q.abschnitt; h = `<div class="ckl-abs">${e(abs)}</div>`; } return h + frage(v, vi, q, qi); }).join(''); })()}
    </div></details>`;
  }

  function frage(v, vi, q, qi) {
    const opt = q.optionen.map(o => `<label class="chk"><input type="checkbox" data-gfbw="${vi}.${o.cb}" ${v.w[o.cb] ? 'checked' : ''}> ${e(o.text || '(ohne Text)')}</label>
      ${o.freitext ? `<input type="text" data-gfbt="${vi}.${o.cb}" value="${e(v.t[o.cb] || '')}" placeholder="Sonstiges" ${v.w[o.cb] ? '' : 'hidden'}>` : ''}`).join('');
    const jn = q.antwort ? `<div class="seg" role="group">${[['ja', 'Ja'], ['nein', 'Nein']].map(([key, t]) => `<button type="button" data-act="gfbSeg" data-gfbjn="${vi}.${q.antwort[key]}.${q.antwort[key === 'ja' ? 'nein' : 'ja']}" aria-pressed="${!!v.w[q.antwort[key]]}">${t}</button>`).join('')}</div>` : '';
    const bw = q.bewertung ? `<div class="seg" role="group">${q.bewertung.map(b => `<button type="button" data-act="gfbSeg" data-gfbbw="${vi}.${b.cb}.${q.bewertung.map(x => x.cb).join('-')}" aria-pressed="${!!v.w[b.cb]}">${e(b.text)}</button>`).join('')}</div>` : '';
    const frei = !q.optionen.some(o => o.freitext) && /sonst/i.test(q.frage);
    const feld = q.feld ? `<input type="text" style="margin-top:6px" data-gfbf="${vi}.${qi}" value="${e((v.f || {})[qi] || '')}" placeholder="Angabe">` : '';
    return `<div class="ck" data-pf="G" data-pfo data-pfleer="${offenF(v, q, qi) ? 1 : 0}"><div class="q">${q.nr ? e(q.nr) + (/[.)]$/.test(q.nr) ? ' ' : '. ') : ''}${e(q.frage)}</div>${opt}${jn}${bw}${feld}
      ${q.feld ? '' : `<input type="text" class="mut" style="margin-top:6px" data-gfbn="${vi}.${qi}" value="${e(v.n[qi] || '')}" placeholder="${frei ? 'Angabe' : 'Bemerkung (erscheint im Word unter „Ergänzende Angaben“)'}">`}</div>`;
  }

  // ---------- Word befüllen ----------
  async function vorlageBlob(ck) {
    const key = 'gfbVorlage_' + ck.vorlageId;
    const c = await DB.setting(key);
    if (c && c.driveId === ck.driveId && c.blob) return c.blob;
    const b = await Drive.blob(ck.driveId);
    await DB.setting(key, { driveId: ck.driveId, blob: b });
    return b;
  }

  function run(doc, text, vorlageRun) {
    const r = doc.createElementNS(W, 'w:r');
    const rpr = vorlageRun && [...vorlageRun.childNodes].find(n => n.localName === 'rPr');
    if (rpr) r.appendChild(rpr.cloneNode(true));
    const t = doc.createElementNS(W, 'w:t');
    t.setAttribute('xml:space', 'preserve'); t.textContent = text;
    r.appendChild(t); return r;
  }
  const kinder = (el, name) => [...el.childNodes].filter(n => n.nodeType === 1 && n.namespaceURI === W && n.localName === name);
  const text = el => [...el.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('').trim();

  async function wordFuellen(ck, v, p, ohneAsd) {
    const eintraege = await Zip.lesen(await vorlageBlob(ck));
    const di = eintraege.find(x => x.name === 'word/document.xml');
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(di.data), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Word-Vorlage nicht lesbar.');
    const sdts = [...doc.getElementsByTagNameNS(W, 'sdt')].filter(s => s.getElementsByTagNameNS(W14, 'checkbox').length);
    if (sdts.length !== ck.checkboxen) throw new Error(`Vorlage ${ck.vorlage}: ${sdts.length} Kästchen statt ${ck.checkboxen}. Vorlage hat sich geändert, Claude muss sie neu einlesen.`);
    sdts.forEach((s, i) => {
      const an = !!v.w[i];
      const cb = s.getElementsByTagNameNS(W14, 'checkbox')[0];
      const chk = cb.getElementsByTagNameNS(W14, 'checked')[0];
      if (chk) chk.setAttributeNS(W14, 'w14:val', an ? '1' : '0');
      const st = cb.getElementsByTagNameNS(W14, an ? 'checkedState' : 'uncheckedState')[0];
      const code = (st && st.getAttributeNS(W14, 'val')) || (an ? '2612' : '2610');
      const inhalt = s.getElementsByTagNameNS(W, 'sdtContent')[0];
      const t = inhalt && inhalt.getElementsByTagNameNS(W, 't')[0];
      if (t) t.textContent = String.fromCodePoint(parseInt(code, 16));
      // Freitext hinter „Sonstiges“ einsetzen: vor dem nächsten Kästchen im selben Absatz, sonst am Absatzende
      const ft = (v.t[i] || '').trim();
      if (an && ft) {
        let n = s.nextSibling, letzterRun = null, erledigt = false;
        while (n && !(n.nodeType === 1 && n.localName === 'sdt' && n.getElementsByTagNameNS(W14, 'checkbox').length)) {
          if (n.nodeType === 1 && n.localName === 'sdt') {          // Textfeld („Klicken oder tippen …“) mit dem Text füllen
            const ts = [...n.getElementsByTagNameNS(W, 't')];
            if (ts.length) { ts[0].textContent = ' ' + ft; ts.slice(1).forEach(x => { x.textContent = ''; }); [...n.getElementsByTagNameNS(W, 'showingPlcHdr')].forEach(x => x.remove()); erledigt = true; break; }
          }
          if (n.nodeType === 1 && n.localName === 'r') {
            letzterRun = n;
            const t = [...n.getElementsByTagNameNS(W, 't')].find(x => /_{3,}/.test(x.textContent));
            if (t) { t.textContent = t.textContent.replace(/_{3,}/, ' ' + ft + ' '); t.setAttribute('xml:space', 'preserve'); erledigt = true; break; }
          }
          n = n.nextSibling;
        }
        if (!erledigt) s.parentNode.insertBefore(run(doc, ' ' + ft, letzterRun || s.getElementsByTagNameNS(W, 'r')[0]), n);
      }
    });
    // Kopffelder: Wert in die leere Zelle unter der Bezeichnung, sonst als neuer Absatz in die Bezeichnungszelle
    const werte = { 'Kunde': p.kunde.name, 'Kunden-Nr.': p.kunde.nr, 'Fachkraft für Arbeitssicherheit/Firma': p.kopf.sifa, 'Beratung mit': p.kopf.beratungMit, 'Betriebsteil': p.kopf.betriebsteil || p.bereich, 'Datum': p.kopf.datum ? api.datumDE(p.kopf.datum) : '' };
    const tbl = doc.getElementsByTagNameNS(W, 'tbl')[0];
    if (tbl) {
      const zeilen = kinder(tbl, 'tr').map(tr => kinder(tr, 'tc'));
      zeilen.forEach((zellen, ri) => zellen.forEach((tc, ci) => {
        const lab = text(tc).replace(/:\s*$/, '');
        const wert = werte[lab];
        if (!wert || !text(tc).endsWith(':')) return;
        const vr = tc.getElementsByTagNameNS(W, 'r')[0];
        const unten = zeilen[ri + 1] && zeilen[ri + 1][ci];
        const vm = unten && unten.getElementsByTagNameNS(W, 'vMerge').length;
        if (unten && !vm && !text(unten)) {
          const pEl = unten.getElementsByTagNameNS(W, 'p')[0];
          if (pEl) { pEl.appendChild(run(doc, wert, vr)); return; }
        }
        const pNeu = doc.createElementNS(W, 'w:p'); pNeu.appendChild(run(doc, wert, vr)); tc.appendChild(pNeu);
      }));
    }
    // Bemerkungen je Frage am Ende
    const notizen = ck.fragen.map((q, qi) => [q, (v.n[qi] || '').trim()]).filter(x => x[1]);
    if (notizen.length || p.hinweisWord) {
      const body = doc.getElementsByTagNameNS(W, 'body')[0];
      const sect = kinder(body, 'sectPr')[0] || null;
      const abs = (txt, fett) => { const pEl = doc.createElementNS(W, 'w:p'); const r = run(doc, txt); if (fett) { const rpr = doc.createElementNS(W, 'w:rPr'); rpr.appendChild(doc.createElementNS(W, 'w:b')); r.insertBefore(rpr, r.firstChild); } pEl.appendChild(r); body.insertBefore(pEl, sect); };
      abs('Ergänzende Angaben', true);
      for (const [q, n] of notizen) abs(`${q.nr ? q.nr + '. ' : ''}${q.frage.split(' / ')[0].replace(/:\s*$/, '')}: ${n}`);
    }
    let xml = new XMLSerializer().serializeToString(doc);
    if (!xml.startsWith('<?xml')) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + xml;
    di.data = new TextEncoder().encode(xml);
    return Zip.schreiben(ohneAsd ? Ckl.neutral(eintraege, Ckl.neutralName(kurz(ck.vorlage))) : eintraege);
  }

  // ---------- Drive ----------
  async function kundenOrdner(k) {
    if (!k.driveFolderId) throw new Error('Kundenordner fehlt noch. Bitte erst abgleichen.');
    return Drive.ensureFolder('050_Gefährdungsbeurteilungen', k.driveFolderId);
  }

  async function inDrive(p = cur, ordnerFn = null) {
    const s = await quellen(), standVorher = p.driveOffen;
    const k = await DB.get('kunden', p.kundeId);
    if (!k) throw new Error('Kunde nicht im Gerät.');
    const dir = ordnerFn ? await Drive.ensureFolder('050_Gefährdungsbeurteilungen', await ordnerFn(k)) : await kundenOrdner(k);
    for (const v of p.vorlagen) {
      const ck = ckVon(s, v.id); if (!ck) continue;
      const blob = ck._kat
        ? await Ckl.wordFuellen(ck._kat, { w: v.w, t: v.t, f: v.f || {}, n: v.n, m: {}, fotos: {} },
          { kunde: p.kunde.name, nr: p.kunde.nr, sifa: p.kopf.sifa, beratungMit: p.kopf.beratungMit, betriebsteil: p.kopf.betriebsteil || p.bereich, datum: p.kopf.datum ? api.datumDE(p.kopf.datum) : '' }, {}, k.typ !== 'asd')
        : await wordFuellen(ck, v, p, k.typ !== 'asd');
      const name = `Checkliste-GfB_${san(k.typ === 'asd' ? kurz(ck.vorlage) : Ckl.neutralName(kurz(ck.vorlage)))}_${p.kopf.datum}${p.erstellt ? '_' + new Date(p.erstellt).toTimeString().slice(0, 5).replace(':', '') : ''}.docx`;
      const alt = p.drive.docx[v.id];
      p.drive.docx[v.id] = await Drive.upload(alt ? name : name, DOCX, blob, dir, alt || undefined);
    }
    p.drive.ordner = dir;
    p.drive.pfad = `${await Dateien.kundenPfad(k)}/050_Gefährdungsbeurteilungen`;
    p.drive.am = new Date().toISOString();
    if (p.status === 'Entwurf') p.status = 'in Drive';
    const out = { ...p }; delete out._neu; delete out.driveOffen;
    p.drive.json = await Drive.upload(`GfB-Paket_${p.kopf.datum}_${p.id}.json`, 'application/json', new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), dir, p.drive.json || undefined);
    // Datei-ID in die gespeicherte Fassung zurückschreiben
    await Drive.upload(null, 'application/json', new Blob([JSON.stringify({ ...p, driveOffen: undefined }, null, 2)], { type: 'application/json' }), dir, p.drive.json);
    if (p.driveOffen === standVorher) p.driveOffen = null;   // während des Hochladens Geändertes bleibt offen
    await sichern(p, false);
  }

  async function letzteUebernehmen(vi) {
    const p = cur, v = p.vorlagen[vi];
    const k = await DB.get('kunden', p.kundeId);
    // zuerst im Gerät, dann in Drive suchen
    const lokal = Object.values(await alle()).filter(x => x.id !== p.id && x.kundeId === p.kundeId && x.vorlagen.some(y => gleich(y.id, v.id))).sort((a, b) => b.geaendert.localeCompare(a.geaendert))[0];
    let quelle = lokal && lokal.vorlagen.find(y => gleich(y.id, v.id));
    if (!quelle && navigator.onLine && k && k.driveFolderId) {
      const dir = await Drive.findFolder('050_Gefährdungsbeurteilungen', k.driveFolderId);
      if (dir) {
        const fs = await Drive.list(`name contains 'GfB-Paket_' and '${dir}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc');
        for (const f of fs) {
          try { const j = await Drive.readJson(f.id); if (j.id === p.id) continue; const y = (j.vorlagen || []).find(z => gleich(z.id, v.id)); if (y) { quelle = y; break; } } catch (_) {}
        }
      }
    }
    if (!quelle) throw new Error('Keine frühere Checkliste mit dieser Vorlage gefunden.');
    v.w = { ...quelle.w }; v.t = { ...quelle.t }; v.n = { ...quelle.n }; v.f = { ...(quelle.f || {}) };
    await sichern(p);
  }

  async function paketAnfordern() {
    const p = cur;
    if (!p.drive.json) throw new Error('Erst in Drive speichern.');
    const asd = p.kunde.typ === 'asd';
    const jetzt = new Date().toISOString(), auftragId = DB.id('a');
    // Begehungen dieses Kunden, neueste zuerst: Quelle für Feststellungen und Fotoauswertung (js/fst.js)
    const db = await DB.setting('driveBegehungen'), weg = await Desktop.entfernt('begehungen');
    const begehungen = ((db && db.liste) || []).filter(b => !weg.has(b.id) && b.kunde.typ === p.kunde.typ && (asd ? b.kunde.nr === p.kunde.nr : b.kunde.name === p.kunde.name))
      .map(b => ({ fileId: b.id, datei: b.name, datum: b.datum, anlass: b.anlass || '', fotos: b.fotos }));
    const auftrag = {
      format: 'mg-asi-auftrag/1', id: auftragId, typ: 'gfb-paket', erstellt: jetzt, status: 'offen',
      kunde: p.kunde, paket: { fileId: p.drive.json, ordner: p.drive.ordner, docx: p.drive.docx, id: p.id },
      modus: p.modus, myasiGfb: p.myasiGfb, bereich: p.bereich,
      vorlagen: p.vorlagen.map(v => ({ id: v.id, name: v.name, ...(v.driveId ? { driveId: v.driveId } : {}), ...(typeof v.id === 'string' ? { hinweis: 'myASI-Vorlagen-ID unbekannt (aus Checklisten-Katalog), Vorlage über den Namen zuordnen' } : {}) })), anfordern: p.anfordern,
      hinweis: p.hinweis, begehungen,
      regeln: asd
        ? 'ASD-Kunde. GfB nach myASI-Schema aus Checkliste, Fotos, Begehungsbericht und Stammdaten erstellen, als Datei in 050 ablegen. Übertragung nach myASI (Checkliste hochladen, GfB anlegen oder aktualisieren, zurücklesen) erst nach EINEM ausdrücklichen Ja im Chat für dieses Paket. Leistung ist ein eigener Vorgang mit eigenem Ja. Nichts erfinden, Unklares NICHT VERIFIZIERT.'
        : 'Individual-Kunde: GfB nur als Datei in 050, keine Übertragung nach myASI.',
      ergebnis: null
    };
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const auf = await Drive.ensureFolder('auftraege', app);
    await Drive.upload(`Auftrag_${jetzt.slice(0, 10)}_gfb-paket_${san(p.kunde.nr || p.kunde.name)}_${p.id}.json`, 'application/json', new Blob([JSON.stringify(auftrag, null, 2)], { type: 'application/json' }), auf);
    p.status = 'Paket angefordert'; p.auftragId = auftragId;
    await sichern(p, false);
    await Desktop.auftraegeLaden(true);
  }

  // Fehlende myASI-Vorlage sofort als Auftrag an Claude (nicht erst mit dem Paket)
  async function vorlageAnfordern(id) {
    if (!navigator.onLine) throw new Error('Braucht Netz: Der Auftrag wird in Drive abgelegt.');
    const q = await quellen();
    const x = q.vorlagenAsd.find(y => gleich(y.id, id)) || { id, name: String(id) };
    const jetzt = new Date().toISOString();
    const auftrag = { format: 'mg-asi-auftrag/1', id: DB.id('a'), typ: 'vorlage-anfordern', erstellt: jetzt, status: 'offen',
      kunde: cur.kunde, paket: { id: cur.id }, vorlagen: [{ id: x.id, name: x.name, gruppe: x.gruppe || '' }],
      regeln: 'Word-Vorlage (Basis-Checkliste GfB) aus myASI „Dokumente“ nach myASI/_Vorlagen_myASI/02_ASD_Basis-Checklisten-GfB laden (Download nur nach Bestätigung im Chat), danach Checklisten-Katalog neu einlesen lassen. Nichts nach myASI schreiben.',
      ergebnis: null };
    await Drive.signIn(true);
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const auf = await Drive.ensureFolder('auftraege', app);
    await Drive.upload(`Auftrag_${jetzt.slice(0, 10)}_vorlage-anfordern_${san(x.name).slice(0, 60)}_${auftrag.id}.json`, 'application/json', new Blob([JSON.stringify(auftrag, null, 2)], { type: 'application/json' }), auf);
    if (!cur.anfordern.some(a => gleich(a, id))) cur.anfordern.push(id);
    await sichern(cur);
  }

  // ---------- Eingaben ----------
  function setze(pfad, wert) { const t = pfad.split('.'); let o = cur; while (t.length > 1) o = o[t.shift()]; o[t[0]] = wert; }

  async function eingabe(el) {
    if (!cur) return;
    if (el.dataset.gfb) {
      if (el.dataset.gfb === 'kopf.datum' && !el.value) { api.toast('Ohne Datum geht es nicht, das bisherige bleibt.', 4000); el.value = cur.kopf.datum; return; }
      setze(el.dataset.gfb, el.value);
      if (el.dataset.gfb === 'kopf.sifa') await DB.setting('gfbSifa', el.value);
    } else if (el.dataset.gfbw) {
      const [vi, cb] = el.dataset.gfbw.split('.').map(Number);
      cur.vorlagen[vi].w[cb] = el.checked;
      const ft = document.querySelector(`[data-gfbt="${vi}.${cb}"]`); if (ft) ft.hidden = !el.checked;
    } else if (el.dataset.gfbt) {
      const [vi, cb] = el.dataset.gfbt.split('.').map(Number); cur.vorlagen[vi].t[cb] = el.value;
    } else if (el.dataset.gfbf) {
      const [vi, qi] = el.dataset.gfbf.split('.').map(Number); const v = cur.vorlagen[vi]; v.f = v.f || {}; v.f[qi] = el.value;
    } else if (el.dataset.gfbn) {
      const [vi, qi] = el.dataset.gfbn.split('.').map(Number); cur.vorlagen[vi].n[qi] = el.value;
    } else return;
    await sichern(cur);
    // Offene Fragen nachführen, ohne die Seite neu zu zeichnen
    const d = el.closest('.ck[data-pfleer]'), b = el.closest('[data-gfbopen]'); if (d && b) { const v = cur.vorlagen[+b.dataset.gfbopen], ck = ckVon(await quellen(), v.id), qi = [...b.querySelectorAll('.ck[data-pfleer]')].indexOf(d); d.dataset.pfleer = offenF(v, ck.fragen[qi], qi) ? '1' : '0'; }
  }
  // Kunde nachträglich festgelegt (js/pflicht.js)
  async function umhaengen(altId, fn) { const a = await alle(); for (const id of Object.keys(a)) if (a[id].kundeId === altId) { a[id] = fn(a[id]); a[id].modus = a[id].kunde.typ === 'asd' ? 'neu' : 'nur-drive'; } await DB.setting('gfbPakete', a); cur = null; }

  async function aktion(t) {
    const los = async (fn, ok) => { try { await fn(); if (ok) api.toast(ok); } catch (err) { console.error(err); api.toast(err.message || String(err), 7000); } api.render(); return true; };
    if (t.dataset.gfbset) { cur[t.dataset.gfbset] = t.dataset.v; await sichern(cur); api.render(); return true; }
    if (t.dataset.gfbjn) {
      const [vi, an, aus] = t.dataset.gfbjn.split('.').map(Number); const w = cur.vorlagen[vi].w;
      const war = !!w[an]; w[an] = !war; if (!war) w[aus] = false;
      await sichern(cur); api.render(); return true;
    }
    if (t.dataset.gfbbw) {
      const [vi, an, alle_] = t.dataset.gfbbw.split('.'); const w = cur.vorlagen[+vi].w;
      const war = !!w[+an]; alle_.split('-').forEach(c => { w[+c] = false; }); w[+an] = !war;
      await sichern(cur); api.render(); return true;
    }
    switch (t.dataset.act) {
      case 'gfbNeu': { let id = (document.getElementById('gfbKunde') || {}).value; if (!id) id = await Pflicht.ohneKunde('#gfbKunde', 'GfB-Checkliste'); if (id) location.hash = 'gfb/neu~' + id; return true; }
      case 'gfbLoeschen': {
        const a = await alle(), p = a[t.dataset.id]; if (!p) { await api.render(); return true; }
        if (!Vorgang.entfernenOk({ was: `GfB-Checkliste ${p.kunde.name} vom ${api.datumDE(p.kopf.datum)}`, imDrive: !!p.drive.json,
          zusatz: p.drive.json ? 'Änderungen seit dem letzten Speichern in Drive gehen verloren.' : '' })) return true;
        delete a[t.dataset.id]; await DB.setting('gfbPakete', a); if (cur && cur.id === t.dataset.id) cur = null; api.toast('Aus der App entfernt.'); await api.render(); return true;
      }
      case 'gfbSchemaNeu': return los(() => quellen(true), 'Vorlagen neu geladen.');
      case 'gfbVorlage': case 'gfbVorlageAdd': {
        const id = idAus(t.dataset.act === 'gfbVorlage' ? t.dataset.id : (document.getElementById('gfbVorlageWahl') || {}).value);
        if (!id) { api.toast('Bitte Vorlage wählen.'); return true; }
        const ck = ckVon(await quellen(), id);
        if (!ck) { api.toast('Vorlage nicht im Gerät. Bitte „Vorlagen neu laden“.', 6000); return true; }
        if (!cur.vorlagen.some(v => gleich(v.id, id))) cur.vorlagen.push({ id, name: ck.vorlage, driveId: ck.driveId, w: {}, t: {}, n: {}, f: {} });
        if (t.dataset.anf) cur.anfordern = cur.anfordern.filter(a => !gleich(a, t.dataset.anf));
        await sichern(cur); api.render(); return true;
      }
      case 'gfbVorlageWeg': {
        if (!confirm('Vorlage mit allen Angaben aus dieser Checkliste entfernen?')) return true;
        cur.vorlagen = cur.vorlagen.filter(v => !gleich(v.id, t.dataset.id)); delete cur.drive.docx[t.dataset.id];
        await sichern(cur); api.render(); return true;
      }
      case 'gfbAnfordern': case 'gfbAnfAdd': {
        const id = idAus(t.dataset.act === 'gfbAnfordern' ? t.dataset.id : (document.getElementById('gfbAnfWahl') || {}).value);
        if (!id) { api.toast('Bitte Vorlage wählen.'); return true; }
        return los(() => vorlageAnfordern(id), 'Vorlage angefordert. Im Chat „Aufträge abarbeiten“ schreiben, danach ist sie hier wählbar.');
      }
      case 'gfbLetzte': return los(() => letzteUebernehmen(+t.dataset.vi), 'Angaben übernommen. Bitte prüfen.');
      case 'gfbDrive': {
        const luecke = luecken(cur, await quellen()), ok = await Pflicht.fragen('GfB-Checkliste', luecke, { kunde: await DB.get('kunden', cur.kundeId), ...(cur.vorlagen.length ? { folge: 'Offene Fragen bleiben im Word ohne Kreuz. Die Checkliste bleibt als unvollständig markiert und lässt sich ergänzen.' } : {}) });
        if (!ok || (ok !== 'weiter' && !Vorgang.bestaetigen('GfB-Checkliste'))) return true;
        cur.pfOffen = Pflicht.vermerk(luecke);
      } t.disabled = true; return los(() => inDrive(), 'In Drive gespeichert, Word-Dateien erzeugt.');
      case 'gfbPaket': t.disabled = true; return los(paketAnfordern, 'Freigabepaket angelegt. Im Chat „Aufträge abarbeiten“ schreiben.');
    }
    return false;
  }

  function init(a) {
    api = a;
    document.addEventListener('change', ev => { const el = ev.target; if (el.closest && el.closest('[data-gfb],[data-gfbw],[data-gfbt],[data-gfbn],[data-gfbf]')) eingabe(el); });
    document.addEventListener('toggle', ev => { const d = ev.target; if (cur && d.dataset && d.dataset.gfbopen !== undefined) { const v = cur.vorlagen[+d.dataset.gfbopen]; if (v) v._zu = !d.open; } }, true);
  }

  // für die Kundendaten: Checklisten dieses Kunden im Gerät
  async function kundenListe(k) {
    const ps = Object.values(await alle()).filter(p => p.kundeId === k.id).sort((a, b) => b.geaendert.localeCompare(a.geaendert));
    const html = []; for (const p of ps) html.push(await zeile(p, false));
    return { anzahl: ps.length, html: html.join('') };
  }
  return { views, aktion, init, umhaengen, schema, quellen, alle, offen, abgleich, wordFuellen, kundenListe, _test: { setCur: p => { cur = p; }, norm, ausKatalog } };
})();
