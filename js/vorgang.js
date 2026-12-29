// Gemeinsamer Abschluss für alle Module (Marco 22.12.2026): am Ende „Speichern und abschließen“,
// Rückfrage, ob alles in Ordnung ist, danach eine zweite Bestätigung direkt vor dem Abgleich nach Drive.
// Ab v0.6.26: Die Upload-Frage ist ein eigener Dialog (der Klick erlaubt die Google-Anmeldung, falls sie
// abgelaufen ist), der Upload startet auch ohne gültige Anmeldung, und am Ende steht immer eine klare
// Meldung, ob der Vorgang in Drive angekommen ist.
const Vorgang = (() => {
  // Dialog mit Knöpfen; liefert den Schlüssel des gewählten Knopfs
  function dialog(titel, text, knoepfe) {
    return new Promise(fertig => {
      const ov = document.createElement('div');
      ov.className = 'vg';
      ov.innerHTML = `<div class="vg-box" role="dialog" aria-modal="true"><h3></h3><p></p><div class="vg-kn"></div></div>`;
      ov.querySelector('h3').textContent = titel;
      ov.querySelector('p').textContent = text;
      const kn = ov.querySelector('.vg-kn');
      for (const [k, t, kl] of knoepfe) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + (kl || ''); b.textContent = t; b.dataset.vg = k; kn.appendChild(b); }
      ov.addEventListener('click', ev => { const b = ev.target.closest('[data-vg]'); if (b) { ov.remove(); fertig(b.dataset.vg); } });
      document.body.appendChild(ov);
    });
  }
  const meldung = (titel, text) => dialog(titel, text, [['ok', 'OK', 'pri']]);

  // was: z. B. „Regalprüfung“; setzen(): speichert/schließt ab (false = abgebrochen); sync(): Abgleich aus app.js,
  // liefert { n, fehler }; angekommen(): prüft danach, ob gerade dieser Vorgang übertragen wurde (optional)
  async function abschliessen({ was, setzen, sync, render, toast, okSchonGefragt, angekommen }) {
    if (!okSchonGefragt && !okFrage(was)) return false;
    if (setzen && (await setzen()) === false) return false;
    if (typeof Busy !== 'undefined') Busy.aus();
    if (!navigator.onLine) {
      await meldung('Gespeichert, noch nicht hochgeladen', `${was} ist im Gerät gespeichert. Es gibt gerade kein Netz. Die App lädt den Vorgang selbst hoch, sobald sie wieder Netz und eine gültige Google-Anmeldung hat.`);
      render(); return true;
    }
    const wahl = await dialog('Gespeichert', `${was} ist im Gerät gespeichert. Jetzt nur diesen Vorgang nach Drive hochladen?${Drive.angemeldet ? '' : ' Falls nötig, fragt Google nach der Anmeldung.'}`,
      [['jetzt', 'Jetzt hochladen', 'pri'], ['spaeter', 'Später hochladen']]);
    if (wahl !== 'jetzt') {
      await meldung('Noch nicht hochgeladen', `${was} ist im Gerät gespeichert und wird beim nächsten Öffnen der App oder mit „Alles abgleichen“ nach Drive übertragen.`);
      render(); return true;
    }
    let r;
    try { r = await sync(); } catch (err) { r = { fehler: err.message || String(err) }; }
    if (!r) {   // Abgleich lief schon oder kein Netz
      await meldung('Upload nicht gestartet', 'Es läuft bereits ein Abgleich oder es gibt kein Netz. Bitte gleich noch einmal „Alles abgleichen“ tippen und auf die Meldung achten.');
      return true;
    }
    let ok = !r.fehler;
    if (ok && angekommen) { try { ok = await angekommen(); } catch (_) { ok = false; } }
    if (ok) await meldung('Upload abgeschlossen', `${was} ist in Drive angekommen. Übertragen wurde nur dieser Vorgang.`);
    else await meldung('Upload fehlgeschlagen', `${was} ist im Gerät gespeichert, aber nicht in Drive angekommen.${r.fehler ? ' Grund: ' + r.fehler : ''} Bitte mit Netz „Alles abgleichen“ tippen; unter Einstellungen hilft „Diagnose Abgleich“.`);
    return true;
  }
  const okFrage = was => confirm(`${was} speichern und abschließen?\n\nIst alles in Ordnung?`);
  // Desktop-Module, die direkt in Drive speichern: eine Bestätigung vorher
  const bestaetigen = was => confirm(`${was} jetzt speichern und nach Drive hochladen?\n\nIst alles in Ordnung?`);
  // „Entfernen“ in allen Listen (Marco 22.12.2026): gleicher Knopf, gleiche Rückfrage. Dateien in Drive löscht die App nie.
  // imDrive: Vorgang liegt (auch) in Drive; ueberall: gilt auf allen Geräten, sonst nur auf diesem; zusatz: Besonderheit des Moduls
  const wegKnopf = (act, id, text = 'Entfernen', attr = '') => `<button type="button" class="btn del" data-act="${act}" data-id="${String(id).replace(/[&"<>]/g, z => `&#${z.charCodeAt(0)};`)}" ${attr}>${text}</button>`;
  function entfernenOk({ was, imDrive, ueberall, zusatz }) {
    Busy.aus();
    return confirm(`${was} aus der App entfernen?\n\n` +
      (imDrive ? `Dateien in Drive bleiben erhalten. ${ueberall ? 'Gilt für alle Geräte.' : 'Gilt nur für dieses Gerät.'}`
        : 'Noch nicht nach Drive übertragen, danach endgültig weg.') + (zusatz ? `\n\n${zusatz}` : ''));
  }
  // Kundenauswahl ohne Einträge erklären (Marco 29.12.2026). kunden: wählbare, alle: im Gerät vorhandene (gleiche Kundenart).
  // Ohne die Klasse „kundenleer“ zeichnet app.js die Liste nach dem Laden nicht neu, wenn das Auswahlfeld noch den Fokus hat.
  const kundenLeer = (kunden, alle, art = 'Kunden') => kunden.length ? '' : alle.length
    ? `<div class="hint kundenleer">Alle ${art} sind aus der Ansicht entfernt. Unter <a href="#kunden">Kunden</a> lassen sie sich wieder einblenden.</div>`
    : `<div class="hint kundenleer">Auf diesem Gerät sind noch keine ${art} gespeichert, deshalb ist die Auswahl leer. Sie kommen aus Google Drive, dafür sind Netz und die Google-Anmeldung nötig.<br><button type="button" class="btn ye" data-act="alles" data-busy="Alles abgleichen" style="margin-top:6px">Kunden aus Drive laden</button></div>`;
  // Gruppenüberschrift in der Auswahl nur, wenn darunter etwas steht
  const kundenGruppe = (titel, optionen) => optionen ? `<optgroup label="${titel}">${optionen}</optgroup>` : '';
  return { kundenLeer, kundenGruppe, abschliessen, okFrage, bestaetigen, dialog, meldung, wegKnopf, entfernenOk };
})();
