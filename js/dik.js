// Sprachnotizen als Text (Marco 30.12.2026): Mikrofon-Knopf an Textfeldern der Begehungen. Es wird nur Text gespeichert, nie eine Tonaufnahme.
// Mit Netz schreibt die Spracherkennung des Browsers mit (Web Speech API, kann die Aufnahme an einen Onlinedienst senden, daher einmal je
// Gerät fragen, abschaltbar unter Einstellungen). Sonst Cursor ins Feld und Hinweis auf das Mikrofon der Tastatur.
// Einbau in Modulen: Dik.knopf('<CSS-Selektor des Feldes>', dis) hinter das Feld setzen. Der Text wird angehängt und über
// input/change gemeldet, das Speichern übernimmt also das Modul wie beim Tippen.
const Dik = (() => {
  const Erk = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  const attr = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MIKRO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg>';
  let api, lauf = null;   // lauf = { ziel, r, text, schluss, etwas, leiste, notaus }

  const knopf = (ziel, dis) => dis ? '' : `<p class="dikz"><button type="button" class="btn dik" data-dik="${attr(ziel)}">${MIKRO}Sprechen</button></p>`;

  // Ergebnisse einer Äußerung zusammenfügen. Chrome auf Android meldet Zwischenstände teils mehrfach als eigene Ergebnisse
  // („der“, „der Weg“, „der Weg ist“). Ein Ergebnis, das das bisherige fortsetzt oder wiederholt, wird deshalb nicht angehängt.
  function zusammen(teile) {
    let t = '';
    for (const x of teile) {
      const s = String(x || '').replace(/\s+/g, ' ').trim(), a = t.toLowerCase(), b = s.toLowerCase();
      if (!s || a === b || a.startsWith(b + ' ')) continue;
      t = !t || b.startsWith(a + ' ') ? s : t + ' ' + s;
    }
    return t;
  }
  // An vorhandenen Text anhängen, am Satzanfang groß
  function anhaengen(alt, neu) {
    const vor = alt.replace(/[ \t]+$/, '');
    if (!vor || /[.!?:\n]$/.test(vor)) neu = neu.charAt(0).toUpperCase() + neu.slice(1);
    return !vor || vor.endsWith('\n') ? vor + neu : vor + ' ' + neu;
  }

  function eintragen(l) {
    const t = l.text; l.text = ''; if (!t) return;
    l.etwas = true;
    const el = document.querySelector(l.ziel);
    if (!el || el.disabled) { api.toast('Feld nicht mehr offen. Nicht eingetragen: ' + t, 9000); return; }
    el.value = anhaengen(el.value, t);
    for (const art of ['input', 'change']) el.dispatchEvent(new Event(art, { bubbles: true }));
  }
  function anzeigen(l) { const s = l.leiste.querySelector('.dikt'); s.textContent = l.text || (l.schluss ? 'Wird geschrieben …' : l.hoert ? 'Ich höre zu …' : 'Mikrofon wird gestartet …'); }

  function beenden(l, meldung, ms) {   // endgültig: Rest eintragen, Leiste weg
    if (lauf !== l) return;
    lauf = null; clearTimeout(l.notaus); l.leiste.remove();
    const r = l.r; l.r = null; if (r) { r.onstart = r.onresult = r.onerror = r.onend = null; try { r.abort(); } catch { /* schon beendet */ } }
    eintragen(l);
    if (meldung) api.toast(meldung, ms || 6000);
  }
  function fertig() {   // Knopf „Fertig“: auf das letzte Ergebnis noch kurz warten
    const l = lauf; if (!l) return;
    if (!l.hoert || l.schluss) return beenden(l);
    l.schluss = true; anzeigen(l);
    l.notaus = setTimeout(() => beenden(l), 3000);
    try { l.r.stop(); } catch { beenden(l); }
  }

  const FEHLER = {
    'not-allowed': 'Das Mikrofon ist für diese App nicht erlaubt. In Chrome beim Schloss oder Regler neben der Adresse unter „Berechtigungen“ freigeben.',
    'service-not-allowed': 'Die Spracherkennung ist in diesem Browser gesperrt. Bitte das Mikrofon der Tastatur nutzen.',
    'audio-capture': 'Kein Mikrofon gefunden oder es wird gerade von einer anderen App benutzt.',
    'language-not-supported': 'Die Spracherkennung dieses Browsers kann kein Deutsch. Bitte das Mikrofon der Tastatur nutzen.',
    network: 'Die Spracherkennung ist nicht erreichbar. Bitte das Mikrofon der Tastatur nutzen.'
  };
  // Je Äußerung ein neuer Durchgang. Nach einer Sprechpause geht es weiter, bleibt es dann still, endet das Mitschreiben von selbst.
  function hoeren(l) {
    const r = l.r = new (Erk())();
    let fehler = '';
    r.lang = 'de-DE'; r.continuous = false; r.interimResults = true; r.maxAlternatives = 1;
    r.onstart = () => { l.hoert = true; anzeigen(l); };
    r.onresult = ev => { l.text = zusammen([...ev.results].map(x => x[0] && x[0].transcript)); anzeigen(l); };
    r.onerror = ev => { fehler = ev.error; };
    r.onend = () => {
      if (lauf !== l) return;
      const neu = !!l.text; eintragen(l);
      if (l.schluss) return beenden(l);
      if (fehler && !['no-speech', 'aborted'].includes(fehler)) return beenden(l, FEHLER[fehler] || 'Spracherkennung abgebrochen: ' + fehler, 8000);
      if (!neu) return beenden(l, l.etwas ? '' : 'Nichts verstanden. Bitte noch einmal näher am Mikrofon sprechen.');
      anzeigen(l); hoeren(l);
    };
    try { r.start(); } catch (err) { beenden(l, 'Spracherkennung startet nicht: ' + (err.message || err)); }
  }

  function tastatur(el, grund) {
    el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* Feldart ohne Cursor */ }
    api.toast(`${grund} ${Desktop.istDesk() ? 'Am PC diktieren: Windows-Taste + H.' : 'Bitte auf das Mikrofon der Tastatur tippen.'}`, 6000);
  }

  const FRAGE = 'Soll die App mitschreiben, was du sprichst?\n\nDie Spracherkennung des Browsers kann die Aufnahme dafür an einen Onlinedienst senden. Bitte keine Namen und keine Gesundheitsdaten einsprechen und andere nicht mit aufnehmen. Die App speichert nur den Text, keine Tonaufnahme.\n\nOK = einschalten. Abbrechen = nur über das Mikrofon der Tastatur diktieren. Änderbar unter Einstellungen > Sprachnotizen.';
  async function start(ziel) {
    if (lauf) { const gleich = lauf.ziel === ziel; if (gleich) return fertig(); beenden(lauf); }
    let el = document.querySelector(ziel); if (!el || el.disabled) return;
    if (!Erk()) return tastatur(el, 'Dieser Browser hat keine Spracherkennung.');
    let an = await DB.setting('diktat');
    if (an !== false && !navigator.onLine) return tastatur(el, 'Kein Netz für die Spracherkennung.');
    if (an === undefined || an === null) { an = confirm(FRAGE); await DB.setting('diktat', an); }
    if (!an) return tastatur(el, 'Mitschreiben ist ausgeschaltet.');
    if (lauf) return;   // doppelt getippt
    const leiste = document.createElement('div'); leiste.className = 'dikb';
    leiste.innerHTML = '<span class="dikp" aria-hidden="true"></span><span class="dikt grow" role="status"></span><button type="button" class="btn ye" data-dikende>Fertig</button>';
    document.body.appendChild(leiste);
    lauf = { ziel, r: null, text: '', schluss: false, etwas: false, hoert: false, leiste, notaus: 0 };
    anzeigen(lauf); hoeren(lauf);
  }

  // Einstellungen
  const an = async () => (await DB.setting('diktat')) === true;
  async function einstellung() {
    const da = !!Erk();
    return `<div class="card">
      <label class="row"><input type="checkbox" data-dikan ${await an() ? 'checked' : ''} ${da ? '' : 'disabled'} style="width:22px;height:22px"> <span class="grow">Beim Knopf „Sprechen“ in Begehungen mitschreiben</span></label>
      ${da ? '' : '<p><span class="badge warn">Dieser Browser hat keine Spracherkennung.</span></p>'}
      <p class="mut">Ein: Die Spracherkennung des Browsers schreibt mit. Sie braucht Netz und kann die Aufnahme an einen Onlinedienst senden. Keine Namen und keine Gesundheitsdaten einsprechen. Die App speichert nur den Text, keine Tonaufnahme.</p>
      <p class="mut">Aus oder ohne Netz: Der Knopf setzt den Cursor ins Feld, diktiert wird über das Mikrofon der Tastatur. Ob diese offline arbeitet, hängt von den Einstellungen der Tastatur ab.</p>
      <p class="mut">Die Einstellung gilt nur für dieses Gerät. Den Text immer kurz prüfen, Lärm und Fachbegriffe führen zu Fehlern.</p></div>`;
  }

  // Beim Verlassen der Seite oder App sofort eintragen. Steht vor den Lauschern der Module (dik.js wird vorher geladen), damit
  // der Text noch in die bisherige Begehung geht.
  const schluss = () => { if (lauf) beenden(lauf); };
  window.addEventListener('hashchange', schluss);
  window.addEventListener('pagehide', schluss);
  document.addEventListener('visibilitychange', () => { if (document.hidden) schluss(); });
  document.addEventListener('click', ev => {
    const t = ev.target.closest && ev.target.closest('[data-dik],[data-dikende]'); if (!t) return;
    if (t.dataset.dikende !== undefined) return fertig();
    ev.preventDefault(); start(t.dataset.dik).catch(err => api.toast(err.message || String(err), 6000));
  });
  document.addEventListener('change', async ev => {
    if (!ev.target.dataset || ev.target.dataset.dikan === undefined) return;
    await DB.setting('diktat', ev.target.checked); api.toast(ev.target.checked ? 'Mitschreiben: ein.' : 'Mitschreiben: aus.');
  });
  return { init: a => { api = a; }, knopf, einstellung, an, _test: { zusammen, anhaengen } };
})();
