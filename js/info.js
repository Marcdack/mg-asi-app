// Infocenter für PC und Handy (Marco 22.12.2026): Entwürfe, wartet auf Abgleich, offene Aufträge, Klärung nötig, neue Ergebnisse
// über alle Module und alle Geräte. Zeigt nur an, bearbeitet keine Aufträge.
// Jedes Gerät schreibt ausschließlich seine eigene Datei myASI/_app/geraete/Geraet_<id>.json (mg-asi-geraet/1) und liest die der
// anderen. So kann kein Gerät den Stand eines anderen überschreiben. „gesehen“ (Ergebnisse) und „weg“ (ausgeblendete Gerätestände)
// stehen ebenfalls in der eigenen Datei; angezeigt wird die Vereinigung aller Dateien.
const Info = (() => {
  const PRUEF = { regal: 'Regalprüfung', leiter: 'Leiterprüfung' };
  const AUFTRAG = { 'vorlage-anfordern': 'Vorlage anfordern' };
  const STUFEN = { entwuerfe: 'Entwürfe', wartet: 'Wartet auf Abgleich', auftraege: 'Offene Aufträge', klaerung: 'Klärung nötig', ergebnisse: 'Neue Ergebnisse' };
  let api, kette = Promise.resolve();

  // ---------- Gerät ----------
  async function geraet() {
    let g = await DB.setting('geraet');
    if (!g) {
      const ua = navigator.userAgent, handy = /Android|iPhone|iPad|Mobile/i.test(ua);
      let modell = '';
      try { modell = ((await navigator.userAgentData.getHighEntropyValues(['model'])).model || '').trim(); } catch (_) {}
      const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : '';
      g = { id: DB.id('g'), art: handy ? 'Handy' : 'PC', name: `${handy ? 'Handy' : 'PC'} ${modell || os}`.trim() };
      await DB.setting('geraet', g);
    }
    return g;
  }

  // Offene Vorgänge in diesem Gerät, über alle Module. stand: 'entwurf' | 'wartet'; modul: Schritt in app.js schritteListe()
  const lokal = () => DB.gemerkt('info.lokal', lokalLesen);
  async function lokalLesen() {
    // Bestände gleichzeitig lesen: Am Handy kostet jeder Zugriff nacheinander spürbar Zeit
    const B = {}; await Promise.all(['kunden', 'besuche', 'pruefungen', 'nachweise', 'dokumente', 'gefahrstoffe', 'sitzungen', 'leistungen', 'psa', 'brand'].map(async s => { B[s] = await DB.all(s); }));
    const kunden = Object.fromEntries(B.kunden.map(k => [k.id, k]));
    const out = [];
    const MODUL = { besuch: 'begehungen', pr: 'pruefungen', bn: 'nachweise', kd: 'dokumente', gef: 'gefahrstoffe', asa: 'sitzungen', psa: 'psa', psag: 'psa', bra: 'brandschutz', lei: 'leistungen', gfb: 'gfb', kunde: 'kunden', bau: 'baustellen', baub: 'baustellen', kb: 'kurzberichte', wf: 'workflow' };
    const dazu = (stand, art, kundeId, datum, href, kunde, modul) => out.push({ stand, modul: modul || MODUL[href.slice(1).split('/')[0]], art, kundeId, kunde: kunde || (kunden[kundeId] || {}).name || 'Kunde nicht im Gerät', datum: datum || '', href });
    for (const b of B.besuche) {
      if (b.status === 'erfassung') dazu('entwurf', 'Begehung', b.kundeId, b.datum, '#besuch/' + b.id);
      else if (b.status === 'abgeschlossen' || b.ckGeaendert) dazu('wartet', b.ckGeaendert ? 'Begehung (Checkliste geändert)' : 'Begehung', b.kundeId, b.datum, '#besuch/' + b.id);
    }
    for (const p of B.pruefungen) if (p.status !== 'synchronisiert') dazu(p.status === 'erfassung' ? 'entwurf' : 'wartet', PRUEF[p.teil] || 'Prüfung', p.kundeId, p.datum, '#pr/' + p.id);
    for (const n of B.nachweise) if (n.status !== 'synchronisiert') dazu(n.status === 'entwurf' ? 'entwurf' : 'wartet', 'Betreuungsnachweis', n.kundeId, n.datum, '#bn/' + n.id);
    for (const d of B.dokumente) if (d.status !== 'synchronisiert') dazu(d.status === 'entwurf' ? 'entwurf' : 'wartet', d.name || 'Kundendokument', d.kundeId, d.datum, '#kd/' + d.id);
    for (const g of B.gefahrstoffe) if (g.status !== 'synchronisiert') dazu(g.status === 'entwurf' ? 'entwurf' : 'wartet', 'Gefahrstoffverzeichnis', g.kundeId, g.datum, '#gef/' + g.id);
    for (const s of B.sitzungen) if (s.status !== 'synchronisiert') dazu(s.status === 'entwurf' ? 'entwurf' : 'wartet', s.stufe === 'protokoll' ? 'ASA-Protokoll' : 'ASA-Einladung', s.kundeId, s.datum, '#asa/' + s.id);
    for (const l of B.leistungen) if (l.status !== 'synchronisiert') dazu(l.status === 'entwurf' ? 'entwurf' : 'wartet', 'Leistung' + (l.nr ? ' ' + l.nr : ''), l.kundeId, l.datum, '#lei/' + l.id, l.kundeName);
    for (const p of Object.values(await GfB.alle())) if (p.status === 'Entwurf') dazu('entwurf', 'GfB-Checkliste', p.kundeId, p.kopf && p.kopf.datum, '#gfb/' + p.id, p.kunde && p.kunde.name);
      else if (GfB.offen(p)) dazu('wartet', 'GfB-Checkliste (geändert)', p.kundeId, p.kopf && p.kopf.datum, '#gfb/' + p.id, p.kunde && p.kunde.name);
    for (const k of Object.values(kunden)) if (k.offen) dazu('entwurf', 'Kunde noch festlegen', k.id, '', '#kunde/' + k.id); else if (k.typ === 'ind' && (k.stammGeaendert || !k.driveFolderId)) dazu('wartet', 'Stammdaten', k.id, '', '#kunde/' + k.id);
    for (const x of await Bau.lokal()) dazu(...x);
    for (const x of await Kb.lokal()) dazu(...x);
    const fri = await Fri.offenAnzahl();
    if (fri) dazu('wartet', `Fristen und Mängel (${fri} ${fri === 1 ? 'Änderung' : 'Änderungen'})`, '', '', '#fri', 'alle Kunden', 'fristen');
    for (const p of B.psa) if (p.status !== 'synchronisiert') dazu(p.status === 'entwurf' ? 'entwurf' : 'wartet', p.art === 'plan' ? 'PSA-Plan' : 'Prüfung PSAgA', p.kundeId, p.datum, (p.art === 'plan' ? '#psa/' : '#psag/') + p.id);
    const psa = await Psa.offenAnzahl();
    if (psa) dazu('wartet', `PSA, Liste und Bestand (${psa} ${psa === 1 ? 'Änderung' : 'Änderungen'})`, '', '', '#psa', 'alle Kunden', 'psa');
    for (const p of B.brand) if (p.status !== 'synchronisiert') dazu(p.status === 'entwurf' ? 'entwurf' : 'wartet', 'Brandschutzbegehung', p.kundeId, p.datum, '#bra/' + p.id);
    const bra = await Bra.offenAnzahl();
    if (bra) dazu('wartet', `Brandschutz, Liste (${bra} ${bra === 1 ? 'Änderung' : 'Änderungen'})`, '', '', '#bra', 'alle Kunden', 'brandschutz');
    const bst = await Bst.offenAnzahl();
    if (bst) dazu('wartet', `Regal- und Leiterbestand (${bst} ${bst === 1 ? 'Änderung' : 'Änderungen'})`, '', '', '#bst', 'alle Kunden', 'bestand');
    const wf = await Wf.offenAnzahl();
    if (wf) dazu('wartet', `Workflow (${wf} ${wf === 1 ? 'Änderung' : 'Änderungen'})`, '', '', '#wf', 'alle Kunden', 'workflow');
    for (const l of await Logo.alle()) if (l.offen) dazu('wartet', 'Kundenlogo', l.kundeId, '', '#kunde/' + l.kundeId, '', 'logos');
    return out;
  }

  // Auf zwei Geräten geändert: offene Entscheidungen (Vorgang öffnen) und Hinweise auf ersetzte Angaben (js/schutz.js), nur dieses Gerät
  const pruefen = () => DB.gemerkt('info.pruefen', pruefenLesen);
  async function pruefenLesen() {
    const kunden = await DB.all('kunden'), name = id => (kunden.find(k => k.id === id) || {}).name || '';
    return [
      ...(await DB.all('besuche')).filter(b => (b.konflikt || []).length).map(b => ({ was: `Begehung vom ${api.datumDE(b.datum)}, ${name(b.kundeId)}`, texte: b.konflikt.map(k => k.text), href: '#besuch/' + b.id })),
      ...kunden.filter(k => (k.stammKonflikt || []).length).map(k => ({ was: `Stammdaten ${k.name}`, texte: k.stammKonflikt.map(x => x.text), href: '#kunde/' + k.id })),
      ...(await DB.all('sitzungen')).filter(s => s.konflikt).map(s => ({ was: `ASA-Sitzung vom ${api.datumDE(s.datum)}, ${name(s.kundeId)}`, texte: [], href: '#asa/' + s.id })),
      ...(await Schutz.hinweise())
    ];
  }
  const pruefHtml = l => !l.length ? '' : `<h3>Auf zwei Geräten geändert (${l.length})</h3><div class="list card">${l.map(x => `<div class="lrow fremd"><span class="grow">${api.e(x.was)}${x.am ? ` <span class="mut">${zeit(x.am)}</span>` : ''}
      ${x.texte.map(t => `<br><span class="mut">${api.e(t)}</span>`).join('')}</span>${x.href ? `<a class="btn" href="${api.e(x.href)}">${x.id ? 'Öffnen' : 'Entscheiden'}</a>` : ''}${x.id ? `<button type="button" class="btn" data-act="schutzGelesen" data-id="${api.e(x.id)}">Gelesen</button>` : ''}</div>`).join('')}</div>`;

  // Eigenen Stand nach Drive melden, nur wenn sich etwas geändert hat (immer: auch sonst). Nacheinander, damit nie zwei Dateien
  // für dasselbe Gerät entstehen.
  const melden = (immer = false) => (kette = kette.catch(() => {}).then(() => meldenJetzt(immer)));
  async function meldenJetzt(immer) {
    const g = await geraet();
    const inhalt = { format: 'mg-asi-geraet/1', id: g.id, name: g.name, art: g.art, app: CONFIG.appVersion,
      eintraege: (await lokal()).map(({ href, modul, kundeId, ...x }) => x),
      gesehen: (await DB.setting('infoGesehen')) || [], weg: (await DB.setting('infoWeg')) || [] };
    const abdruck = JSON.stringify(inhalt);
    if (!immer && (await DB.setting('geraetAbdruck')) === abdruck) return;
    const daten = { ...inhalt, gemeldet: new Date().toISOString() };
    let id = await DB.setting('geraetDatei');
    if (id && !(await Drive.aktiv(id))) id = null;   // in Drive gelöscht: neu anlegen
    const dir = id ? null : await Drive.ensureFolder('geraete', await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId));
    const neu = await Drive.upload(`Geraet_${g.id}.json`, 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, id || undefined);
    await DB.setting('geraetDatei', neu);
    await DB.setting('geraetGemeldet', daten.gemeldet); await DB.setting('geraetAbdruck', abdruck);
  }

  // Stände der anderen Geräte lesen. Eine gerade nicht lesbare Datei behält den zuletzt bekannten Stand.
  async function geraeteLaden() {
    const g = await geraet(), c = await DB.setting('geraete');
    const vorher = new Map(((c && c.liste) || []).map(x => [x.dateiId, x]));
    const files = await Drive.list("name contains 'Geraet_' and mimeType='application/json' and trashed=false", 'files(id,name,modifiedTime)');
    const nachId = new Map();
    for (const f of files) {
      let j = null; const v = vorher.get(f.id);
      try { j = v && v.mod === f.modifiedTime ? v : await Drive.readJson(f.id); } catch (err) { console.warn('Gerätestand nicht lesbar', f.name, err); j = vorher.get(f.id); }
      if (!j || j.format !== 'mg-asi-geraet/1' || !j.id || j.id === g.id) continue;
      const alt = nachId.get(j.id);
      if (!alt || String(alt.gemeldet) < String(j.gemeldet)) nachId.set(j.id, { ...j, dateiId: f.id, mod: f.modifiedTime });
    }
    await DB.setting('geraete', { geladen: new Date().toISOString(), liste: [...nachId.values()] });
  }

  // Stand der Daten aus Drive (app.js: Prüfung und „Alles abgleichen“); gilt nur als neu, wenn alles geklappt hat
  async function standSetzen(fehler = []) {
    const s = (await DB.setting('infoStand')) || {};
    await DB.setting('infoStand', fehler.length ? { ...s, fehler } : { zeit: new Date().toISOString(), fehler: [] });
  }
  // letzter Schritt von „Alles abgleichen“
  async function abschluss(vollstaendig) { await melden(true); await geraeteLaden(); if (vollstaendig) await standSetzen(); }

  // ---------- Auswertung ----------
  async function sammeln() {
    const g = await geraet();
    const eigene = (await lokal()).map(x => ({ ...x, geraet: g.name, hier: true }));
    const gc = await DB.setting('geraete'), alleG = (gc && gc.liste) || [];
    const weg = new Set([...((await DB.setting('infoWeg')) || []), ...alleG.flatMap(x => x.weg || [])]);
    const gesehen = new Set([...((await DB.setting('infoGesehen')) || []), ...alleG.flatMap(x => x.gesehen || [])]);
    const andere = alleG.filter(x => !weg.has(wegKey(x)));
    const alle = [...eigene, ...andere.flatMap(x => (x.eintraege || []).map(y => ({ stand: y.stand, art: y.art, kunde: y.kunde, datum: y.datum, geraet: x.name, gemeldet: x.gemeldet })))];
    // Betriebsanweisungen liegen als Entwurf in Drive und gehören keinem Gerät
    const ba = await DB.setting('driveBA'), baWeg = await Desktop.entfernt('ba');
    for (const b of (ba && ba.liste) || []) if (b.status !== 'Word angefordert' && !baWeg.has(b.id))
      alle.push({ stand: 'entwurf', art: `Betriebsanweisung „${(b.kopf && b.kopf.gegenstand) || 'ohne Gegenstand'}“`, kunde: b.kunde ? b.kunde.name : 'ohne Kunde', datum: (b.geaendert || '').slice(0, 10), href: '#ba/' + b.id, geraet: 'in Drive' });
    alle.sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
    const ac = await DB.setting('driveAuftraege'), aWeg = await Desktop.entfernt('auftraege'), al = (ac && ac.liste) || [];
    const beg = await DB.setting('driveBegehungen'), begWeg = await Desktop.entfernt('begehungen');
    return {
      g, andere, geladen: !!ac, fehlerAuftraege: (ac && ac.fehler) || 0,
      begehungen: beg ? beg.liste.filter(x => !begWeg.has(x.id)).length : null,
      entwuerfe: alle.filter(x => x.stand === 'entwurf'),
      wartet: alle.filter(x => x.stand === 'wartet'),
      // Aus der Liste entfernte Aufträge zählen weiter, solange sie nicht erledigt sind: sie werden trotzdem bearbeitet
      auftraege: al.filter(x => !['erledigt', 'klaerung', 'zurueckgezogen'].includes(x.status)).map(x => ({ ...x, ausgebl: aWeg.has(x.id) })),
      klaerung: al.filter(x => x.status === 'klaerung').map(x => ({ ...x, ausgebl: aWeg.has(x.id) })),
      ergebnisse: al.filter(x => x.status === 'erledigt' && !aWeg.has(x.id) && !gesehen.has(gesehenKey(x)))
    };
  }
  const wegKey = x => `${x.id}@${x.gemeldet}`;                    // gilt nur für diesen gemeldeten Stand, ein neuer erscheint wieder
  const gesehenKey = x => `${x.id}@${x.bearbeitet || ''}`;        // ein später geändertes Ergebnis ist wieder neu

  // ---------- Anzeige ----------
  const zeit = iso => iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'noch nie';
  async function standZeile() {
    const s = (await DB.setting('infoStand')) || {};
    const grund = !navigator.onLine ? 'Kein Netz, angezeigt wird der zuletzt geladene Stand.'
      : !(await Drive.bereit()) ? 'Keine gültige Google-Anmeldung, bitte oben „Anmelden“ antippen.'
        : (s.fehler || []).length ? `Nicht vollständig aktualisiert (${s.fehler.join('; ')}).` : '';
    return `<p class="mut infostand">Stand ${zeit(s.zeit)}${grund ? `<br>${api.e(grund)}` : ''}</p>`;
  }
  // Zahlen für die Zeile „Infocenter“ auf der Startseite am Handy
  async function kurz() { const d = await sammeln(); return { wartet: d.wartet.length, auftraege: d.auftraege.length, klaerung: d.klaerung.length, ergebnisse: d.ergebnisse.length }; }
  // Kachel einer Stufe auf der Seite „Infocenter“
  const KACHEL = { klaerung: ['frage', 'Rückfragen von Claude', 'fr-d'], ergebnisse: ['haken', 'von Claude', 'ok'], auftraege: ['brief', 'an Claude', ''], wartet: ['abgleich', 'noch nicht in Drive', ''], entwuerfe: ['stift', 'aller Geräte', ''] };
  const stufe = (d, key) => { const [symbol, klein, art] = KACHEL[key], n = key === 'entwuerfe' || key === 'wartet' || d.geladen ? d[key].length : '?'; return { href: '#info/' + key, symbol, titel: STUFEN[key], klein, marke: n && n !== '?' ? [n, art] : n }; };
  // Block für die Zentrale am PC
  async function block() {
    const d = await sammeln(), dr = await Fri.dringend();
    const k = (key, kl = '') => { const n = key === 'entwuerfe' || key === 'wartet' || d.geladen ? d[key].length : '?'; return `<a class="kpi ${n ? kl : ''}" href="#info/${key}"><b>${n}</b><span>${STUFEN[key]}</span></a>`; };
    return `<section class="info" aria-label="Infocenter"><h3><a href="#info">Infocenter</a></h3>
      <div class="kpis">${k('entwuerfe')}${k('wartet', 'gelb')}${k('auftraege')}${k('klaerung', 'rot')}${k('ergebnisse', 'gruen')}
        <a class="kpi" href="${Desktop.istDesk() ? '#dbeg' : '#besuche'}"><b>${d.begehungen ?? '?'}</b><span>Begehungen in Drive</span></a>
        <a class="kpi frkpi ${dr ? 'rot' : ''}" href="#fri"><b>${dr}</b><span>Kunden mit dringenden Fristen oder Mängeln</span></a></div>
      ${await standZeile()}</section>`;
  }

  const views = {
    async info(nur) {
      const { e, datumDE } = api, d = await sammeln();
      // „claude“: Rückfragen, neue Ergebnisse und offene Aufträge zusammen (Kachel „Rückmeldungen“ am Handy)
      const teile = nur === 'claude' ? ['klaerung', 'ergebnisse', 'auftraege'] : STUFEN[nur] ? [nur] : [];
      const sek = (key, inhalt, zusatz = '') => !teile.includes(key) ? '' : `<h3>${STUFEN[key]} (${d[key].length})</h3>${zusatz}<div class="list card">${inhalt || '<span class="mut">keine</span>'}</div>`;
      const vorgang = x => {
        const t = `<span class="grow">${e(x.kunde)}<br><span class="mut">${e(x.art)}${x.datum ? ' · ' + e(datumDE(x.datum)) : ''}</span></span><span class="badge ${x.hier ? 'ok' : ''}">${x.hier ? 'dieses Gerät' : e(x.geraet)}</span>`;
        return x.href ? `<div class="lrow"><a href="${e(x.href)}">${t}</a></div>` : `<div class="lrow fremd">${t}</div>`;
      };
      const auftrag = x => {
        const erg = x.ergebnis || {}, link = /^https:\/\//.test(erg.link || '') ? erg.link : '';
        const badge = x.status === 'erledigt' ? ['ok', 'erledigt'] : x.status === 'klaerung' ? ['warn', 'Klärung nötig'] : ['', x.status === 'in-arbeit' ? 'in Arbeit' : 'offen'];
        return `<div class="lrow fremd"><span class="grow">${e((x.kunde || {}).name || 'ohne Kunde')}<br><span class="mut">${e(Desktop.auftragName(x.typ) || AUFTRAG[x.typ] || x.typ)} · ${e(datumDE(String(x.erstellt || '').slice(0, 10)))}${x.ausgebl ? ' · aus der Auftragsliste entfernt, wird trotzdem bearbeitet' : ''}</span>
          ${erg.text ? `<br><span>${e(erg.text)}</span>` : ''}${link ? `<br><a class="ilink" href="${e(link)}" target="_blank" rel="noopener">${e(erg.titel || 'Ergebnis öffnen')} ↗</a>` : ''}</span>
          <span class="badge ${badge[0]}">${badge[1]}</span>${x.status === 'erledigt' ? `<button type="button" class="btn" data-act="infoGesehen" data-key="${e(gesehenKey(x))}">Gesehen</button>` : ''}</div>`;
      };
      const zahl = (l, s) => (l || []).filter(x => x.stand === s).length;
      const doppelt = d.andere.some(x => x.name === d.g.name) || new Set(d.andere.map(x => x.name)).size < d.andere.length;
      const eig = [...d.entwuerfe, ...d.wartet].filter(x => x.hier);
      const stand = await standZeile(), gemeldet = zeit(await DB.setting('geraetGemeldet'));
      const kopf = `${stand}${teile.length ? '' : pruefHtml(await pruefen())}
        ${d.fehlerAuftraege ? `<div class="hint">${d.fehlerAuftraege} Datei(en) zu Aufträgen konnten nicht gelesen werden, die Zahlen können zu niedrig sein.</div>` : ''}
        ${!d.geladen && !['entwuerfe', 'wartet'].includes(nur) ? '<div class="hint">Aufträge wurden auf diesem Gerät noch nicht geladen. „Alles abgleichen“ holt sie aus Drive.</div>' : ''}`;
      if (teile.length) return `<h2>${nur === 'claude' ? 'Rückmeldungen' : STUFEN[nur]}</h2>${kopf}
        ${sek('klaerung', d.klaerung.map(auftrag).join(''))}
        ${sek('ergebnisse', d.ergebnisse.map(auftrag).join(''), d.ergebnisse.length > 1 ? '<p><button type="button" class="btn" data-act="infoGesehen" data-alle="1">Alle als gesehen markieren</button></p>' : '')}
        ${sek('auftraege', d.auftraege.map(auftrag).join(''), d.auftraege.length ? '<div class="hint">Claude bearbeitet Aufträge, wenn du im Chat „Aufträge abarbeiten“ schreibst.</div>' : '')}
        ${sek('wartet', d.wartet.map(vorgang).join(''), d.wartet.length ? '<p class="mut">Abgeschlossen, aber noch nicht in Drive. Das genannte Gerät lädt sie beim nächsten Öffnen der App mit Netz und Google-Anmeldung selbst hoch.</p>' : '')}
        ${sek('entwuerfe', d.entwuerfe.map(vorgang).join(''), d.entwuerfe.some(x => !x.href) ? '<p class="mut">Entwürfe anderer Geräte lassen sich nur auf dem genannten Gerät öffnen.</p>' : '')}
        <p class="d-only"><a class="btn" href="#auftraege">Alle Aufträge</a></p>`;
      const geraete = () => `<div class="list card">
          <div class="lrow fremd"><label class="f grow"><span>Dieses Gerät (Name änderbar)</span><input type="text" data-infoname value="${e(d.g.name)}" maxlength="40"></label></div>
          <p class="mut">${zahl(eig, 'entwurf')} Entwürfe, ${zahl(eig, 'wartet')} warten auf Abgleich · zuletzt nach Drive gemeldet: ${gemeldet}</p>
          ${d.andere.map(x => `<div class="lrow fremd"><span class="grow">${e(x.name)}<br><span class="mut">gemeldet ${zeit(x.gemeldet)} · Version ${e(x.app)} · ${zahl(x.eintraege, 'entwurf')} Entwürfe, ${zahl(x.eintraege, 'wartet')} warten auf Abgleich</span></span>
            ${Vorgang.wegKnopf('infoWeg', wegKey(x), 'Entfernen', `data-titel="${e(x.name)}"`)}</div>`).join('') || '<span class="mut">Noch kein anderes Gerät. Es erscheint nach seinem ersten Abgleich ab Version 0.6.39.</span>'}
        </div>
        ${doppelt ? '<div class="hint">Zwei Geräte haben denselben Namen. Bitte auf einem davon den Namen ändern, damit sie unterscheidbar sind.</div>' : ''}
        <p class="mut">Jedes Gerät meldet beim Öffnen und Benutzen der App, wenn sich dort offene Vorgänge geändert haben.</p>`;
      return Menue.seite('info', nur, 'Infocenter', [...Object.keys(KACHEL).map(key => stufe(d, key)), { id: 'geraete', symbol: 'geraet', titel: 'Geräte', klein: 'Namen und Meldungen', marke: doppelt ? ['Name doppelt', 'warn'] : d.andere.length + 1, html: geraete }], kopf);
    }
  };

  // ---------- Aktionen ----------
  async function merken(key, werte) {
    await DB.setting(key, [...new Set([...((await DB.setting(key)) || []), ...werte])]);
    await api.render();
    // sofort für die anderen Geräte melden, sonst beim nächsten Abgleich
    if (navigator.onLine && await Drive.bereit()) { try { await melden(); } catch (err) { console.warn('Gerätestand', err); } }
  }
  async function aktion(t) {
    switch (t.dataset.act) {
      case 'schutzGelesen': await Schutz.gelesen(t.dataset.id); await api.render(); return true;
      case 'infoGesehen': await merken('infoGesehen', t.dataset.alle ? (await sammeln()).ergebnisse.map(gesehenKey) : [t.dataset.key]); return true;
      case 'infoWeg':
        Busy.aus();
        if (!confirm(`„${t.dataset.titel}“ aus dem Infocenter entfernen?\n\nDaten auf dem Gerät und in Drive bleiben erhalten. Meldet sich das Gerät wieder, erscheint es erneut. Gilt für alle Geräte.`)) return true;
        await merken('infoWeg', [t.dataset.id]); return true;
    }
    return false;
  }

  function init(a) {
    api = a;
    document.addEventListener('change', async ev => {
      if (!ev.target.matches('[data-infoname]')) return;
      const name = ev.target.value.trim(), g = await geraet();
      if (!name) { ev.target.value = g.name; return; }
      await DB.setting('geraet', { ...g, name });
      api.toast('Name gespeichert.');
      if (navigator.onLine && await Drive.bereit()) melden().catch(err => console.warn('Gerätestand', err));
    });
  }
  return { init, geraet, views, aktion, block, kurz, standZeile, abschluss, melden, lokal, pruefen, geraeteLaden, standSetzen };
})();
