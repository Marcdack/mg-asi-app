// Betriebsanweisungen direkt aus dem Gefahrstoffverzeichnis anfordern (Marco 24.12.2026).
// Ablauf: Verzeichnis in Drive öffnen -> Stoffe wählen, Tätigkeit und Arbeitsbereich ergänzen -> „Betriebsanweisung anfordern“.
// Je Stoff entsteht ein Eintrag im Modul Betriebsanweisung (Vorlage Rot, Gefahrstoffe) und ein Auftrag „ba-erstellen“.
// Der Auftrag enthält die Angaben aus dem Verzeichnis und die einschlägigen Abschnitte des Sicherheitsdatenblatts.
// Regeln: keine eigene Einstufung. Tätigkeit und Arbeitsbereich kommen nur vom Betrieb, die Verwendung laut SDB ist nur ein Hinweis.
// Fehlt oder widerspricht sich etwas, steht es im Auftrag unter „klaeren“. Das Verzeichnis selbst wird hier nie geändert.
const GefBa = (() => {
  let api;
  const ORDNER = '100_Gefahrstoffe', PDF = 'application/pdf';
  // Abschnitte des SDB, aus denen die Betriebsanweisung entsteht (2 Gefahren mit P-Sätzen, 4 Erste Hilfe, 5 Brand, 6 Freisetzung,
  // 7 Handhabung/Lagerung, 8 Schutzausrüstung, 10 Unverträglichkeiten, 13 Entsorgung)
  const ABSCHNITTE = [2, 4, 5, 6, 7, 8, 10, 13], MAX = 8000;
  const e = s => api.e(s), { norm, stand } = GefXlsx;
  const nichtEingestuft = r => /nicht eingestuft/i.test(r.clp || '');
  const hListe = s => String(s || '').split(/[;,]\s*/).map(x => x.replace(/\s+/g, '')).filter(Boolean);
  const auf = new Set();   // aufgeklappte Stoffe

  // ---------- Bestand (im Gerät zwischengespeichert, offline ansehbar) ----------
  const holen = id => DB.setting('gefBa_' + id);
  const eingaben = async id => (await DB.setting('gefBaE_' + id)) || { wahl: [], angaben: {} };
  let kette = Promise.resolve();
  function eingabe(id, fn) {
    const lauf = kette.then(async () => { const x = await eingaben(id); fn(x); await DB.setting('gefBaE_' + id, x); });
    kette = lauf.catch(() => {}); return lauf;
  }
  async function laden(kundeSchl, driveId) {
    if (!navigator.onLine) throw new Error('Braucht Netz, das Verzeichnis liegt in Drive.');
    const k = await kundeVon(kundeSchl); if (!k) throw new Error('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.');
    await Drive.signIn(true);
    const m = await Drive.meta(driveId, 'id,name,modifiedTime,trashed,parents'); if (m.trashed) throw new Error('Die Excel liegt in Drive im Papierkorb.');
    const i = GefXlsx.lesen(await GefXlsx.oeffnen(await Drive.blob(driveId))), zeilen = [], keys = new Set();
    for (const r of i.zeilen.filter(r => r.name)) {
      const basis = r.id || Gef.schl(r); let key = basis, n = 1; while (keys.has(key)) key = `${basis}|${++n}`;
      keys.add(key); const { z, ...f } = r, { z: _z, ...zu } = i.zusatz[r.id] || {}; zeilen.push({ ...f, key, zusatz: zu });
    }
    Busy.text('Sicherheitsdatenblätter und Betriebsanweisungen werden gesucht …');
    const dir = k.driveFolderId ? await Drive.findFolder(ORDNER, k.driveFolderId) : null, pdf = new Map();
    for (const d of new Set([dir, ...(m.parents || [])].filter(Boolean)))
      for (const f of await Drive.list(`'${d}' in parents and mimeType='${PDF}' and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc')) if (!pdf.has(f.id)) pdf.set(f.id, { id: f.id, name: f.name });
    const v = await BA.vorhandeneBA(k);
    await BA.listeLaden(true); await Desktop.auftraegeLaden(true);
    await DB.setting('gefBa_' + driveId, { geladen: new Date().toISOString(), kunde: kundeSchl, name: m.name, form: i.form, zeilen, pdf: [...pdf.values()], dateien060: (v.files || []).map(f => ({ name: f.name, link: f.webViewLink || '' })) });
  }
  const kundeVon = async schl => (await DB.all('kunden')).find(x => api.kSchl(x) === schl);
  // SDB-Verweis der Zeile -> Datei in Drive (Dateiname oder Drive-Link)
  function sdbDatei(r, pdf) {
    const l = String(r.datei || '').match(/\/d\/([\w-]{20,})/); if (l) return { id: l[1], name: r.datei };
    const n = norm(r.datei).split(/[\\/]/).pop().toLowerCase().replace(/\.pdf$/, ''); if (!n) return null;
    return pdf.find(f => norm(f.name).toLowerCase().replace(/\.pdf$/, '') === n) || null;
  }

  // Vorhandene Betriebsanweisung der App zu diesem Stoff (neueste, nicht entfernte)
  async function baZu(bestand) {
    const c = await DB.setting('driveBA'), weg = await Desktop.entfernt('ba'), k = await kundeVon(bestand.kunde) || {}, map = new Map();
    const liste = ((c && c.liste) || []).filter(b => !weg.has(b.id));
    for (const r of bestand.zeilen) {
      const s = Gef.schl(r), name = Gef.gleich(r.name);
      const b = liste.find(b => b.stoff && b.stoff.kunde === bestand.kunde && Gef.schl(b.stoff) === s)
        || liste.find(b => !b.stoff && b.vorlage === 'Rot' && b.kundeId === k.id && Gef.gleich(b.kopf.gegenstand) === name);
      if (b) map.set(r.key, { b, st: await BA.stand(b) });
    }
    return map;
  }
  const laeuft = x => !!x && x.b.status === 'Word angefordert' && !x.st.fertig && x.st.kl !== 'warn';
  const veraltet = (x, r) => !!(x && x.b.stoff && x.b.stoff.datum && r.datum && r.datum > x.b.stoff.datum);

  // ---------- Entwurf aus der Zeile ----------
  function entwurf(bestand, driveId, r, angaben, vorh, k) {
    const b = vorh ? JSON.parse(JSON.stringify(vorh.b)) : BA.leer(k), a = angaben || {}, alt = b.kopf || {};
    const sdb = sdbDatei(r, bestand.pdf), { key, zusatz, z, ...felder } = r;
    b.kopf = { ...alt, gegenstand: r.name, hersteller: r.hersteller || '', arbeitsplatz: a.bereich ?? (alt.arbeitsplatz || r.bereich || ''), taetigkeit: a.taetigkeit ?? (alt.taetigkeit || ''),
      unterlagen: r.datei || stand(r) ? `Sicherheitsdatenblatt ${[r.datei, stand(r)].filter(Boolean).join(', ')}` : '' };
    b.stoff = { ...felder, zusatz, kunde: bestand.kunde, key, quelle: { datei: bestand.name, driveId, form: bestand.form, gelesen: bestand.geladen }, sdb: sdb ? { driveId: sdb.id, datei: sdb.name } : null, klaeren: [] };
    return b;
  }
  // Liest das SDB, ergänzt nur im Verzeichnis leere Felder und sammelt offene Punkte. Liefert die Textabschnitte für den Auftrag.
  async function vorbereiten(b) {
    const s = b.stoff, kl = [], ab = {}; let erg = null;
    if (!norm(b.kopf.arbeitsplatz)) kl.push('Arbeitsbereich fehlt, Angabe des Betriebs erforderlich');
    if (!norm(b.kopf.taetigkeit)) kl.push(`Tätigkeit im Betrieb fehlt${s.zusatz.verwendung ? `. Herstellerangabe zur Verwendung: ${s.zusatz.verwendung}` : ''}`);
    if (!s.sdb) kl.push(s.datei ? `Sicherheitsdatenblatt „${s.datei}“ nicht in ${ORDNER} gefunden` : 'Kein Sicherheitsdatenblatt im Verzeichnis genannt');
    else {
      let t = null;
      try { t = await Sdb.text(new Uint8Array(await (await Drive.blob(s.sdb.driveId)).arrayBuffer())); }
      catch (err) { if (/PDF-Leser/.test(err.message)) throw err; console.warn('SDB', err); }
      erg = t && Sdb.auswerten(t, s.sdb.datei);
      if (!erg || !erg.gueltig) { kl.push(`Sicherheitsdatenblatt nicht auslesbar${erg && erg.grund ? `: ${erg.grund}` : ''}`); erg = null; }
      else {
        const a = Sdb.abschnitte(t.zeilen);
        for (const n of ABSCHNITTE) if (a[n]) { const x = a[n].map(l => l.t.trimEnd()).filter(Boolean).join('\n'); ab[n] = x.length > MAX ? x.slice(0, MAX) + '\n[gekürzt]' : x; }
        const fehlt = ABSCHNITTE.filter(n => !ab[n]); if (fehlt.length) kl.push(`Im Sicherheitsdatenblatt nicht erkannt: Abschnitt ${fehlt.join(', ')}`);
        s.sdb = { ...s.sdb, version: erg.version, datum: erg.datum };
        const anders = (s.datum && erg.datum && s.datum !== erg.datum) || Gef.gleich(erg.name) !== Gef.gleich(s.name);
        if (anders) kl.push(`Verzeichnis und Sicherheitsdatenblatt passen nicht sicher zusammen. Verzeichnis: ${s.name}, ${stand(s) || 'ohne Stand'}. Datei: ${erg.name || 'ohne Namen'}, ${stand(erg) || 'ohne Stand'}`);
        else {   // kurze Form nennt weder Signalwort noch Piktogramme
          s.ausSdb = [];
          const neu = { ghs: (erg.ghs || []).join('; '), signal: erg.signal, h: (erg.h || []).join('; '), clp: (erg.clp || []).join('; ') };
          for (const [f, w] of Object.entries(neu)) if (!norm(s[f]) && w) { s[f] = w; s.ausSdb.push(f); }
          if (!norm(s.zusatz.verwendung) && erg.zusatz && erg.zusatz.verwendung) s.zusatz = { ...s.zusatz, verwendung: `${erg.zusatz.verwendung} (laut SDB)` };
        }
        const satz = l => [...new Set(l.map(Sdb.basis))].sort().join(' ');
        if (satz(hListe(s.h)) !== satz(erg.h || [])) kl.push(`H-Sätze weichen ab. Verzeichnis: ${s.h || 'keine'}. Sicherheitsdatenblatt: ${(erg.h || []).join('; ') || 'keine'}`);
        for (const h of erg.hinweise || []) kl.push(h);
        if (erg.offen.length) kl.push(`Im Sicherheitsdatenblatt nicht sicher erkannt: ${erg.offen.join(', ')}`);
      }
    }
    if (!norm(s.clp)) kl.push('CLP-Einstufung fehlt');
    if (!norm(s.ghs) && !nichtEingestuft(s) && hListe(s.h).length) kl.push('GHS-Piktogramme nicht belegt, bitte am Sicherheitsdatenblatt prüfen');
    if (/^ja/i.test(s.cmr || '')) kl.push('CMR 1A/1B: besondere Schutzmaßnahmen und Beschäftigungsbeschränkungen prüfen');
    if (/unklar/i.test(s.cmr || '')) kl.push('CMR 1A/1B unklar');
    s.klaeren = [...new Set(kl)];
    return ab;
  }

  // ---------- Ansicht ----------
  const FELDER = [['signal', 'Signalwort'], ['ghs', 'GHS-Piktogramme'], ['clp', 'CLP-Einstufung'], ['h', 'H-/EUH-Sätze'], ['cmr', 'CMR 1A/1B'], ['artikel', 'Artikel-Nr. / UFI'], ['menge', 'Mengenbereich'], ['bezug', 'Mengenbezug']];
  const ZUSATZ = [['verwendung', 'Verwendung'], ['lagerort', 'Lagerort'], ['lgk', 'Lagerklasse'], ['wgk', 'WGK'], ['un', 'UN-Nr.'], ['flamm', 'Flammpunkt °C'], ['agw', 'Arbeitsplatzgrenzwert'], ['baStand', 'Betriebsanweisung laut Verzeichnis']];
  const knopf = (driveId, kunde, text = 'Betriebsanweisung') => `<button type="button" class="btn" data-act="gefBa" data-id="${e(driveId)}" data-kunde="${e(kunde)}" data-busy="Verzeichnis wird geladen">${text}</button>`;
  async function ansicht(driveId) {
    const c = await holen(driveId);
    if (!c) return '<h2>Betriebsanweisungen anfordern</h2><p>Das Verzeichnis ist auf diesem Gerät noch nicht geladen. <a href="#gef">Zu den Gefahrstoffen</a>, dort „Betriebsanweisung“ wählen.</p>';
    const k = await kundeVon(c.kunde) || {}, ein = await eingaben(driveId), wahl = new Set(ein.wahl), ba = await baZu(c);
    const n = c.zeilen.filter(r => wahl.has(r.key) && !laeuft(ba.get(r.key))).length;
    return `<h2>Betriebsanweisungen anfordern</h2><p class="mut">${e(k.name || '')} · ${e(kundeArt(k))}</p>
      <div class="card"><p>Verzeichnis „${e(c.name)}“: ${c.zeilen.length} Produkt(e).</p>
        <p class="mut">Stand ${new Date(c.geladen).toLocaleString('de-DE')} ${knopf(driveId, c.kunde, 'Neu laden')}</p>
        <p class="mut">1. Stoffe wählen. 2. Arbeitsbereich und Tätigkeit ergänzen, sie stehen nicht im Sicherheitsdatenblatt. 3. Anfordern. Die Angaben aus Verzeichnis und Sicherheitsdatenblatt gehen mit. Das Verzeichnis bleibt unverändert.</p>
        <p class="gefbakn"><button type="button" class="btn" data-act="gefBaAlle" data-id="${e(driveId)}">Alle eingestuften ohne Betriebsanweisung wählen</button> <button type="button" class="btn" data-act="gefBaKeine" data-id="${e(driveId)}">Auswahl aufheben</button></p></div>
      <div class="list card">${c.zeilen.map(r => zeile(c, driveId, r, ba.get(r.key), ein.angaben[r.key] || {}, wahl.has(r.key))).join('') || '<span class="mut">Das Verzeichnis enthält noch keine Produkte.</span>'}</div>
      <div class="card"><p><button type="button" class="btn ye" data-act="gefBaAnf" data-id="${e(driveId)}" ${n ? '' : 'disabled'} data-busy="Betriebsanweisungen werden angefordert">Betriebsanweisung anfordern (${n})</button></p>
        <p class="mut">Die Word-Datei entsteht aus der Vorlage Rot (Gefahrstoffe), sobald du im Chat „Aufträge abarbeiten“ schreibst. Ablage beim Kunden unter 060_Betriebsanweisungen.</p></div>`;
  }
  function zeile(c, driveId, r, x, a, an) {
    const zu = laeuft(x), alt = x ? x.b.kopf : {}, name = Gef.gleich(r.name), da = name.length > 2 ? c.dateien060.filter(f => ` ${Gef.gleich(f.name.replace(/\.[^.]*$/, '').replace(/_/g, ' '))} `.includes(` ${name} `)) : [];
    const badges = [x && `<span class="badge ${x.st.kl}">${e(x.st.text)}</span>`, veraltet(x, r) && '<span class="badge warn">SDB neuer als Betriebsanweisung</span>', !x && r.zusatz.baStand && `<span class="badge">laut Verzeichnis vorhanden</span>`, !x && da.length && '<span class="badge">Datei vorhanden</span>', nichtEingestuft(r) && '<span class="badge">nicht eingestuft</span>', !sdbDatei(r, c.pdf) && '<span class="badge warn">SDB fehlt</span>'].filter(Boolean).join(' ');
    const kv = [...FELDER.map(([f, t]) => [t, r[f]]), ...ZUSATZ.map(([f, t]) => [t, r.zusatz[f]]), ['Sicherheitsdatenblatt', [r.datei, stand(r)].filter(Boolean).join(', ')]].filter(([, v]) => v);
    const feld = (f, t, v, ph) => `<label class="f"><span>${t}</span><input type="text" ${an ? 'data-pf="F"' : ''} data-gefbaf="${f}" data-key="${e(r.key)}" value="${e(v)}" placeholder="${ph}" ${zu ? 'disabled' : ''}></label>`;
    return `<div class="gefba"><input type="checkbox" data-gefbaw="${e(r.key)}" aria-label="${e(r.name)} auswählen" ${an && !zu ? 'checked' : ''} ${zu ? 'disabled' : ''}>
      <details class="gefsdb" data-gefbaauf="${e(r.key)}" ${auf.has(r.key) ? 'open' : ''}><summary><span class="grow">${e(r.name)}<br><span class="mut">${e([r.hersteller, r.signal, r.h].filter(Boolean).join(' · '))}</span>${badges ? `<br>${badges}` : ''}</span>${Pflicht.sum('F')}</summary>
      <div class="gefbf">${feld('bereich', 'Arbeitsbereich', a.bereich ?? (alt.arbeitsplatz || r.bereich || ''), 'z. B. Werkstatt')}${feld('taetigkeit', 'Tätigkeit im Betrieb', a.taetigkeit ?? (alt.taetigkeit || ''), 'z. B. Teile von Hand reinigen')}</div>
      <table class="kv"><tbody>${kv.map(([t, v]) => `<tr><td>${t}</td><td>${e(v)}</td></tr>`).join('')}</tbody></table>
      ${nichtEingestuft(r) ? '<p class="mut">Laut Verzeichnis nicht als gefährlich eingestuft. Ob eine Betriebsanweisung nötig ist, hängt von der Tätigkeit ab und ist fachlich zu prüfen.</p>' : ''}
      ${da.length ? `<p class="mut">Beim Kunden unter 060: ${da.map(f => /^https:\/\//.test(f.link) ? `<a href="${e(f.link)}" target="_blank" rel="noopener">${e(f.name)}</a>` : e(f.name)).join(', ')}</p>` : ''}
      ${x && x.st.info ? `<p>${e(x.st.info)}</p>` : ''}
      <p>${x && x.st.link ? `<a class="btn" href="${e(x.st.link)}" target="_blank" rel="noopener">Word öffnen</a> ` : ''}${zu ? `<a class="btn" href="#ba/${e(x.b.id)}">Eintrag ansehen</a>` : `<button type="button" class="btn" data-act="gefBaEntwurf" data-id="${e(driveId)}" data-key="${e(r.key)}" data-busy="Sicherheitsdatenblatt wird gelesen">Vorher bearbeiten</button>`}</p></details></div>`;
  }

  // ---------- Knöpfe ----------
  async function aktion(t) {
    const id = t.dataset.id;
    switch (t.dataset.act) {
      case 'gefBa': {
        await laden(t.dataset.kunde, id);
        if (location.hash === '#gef/ba~' + id) api.render(); else location.hash = 'gef/ba~' + id;
        return true;
      }
      case 'gefBaAlle': { const c = await holen(id), ba = await baZu(c); await eingabe(id, x => { x.wahl = c.zeilen.filter(r => !ba.has(r.key) && !r.zusatz.baStand && !nichtEingestuft(r)).map(r => r.key); }); api.render(); return true; }
      case 'gefBaKeine': await eingabe(id, x => { x.wahl = []; }); api.render(); return true;
      case 'gefBaEntwurf': {
        await kette;
        if (!navigator.onLine) { api.toast('Braucht Netz.'); return true; }
        await Drive.signIn(true);
        const c = await holen(id), r = c.zeilen.find(r => r.key === t.dataset.key), k = await kundeVon(c.kunde); if (!k) throw new Error('Kunde ist nicht im Gerät.');
        const b = entwurf(c, id, r, (await eingaben(id)).angaben[r.key], (await baZu(c)).get(r.key), k);
        await vorbereiten(b); BA.oeffnen(b); location.hash = 'ba/' + b.id; return true;
      }
      case 'gefBaAnf': await anfordern(id); return true;
    }
    return false;
  }
  async function anfordern(id) {
    await kette;
    if (!navigator.onLine) { api.toast('Braucht Netz.'); return; }
    await Drive.signIn(true);
    await BA.listeLaden(true); await Desktop.auftraegeLaden(true);   // auf einem anderen Gerät inzwischen angefordert?
    const c = await holen(id), ein = await eingaben(id), k = await kundeVon(c.kunde), ba = await baZu(c); if (!k) throw new Error('Kunde ist nicht im Gerät.');
    const l = c.zeilen.filter(r => ein.wahl.includes(r.key) && !laeuft(ba.get(r.key)));
    if (!l.length) { api.toast('Für die gewählten Stoffe ist die Betriebsanweisung schon angefordert.', 5000); api.render(); return; }
    const liste = l.map(r => entwurf(c, id, r, ein.angaben[r.key], ba.get(r.key), k));
    const ohneT = liste.filter(b => !norm(b.kopf.taetigkeit)).length, ohneB = liste.filter(b => !norm(b.kopf.arbeitsplatz)).length, ohneS = liste.filter(b => !b.stoff.sdb).length, erneut = l.filter(r => ba.has(r.key) && ba.get(r.key).b.status === 'Word angefordert').length;
    const hin = [ohneT && `Tätigkeit fehlt bei ${ohneT}.`, ohneB && `Arbeitsbereich fehlt bei ${ohneB}.`, ohneS && `Sicherheitsdatenblatt nicht gefunden bei ${ohneS}.`].filter(Boolean);
    Busy.aus();
    if (!confirm(`${l.length} Betriebsanweisung(en) anfordern?\n\n${l.slice(0, 12).map(r => r.name).join('\n')}${l.length > 12 ? `\nund ${l.length - 12} weitere` : ''}${hin.length ? `\n\n${hin.join('\n')}\nDas wird im Auftrag als „KLÄRUNG ERFORDERLICH“ vermerkt.` : ''}${erneut ? `\n\n${erneut} davon wurde(n) schon einmal erstellt oder angefordert.` : ''}`)) return;
    const ok = [], fehler = [];
    await Busy.lauf('Betriebsanweisungen werden angefordert …', async () => {
      for (const [i, b] of liste.entries()) {
        Busy.text(`Betriebsanweisung ${i + 1} von ${liste.length}: ${b.kopf.gegenstand}`);
        try { await BA.anfordern(b); ok.push(l[i].key); } catch (err) { console.error(err); fehler.push(`${b.kopf.gegenstand}: ${err.message || err}`); }
      }
      await eingabe(id, x => { x.wahl = x.wahl.filter(y => !ok.includes(y)); for (const y of ok) delete x.angaben[y]; });
      try { await Desktop.auftraegeLaden(true); } catch (err) { console.warn('Aufträge', err); }
    });
    const klaeren = liste.filter((b, i) => ok.includes(l[i].key) && b.stoff.klaeren.length).length;
    await api.render();
    await Vorgang.meldung(fehler.length ? 'Nicht alles angefordert' : 'Angefordert', `${ok.length} von ${liste.length} Auftrag/Aufträgen liegen in Drive.${klaeren ? ` Bei ${klaeren} sind Punkte zu klären, sie stehen im jeweiligen Eintrag unter Betriebsanweisungen.` : ''}${fehler.length ? ` Fehlgeschlagen: ${fehler.join('; ')}` : ''}${ok.length ? ' Zum Erstellen im Chat „Aufträge abarbeiten“ schreiben.' : ''}`);
  }
  function init(a) {
    api = a;
    document.addEventListener('toggle', ev => { const d = ev.target; if (d.dataset && d.dataset.gefbaauf) auf[d.open ? 'add' : 'delete'](d.dataset.gefbaauf); }, true);
    document.addEventListener('change', ev => {
      const t = ev.target, id = String(api.aktuell().arg || '').replace(/^ba~/, ''); if (!t.dataset) return;
      const sicher = f => f.catch(err => { console.error(err); api.toast(err.message || String(err), 7000); });
      if (t.dataset.gefbaw) sicher(eingabe(id, x => { x.wahl = x.wahl.filter(y => y !== t.dataset.gefbaw); if (t.checked) x.wahl.push(t.dataset.gefbaw); }).then(() => api.render()));
      else if (t.dataset.gefbaf) sicher(eingabe(id, x => { (x.angaben[t.dataset.key] = x.angaben[t.dataset.key] || {})[t.dataset.gefbaf] = norm(t.value); }));
    });
  }
  return { init, aktion, ansicht, knopf, vorbereiten, hListe };
})();
