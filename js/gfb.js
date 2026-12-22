// Modul Gefährdungsbeurteilung (Handy und PC).
// Ablauf: Kunde → Vorlage(n) aus myASI wählen (Basis und Ergänzungen, Vorschlag aus den Kundendaten) →
// Basis-Checkliste als Auswahlliste ausfüllen (vorbefüllt aus Kundendaten und letzter Checkliste) →
// Original-Word aus myASI direkt in der App befüllen, Ablage im Kundenordner 050_Gefährdungsbeurteilungen →
// Freigabepaket als Auftrag an Claude (GfB in myASI neu anlegen oder aktualisieren).
// Die App schreibt nie nach myASI. Claude überträgt erst nach ausdrücklichem Ja im Chat, je Paket.
// Vorlagen und Formularschema: myASI/_app/gfb_checklisten.json (von Claude aus myASI bereitgestellt),
// Word-Vorlagen in myASI/_Module/04_Gefährdungsbeurteilung/10_Vorlagen/Basis-Checklisten myASI.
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
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const f = (await Drive.list(`name='${SCHEMA_DATEI}' and '${app}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc'))[0];
    if (!f) throw new Error(`${SCHEMA_DATEI} fehlt in myASI/_app. Claude muss die Vorlagen bereitstellen.`);
    const j = await Drive.readJson(f.id);
    if (!/^mg-asi-gfb-checklisten\//.test(j.format || '')) throw new Error('Vorlagendatei hat ein unbekanntes Format.');
    j._geladen = new Date().toISOString();
    await DB.setting('gfbSchema', j);
    return j;
  }
  const ckVon = (s, id) => s.checklisten.find(c => c.vorlageId === +id);

  async function alle() { return (await DB.setting('gfbPakete')) || {}; }
  async function sichern(p) {
    p.geaendert = new Date().toISOString();
    const a = await alle(); a[p.id] = p; await DB.setting('gfbPakete', a);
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
    for (const v of p.vorlagen) out.delete(v.id);
    return [...out].map(([id, grund]) => ({ id, grund, ck: ckVon(s, id), name: (ckVon(s, id) || s.vorlagenAsd.find(x => x.id === id) || {}).vorlage || (s.vorlagenAsd.find(x => x.id === id) || {}).name }));
  }

  // ---------- Ansichten ----------
  const views = {
    async gfb(arg) {
      if (!arg) return uebersicht();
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

  async function uebersicht() {
    const ps = Object.values(await alle()).sort((a, b) => b.geaendert.localeCompare(a.geaendert));
    const kunden = (await DB.all('kunden')).filter(k => !k.hauptId || true).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    let s = null; try { s = await schema(); } catch (err) { s = null; }
    return `<h2>Gefährdungsbeurteilung</h2>
      <div class="card"><h3>Neue Checkliste</h3>
        <p class="mut">Kunde wählen. Danach Vorlage(n) aus myASI wählen und die Basis-Checkliste ausfüllen.</p>
        <div class="row"><select id="gfbKunde" style="flex:1"><option value="">Kunde wählen …</option>
          ${kunden.map(k => `<option value="${e(k.id)}">${e(k.name)}${k.typ === 'asd' ? ' (' + e(k.nr || '') + ')' : ' (Individual)'}</option>`).join('')}</select>
          <button class="btn pri" data-act="gfbNeu">Anlegen</button></div></div>
      <p><a class="btn" href="#gfbm">GfB aus myASI ansehen</a></p>
      <h3>Checklisten im Gerät</h3>
      <div class="list card">${ps.map(p => `<div class="lrow"><a href="#gfb/${e(p.id)}"><span class="grow">${e(p.kunde.name)}<br>
        <span class="mut">${api.datumDE(p.kopf.datum)} · ${p.vorlagen.map(v => e(kurz(v.name))).join(', ') || 'keine Vorlage'}</span></span>
        <span class="badge ${p.status === 'Paket angefordert' ? 'ok' : ''}">${e(p.status)}</span></a>
        <button type="button" class="btn del" data-act="gfbLoeschen" data-id="${e(p.id)}">Löschen</button></div>`).join('') || '<span class="mut">keine</span>'}</div>
      <p class="mut">Löschen entfernt die Checkliste nur aus diesem Gerät. In Drive gespeicherte Dateien bleiben.</p>
      <p class="mut">Vorlagen: ${s ? `${s.checklisten.length} Checklisten im Gerät, Stand ${e(s.abgerufen || '')}` : 'noch nicht geladen'}.
        <button class="btn" data-act="gfbSchemaNeu">Vorlagen neu laden</button></p>`;
  }

  const kurz = n => String(n || '').replace(/^Ergänzung - /, 'Erg. ').replace(/ ASD$/, '');

  async function editor() {
    const p = cur, s = await schema();
    const k = await DB.get('kunden', p.kundeId) || {};
    const asd = p.kunde.typ === 'asd';
    const vs = vorschlag(k, p, s);
    const vorhanden = new Set(p.vorlagen.map(v => v.id));
    const ap = (k.ansprechListe || []).map(x => x.name).filter(Boolean);
    return `<h2>GfB-Checkliste: ${e(p.kunde.name)}</h2>
      <p><span class="badge ${asd ? '' : 'ind'}">${asd ? 'ASD-Kunde ' + e(p.kunde.nr) : 'Individual-Kunde, nichts nach myASI'}</span> <span class="badge">${e(p.status)}</span></p>
      <details class="sec" open><summary>1. Rahmen</summary><div class="body">
        ${asd ? `<label>Ziel in myASI</label>
        <div class="seg" role="group">${[['neu', 'Neue GfB anlegen'], ['aktualisieren', 'Bestehende GfB aktualisieren']].map(([v, t]) => `<button type="button" data-act="gfbSeg" data-gfbset="modus" data-v="${v}" aria-pressed="${p.modus === v}">${t}</button>`).join('')}</div>
        ${p.modus === 'aktualisieren' ? `<label>Welche GfB in myASI (Name oder Nummer)</label><input data-gfb="myasiGfb" value="${e(p.myasiGfb)}" placeholder="z. B. Büro / Kasse oder 198498">` : ''}` : ''}
        <label>Betreuungsbereich</label><input data-gfb="bereich" value="${e(p.bereich)}" list="gfbBereiche">
        <datalist id="gfbBereiche">${String(k.bereiche || '').split(/[;,]/).map(x => x.trim()).filter(Boolean).map(x => `<option value="${e(x)}">`).join('')}</datalist>
        <label>Betriebsteil</label><input data-gfb="kopf.betriebsteil" value="${e(p.kopf.betriebsteil)}">
        <label>Beratung mit</label><input data-gfb="kopf.beratungMit" value="${e(p.kopf.beratungMit)}" list="gfbAP">
        <datalist id="gfbAP">${ap.map(x => `<option value="${e(x)}">`).join('')}</datalist>
        <label>Datum</label><input type="date" data-gfb="kopf.datum" value="${e(p.kopf.datum)}">
        <label>Fachkraft für Arbeitssicherheit / Firma</label><input data-gfb="kopf.sifa" value="${e(p.kopf.sifa)}" placeholder="Name / Firma (wird gemerkt)">
      </div></details>
      <details class="sec" open><summary>2. Vorlagen aus myASI (${p.vorlagen.length})</summary><div class="body">
        ${p.vorlagen.map(v => `<div class="row"><span class="grow">${e(v.name)}</span><button class="btn del" data-act="gfbVorlageWeg" data-id="${v.id}">entfernen</button></div>`).join('') || '<p class="mut">Noch keine Vorlage gewählt.</p>'}
        ${vs.length ? `<h3>Vorschlag</h3>${vs.map(x => `<div class="row"><span class="grow">${e(x.name || x.id)} <span class="mut">(${e(x.grund)})</span></span>
          ${x.ck ? `<button class="btn" data-act="gfbVorlage" data-id="${x.id}">übernehmen</button>` : `<button class="btn" data-act="gfbAnfordern" data-id="${x.id}">bei Claude anfordern</button>`}</div>`).join('')}` : ''}
        <h3>Weitere Vorlage</h3>
        <div class="row"><select id="gfbVorlageWahl" style="flex:1"><option value="">Checkliste wählen …</option>
          ${s.checklisten.filter(c => !vorhanden.has(c.vorlageId)).map(c => `<option value="${c.vorlageId}">${e(c.vorlage)}</option>`).join('')}</select>
          <button class="btn" data-act="gfbVorlageAdd">hinzufügen</button></div>
        <div class="row" style="margin-top:8px"><select id="gfbAnfWahl" style="flex:1"><option value="">Andere myASI-Vorlage (Checkliste noch nicht im Gerät) …</option>
          ${s.vorlagenAsd.filter(x => !ckVon(s, x.id) && !p.anfordern.includes(x.id)).map(x => `<option value="${x.id}">${e((x.gruppe ? x.gruppe.replace(/^Eigene ASD DL Standards \/ /, '') + ': ' : '') + x.name)}</option>`).join('')}</select>
          <button class="btn" data-act="gfbAnfAdd">anfordern</button></div>
        ${p.anfordern.length ? `<p class="mut">Bei Claude angefordert (kommt mit dem Paket): ${p.anfordern.map(id => e((s.vorlagenAsd.find(x => x.id === id) || {}).name || id)).join(', ')}</p>` : ''}
      </div></details>
      ${p.vorlagen.map((v, vi) => checkliste(v, vi, ckVon(s, v.id))).join('')}
      <details class="sec" open><summary>${p.vorlagen.length + 3}. Abschluss</summary><div class="body">
        <label>Hinweis an Claude (optional)</label><textarea data-gfb="hinweis" rows="3" placeholder="z. B. Fotos der Begehung vom … berücksichtigen">${e(p.hinweis)}</textarea>
        <p><button class="btn pri" data-act="gfbDrive" ${p.vorlagen.length ? '' : 'disabled'}>Speichern und nach Drive (Word erzeugen)</button></p>
        ${p.drive.json ? `<p class="mut">Gespeichert in ${e(p.drive.pfad || '050_Gefährdungsbeurteilungen')}: ${Object.entries(p.drive.docx || {}).map(([vid, id]) => `<a href="https://drive.google.com/file/d/${e(id)}/view" target="_blank" rel="noopener">${e(kurz((p.vorlagen.find(v => String(v.id) === vid) || {}).name || vid))}.docx</a>`).join(', ')}${p.drive.am ? ' · ' + new Date(p.drive.am).toLocaleString('de-DE') : ''}</p>` : ''}
        <p><button class="btn ye" data-act="gfbPaket" ${p.drive.json ? '' : 'disabled'}>Freigabepaket an Claude</button></p>
        <p class="mut">${asd
          ? 'Claude erstellt daraus die GfB nach myASI-Schema (Fotos, Begehungsbericht, Checklisten, Stammdaten), legt sie in 050 ab und überträgt nach deinem Ja im Chat: Checkliste hochladen, GfB anlegen oder aktualisieren, zurücklesen. Leistung ist ein eigener Vorgang.'
          : 'Individual-Kunde: Claude erstellt die GfB nur als Datei in 050, nichts geht nach myASI.'}</p>
      </div></details>`;
  }

  function checkliste(v, vi, ck) {
    if (!ck) return `<details class="sec"><summary>${vi + 3}. ${e(v.name)}</summary><div class="body"><p class="mut">Checkliste nicht im Gerät.</p></div></details>`;
    const zahl = Object.values(v.w).filter(Boolean).length;
    return `<details class="sec" ${v._zu ? '' : 'open'} data-gfbopen="${vi}"><summary>${vi + 3}. ${e(ck.vorlage)} <span class="mut">(${zahl} angekreuzt)</span></summary><div class="body">
      <p><button class="btn" data-act="gfbLetzte" data-vi="${vi}">Aus letzter Checkliste dieses Kunden übernehmen</button></p>
      ${ck.fragen.map((q, qi) => frage(v, vi, q, qi)).join('')}
    </div></details>`;
  }

  function frage(v, vi, q, qi) {
    const opt = q.optionen.map(o => `<label class="chk"><input type="checkbox" data-gfbw="${vi}.${o.cb}" ${v.w[o.cb] ? 'checked' : ''}> ${e(o.text || '(ohne Text)')}</label>
      ${o.freitext ? `<input type="text" data-gfbt="${vi}.${o.cb}" value="${e(v.t[o.cb] || '')}" placeholder="Sonstiges" ${v.w[o.cb] ? '' : 'hidden'}>` : ''}`).join('');
    const jn = q.antwort ? `<div class="seg" role="group">${[['ja', 'Ja'], ['nein', 'Nein']].map(([key, t]) => `<button type="button" data-act="gfbSeg" data-gfbjn="${vi}.${q.antwort[key]}.${q.antwort[key === 'ja' ? 'nein' : 'ja']}" aria-pressed="${!!v.w[q.antwort[key]]}">${t}</button>`).join('')}</div>` : '';
    const bw = q.bewertung ? `<div class="seg" role="group">${q.bewertung.map(b => `<button type="button" data-act="gfbSeg" data-gfbbw="${vi}.${b.cb}.${q.bewertung.map(x => x.cb).join('-')}" aria-pressed="${!!v.w[b.cb]}">${e(b.text)}</button>`).join('')}</div>` : '';
    const frei = !q.optionen.some(o => o.freitext) && /sonst/i.test(q.frage);
    return `<div class="ck"><div class="q">${q.nr ? e(q.nr) + '. ' : ''}${e(q.frage)}</div>${opt}${jn}${bw}
      <input type="text" class="mut" style="margin-top:6px" data-gfbn="${vi}.${qi}" value="${e(v.n[qi] || '')}" placeholder="${frei ? 'Angabe' : 'Bemerkung (erscheint im Word unter „Ergänzende Angaben“)'}"></div>`;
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

  async function wordFuellen(ck, v, p) {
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
    return Zip.schreiben(eintraege);
  }

  // ---------- Drive ----------
  async function kundenOrdner(k) {
    if (!k.driveFolderId) throw new Error('Kundenordner fehlt noch. Bitte erst abgleichen.');
    return Drive.ensureFolder('050_Gefährdungsbeurteilungen', k.driveFolderId);
  }

  async function inDrive() {
    const p = cur, s = await schema();
    const k = await DB.get('kunden', p.kundeId);
    if (!k) throw new Error('Kunde nicht im Gerät.');
    const dir = await kundenOrdner(k);
    for (const v of p.vorlagen) {
      const ck = ckVon(s, v.id); if (!ck) continue;
      const blob = await wordFuellen(ck, v, p);
      const name = `Checkliste-GfB_${san(kurz(ck.vorlage))}_${p.kopf.datum}.docx`;
      const alt = p.drive.docx[v.id];
      p.drive.docx[v.id] = await Drive.upload(alt ? name : name, DOCX, blob, dir, alt || undefined);
    }
    p.drive.ordner = dir;
    p.drive.pfad = `myASI/${k.typ === 'ind' ? CONFIG.indFolder : CONFIG.asdFolder}/${k.driveFolderName || k.name}/050_Gefährdungsbeurteilungen`;
    p.drive.am = new Date().toISOString();
    if (p.status === 'Entwurf') p.status = 'in Drive';
    const out = { ...p }; delete out._neu;
    p.drive.json = await Drive.upload(`GfB-Paket_${p.kopf.datum}_${p.id}.json`, 'application/json', new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), dir, p.drive.json || undefined);
    // Datei-ID in die gespeicherte Fassung zurückschreiben
    await Drive.upload(null, 'application/json', new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }), dir, p.drive.json);
    await sichern(p);
  }

  async function letzteUebernehmen(vi) {
    const p = cur, v = p.vorlagen[vi];
    const k = await DB.get('kunden', p.kundeId);
    // zuerst im Gerät, dann in Drive suchen
    const lokal = Object.values(await alle()).filter(x => x.id !== p.id && x.kundeId === p.kundeId && x.vorlagen.some(y => y.id === v.id)).sort((a, b) => b.geaendert.localeCompare(a.geaendert))[0];
    let quelle = lokal && lokal.vorlagen.find(y => y.id === v.id);
    if (!quelle && navigator.onLine && k && k.driveFolderId) {
      const dir = await Drive.findFolder('050_Gefährdungsbeurteilungen', k.driveFolderId);
      if (dir) {
        const fs = await Drive.list(`name contains 'GfB-Paket_' and '${dir}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc');
        for (const f of fs) {
          try { const j = await Drive.readJson(f.id); if (j.id === p.id) continue; const y = (j.vorlagen || []).find(z => z.id === v.id); if (y) { quelle = y; break; } } catch (_) {}
        }
      }
    }
    if (!quelle) throw new Error('Keine frühere Checkliste mit dieser Vorlage gefunden.');
    v.w = { ...quelle.w }; v.t = { ...quelle.t }; v.n = { ...quelle.n };
    await sichern(p);
  }

  async function paketAnfordern() {
    const p = cur;
    if (!p.drive.json) throw new Error('Erst in Drive speichern.');
    const asd = p.kunde.typ === 'asd';
    const jetzt = new Date().toISOString();
    const auftrag = {
      format: 'mg-asi-auftrag/1', id: DB.id('a'), typ: 'gfb-paket', erstellt: jetzt, status: 'offen',
      kunde: p.kunde, paket: { fileId: p.drive.json, ordner: p.drive.ordner, docx: p.drive.docx, id: p.id },
      modus: p.modus, myasiGfb: p.myasiGfb, bereich: p.bereich,
      vorlagen: p.vorlagen.map(v => ({ id: v.id, name: v.name })), anfordern: p.anfordern,
      hinweis: p.hinweis,
      regeln: asd
        ? 'ASD-Kunde. GfB nach myASI-Schema aus Checkliste, Fotos, Begehungsbericht und Stammdaten erstellen, als Datei in 050 ablegen. Übertragung nach myASI (Checkliste hochladen, GfB anlegen oder aktualisieren, zurücklesen) erst nach EINEM ausdrücklichen Ja im Chat für dieses Paket. Leistung ist ein eigener Vorgang mit eigenem Ja. Nichts erfinden, Unklares NICHT VERIFIZIERT.'
        : 'Individual-Kunde: GfB nur als Datei in 050, keine Übertragung nach myASI.',
      ergebnis: null
    };
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const auf = await Drive.ensureFolder('auftraege', app);
    await Drive.upload(`Auftrag_${jetzt.slice(0, 10)}_gfb-paket_${san(p.kunde.nr || p.kunde.name)}_${p.id}.json`, 'application/json', new Blob([JSON.stringify(auftrag, null, 2)], { type: 'application/json' }), auf);
    p.status = 'Paket angefordert';
    await sichern(p);
  }

  // ---------- Eingaben ----------
  function setze(pfad, wert) { const t = pfad.split('.'); let o = cur; while (t.length > 1) o = o[t.shift()]; o[t[0]] = wert; }

  async function eingabe(el) {
    if (!cur) return;
    if (el.dataset.gfb) {
      setze(el.dataset.gfb, el.value);
      if (el.dataset.gfb === 'kopf.sifa') await DB.setting('gfbSifa', el.value);
    } else if (el.dataset.gfbw) {
      const [vi, cb] = el.dataset.gfbw.split('.').map(Number);
      cur.vorlagen[vi].w[cb] = el.checked;
      const ft = document.querySelector(`[data-gfbt="${vi}.${cb}"]`); if (ft) ft.hidden = !el.checked;
    } else if (el.dataset.gfbt) {
      const [vi, cb] = el.dataset.gfbt.split('.').map(Number); cur.vorlagen[vi].t[cb] = el.value;
    } else if (el.dataset.gfbn) {
      const [vi, qi] = el.dataset.gfbn.split('.').map(Number); cur.vorlagen[vi].n[qi] = el.value;
    } else return;
    await sichern(cur);
  }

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
      case 'gfbNeu': { const id = (document.getElementById('gfbKunde') || {}).value; if (!id) { api.toast('Bitte Kunde wählen.'); return true; } location.hash = 'gfb/neu~' + id; return true; }
      case 'gfbLoeschen': {
        if (!confirm('Checkliste aus diesem Gerät löschen? Dateien in Drive bleiben.')) return true;
        const a = await alle(); delete a[t.dataset.id]; await DB.setting('gfbPakete', a); if (cur && cur.id === t.dataset.id) cur = null; api.render(); return true;
      }
      case 'gfbSchemaNeu': return los(() => schema(true), 'Vorlagen neu geladen.');
      case 'gfbVorlage': case 'gfbVorlageAdd': {
        const id = +(t.dataset.act === 'gfbVorlage' ? t.dataset.id : (document.getElementById('gfbVorlageWahl') || {}).value);
        if (!id) { api.toast('Bitte Vorlage wählen.'); return true; }
        const ck = ckVon(await schema(), id);
        if (!cur.vorlagen.some(v => v.id === id)) cur.vorlagen.push({ id, name: ck.vorlage, w: {}, t: {}, n: {} });
        await sichern(cur); api.render(); return true;
      }
      case 'gfbVorlageWeg': {
        if (!confirm('Vorlage mit allen Angaben aus dieser Checkliste entfernen?')) return true;
        cur.vorlagen = cur.vorlagen.filter(v => v.id !== +t.dataset.id); delete cur.drive.docx[t.dataset.id];
        await sichern(cur); api.render(); return true;
      }
      case 'gfbAnfordern': case 'gfbAnfAdd': {
        const id = +(t.dataset.act === 'gfbAnfordern' ? t.dataset.id : (document.getElementById('gfbAnfWahl') || {}).value);
        if (!id) { api.toast('Bitte Vorlage wählen.'); return true; }
        if (!cur.anfordern.includes(id)) cur.anfordern.push(id);
        await sichern(cur); api.render(); return true;
      }
      case 'gfbLetzte': return los(() => letzteUebernehmen(+t.dataset.vi), 'Angaben übernommen. Bitte prüfen.');
      case 'gfbDrive': if (!Vorgang.bestaetigen('GfB-Checkliste')) return true; t.disabled = true; return los(inDrive, 'In Drive gespeichert, Word-Dateien erzeugt.');
      case 'gfbPaket': t.disabled = true; return los(paketAnfordern, 'Freigabepaket angelegt. Im Chat „Aufträge abarbeiten“ schreiben.');
    }
    return false;
  }

  function init(a) {
    api = a;
    document.addEventListener('change', ev => { const el = ev.target; if (el.closest && el.closest('[data-gfb],[data-gfbw],[data-gfbt],[data-gfbn]')) eingabe(el); });
    document.addEventListener('toggle', ev => { const d = ev.target; if (cur && d.dataset && d.dataset.gfbopen !== undefined) { const v = cur.vorlagen[+d.dataset.gfbopen]; if (v) v._zu = !d.open; } }, true);
  }

  // für die Kundendaten: Checklisten dieses Kunden im Gerät
  async function kundenListe(k) {
    const ps = Object.values(await alle()).filter(p => p.kundeId === k.id).sort((a, b) => b.geaendert.localeCompare(a.geaendert));
    return { anzahl: ps.length, html: ps.map(p => `<a href="#gfb/${e(p.id)}"><span class="grow">${api.datumDE(p.kopf.datum)}${p.bereich ? ' · ' + e(p.bereich) : ''}<br>
        <span class="mut">${p.vorlagen.map(v => e(kurz(v.name))).join(', ') || 'keine Vorlage'}</span></span>
        <span class="badge ${p.status === 'Paket angefordert' ? 'ok' : ''}">${e(p.status)}</span></a>`).join('') };
  }
  return { views, aktion, init, schema, alle, wordFuellen, kundenListe, _test: { setCur: p => { cur = p; } } };
})();
