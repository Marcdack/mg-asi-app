// Feststellungen vor Ort (Marco 29.12.2026): Mangel direkt bei der Begehung mit Foto, Notiz, Zuständigem und Frist erfassen.
// Ablage im Besuch unter feststellungen: [{ id, bereich, notiz, massnahme, wer, frist (JJJJ-MM-TT), sofort }]. Fotos tragen in „dateien“ das Feld fst = id.
// Beim Abgleich gehen sie in Begehung_*.json (feststellungen) und in die Word-Checkliste. Am PC übernimmt js/fst.js sie wie markierte
// Mängel aus den Checklisten in Bericht, GfB und BA-Vorschläge. Die App bewertet nichts: nur „sofort“ wird zu P1, sonst P3 bzw. NV ohne Notiz.
const Vof = (() => {
  let api, auf = null;   // auf = aufgeklappte Feststellung
  const liste = b => b.feststellungen || [];
  const fotosVon = (fotos, id) => fotos.filter(f => f.fst === id).sort((a, c) => a.nr - c.nr);
  const plusTage = (datum, n) => { const d = new Date(datum + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const FRISTEN = [[14, '2 Wochen'], [28, '4 Wochen'], [56, '8 Wochen']];
  const fristText = x => x.sofort ? 'sofort' : x.frist ? 'bis ' + api.datumDE(x.frist) : '';

  function neu(b, bereich) {
    const x = { id: DB.id('vo'), bereich: bereich || b.aktBereich || 'Allgemein', notiz: '', massnahme: '', wer: '', frist: '', sofort: false };
    (b.feststellungen = b.feststellungen || []).push(x); auf = x.id;
    return x;
  }

  function karte(x, i, b, fotos, zu) {
    const { e } = api, dis = zu ? 'disabled' : '', fs = fotosVon(fotos, x.id), kurz = x.notiz.replace(/\s+/g, ' ').trim();
    const knopf = (v, t, an) => `<button type="button" data-act="vofFrist" data-id="${e(x.id)}" data-v="${v}" aria-pressed="${an}">${t}</button>`;
    return `<details class="card vof" data-vofkarte="${e(x.id)}" ${auf === x.id ? 'open' : ''}>
      <summary><b>${i + 1}. ${e(x.bereich)}</b> <span class="vof-t">${kurz ? e(kurz.length > 70 ? kurz.slice(0, 69) + '…' : kurz) : '<span class="badge warn">Notiz offen</span>'}</span>
        <span class="mut">${fs.length} Foto${fs.length === 1 ? '' : 's'}${fristText(x) ? ' · ' + e(fristText(x)) : ''}${x.wer ? ' · ' + e(x.wer) : ''}</span></summary>
      ${fs.length ? `<div class="prthumbs">${fs.map(f => `<img data-fthumb="${e(f.id)}" data-foto="${e(f.id)}" ${dis ? 'data-fotoweg="0"' : ''} alt="Foto ${f.nr}" title="antippen: öffnen">`).join('')}</div>` : ''}
      ${zu ? '' : `<div class="row vof-foto"><label class="btn ye grow">${fs.length ? 'Weiteres Foto' : 'Foto aufnehmen'}<input type="file" accept="image/*" capture="environment" hidden data-act="foto" data-kamera="1" data-vofref="${e(x.id)}"></label>
        <label class="btn">aus Galerie<input type="file" accept="image/*" multiple hidden data-act="foto" data-vofref="${e(x.id)}"></label></div>`}
      <label class="f"><span>Was ist festgestellt? (Zustand, Stelle)</span><textarea rows="3" data-vof="notiz" data-id="${e(x.id)}" data-pf="F" placeholder="z. B. Paletten im Fluchtweg Halle 2, Durchgang nur noch etwa 60 cm" ${dis}>${e(x.notiz)}</textarea></label>${Dik.knopf(`[data-vof="notiz"][data-id="${x.id}"]`, zu)}
      <label class="f"><span>Was ist zu tun? (Maßnahme, steht im Kurzbericht)</span><textarea rows="2" data-vof="massnahme" data-id="${e(x.id)}" data-pf="G" placeholder="z. B. Fluchtweg sofort freiräumen und dauerhaft frei halten" ${dis}>${e(x.massnahme || '')}</textarea></label>${Dik.knopf(`[data-vof="massnahme"][data-id="${x.id}"]`, zu)}
      <label class="f"><span>Bereich</span><select data-vof="bereich" data-id="${e(x.id)}" ${dis}>${[...new Set([...(b.bereiche || []), x.bereich])].map(y => `<option ${y === x.bereich ? 'selected' : ''}>${e(y)}</option>`).join('')}<option value="__neu">+ neuer Bereich</option></select></label>
      <label class="f"><span>Zuständig im Betrieb</span><input type="text" list="vofPersonen" data-vof="wer" data-id="${e(x.id)}" value="${e(x.wer)}" autocomplete="off" placeholder="Name oder Funktion" ${dis}></label>
      ${zu ? (fristText(x) ? `<p class="mut">Frist: ${e(fristText(x))}</p>` : '') : `<div class="f"><span class="mut">Frist</span><div class="seg" role="group" aria-label="Frist">${knopf('sofort', 'sofort', !!x.sofort)}${FRISTEN.map(([n, t]) => knopf(n, t, !x.sofort && x.frist === plusTage(b.datum, n))).join('')}</div></div>
      <label class="f"><span>oder fester Tag</span><input type="date" data-vof="frist" data-id="${e(x.id)}" value="${e(x.frist)}"></label>
      <p><button type="button" class="btn del" data-act="vofWeg" data-id="${e(x.id)}">Feststellung entfernen</button></p>`}
    </details>`;
  }

  function block(b, k, fotos, zu) {
    const l = liste(b), { e } = api;
    if (zu && !l.length) return '';
    const personen = [...new Set([...((k && k.ansprechListe) || []).map(p => p.name), ...l.map(x => x.wer)].filter(Boolean))];
    return `<h3>Feststellungen (${l.length})</h3>
      ${zu ? '' : `<div class="card"><div class="row"><label class="btn ye grow">+ Feststellung mit Foto<input type="file" accept="image/*" capture="environment" hidden data-act="foto" data-kamera="1" data-vofref="neu"></label>
        <button type="button" class="btn" data-act="vofNeu">ohne Foto</button></div>
        <p class="mut">Für jeden Mangel eine Feststellung: Foto, kurze Notiz, wer kümmert sich, bis wann. Mit „Sprechen“ schreibt die App mit. Die Fotos werden immer übertragen.</p></div>`}
      <datalist id="vofPersonen">${personen.map(p => `<option value="${e(p)}">`).join('')}</datalist>
      ${l.map((x, i) => karte(x, i, b, fotos, zu)).join('')}`;
  }

  // ---------- Eingaben ----------
  // Text wird beim Tippen gesichert (nach 400 ms) und spätestens beim Verlassen des Feldes
  const wartet = new Map();
  function sichern(schl) {
    const w = wartet.get(schl); if (!w) return Promise.resolve();
    clearTimeout(w.t); wartet.delete(schl);
    return api.aendern(b => { const x = liste(b).find(y => y.id === w.id); if (x) x[w.feld] = w.wert; }, w.besuch).catch(err => api.toast('Eingabe nicht gespeichert: ' + (err.message || err), 6000));
  }
  const allesSichern = () => Promise.all([...wartet.keys()].map(sichern));
  function eingabe(ev) {
    const t = ev.target; if (!t.dataset || !['notiz', 'massnahme', 'wer'].includes(t.dataset.vof)) return;
    const schl = t.dataset.id + '|' + t.dataset.vof, alt = wartet.get(schl); if (alt) clearTimeout(alt.t);
    wartet.set(schl, { besuch: api.aktuell().arg, id: t.dataset.id, feld: t.dataset.vof, wert: t.value, t: setTimeout(() => sichern(schl), 400) });
  }
  async function geaendert(t) {   // change: Auswahl und Datum
    const feld = t.dataset.vof, id = t.dataset.id;
    if (['notiz', 'massnahme', 'wer'].includes(feld)) { await allesSichern(); return; }
    let wert = t.value;
    if (feld === 'bereich' && wert === '__neu') { wert = (prompt('Name des Bereichs, z. B. Werkstatt, Lager, Büro') || '').trim(); if (!wert) return api.render(); }
    await allesSichern();
    await api.aendern(b => {
      const x = liste(b).find(y => y.id === id); if (!x) return;
      x[feld] = wert;
      if (feld === 'frist') x.sofort = false;
      if (feld === 'bereich') { if (!b.bereiche.includes(wert)) b.bereiche.push(wert); b.aktBereich = wert; }
    });
    if (feld === 'bereich') await fotosAendern(api.aktuell().arg, f => f.fst === id && !f.driveId, f => { f.bereich = wert; });
    return api.render();
  }
  async function fotosAendern(besuchId, welche, fn) {
    for (const f of await DB.byIndex('dateien', 'besuch', besuchId)) if (f.art === 'foto' && welche(f)) { fn(f); await DB.put('dateien', f); }
  }

  async function aktion(t) {
    const a = t.dataset.act; if (!a || !a.startsWith('vof')) return false;
    await allesSichern();
    const id = t.dataset.id, besuch = api.aktuell().arg;
    if (a === 'vofNeu') await api.aendern(b => neu(b));
    if (a === 'vofFrist') await api.aendern(b => {
      const x = liste(b).find(y => y.id === id); if (!x) return;
      if (t.dataset.v === 'sofort') { x.sofort = !x.sofort; x.frist = ''; }
      else { const d = plusTage(b.datum, +t.dataset.v); x.frist = !x.sofort && x.frist === d ? '' : d; x.sofort = false; }
    });
    if (a === 'vofWeg') {
      if (!confirm('Diese Feststellung entfernen?\n\nIhre Fotos bleiben unter „Weitere Fotos“ erhalten.')) return true;
      await fotosAendern(besuch, f => f.fst === id, f => { delete f.fst; });
      await api.aendern(b => { b.feststellungen = liste(b).filter(x => x.id !== id); });
    }
    await api.render(); return true;
  }

  // Neues Foto: ref 'neu' legt die Feststellung an. Liefert die Zuordnung für den Fotodatensatz (synchron innerhalb der Besuchsänderung).
  function fotoZiel(b, ref) { return ref === 'neu' ? neu(b) : liste(b).find(x => x.id === ref) || null; }

  // Werkzeuge in der Fotoansicht: Zuordnung zu einer Feststellung und Ausschnitt als Detailbild (nur Begehung)
  async function werkzeuge(f) {
    if (f.art !== 'foto') return [];
    await allesSichern();
    const b = await DB.get('besuche', f.besuchId); if (!b || b.status !== 'erfassung') return [];
    const l = liste(b);
    return [
      { id: 'ausschnitt', text: 'Ausschnitt', tun: async () => {
        const blob = await Foto.bearbeiten(f, 'ausschnitt'); if (!blob) return false;
        const thumb = await api.verkleinern(blob, 320, 0.7), id = DB.id('f');
        const n = await api.aendern(x => { x.fotoNr = (x.fotoNr || 0) + 1; }, b.id);
        const { original, marken, driveId, driveParent, dateiname, ...basis } = f;
        await DB.put('dateien', { ...basis, id, nr: n.fotoNr, blob, thumb, mime: 'image/jpeg', driveId: null, ausschnittVon: f.id, auswahl: true });
        await Ckl.fotoMitnehmen(b.id, f.id, id);
        api.toast('Ausschnitt als eigenes Detailfoto gespeichert.'); return true;
      } },
      { id: 'zuordnen', wahl: [['', f.fst ? 'keiner Feststellung' : 'Zu Feststellung …'], ['neu', '+ neue Feststellung'], ...l.map((x, i) => [x.id, `${i + 1}. ${x.bereich}${x.notiz ? ': ' + x.notiz.slice(0, 30) : ''}`])], wert: f.fst || '', tun: async v => {
        let ziel = null;
        if (v) await api.aendern(x => { ziel = v === 'neu' ? neu(x, f.bereich) : liste(x).find(y => y.id === v); }, b.id);
        const g = await DB.get('dateien', f.id); if (!g) return true;
        if (ziel) { g.fst = ziel.id; g.bereich = ziel.bereich; g.auswahl = true; auf = ziel.id; } else delete g.fst;
        await DB.put('dateien', g); api.toast(ziel ? 'Foto der Feststellung zugeordnet.' : 'Foto ist keiner Feststellung mehr zugeordnet.'); return true;
      } }
    ];
  }

  // Vor dem Abschließen: fehlende Angaben für Pflicht.fragen
  async function luecken(besuchId) {
    await allesSichern();
    const b = await DB.get('besuche', besuchId), fotos = (await DB.byIndex('dateien', 'besuch', besuchId)).filter(f => f.art === 'foto');
    const ohne = liste(b).map((x, i) => [x, i + 1]).filter(([x]) => !x.notiz.trim());
    const leer = ohne.filter(([x]) => !fotosVon(fotos, x.id).length), nurFoto = ohne.filter(x => !leer.includes(x));
    const mass = liste(b).map((x, i) => [x, i + 1]).filter(x => !leer.includes(x) && !leer.some(y => y[1] === x[1]) && !(x[0].massnahme || '').trim());
    const l = (s, xs, text, feld) => xs.length && { s, t: text(xs.map(x => x[1]).join(', ')), z: `[data-vof="${feld}"][data-id="${xs[0][0].id}"]` };
    return [l('G', mass, n => `Maßnahme zu Feststellung ${n}. Sie lässt sich am PC nachtragen.`, 'massnahme'),
      l('F', nurFoto, n => `Notiz zu Feststellung ${n}. Sie wird als „nicht verifiziert“ übernommen.`, 'notiz'),
      l('F', leer, n => `Notiz oder Foto zu Feststellung ${n}. Sie wird sonst nicht übertragen.`, 'notiz')].filter(Boolean);
  }

  // Für die Begehungsdatei; fotos = übertragene Fotos mit Dateinamen
  function daten(b, fotos) {
    return liste(b).map((x, i) => ({ id: x.id, nr: i + 1, bereich: x.bereich, notiz: x.notiz.trim(), massnahme: (x.massnahme || '').trim(), wer: x.wer.trim(), frist: x.frist, sofort: !!x.sofort,
      fotos: fotosVon(fotos, x.id).map(f => f.dateiname).filter(Boolean) })).filter(x => x.notiz || x.fotos.length);
  }

  function init(a) {
    api = a;
    Foto.werkzeuge.push(werkzeuge);
    document.addEventListener('input', eingabe);
    document.addEventListener('visibilitychange', () => { if (document.hidden) allesSichern(); });
    window.addEventListener('hashchange', allesSichern);
    document.addEventListener('toggle', ev => {
      const d = ev.target; if (!d.dataset || !d.dataset.vofkarte || !d.isConnected) return;
      if (d.open) { auf = d.dataset.vofkarte; document.querySelectorAll('[data-vofkarte][open]').forEach(x => { if (x !== d) x.open = false; }); }
      else if (auf === d.dataset.vofkarte) auf = null;
    }, true);
  }
  return { init, block, aktion, geaendert, fotoZiel, luecken, daten, sichern: allesSichern };
})();
