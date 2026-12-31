// PDF auf Wunsch (Marco 31.12.2026): Jedes Dokument entsteht als Word, ein PDF nur über den Knopf „Als PDF“.
// Das PDF kommt immer aus der Word-Datei, wie sie gerade in Drive liegt (auch nach Änderungen von Hand), und liegt mit gleichem Namen daneben.
// Am Word ist vermerkt, welches PDF dazugehört (appProperties mgasiPdf). Ersetzt die App das Word später, erneuert Drive.upload dieses PDF mit.
const Pdf = (() => {
  let api;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', MIME = 'application/pdf', e = s => api.e(s);
  // alt: bekanntes PDF aus der Zeit, als jedes Dokument eines bekam. seiten: vorgesehene Seitenzahl, Abweichung wird gemeldet
  const knopf = (docxId, alt, seiten) => docxId ? `<button type="button" class="btn" data-act="pdfAusWord" data-busy="PDF wird erstellt" data-id="${e(docxId)}"${alt ? ` data-alt="${e(alt)}"` : ''}${seiten ? ` data-seiten="${e(seiten)}"` : ''}>Als PDF</button>` : '';
  // Ergebnis eines Auftrags: Link auf eine Datei in Drive, andere Dateiarten und Ordner ausgenommen, soweit am Titel erkennbar
  const knopfLink = (link, titel = '') => { const m = /\/file\/d\/([\w-]+)|docs\.google\.com\/document\/d\/([\w-]+)/.exec(link || ''); return m && !/\.(pdf|xlsx|xls|json|png|jpe?g|csv)\b/i.test(titel) ? knopf(m[1] || m[2]) : ''; };
  const appOrdner = () => Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);

  // Wird von Drive.upload nach dem Ersetzen eines Word aufgerufen. Ein Fehler hier darf die Übertragung des Word nicht aufhalten.
  async function erneuern(docxId, pdfId) {
    try {
      if (!(await Drive.aktiv(pdfId))) return;   // PDF wurde gelöscht
      const w = await Drive.meta(docxId, 'id,name');
      await Drive.upload(w.name.replace(/\.docx$/i, '') + '.pdf', MIME, await Drive.pdfAusWord(docxId, await appOrdner()), null, pdfId);
    } catch (err) {
      console.warn('PDF', err);
      await Schutz.hinweis('PDF nicht erneuert', [`Zu einer geänderten Word-Datei konnte das PDF nicht erneuert werden, es zeigt noch den vorigen Stand (${err.message || err}). Bitte am Dokument noch einmal „Als PDF“ tippen`]);
    }
  }
  async function erstellen(docxId, alt, seiten) {
    if (!navigator.onLine) { api.toast('Für das PDF braucht die App Netz, die Umwandlung läuft über Google.', 5000); return; }
    await Drive.signIn(true);
    const w = await Drive.meta(docxId, 'id,name,mimeType,parents,trashed,appProperties');
    if (w.trashed) throw new Error('Die Word-Datei liegt in Drive im Papierkorb.');
    const gdoc = w.mimeType === 'application/vnd.google-apps.document';
    if (!gdoc && w.mimeType !== DOCX && !/\.docx$/i.test(w.name)) throw new Error(`„${w.name}“ ist keine Word-Datei.`);
    const dir = (w.parents || [])[0], stamm = w.name.replace(/\.docx$/i, ''); let name = stamm + '.pdf';
    let ziel = (w.appProperties && w.appProperties.mgasiPdf) || alt || null;
    if (ziel && !(await Drive.aktiv(ziel))) ziel = null;
    if (!ziel) {   // gleichnamiges PDF, von dem die App nicht weiß, woher es kommt (z. B. unterschrieben eingescannt)
      const da = await Drive.findFile(name, dir);
      if (da) {
        Busy.aus();
        const a = await Vorgang.dialog('PDF gibt es schon', `Neben der Word-Datei liegt schon „${name}“. Ersetzen oder das neue PDF daneben ablegen?`, [['daneben', 'Daneben ablegen', 'pri'], ['ersetzen', 'Ersetzen'], ['nein', 'Abbrechen']]);
        if (a === 'nein') return;
        if (a === 'ersetzen') ziel = da.id;
        else for (let i = 2; await Drive.findFile(name, dir); i++) name = `${stamm}_${i}.pdf`;
      }
    }
    const aus = Busy.an('PDF wird erstellt …'); let blob;
    try {
      blob = gdoc ? await Drive.exportPdf(docxId) : await Drive.pdfAusWord(docxId, await appOrdner());
      const id = await Drive.upload(name, MIME, blob, dir, ziel || undefined);
      if (!w.appProperties || w.appProperties.mgasiPdf !== id) { try { await Drive.vermerken(docxId, { mgasiPdf: id }); } catch (err) { console.warn('PDF-Vermerk', err); } }   // fremde Word-Datei ohne Schreibrecht
      ziel = id;
    } finally { aus(); }
    Busy.aus();
    const n = seiten ? await Kd.werkzeug.pdfSeiten(blob) : 0, file = new File([blob], name, { type: MIME });
    const a = await Vorgang.dialog('PDF erstellt', `„${name}“ liegt in Drive neben der Word-Datei.${n > seiten ? ` Achtung: Es hat ${n} Seiten, vorgesehen ist ${seiten}. Bitte lange Einträge kürzen.` : ''}`,
      [['ansehen', 'Ansehen', 'pri'], ...(navigator.canShare ? [['teilen', 'Teilen']] : []), ['laden', 'Herunterladen'], ['ok', 'Schließen']]);
    if (a === 'ansehen') { const f = window.open(`https://drive.google.com/file/d/${ziel}/view`, '_blank'); if (f) f.opener = null; else api.toast(`Der Browser hat das Fenster gesperrt. „${name}“ liegt in Drive neben der Word-Datei.`, 6000); }
    else if (a === 'teilen') await Dateien.teilen(file);
    else if (a === 'laden') { api.speichern(blob, name); api.toast(`„${name}“ wird heruntergeladen.`); }
    if (api.aktuell().name === 'dateien') await api.render();   // neues PDF in der Dateiliste zeigen
  }
  async function aktion(t) {
    if (t.dataset.act !== 'pdfAusWord') return false;
    await erstellen(t.dataset.id, t.dataset.alt || null, +t.dataset.seiten || 0); return true;
  }
  return { init: a => { api = a; }, DOCX, knopf, knopfLink, erneuern, aktion };
})();
