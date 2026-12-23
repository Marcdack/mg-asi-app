// Kundenlogos (Marco 23.12.2026): Datei „Logo.png“ oder „Logo.jpg“ direkt im Drive-Kundenordner, ASD und Individual getrennt.
// Hochladen beim Kunden in der App oder die Datei selbst in den Kundenordner legen. Standorte nehmen das Logo des Hauptstandorts,
// außer sie haben ein eigenes. Eingesetzt wird es nur, wenn im Dokument „Mit Kundenlogo“ angekreuzt ist (Grundstellung: ohne).
// Im Gerät: Speicher „dateien“, id logo-<Kunde>, art logo, offen = wartet auf das Hochladen. Die App löscht kein Logo in Drive.
const Logo = (() => {
  let api;
  const NAME = /^logo\.(png|jpe?g)$/i, MAX = 1600, KLEIN = 500;
  const lid = id => 'logo-' + id;
  const alle = () => DB.byIndex('dateien', 'besuch', 'logo');
  const eigenes = k => DB.get('dateien', lid(k.id));
  async function fuer(k) {
    if (!k || !k.id) return null;
    return (await eigenes(k)) || (k.hauptId && await DB.get('dateien', lid(k.hauptId))) || null;
  }
  async function zeichnen(blob, max, grund, typ) {   // -> {blob, w, h, c}
    const b = await createImageBitmap(blob), f = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.width * f)); c.height = Math.max(1, Math.round(b.height * f));
    const x = c.getContext('2d'); if (grund) { x.fillStyle = grund; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(b, 0, 0, c.width, c.height); b.close();
    return { blob: await new Promise(r => c.toBlob(r, typ, 0.92)), w: c.width, h: c.height, c };
  }
  // Fertig zum Einsetzen: PNG auf weißem Grund, damit es auch auf grauen und dunklen Titelzeilen lesbar ist
  async function bild(k) {
    const l = await fuer(k);
    if (!l) throw new Error(`Für „${(k && k.name) || 'diesen Kunden'}“ ist kein Kundenlogo hinterlegt`);
    const { c, ...r } = await zeichnen(l.blob, 1200, '#fff', 'image/png');
    return { ...r, png: new Uint8Array(await r.blob.arrayBuffer()) };
  }
  // Größe im Rahmen b x h, Seitenverhältnis bleibt
  const passend = (l, b, h) => { const f = Math.min(b / l.w, h / l.h); return [l.w * f, l.h * f]; };

  // ---------- Drive ----------
  // Eine Anfrage für alle Kunden; geladen werden nur neue oder geänderte Dateien. Bei mehreren im selben Ordner gilt die neueste.
  async function laden() {
    const kunden = (await DB.all('kunden')).filter(k => k.driveFolderId), da = new Map((await alle()).map(l => [l.id, l])), neueste = new Map();
    const fs = await Drive.list("name contains 'Logo' and (mimeType='image/png' or mimeType='image/jpeg') and trashed=false", 'files(id,name,parents,modifiedTime)', 'modifiedTime desc');
    for (const f of fs) if (NAME.test(f.name)) for (const p of f.parents || []) if (!neueste.has(p)) neueste.set(p, f);
    for (const k of kunden) {
      const f = neueste.get(k.driveFolderId), l = da.get(lid(k.id));
      if (l && l.offen) continue;
      if (f) { if (!l || l.driveId !== f.id || l.mod !== f.modifiedTime) await DB.put('dateien', { id: lid(k.id), besuchId: 'logo', art: 'logo', kundeId: k.id, blob: await Drive.blob(f.id), driveId: f.id, name: f.name, mod: f.modifiedTime }); }
      else if (l && !(await nochDa(l, k))) await DB.del('dateien', l.id);
    }
  }
  // Fehlt ein bekanntes Logo in der Liste, einmal gezielt nachsehen (frisch hochgeladene Dateien findet die Suche teils verzögert)
  async function nochDa(l, k) {
    try { const m = await Drive.meta(l.driveId, 'name,parents,trashed'); return !m.trashed && NAME.test(m.name) && (m.parents || []).includes(k.driveFolderId); }
    catch (err) { if (/404/.test(err.message)) return false; throw err; }
  }
  async function abgleich(kundenOrdner, nurId) {
    let n = 0;
    for (const l of (await alle()).filter(l => l.offen && (!nurId || l.kundeId === nurId))) {
      const k = await DB.get('kunden', l.kundeId); if (!k) continue;
      Busy.text(`Abgleich: Kundenlogo ${k.name} …`);
      const dir = await kundenOrdner(k), name = l.blob.type === 'image/png' ? 'Logo.png' : 'Logo.jpg';
      const ziel = l.driveId && await nochDa(l, { driveFolderId: dir }) ? l.driveId : undefined;   // sonst neue Datei, Vorhandenes bleibt
      const driveId = await Drive.upload(name, l.blob.type, l.blob, dir, ziel);
      const mod = (await Drive.meta(driveId, 'modifiedTime')).modifiedTime, jetzt = await DB.get('dateien', l.id);
      if (jetzt && jetzt.offen === l.offen) await DB.put('dateien', { ...l, name, driveId, mod, offen: null });   // inzwischen neu gewählt: bleibt offen
      n++;
    }
    if (!nurId) await laden();
    return n;
  }

  // ---------- Ansicht ----------
  const vorschau = (l, h) => `<img data-fthumb="${api.e(l.id)}" alt="Kundenlogo" class="logo" style="max-height:${h}px">`;
  async function kundenBlock(k) {
    const e = api.e, l = await eigenes(k), h = !l && await fuer(k), pfad = await Dateien.kundenPfad(k);
    return `<details class="card" id="kLogo"><summary class="btn"><b>Kundenlogo (${l ? 'hinterlegt' : h ? 'vom Hauptstandort' : 'keins'})</b></summary>
      ${l || h ? `<p>${vorschau(l || h, 110)}</p>` : ''}
      ${l && l.offen ? '<p><span class="badge">wartet auf Abgleich</span></p>' : ''}
      ${l && l.klein ? `<p><span class="badge warn">klein</span> ${l.klein} Pixel breit, kann im Druck unscharf wirken.</p>` : ''}
      <p><label class="btn">${l ? 'Logo ersetzen' : h ? 'Eigenes Logo für diesen Standort' : 'Logo hochladen'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-logodatei="${e(k.id)}"></label>
        ${l && l.offen ? `<button type="button" class="btn" data-act="logoHoch" data-id="${e(k.id)}">Jetzt hochladen</button> <button type="button" class="btn del" data-act="logoWeg" data-id="${e(k.id)}">Verwerfen</button>` : ''}
        ${l && !l.offen ? '' : `<button type="button" class="btn" data-act="logoSuchen" data-busy="Kundenlogos werden in Drive gesucht">In Drive suchen</button>`}</p>
      <p class="mut">Am besten PNG mit transparentem Hintergrund, ab 600 Pixel Breite. Du kannst die Datei auch selbst als „Logo.png“ oder „Logo.jpg“ ablegen: ${e(pfad)}. In Dokumente kommt es nur, wenn dort „Mit Kundenlogo“ angekreuzt ist.${l && !l.offen ? ' Entfernen: Datei in Drive löschen, dann „Alles abgleichen“.' : ''}</p></details>`;
  }
  // Auswahl im Dokument; attr kennzeichnet das Feld für das jeweilige Modul
  async function wahl(k, an, attr, dis) {
    const l = await fuer(k);
    if (!l && !an) return `<p class="mut">Kein Kundenlogo hinterlegt.${k && k.id ? ` <a href="#kunde/${api.e(k.id)}">Beim Kunden hochladen</a>` : ''}</p>`;
    return `<label class="logowahl"><input type="checkbox" ${attr} ${an ? 'checked' : ''} ${dis || ''}> <span>Mit Kundenlogo</span> ${l ? vorschau(l, 36) : '<span class="badge warn">Logo fehlt</span>'}</label>`;
  }
  // Vor dem Speichern: angekreuzt, aber kein Logo da
  async function fehlt(an, k) {
    if (!an || await fuer(k)) return false;
    Busy.aus(); await Vorgang.meldung('Kundenlogo fehlt', `Für ${(k && k.name) || 'diesen Kunden'} ist kein Logo hinterlegt. Bitte beim Kunden hochladen oder „Mit Kundenlogo“ abwählen.`);
    return true;
  }

  // ---------- Eingaben und Knöpfe ----------
  async function aufnehmen(id, file) {
    const k = await DB.get('kunden', id), alt = await eigenes(k);
    let r;
    try { r = await zeichnen(file, MAX, null, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'); } catch (_) { throw new Error('Bild nicht lesbar. Bitte PNG oder JPG verwenden.'); }
    const p = (await zeichnen(r.blob, 200, '#fff', 'image/png')).c, d = p.getContext('2d').getImageData(0, 0, p.width, p.height).data;
    Busy.aus();
    if (!d.some((v, i) => i % 4 < 3 && v < 225) && !confirm('Dieses Logo ist auf weißem Papier kaum zu sehen (helle Fassung für dunklen Grund). Trotzdem verwenden?')) return;
    if (alt && alt.driveId && !confirm(`Vorhandenes Logo von „${k.name}“ ersetzen?\n\nDie Datei im Kundenordner in Drive wird überschrieben. Bereits erstellte Dokumente bleiben unverändert.`)) return;
    await Vorgang.abschliessen({ was: 'Kundenlogo', okSchonGefragt: true, render: api.render, toast: api.toast,
      setzen: () => DB.put('dateien', { id: lid(id), besuchId: 'logo', art: 'logo', kundeId: id, blob: r.blob, driveId: (alt && alt.driveId) || null, klein: r.w < KLEIN && r.h < KLEIN ? r.w : 0, offen: new Date().toISOString() }),
      sync: () => api.sync({ art: 'logo', id }), angekommen: async () => !((await DB.get('dateien', lid(id))) || { offen: 1 }).offen });
  }
  async function aktion(t) {
    const id = t.dataset.id;
    switch (t.dataset.act) {
      case 'logoHoch': await api.sync({ art: 'logo', id }, true); return true;
      case 'logoWeg': {
        if (!confirm('Das noch nicht hochgeladene Logo verwerfen?')) return true;
        await DB.del('dateien', lid(id));
        if (navigator.onLine && await Drive.bereit()) await laden();   // bisheriges Logo aus Drive zurückholen
        await api.render(); return true;
      }
      case 'logoSuchen': {
        if (!navigator.onLine) { api.toast('Braucht Netz.'); return true; }
        await Drive.signIn(true); await laden(); await api.render();
        const k = await DB.get('kunden', api.aktuell().arg);
        api.toast(k && await fuer(k) ? 'Logo gefunden.' : 'Keine Datei „Logo.png“ oder „Logo.jpg“ im Kundenordner gefunden.', 5000); return true;
      }
    }
    return false;
  }
  function init(a) {
    api = a;
    document.addEventListener('change', ev => {
      const t = ev.target; if (!t.matches || !t.matches('[data-logodatei]') || !t.files.length) return;
      const f = t.files[0]; t.value = '';
      aufnehmen(t.dataset.logodatei, f).catch(err => { console.error(err); api.toast(err.message || String(err), 6000); });
    });
  }
  return { init, aktion, kundenBlock, wahl, fehlt, fuer, bild, passend, laden, abgleich, alle, lokalWeg: id => DB.del('dateien', lid(id)) };
})();
