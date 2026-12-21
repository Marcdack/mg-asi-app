// GfB aus myASI ansehen (nur lesend). Lesezeichen „myASI-GfB“ (js/myasi_gfb_lesen.js) erzeugt gfb_myasi_<datum>.json,
// die App liest die Datei ein und legt sie als myASI/_app/gfb_myasi.json ab (alle Geräte laden sie von dort).
// Wurde nur ein Kunde gelesen, ersetzt die Datei nur diesen Kunden im gemeinsamen Stand. Nach myASI wird nichts geschrieben.
const GfBM = (() => {
  let api = null, quelle = null, stand = null, geprueft = 0;
  const DATEI = 'gfb_myasi.json';
  const e = s => api.e(s);

  async function lesezeichen() {
    if (!quelle) quelle = await (await fetch('js/myasi_gfb_lesen.js')).text();
    const code = quelle.split('\n').filter(z => !z.trim().startsWith('//')).join('\n');
    return 'javascript:' + encodeURIComponent('(function(){' + code + '\nmgAsiGfbLesen();})();void 0;');
  }

  // Stand: im Gerät zwischengespeichert, bei Netz höchstens alle 5 Minuten mit Drive verglichen
  // Ohne erzwingen wird sofort der Gerätestand gezeigt und Drive im Hintergrund geprüft;
  // ist dort ein neuerer Stand, wird die Ansicht neu aufgebaut.
  async function laden(erzwingen) {
    if (!stand) stand = (await DB.setting('gfbMyasi')) || null;
    if (navigator.onLine && (erzwingen || Date.now() - geprueft > 300000)) {
      geprueft = Date.now();
      const pruefung = vonDrive(!!erzwingen);
      if (erzwingen || !stand) await pruefung;
      else pruefung.then(neu => { if (neu && /^#gfbm/.test(location.hash)) api.render(); });
    }
    return stand && stand.daten;
  }
  async function vonDrive(interaktiv) {
    try {
      await Drive.signIn(interaktiv);
      const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
      const f = await Drive.findFile(DATEI, app);
      if (f && (!stand || stand.modified !== f.modifiedTime)) {
        stand = { modified: f.modifiedTime, fileId: f.id, daten: await Drive.readJson(f.id) };
        await DB.setting('gfbMyasi', stand);
        return true;
      }
    } catch (err) { if (interaktiv) throw err; /* ohne Anmeldung: Gerätestand zeigen */ }
    return false;
  }

  function kundeVon(d, k) {
    if (!d || !k) return null;
    return d.kunden.find(x => (k.myasiId && x.myasiId === k.myasiId) || (k.nr && x.nr === k.nr)) || null;
  }

  const AMPEL = { GREEN: 'gr', YELLOW: 'ge', RED: 'ro' };
  const farbe = rpz => rpz == null ? '' : rpz < 10 ? 'gr' : rpz < 30 ? 'ge' : 'ro';
  const STATUS = { PROCESSED: 'abgeschlossen', IN_PROCESS: 'in Bearbeitung', PROCESSABLE: 'offen' };

  const views = {
    async gfbm(arg) {
      const d = await laden();
      if (!arg) return uebersicht(d);
      const [kid, raId] = arg.split('~');
      const k = await DB.get('kunden', kid);
      if (!k) return '<p>Kunde nicht gefunden.</p>';
      const x = kundeVon(d, k);
      if (!raId) return kundeSicht(k, x, d);
      const g = x && x.gfb.find(y => String(y.raId) === raId);
      if (!g) return `<p>GfB nicht im gespeicherten Stand. <a href="#gfbm/${e(kid)}">Zurück</a></p>`;
      if (!g.faktoren) return `<h2>${e(g.name || 'GfB')}</h2><p><a href="#gfbm/${e(kid)}">← ${e(k.name)}</a></p><div class="hint">Für diese GfB ist nur die Übersicht gespeichert. Details holen: in myASI den Kunden öffnen und das Lesezeichen „myASI-GfB“ mit 1 ausführen.</div>`;
      return gfbSicht(k, g, d);
    }
  };

  async function uebersicht(d) {
    const href = await lesezeichen();
    const kunden = (await DB.all('kunden')).filter(k => k.typ === 'asd');
    const zeilen = d ? d.kunden.map(x => {
      const k = kunden.find(y => (y.myasiId && y.myasiId === x.myasiId) || y.nr === x.nr);
      const offen = x.gfb.filter(g => g.status !== 'PROCESSED').length;
      const daten = x.gfb.map(g => g.datum).filter(Boolean).sort();
      return `<a href="${k ? '#gfbm/' + e(k.id) : '#gfbm'}"><span class="grow">${e(x.name)} <span class="mut">${e(x.nr)}</span><br>
        <span class="mut">${x.gfb.length} GfB${daten.length ? ', letzte Bewertung ' + api.datumDE(daten[daten.length - 1]) : ''}${k ? '' : ', Kunde nicht in der App'}</span></span>
        ${x.gfb.length === 0 ? '<span class="badge warn">keine GfB</span>' : offen ? `<span class="badge">${offen} nicht abgeschlossen</span>` : '<span class="badge ok">ok</span>'}</a>`;
    }).join('') : '';
    return `<h2>GfB aus myASI</h2>
      ${d ? `<p class="mut">Kundenliste vom ${e(new Date(d.abgerufen).toLocaleString('de-DE'))}${d.geaendert && d.geaendert !== d.abgerufen ? `, zuletzt ergänzt ${e(new Date(d.geaendert).toLocaleString('de-DE'))}` : ''}: ${d.anzahlGfb} GfB von ${d.anzahlKunden} Kunden${d.umfang === 'teil' ? ' (bisher nur einzelne Kunden gelesen)' : ''}.</p>
        <div class="list card">${zeilen}</div>` : '<div class="hint">Noch kein Stand vorhanden. Bitte am PC einmal das Lesezeichen „myASI-GfB“ ausführen und die Datei hier einlesen.</div>'}
      <div class="d-only" style="flex-direction:column"><div class="card"><h3>Stand aus myASI holen (am PC)</h3>
        <ol>
          <li>myASI öffnen und anmelden: <a href="https://myasi.de/staff/dashboard" target="_blank" rel="noopener">myASI öffnen ↗</a></li>
          <li>In der Lesezeichenleiste auf <b>myASI-GfB</b> klicken und wählen: <b>1</b> = gerade geöffneter Kunde vollständig (ca. 1 Minute), <b>2</b> = alle Kunden nur Übersicht (ca. 2 Minuten), <b>3</b> = alle Kunden vollständig (ca. 1 Stunde, myASI beantwortet die Abfragen nur nacheinander; Seite offen lassen).</li>
          <li>Rechts oben zeigt ein blaues Feld den Fortschritt. Am Ende liegt <b>gfb_myasi_&lt;Datum&gt;….json</b> im Download-Ordner.</li>
          <li>Hier die Datei einlesen. Sie wird für alle Geräte in Drive gespeichert.</li>
        </ol>
        <p>Lesezeichen einrichten: Knopf mit gedrückter Maustaste in die Lesezeichenleiste ziehen. Nach einer neuen Version altes Lesezeichen löschen und neu ziehen. Lesezeichen-Stand: ${e(CONFIG.gfbLesezeichenStand)}${d && d.lesezeichen ? ` (zuletzt eingelesene Datei: ${e(d.lesezeichen)})` : d ? ' (zuletzt eingelesene Datei: vor 0.6.11)' : ''}.
          <a class="btn pri" href="${e(href)}" draggable="true" onclick="event.preventDefault(); alert('Nicht hier klicken. Den Knopf in die Lesezeichenleiste ziehen und dort auf der myASI-Seite anklicken.');">myASI-GfB</a></p>
        <p class="mut">Das Lesezeichen liest nur (GfB, Gefährdungsfaktoren, Gefährdungen, Maßnahmen) und schreibt nichts nach myASI. Quelltext: <a href="js/myasi_gfb_lesen.js" target="_blank">myasi_gfb_lesen.js</a></p>
        <label class="btn pri">Datei einlesen<input type="file" accept="application/json,.json" data-act="gfbmDatei" hidden></label>
      </div></div>
      <p><button class="btn" data-act="gfbmNeu">Stand aus Drive neu laden</button></p>`;
  }

  function kundeSicht(k, x, d) {
    const kopf = `<h2>GfB aus myASI: ${e(k.name)}</h2>`;
    if (!d) return kopf + '<p>Noch kein Stand vorhanden. <a href="#gfbm">Zur Übersicht</a></p>';
    if (!x) return kopf + `<p class="mut">Dieser Kunde ist im Stand vom ${api.datumDE(d.datenstand)} nicht enthalten. Lesezeichen auf der Kundenseite in myASI ausführen. <a href="#gfbm">Anleitung</a></p>`;
    return kopf + `<p class="mut">Stand ${api.datumDE(String(x.stand || d.abgerufen).slice(0, 10))}. Nur lesend.</p>
      ${liste(k, x)}
      <p><a class="btn" href="#gfb/neu~${e(k.id)}">GfB-Checkliste anlegen</a></p>`;
  }

  // GfB eines Kunden nach Betreuungsbereich gruppiert (Kundenansicht „GfB aus myASI“ und Abschnitt in den Kundendaten)
  function liste(k, x) {
    const nachBereich = new Map();
    for (const g of x.gfb) { if (!nachBereich.has(g.bereich)) nachBereich.set(g.bereich, []); nachBereich.get(g.bereich).push(g); }
    return x.gfb.length ? [...nachBereich].map(([b, gs]) => `<h3>${e(b || 'ohne Bereich')}</h3><div class="list card">${gs.map(g => {
        const fs = g.faktoren || [];
        const max = Math.max(0, ...fs.flatMap(f => f.gef.map(h => h.rpz || 0)));
        const hb = fs.reduce((a, f) => a + f.gef.filter(h => h.hb).length, 0);
        return `<a href="#gfbm/${e(k.id)}~${e(g.raId)}"><span class="grow">${e(g.name || 'GfB ' + g.raId)}<br>
          <span class="mut">${g.datum ? api.datumDE(g.datum) : 'ohne Datum'} · ${g.faktoren ? `${fs.length} Faktoren · ${hb} mit Handlungsbedarf` : 'nur Übersicht'}${g.checklistTemplateId ? (g.checklisteHochgeladen ? ' · Checkliste hochgeladen' : ' · Checkliste fehlt') : ''}</span></span>
          <span class="badge ${g.status === 'PROCESSED' ? 'ok' : ''}">${e(STATUS[g.status] || g.status)}</span>${max ? `<span class="rpz ${farbe(max)}" title="höchste RPZ">${max}</span>` : ''}</a>`;
      }).join('')}</div>`).join('') : '<p>Keine aktuelle GfB in myASI.</p>';
  }

  function gfbSicht(k, g, d) {
    const kats = new Map();
    for (const f of g.faktoren) { if (!kats.has(f.kat)) kats.set(f.kat, []); kats.get(f.kat).push(f); }
    const info = [['Bereich', g.bereich], ['Status', STATUS[g.status] || g.status], ['Datum', g.datum ? api.datumDE(g.datum) : ''], ['Tätigkeit', g.taetigkeit], ['Kurzbeschreibung', g.kurz], ['Arbeitsschutzziel', g.ziel], ['Sonstiges', g.sonstiges],
      ['Checkliste', g.checklistTemplateId ? (g.checklisteHochgeladen ? 'hochgeladen' : 'fehlt (GfB in myASI gesperrt)') : 'nicht erforderlich']].filter(([, v]) => v);
    return `<h2>${e(g.name || 'GfB')}</h2>
      <p><a href="#gfbm/${e(k.id)}">← ${e(k.name)}</a> <span class="mut">· Stand ${api.datumDE(String(g.detailsStand || d.abgerufen).slice(0, 10))} · nur lesend</span></p>
      <div class="card"><table class="kv"><tbody>${info.map(([a, b]) => `<tr><td>${e(a)}</td><td>${e(b)}</td></tr>`).join('')}</tbody></table></div>
      ${[...kats].map(([kat, fs]) => `<h3>${e(kat)}</h3>${fs.map(f => `<div class="card gfbf">
        <div class="row"><b class="grow">${e(f.nr)} ${e(f.name)}</b>${f.bewertet ? '' : '<span class="badge warn">nicht bewertet</span>'}</div>
        ${f.gef.map(h => `<div class="gfbh"><div>${e(h.text)}</div><div class="row">
          <span class="mut">EW ${e(h.ew)} × ES ${e(h.es)}</span><span class="rpz ${farbe(h.rpz)}">${e(h.rpz ?? '')}</span>${h.hb ? '<span class="badge warn">Handlungsbedarf</span>' : ''}</div>
          ${h.m.length ? `<ul class="gfbm">${h.m.map(m => `<li><b>${e(m.k)}</b> ${e(m.t)}${m.erl ? ` <span class="badge ok">erledigt${m.am ? ' ' + api.datumDE(m.am) : ''}</span>` : ''}${m.plan ? ' <span class="badge">Maßnahmenplan</span>' : ''}</li>`).join('')}</ul>` : '<p class="mut">keine Maßnahme</p>'}</div>`).join('') || '<p class="mut">keine Gefährdung eingetragen</p>'}
      </div>`).join('')}`).join('') || '<p>Keine aktiven Gefährdungsfaktoren.</p>'}`;
  }

  async function datei(file) {
    let neu;
    try { neu = JSON.parse(await file.text()); } catch { api.toast('Datei ist kein gültiges JSON.', 5000); return; }
    if (neu.format !== 'mg-asi-gfb-myasi/1' || !Array.isArray(neu.kunden)) { api.toast('Falsches Dateiformat. Erwartet: Datei aus dem Lesezeichen „myASI-GfB“.', 6000); return; }
    if (neu.lesezeichen !== CONFIG.gfbLesezeichenStand) api.toast(`Hinweis: Die Datei stammt von einem älteren Lesezeichen (Stand ${neu.lesezeichen || 'vor 0.6.11'}). Bitte das Lesezeichen „myASI-GfB“ löschen und neu ziehen (aktuell ${CONFIG.gfbLesezeichenStand}).`, 9000);
    if (!navigator.onLine) { api.toast('Braucht Netz (Speichern in Drive).', 4000); return; }
    await Drive.signIn(true);
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const alt = await Drive.findFile(DATEI, app);
    const a = alt ? await Drive.readJson(alt.id) : null;
    const daten = zusammenfuehren(a, neu);
    await Drive.upload(DATEI, 'application/json', new Blob([JSON.stringify(daten)], { type: 'application/json' }), app, alt ? alt.id : undefined);
    stand = null; await DB.setting('gfbMyasi', null);
    await laden(true);
    api.toast(neu.umfang === 'kunde' ? `GfB von ${neu.kunden[0].name} aktualisiert.` : `${daten.anzahlGfb} GfB von ${daten.anzahlKunden} Kunden gespeichert.`, 5000);
    api.render();
  }

  // Neuer Stand + bisheriger Stand: Details (Faktoren) einer GfB bleiben erhalten, wenn die neue Datei nur die Übersicht hat.
  // „kunde“ ersetzt nur diesen Kunden, „uebersicht“/„alle“ geben die Kundenliste vor (nicht mehr aktive Kunden fallen weg).
  function zusammenfuehren(a, neu) {
    const altK = new Map(((a && a.kunden) || []).map(x => [x.myasiId, x]));
    for (const x of neu.kunden) {
      const ax = altK.get(x.myasiId);
      for (const g of x.gfb) {
        if (g.faktoren) { g.detailsStand = neu.abgerufen; continue; }
        const ag = ax && ax.gfb.find(y => y.raId === g.raId);
        if (ag && ag.faktoren) { g.faktoren = ag.faktoren; g.detailsStand = ag.detailsStand || (a && a.abgerufen) || ''; }
      }
      x.stand = neu.abgerufen;
    }
    let kunden;
    if (neu.umfang === 'kunde') {
      const ids = new Set(neu.kunden.map(x => x.myasiId));
      kunden = ((a && a.kunden) || []).filter(x => !ids.has(x.myasiId)).concat(neu.kunden);
    } else kunden = neu.kunden;
    kunden.sort((p, q) => p.name.localeCompare(q.name, 'de'));
    return { format: neu.format, quelle: neu.quelle, lesezeichen: neu.lesezeichen, umfang: neu.umfang === 'kunde' && !a ? 'teil' : (neu.umfang === 'kunde' ? a.umfang : neu.umfang),
      datenstand: neu.umfang === 'kunde' && a ? a.datenstand : neu.datenstand, abgerufen: neu.umfang === 'kunde' && a ? a.abgerufen : neu.abgerufen,
      geaendert: neu.abgerufen, anzahlKunden: kunden.length, anzahlGfb: kunden.reduce((s, x) => s + x.gfb.length, 0), kunden };
  }

  async function aktion(t) {
    if (t.dataset.act === 'gfbmNeu') { try { await laden(true); api.toast('Stand geladen.'); } catch (err) { api.toast(err.message, 6000); } api.render(); return true; }
    return false;
  }

  // für die Kundenansicht: Anzahl GfB aus dem gespeicherten Stand (ohne Netzabfrage)
  async function anzahl(k) {
    const s = stand || (await DB.setting('gfbMyasi'));
    const x = kundeVon(s && s.daten, k);
    return x ? x.gfb.length : null;
  }

  // für die Kundendaten: Abschnitt mit den GfB aus dem gespeicherten Stand (ohne Netzabfrage)
  async function kundenBlock(k) {
    const s = stand || (await DB.setting('gfbMyasi'));
    const d = s && s.daten;
    if (!d) return '<p class="mut">Noch kein GfB-Stand aus myASI in der App. <a href="#gfbm">Anleitung</a></p>';
    const x = kundeVon(d, k);
    if (!x) return `<p class="mut">Kunde ist im GfB-Stand aus myASI nicht enthalten. <a href="#gfbm">Anleitung</a></p>`;
    return `<p class="mut">Stand aus myASI vom ${api.datumDE(String(x.stand || d.abgerufen).slice(0, 10))}, nur lesend. Antippen zeigt Faktoren, Gefährdungen und Maßnahmen.</p>${liste(k, x)}`;
  }

  function init(a) {
    api = a;
    document.addEventListener('change', ev => { if (ev.target.dataset.act === 'gfbmDatei' && ev.target.files[0]) Busy.lauf('Datei wird eingelesen und in Drive gespeichert …', () => datei(ev.target.files[0])).catch(err => api.toast(err.message, 7000)); });
  }
  return { views, aktion, init, laden, anzahl, kundenBlock, _test: { setStand: s => { stand = s; geprueft = Date.now(); }, zusammenfuehren } };
})();
