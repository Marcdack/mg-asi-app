// Infocenter für PC und Handy (Marco 22.12.2026): Entwürfe, wartet auf Abgleich, offene Aufträge, Klärung nötig, neue Ergebnisse
// über alle Module und alle Geräte. Zeigt nur an, bearbeitet keine Aufträge.
// Jedes Gerät schreibt ausschließlich seine eigene Datei myASI/_app/geraete/Geraet_<id>.json (mg-asi-geraet/1) und liest die der
// anderen. So kann kein Gerät den Stand eines anderen überschreiben. „gesehen“ (Ergebnisse) und „weg“ (ausgeblendete Gerätestände)
// stehen ebenfalls in der eigenen Datei; angezeigt wird die Vereinigung aller Dateien.
const Info = (() => {
  const PRUEF = { regal: 'Regalprüfung', leiter: 'Leiterprüfung' };
  const AUFTRAG = { 'vorlage-anfordern': 'Vorlage anfordern' };
  const STUFEN = { entwuerfe: 'Entwürfe', wartet: 'Wartet auf Abgleich', auftraege: 'Offene Aufträge', klaerung: 'Klärung nötig', ergebnisse: 'Neue Ergebnisse' };
  const PAUSE = 5 * 60000;   // beim Zurückkehren in die App höchstens alle 5 Minuten selbst nachladen
  let api, laufend = null, letzter = 0, hinweis = '', kette = Promise.resolve();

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

  // Offene Vorgänge in diesem Gerät, über alle Module. stand: 'entwurf' | 'wartet'
  async function lokal() {
    const kunden = Object.fromEntries((await DB.all('kunden')).map(k => [k.id, k]));
    const out = [];
    const dazu = (stand, art, kundeId, datum, href, kunde) => out.push({ stand, art, kunde: kunde || (kunden[kundeId] || {}).name || 'Kunde nicht im Gerät', datum: datum || '', href });
    for (const b of await DB.all('besuche')) {
      if (b.status === 'erfassung') dazu('entwurf', 'Begehung', b.kundeId, b.datum, '#besuch/' + b.id);
      else if (b.status === 'abgeschlossen' || b.ckGeaendert) dazu('wartet', b.ckGeaendert ? 'Begehung (Checkliste geändert)' : 'Begehung', b.kundeId, b.datum, '#besuch/' + b.id);
    }
    for (const p of await DB.all('pruefungen')) if (p.status !== 'synchronisiert') dazu(p.status === 'erfassung' ? 'entwurf' : 'wartet', PRUEF[p.teil] || 'Prüfung', p.kundeId, p.datum, '#pr/' + p.id);
    for (const n of await DB.all('nachweise')) if (n.status !== 'synchronisiert') dazu(n.status === 'entwurf' ? 'entwurf' : 'wartet', 'Betreuungsnachweis', n.kundeId, n.datum, '#bn/' + n.id);
    for (const d of await DB.all('dokumente')) if (d.status !== 'synchronisiert') dazu(d.status === 'entwurf' ? 'entwurf' : 'wartet', d.name || 'Kundendokument', d.kundeId, d.datum, '#kd/' + d.id);
    for (const p of Object.values(await GfB.alle())) if (p.status === 'Entwurf') dazu('entwurf', 'GfB-Checkliste', p.kundeId, p.kopf && p.kopf.datum, '#gfb/' + p.id, p.kunde && p.kunde.name);
      else if (GfB.offen(p)) dazu('wartet', 'GfB-Checkliste (geändert)', p.kundeId, p.kopf && p.kopf.datum, '#gfb/' + p.id, p.kunde && p.kunde.name);
    for (const k of Object.values(kunden)) if (k.typ === 'ind' && (k.stammGeaendert || !k.driveFolderId)) dazu('wartet', 'Stammdaten', k.id, '', '#kunde/' + k.id);
    return out;
  }

  // Eigenen Stand nach Drive melden. Nacheinander, damit nie zwei Dateien für dasselbe Gerät entstehen.
  const melden = () => (kette = kette.catch(() => {}).then(meldenJetzt));
  async function meldenJetzt() {
    const g = await geraet();
    const daten = { format: 'mg-asi-geraet/1', id: g.id, name: g.name, art: g.art, app: CONFIG.appVersion, gemeldet: new Date().toISOString(),
      eintraege: (await lokal()).map(({ href, ...x }) => x),
      gesehen: (await DB.setting('infoGesehen')) || [], weg: (await DB.setting('infoWeg')) || [] };
    let id = await DB.setting('geraetDatei');
    if (id && !(await Drive.aktiv(id))) id = null;   // in Drive gelöscht: neu anlegen
    const dir = id ? null : await Drive.ensureFolder('geraete', await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId));
    const neu = await Drive.upload(`Geraet_${g.id}.json`, 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, id || undefined);
    await DB.setting('geraetDatei', neu);
    await DB.setting('geraetGemeldet', daten.gemeldet);
  }

  // Stände der anderen Geräte lesen. Eine gerade nicht lesbare Datei behält den zuletzt bekannten Stand.
  async function geraeteLaden() {
    const g = await geraet(), c = await DB.setting('geraete');
    const vorher = new Map(((c && c.liste) || []).map(x => [x.dateiId, x]));
    const files = await Drive.list("name contains 'Geraet_' and mimeType='application/json' and trashed=false", 'files(id,name,modifiedTime)');
    const nachId = new Map();
    for (const f of files) {
      let j = null;
      try { j = await Drive.readJson(f.id); } catch (err) { console.warn('Gerätestand nicht lesbar', f.name, err); j = vorher.get(f.id); }
      if (!j || j.format !== 'mg-asi-geraet/1' || !j.id || j.id === g.id) continue;
      const alt = nachId.get(j.id);
      if (!alt || String(alt.gemeldet) < String(j.gemeldet)) nachId.set(j.id, { ...j, dateiId: f.id });
    }
    await DB.setting('geraete', { geladen: new Date().toISOString(), liste: [...nachId.values()] });
  }

  // ---------- Nachladen ----------
  // Schritte mit eigenem Fehlerfang; der Stand gilt nur als neu, wenn alle Schritte durchgelaufen sind.
  async function schritte(liste) {
    const fehler = [];
    for (const [name, fn] of liste) { try { await fn(); } catch (err) { console.warn('Infocenter', name, err); fehler.push(`${name}: ${err.message || err}`); } }
    await standSetzen(fehler);
    return fehler;
  }
  async function standSetzen(fehler = []) {
    const s = (await DB.setting('infoStand')) || {};
    await DB.setting('infoStand', fehler.length ? { ...s, fehler } : { zeit: new Date().toISOString(), fehler: [] });
    letzter = Date.now(); hinweis = '';
  }
  const MELDEN = ['Gerätestand melden', melden], GERAETE = ['Andere Geräte', geraeteLaden];
  const AUFTR = ['Aufträge', () => Desktop.auftraegeLaden(true)], BAS = ['Betriebsanweisungen', () => BA.listeLaden(true)];
  // letzter Schritt von „Alles abgleichen“
  async function abschluss(vollstaendig) { await melden(); await geraeteLaden(); if (vollstaendig) await standSetzen(); }

  // interaktiv: Knopf „Aktualisieren“, darf die Google-Anmeldung öffnen. Sonst nur mit gültiger Anmeldung, nie mit Fenster.
  async function nachladen(interaktiv) {
    if (!navigator.onLine) { hinweis = 'offline'; return false; }
    if (interaktiv) { await Drive.signIn(true); if (laufend) await laufend; }
    if (laufend) return laufend;
    if (api.belegt()) return false;
    laufend = (async () => {
      if (!interaktiv && !(await Drive.bereit())) { hinweis = 'anmeldung'; return false; }
      const aus = Busy.an('Infocenter wird aktualisiert …');
      zeigeLauf();
      Drive.hintergrund(!interaktiv);
      try {
        const f = await schritte([MELDEN, ['Ansicht', () => Desktop.ansichtLaden()], ['Begehungen', () => Desktop.begehungenLaden(true)], AUFTR, BAS, GERAETE]);
        if (f.length && !Drive.angemeldet) hinweis = 'anmeldung';
        return !f.length;
      } finally { Drive.hintergrund(false); aus(); }
    })();
    try { return await laufend; }
    catch (err) { console.warn('Infocenter', err); return false; }
    finally { laufend = null; api.updSync(); neuZeichnen(); }
  }
  // Abgleich wartet, bis ein laufendes Nachladen fertig ist (höchstens 20 s)
  const warten = () => laufend ? Promise.race([laufend.catch(() => {}), new Promise(r => setTimeout(r, 20000))]) : Promise.resolve();
  function zeigeLauf() { document.querySelectorAll('[data-infostand]').forEach(el => { el.textContent = 'wird aktualisiert …'; }); }
  function neuZeichnen() {
    const a = document.activeElement;
    if (!['desk', 'start', 'info'].includes(api.aktuell().name) || (a && a.matches('input,textarea,select'))) return;
    api.render();
  }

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
      auftraege: al.filter(x => x.status !== 'erledigt' && x.status !== 'klaerung').map(x => ({ ...x, ausgebl: aWeg.has(x.id) })),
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
      : hinweis === 'anmeldung' ? 'Keine gültige Google-Anmeldung, bitte „Aktualisieren“ antippen.'
        : (s.fehler || []).length ? `Nicht vollständig aktualisiert (${s.fehler.join('; ')}).` : '';
    return `<div class="row infostand"><span class="mut grow"><span data-infostand>${laufend ? 'wird aktualisiert …' : 'Stand ' + zeit(s.zeit)}</span>${grund ? `<br>${api.e(grund)}` : ''}</span>
      <button type="button" class="btn" data-act="infoLaden" data-busy="Infocenter wird aktualisiert">Aktualisieren</button></div>`;
  }
  // Block für Zentrale (PC) und Start (Handy)
  async function block() {
    const d = await sammeln();
    const k = (key, kl = '') => { const n = key === 'entwuerfe' || key === 'wartet' || d.geladen ? d[key].length : '?'; return `<a class="kpi ${n ? kl : ''}" href="#info/${key}"><b>${n}</b><span>${STUFEN[key]}</span></a>`; };
    return `<section class="info" aria-label="Infocenter"><h3><a href="#info">Infocenter</a></h3>
      <div class="kpis">${k('entwuerfe')}${k('wartet', 'gelb')}${k('auftraege')}${k('klaerung', 'rot')}${k('ergebnisse', 'gruen')}
        <a class="kpi" href="${Desktop.istDesk() ? '#dbeg' : '#besuche'}"><b>${d.begehungen ?? '?'}</b><span>Begehungen in Drive</span></a></div>
      ${await standZeile()}</section>`;
  }

  const views = {
    async info(nur) {
      const { e, datumDE } = api, d = await sammeln();
      if (nur && !STUFEN[nur]) nur = '';
      const sek = (key, inhalt, zusatz = '') => nur && nur !== key ? '' : `<h3>${STUFEN[key]} (${d[key].length})</h3>${zusatz}<div class="list card">${inhalt || '<span class="mut">keine</span>'}</div>`;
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
      return `<h2>${nur ? STUFEN[nur] : 'Infocenter'}</h2>
        ${nur ? '<p><a class="btn" href="#info">Alles anzeigen</a></p>' : ''}
        ${await standZeile()}
        ${d.fehlerAuftraege ? `<div class="hint">${d.fehlerAuftraege} Datei(en) zu Aufträgen konnten nicht gelesen werden, die Zahlen können zu niedrig sein.</div>` : ''}
        ${!d.geladen && (!nur || !['entwuerfe', 'wartet'].includes(nur)) ? '<div class="hint">Aufträge wurden auf diesem Gerät noch nicht geladen. „Aktualisieren“ holt sie aus Drive.</div>' : ''}
        ${sek('klaerung', d.klaerung.map(auftrag).join(''))}
        ${sek('ergebnisse', d.ergebnisse.map(auftrag).join(''), d.ergebnisse.length > 1 ? '<p><button type="button" class="btn" data-act="infoGesehen" data-alle="1">Alle als gesehen markieren</button></p>' : '')}
        ${sek('auftraege', d.auftraege.map(auftrag).join(''), d.auftraege.length ? '<div class="hint">Claude bearbeitet Aufträge, wenn du im Chat „Aufträge abarbeiten“ schreibst.</div>' : '')}
        ${sek('wartet', d.wartet.map(vorgang).join(''), d.wartet.length ? '<p class="mut">Abgeschlossen, aber noch nicht in Drive. Auf dem genannten Gerät „Alles abgleichen“ antippen.</p>' : '')}
        ${sek('entwuerfe', d.entwuerfe.map(vorgang).join(''), d.entwuerfe.some(x => !x.href) ? '<p class="mut">Entwürfe anderer Geräte lassen sich nur auf dem genannten Gerät öffnen.</p>' : '')}
        <p class="d-only"><a class="btn" href="#auftraege">Alle Aufträge</a></p>
        ${nur ? '' : `<h3>Geräte</h3>
        <div class="list card">
          <div class="lrow fremd"><label class="f grow"><span>Dieses Gerät (Name änderbar)</span><input type="text" data-infoname value="${e(d.g.name)}" maxlength="40"></label></div>
          <p class="mut">${zahl(eig, 'entwurf')} Entwürfe, ${zahl(eig, 'wartet')} warten auf Abgleich · zuletzt nach Drive gemeldet: ${zeit(await DB.setting('geraetGemeldet'))}</p>
          ${d.andere.map(x => `<div class="lrow fremd"><span class="grow">${e(x.name)}<br><span class="mut">gemeldet ${zeit(x.gemeldet)} · Version ${e(x.app)} · ${zahl(x.eintraege, 'entwurf')} Entwürfe, ${zahl(x.eintraege, 'wartet')} warten auf Abgleich</span></span>
            ${Vorgang.wegKnopf('infoWeg', wegKey(x), 'Entfernen', `data-titel="${e(x.name)}"`)}</div>`).join('') || '<span class="mut">Noch kein anderes Gerät. Es erscheint nach seinem ersten Abgleich ab Version 0.6.39.</span>'}
        </div>
        ${doppelt ? '<div class="hint">Zwei Geräte haben denselben Namen. Bitte auf einem davon den Namen ändern, damit sie unterscheidbar sind.</div>' : ''}
        <p class="mut">Jedes Gerät meldet beim Abgleich und beim Öffnen der App, was dort noch offen ist. Änderungen danach sind hier erst nach der nächsten Meldung zu sehen.</p>`}`;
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
      case 'infoLaden':
        if (!navigator.onLine) { api.toast('Kein Netz. Angezeigt wird der zuletzt geladene Stand.'); return true; }
        if (api.belegt()) { api.toast('Abgleich läuft bereits.'); return true; }
        api.toast(await nachladen(true) ? 'Infocenter aktualisiert.' : 'Nicht vollständig aktualisiert, siehe Hinweis im Infocenter.', 5000); return true;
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
    window.addEventListener('offline', () => neuZeichnen());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - letzter > PAUSE) nachladen(false); });
  }
  return { init, views, aktion, block, nachladen, abschluss, warten, melden, lokal };
})();
