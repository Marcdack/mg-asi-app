// Dateien eines Kunden aus Drive anzeigen (Kundenordner unter ASD_Kunden bzw. Individual_Kunden).
// Navigieren in Unterordnern, öffnen, ins Gerät herunterladen, über das Teilen-Menü weitergeben, Ordner anlegen.
// Die App löscht, verschiebt und benennt in Drive nichts um.
const Dateien = (() => {
  let api = null;
  const FOLDER = 'application/vnd.google-apps.folder';
  const namen = new Map();          // folderId -> {name, parent}
  let bereit = null;                 // vorbereitete Datei zum Teilen {id, file}
  const groesse = b => !b ? '' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' kB';

  async function holen(id, name, mime) {
    if (mime && mime.startsWith('application/vnd.google-apps.')) return new File([await Drive.exportPdf(id)], name.replace(/\.[^.]*$/, '') + '.pdf', { type: 'application/pdf' });
    const b = await Drive.blob(id);
    return new File([b], name, { type: mime || b.type });
  }

  // Hinweis, wenn der Browser das Teilen erst nach einem weiteren Antippen erlaubt (auch für Kundendokumente)
  const bereitHtml = () => bereit ? `<div class="hint">„${api.e(bereit.file.name)}“ ist geladen. <button class="btn pri" data-act="dateiTeilenJetzt">Jetzt teilen</button></div>` : '';

  const views = {
    async dateien(arg) {
      const e = api.e;
      const [kundeId, ordnerArg] = String(arg || '').split('~');
      const k = await DB.get('kunden', kundeId);
      if (!k) return '<p>Kunde nicht gefunden.</p>';
      if (!k.driveFolderId) return `<h2>${e(k.name)}</h2><div class="hint">Noch kein Kundenordner in Drive. Er wird beim nächsten Abgleich angelegt.</div>`;
      if (!navigator.onLine) return `<h2>${e(k.name)}</h2><div class="hint">Kein Netz. Die Dateien liegen in Drive und lassen sich nur mit Netz anzeigen.</div>`;
      await Drive.signIn(true);
      const ordner = ordnerArg || k.driveFolderId;
      if (!namen.has(k.driveFolderId)) namen.set(k.driveFolderId, { name: k.driveFolderName || k.name, parent: null });
      if (!namen.has(ordner)) { const m = await Drive.meta(ordner, 'id,name,parents'); namen.set(ordner, { name: m.name, parent: (m.parents || [])[0] }); }
      // Pfad bis zum Kundenordner
      const pfad = []; let c = ordner;
      while (c && namen.has(c)) { pfad.unshift({ id: c, name: namen.get(c).name }); if (c === k.driveFolderId) break; c = namen.get(c).parent; }
      const inhalt = await Drive.list(`'${ordner}' in parents and trashed=false`, 'files(id,name,mimeType,modifiedTime,size,webViewLink)', 'folder,name');
      for (const f of inhalt) if (f.mimeType === FOLDER) namen.set(f.id, { name: f.name, parent: ordner });
      const link = id => `#dateien/${e(kundeId)}${id === k.driveFolderId ? '' : '~' + e(id)}`;
      return `
        <h2>${e(k.name)}</h2>
        <p class="mut">Ablage: ${pfad.map(p => p.id === ordner ? `<b>${e(p.name)}</b>` : `<a href="${link(p.id)}">${e(p.name)}</a>`).join(' / ')}</p>
        <p><button class="btn" data-act="ordnerNeu" data-busy="Ordner wird in Drive angelegt" data-id="${e(ordner)}">+ Ordner anlegen</button>
          <a class="btn" href="https://drive.google.com/drive/folders/${e(ordner)}" target="_blank" rel="noopener" style="margin-left:8px">In Google Drive öffnen ↗</a></p>
        ${bereitHtml()}
        <div class="list card">
          ${ordner !== k.driveFolderId ? `<a href="${link(namen.get(ordner).parent)}"><span class="grow">↑ übergeordneter Ordner</span></a>` : ''}
          ${inhalt.map(f => f.mimeType === FOLDER
            ? `<a href="${link(f.id)}"><span class="grow">📁 ${e(f.name)}</span></a>`
            : `<div class="lrow"><span class="grow">${e(f.name)}<br><span class="mut">${new Date(f.modifiedTime).toLocaleDateString('de-DE')} ${groesse(+f.size)}</span></span>
                <a class="btn" href="${e(f.webViewLink || '#')}" target="_blank" rel="noopener">Öffnen</a>
                <button type="button" class="btn" data-act="dateiLaden" data-busy="Datei wird aus Drive geladen" data-id="${e(f.id)}" data-name="${e(f.name)}" data-mime="${e(f.mimeType)}">Herunterladen</button>
                ${f.mimeType === Pdf.DOCX || /\.docx$/i.test(f.name) ? Pdf.knopf(f.id) : ''}
                ${navigator.canShare ? `<button type="button" class="btn" data-act="dateiTeilen" data-busy="Datei wird zum Teilen geladen" data-id="${e(f.id)}" data-name="${e(f.name)}" data-mime="${e(f.mimeType)}">Teilen</button>` : ''}</div>`).join('')
            || '<span class="mut">Ordner ist leer.</span>'}
        </div>
        <p class="mut">Unterordner wie 040_Begehungen oder 050_Gefährdungsbeurteilungen entstehen erst, wenn dort eine Datei gespeichert wird. Die App löscht und verschiebt in Drive nichts.</p>`;
    }
  };

  // mehr: { title, text } für das Teilen-Menü (Betreff und Text einer E-Mail)
  async function teilen(file, mehr = {}) {
    if (!navigator.canShare || !navigator.canShare({ files: [file] })) { api.toast('Teilen wird für diese Datei nicht unterstützt. Bitte herunterladen.', 5000); return; }
    try { await navigator.share({ files: [file], title: file.name, ...mehr }); bereit = null; }
    catch (err) {
      if (err.name === 'NotAllowedError') { bereit = { file, mehr }; api.toast('Datei geladen. Bitte „Jetzt teilen“ tippen.', 5000); }
      else if (err.name !== 'AbortError') api.toast('Teilen fehlgeschlagen: ' + err.message, 5000);
    }
    api.render();
  }

  async function aktion(act, t) {
    switch (act) {
      case 'ordnerNeu': {
        const roh = prompt('Name des neuen Ordners:');
        const name = String(roh || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
        if (!name) return true;
        const da = await Drive.list(`name='${Drive.esc(name)}' and '${t.dataset.id}' in parents and mimeType='${FOLDER}' and trashed=false`);
        if (da.length) { api.toast('Ein Ordner mit diesem Namen existiert hier schon.', 4000); return true; }
        await Drive.createFolder(name, t.dataset.id);
        api.toast(`Ordner „${name}“ angelegt.`); api.render(); return true;
      }
      case 'dateiLaden': {
        api.toast('Lade Datei …');
        const f = await holen(t.dataset.id, t.dataset.name, t.dataset.mime);
        const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        api.toast(`„${f.name}“ gespeichert (Download-Ordner).`); return true;
      }
      case 'dateiTeilen': {
        if (!confirm(`„${t.dataset.name}“ über das Teilen-Menü des Geräts weitergeben?\n\nDanach wählst du im Teilen-Menü, an wen bzw. mit welcher App.`)) return true;
        api.toast('Lade Datei …');
        await teilen(await holen(t.dataset.id, t.dataset.name, t.dataset.mime)); return true;
      }
      case 'dateiTeilenJetzt': if (bereit) await teilen(bereit.file, bereit.mehr); return true;
    }
    return false;
  }
  // Kundenordner als lesbarer Pfad; Standorte liegen unter <Hauptkunde>/Standorte
  async function kundenPfad(k, sigeko) {
    const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
    if (k.typ !== 'ind' && sigeko) return `myASI/${CONFIG.svgFolder}/${san(k.nr)}_${san(k.name)}`;
    if (k.typ !== 'ind') return `myASI/${CONFIG.asdFolder}/${k.driveFolderName || `${k.nr}_${san(k.name)}`}`;
    const h = k.hauptId && await DB.get('kunden', k.hauptId);
    return `myASI/${k.svg ? CONFIG.svgFolder : CONFIG.indFolder}/${h ? `${h.driveFolderName || san(h.name)}/Standorte/` : ''}${k.driveFolderName || san(k.name)}`;
  }

  return { views, aktion, teilen, bereitHtml, kundenPfad, init: a => { api = a; } };
})();
