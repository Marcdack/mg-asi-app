// ASD-Kunden aus myASI aktualisieren: Lesezeichen (js/myasi_lesen.js) erzeugt kunden_asd_<datum>.json,
// die App liest die Datei ein, zeigt neu/weggefallen/geändert und lädt sie nach Freigabe als
// myASI/_app/kunden_asd.json hoch (alle Geräte übernehmen sie beim Abgleich). Nach myASI wird nichts geschrieben.
const MyASI = (() => {
  let api = null, quelle = null, vergleich = null;

  async function lesezeichen() {
    if (!quelle) quelle = await (await fetch('js/myasi_lesen.js')).text();
    const code = quelle.split('\n').filter(z => !z.trim().startsWith('//')).join('\n');
    return 'javascript:' + encodeURIComponent('(function(){' + code + '\nmgAsiLesen();})();void 0;');
  }

  const FELDER = { name: 'Name', anschrift: 'Anschrift', telefon: 'Telefon', email: 'E-Mail', ansprech: 'Ansprechpartner', bereiche: 'Betreuungsbereiche', betriebsgruppe: 'Betriebsgruppe', gesperrt: 'Sperre', branche: 'Branche' };
  const wert = (x, f) => f === 'betriebsgruppe' ? (x.betriebsgruppe ?? x.gruppe ?? '') : f === 'gesperrt' ? (x.gesperrt ? 'ja' : 'nein') : String(x[f] ?? '');

  // Felder, die in der ganzen Datei leer sind, kommen vermutlich nicht aus myASI (Zuordnung prüfen).
  // Sie werden beim Übernehmen aus dem bisherigen Stand behalten, nicht geleert.
  const SICHERN = ['name', 'betriebsgruppe', 'branche', 'vertrag', 'betreuungSeit', 'telefon', 'email', 'ansprech', 'bereiche'];
  const leereFelder = d => SICHERN.filter(f => d.kunden.every(x => !x[f]));

  async function vergleichen(neu) {
    const alt = (await DB.all('kunden')).filter(k => k.typ === 'asd');
    const altMap = new Map(alt.map(k => [k.id, k]));
    const nrs = new Set(neu.kunden.map(x => 'asd-' + x.nr));
    const r = { neu: [], weg: [], geaendert: [] };
    for (const x of neu.kunden) {
      const a = altMap.get('asd-' + x.nr);
      if (!a) { r.neu.push(x); continue; }
      const leer = leereFelder(neu);
      const diff = Object.keys(FELDER).filter(f => !leer.includes(f) && wert(a, f) !== wert(x, f)).map(f => ({ feld: FELDER[f], alt: wert(a, f), neu: wert(x, f) }));
      const ka = a.kontingent || {}, kn = x.kontingent || {};
      if (ka.stdAS !== kn.stdAS) diff.push({ feld: 'Std. AS', alt: ka.stdAS ?? '', neu: kn.stdAS ?? '' });
      const ga = (a.gfb || {}).letzteBewertung || '', gn = (x.gfb || {}).letzteBewertung || '';
      if (ga !== gn) diff.push({ feld: 'Letzte GfB-Bewertung', alt: ga, neu: gn });
      if (diff.length) r.geaendert.push({ k: x, diff });
    }
    r.weg = alt.filter(k => !nrs.has(k.id) && !k.nichtInListe);
    return r;
  }

  const views = {
    async myasi() {
      const e = api.e;
      const href = await lesezeichen();
      let erg = '';
      if (vergleich) {
        const { daten, r } = vergleich;
        const leer = leereFelder(daten);
        erg = `${leer.length ? `<div class="hint">In der Datei sind diese Felder bei allen Kunden leer: ${e(leer.join(', '))}. Sie werden beim Übernehmen nicht geleert, der bisherige Stand bleibt. Bitte Claude Bescheid geben.</div>` : ''}<div class="card"><h3>Ergebnis der Datei vom ${e(new Date(daten.abgerufen).toLocaleString('de-DE'))}</h3>
          <p>${daten.kunden.length} aktive Kunden in myASI. Neu: <b>${r.neu.length}</b> · nicht mehr in myASI-Liste: <b>${r.weg.length}</b> · geändert: <b>${r.geaendert.length}</b></p>
          ${r.neu.length ? `<h4>Neu</h4><ul>${r.neu.map(x => `<li>${e(x.nr)} ${e(x.name)}, ${e(x.ort)}</li>`).join('')}</ul>` : ''}
          ${r.weg.length ? `<h4>Nicht mehr in der myASI-Liste</h4><ul>${r.weg.map(k => `<li>${e(k.nr)} ${e(k.name)}</li>`).join('')}</ul><p class="mut">Diese Kunden werden nicht gelöscht, nur als „nicht mehr in der myASI-Kundenliste“ gekennzeichnet.</p>` : ''}
          ${r.geaendert.length ? `<h4>Geändert</h4>${r.geaendert.map(g => `<details><summary>${e(g.k.nr)} ${e(g.k.name)} (${g.diff.length})</summary>
            <table class="kv"><tbody>${g.diff.map(d => `<tr><td>${e(d.feld)}</td><td><span class="mut">bisher:</span> ${e(d.alt) || '–'}<br><span class="mut">myASI:</span> ${e(d.neu) || '–'}</td></tr>`).join('')}</tbody></table></details>`).join('')}` : ''}
          <p class="mut">Die App übernimmt den Stand aus myASI. In myASI selbst wird nichts geändert.</p>
          <p><button class="btn pri" data-act="myasiUebernehmen" data-busy="Kundenliste wird gesichert und in Drive gespeichert">Übernehmen und für alle Geräte speichern</button>
          <button class="btn" data-act="myasiVerwerfen">Verwerfen</button></p></div>`;
      }
      return `
        <h2>ASD-Kunden aus myASI aktualisieren</h2>
        ${erg}
        <div class="card"><h3>1. Datei aus myASI holen</h3>
          <ol>
            <li>myASI öffnen und anmelden: <a href="https://myasi.de/staff/dashboard" target="_blank" rel="noopener">myASI öffnen ↗</a></li>
            <li>Dort in der Lesezeichenleiste auf <b>myASI-Abgleich</b> klicken.</li>
            <li>Rechts oben erscheint ein grünes Feld mit dem Fortschritt. Am Ende liegt <b>kunden_asd_&lt;Datum&gt;.json</b> im Download-Ordner.</li>
          </ol>
          <p>Lesezeichen einrichten (Chrome oder Edge am PC): diesen Knopf mit gedrückter Maustaste in die Lesezeichenleiste ziehen. Nach einer App-Version mit geändertem Lesezeichen das alte Lesezeichen löschen (Rechtsklick > Löschen) und neu ziehen. Lesezeichen-Stand: ${e(CONFIG.lesezeichenStand)}.</p>
          <p><a class="btn pri" id="mgAsiLz" href="${e(href)}" draggable="true" onclick="event.preventDefault(); alert('Nicht hier klicken. Den Knopf in die Lesezeichenleiste ziehen und dort auf der myASI-Seite anklicken.');">myASI-Abgleich</a></p>
          <p class="mut">Das Lesezeichen liest nur (aktive Kunden der Sifa 870, Details, Ansprechpartner ohne Geburtsdaten, Kontingent, GfB-Stand, Betreuungsbereiche) und schreibt nichts nach myASI. Quelltext zum Nachlesen: <a href="js/myasi_lesen.js" target="_blank">myasi_lesen.js</a></p>
        </div>
        <div class="card"><h3>2. Datei einlesen</h3>
          <label class="btn pri">ASD-Kunden aktualisieren (Datei wählen)<input type="file" accept="application/json,.json" data-act="myasiDatei" hidden></label>
          <p class="mut">Die App zeigt zuerst, was neu, weggefallen oder geändert ist. Erst nach „Übernehmen“ wird gespeichert.</p>
        </div>`;
    }
  };

  async function datei(file) {
    let daten;
    try { daten = JSON.parse(await file.text()); } catch { api.toast('Datei ist kein gültiges JSON.', 5000); return; }
    if (daten.format !== 'mg-asi-kunden/2' || !Array.isArray(daten.kunden)) { api.toast('Falsches Dateiformat. Erwartet: Datei aus dem Lesezeichen „myASI-Abgleich“.', 6000); return; }
    if (daten.lesezeichen !== CONFIG.lesezeichenStand) api.toast(`Hinweis: Die Datei stammt von einem älteren Lesezeichen (Stand ${daten.lesezeichen || 'vor 0.6.11'}). Bitte das Lesezeichen „myASI-Abgleich“ löschen und neu ziehen (aktuell ${CONFIG.lesezeichenStand}).`, 9000);
    if (JSON.stringify(daten.kunden).includes('[object Object]')) { api.toast('Die Datei stammt aus einer fehlerhaften Lesezeichen-Version (Version 0.5.1). Bitte das Lesezeichen neu in die Leiste ziehen und erneut ausführen.', 9000); return; }
    if (!daten.kunden.length) { api.toast('Die Datei enthält keine Kunden. Nichts übernommen.', 6000); return; }
    vergleich = { daten, r: await vergleichen(daten) };
    api.render();
  }

  async function uebernehmen() {
    if (!navigator.onLine) { api.toast('Braucht Netz (Speichern in Drive).', 4000); return; }
    const { daten } = vergleich;
    await Drive.signIn(true);
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const alt = await Drive.findFile(CONFIG.asdKundenDatei, app);
    let blob = new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' });
    if (alt) {   // bisherigen Stand als Sicherung in _app/archiv ablegen
      const archiv = await Drive.ensureFolder('archiv', app);
      const altDaten = await Drive.readJson(alt.id);
      const altMap = new Map((altDaten.kunden || []).map(x => [x.nr, x]));
      const leer = leereFelder(daten);
      for (const x of daten.kunden) { const a = altMap.get(x.nr); if (a) for (const f of leer) x[f] = a[f] ?? x[f]; }
      blob = new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' });
      await Drive.upload(`kunden_asd_${altDaten.datenstand || 'alt'}_gesichert_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json`, 'application/json', new Blob([JSON.stringify(altDaten, null, 2)], { type: 'application/json' }), archiv);
    }
    await Drive.upload(CONFIG.asdKundenDatei, 'application/json', blob, app, alt ? alt.id : undefined);
    vergleich = null;
    api.toast('Gespeichert. Abgleich läuft …');
    await api.sync();
    location.hash = 'kunden/asd';
  }

  async function aktion(act, t) {
    if (act === 'myasiUebernehmen') { await uebernehmen(); return true; }
    if (act === 'myasiVerwerfen') { vergleich = null; api.render(); return true; }
    return false;
  }

  function init(a) {
    api = a;
    document.addEventListener('change', ev => { if (ev.target.dataset.act === 'myasiDatei' && ev.target.files[0]) Busy.lauf('Kundendatei wird eingelesen und verglichen …', () => datei(ev.target.files[0])); });
  }
  return { views, aktion, init };
})();
