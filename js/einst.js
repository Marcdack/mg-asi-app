// Einstellungen als Kacheln, aufgebaut wie die Startseite am Handy (Marco 29.12.2026). Handy und PC.
// #einstellungen = Übersicht, #einstellungen/<id> = ein Bereich. Die Knöpfe (data-act) werden in js/app.js und js/ckl.js ausgeführt.
const Einst = (() => {
  let api;
  const e = s => api.e(s);
  const zeit = z => new Date(z).toLocaleString('de-DE');
  const geloeschte = async () => ((((await DB.setting('ansicht')) || {}).ausgeblendet || {}).geloescht || []).filter(x => !x.verborgen);
  const clientId = async () => (await DB.setting('clientId')) || CONFIG.clientId || '';
  const fotoKopie = async () => (await DB.setting('fotoKopie')) !== false;
  const geschuetzt = async () => !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted());

  // Reihenfolge = Reihenfolge der Kacheln. stand(): Marke oben rechts [Text, Farbklasse]; zeigen(): Kachel nur bei Bedarf
  const BEREICHE = [
    { id: 'anmeldung', symbol: 'schluessel', titel: 'Angemeldet bleiben', klein: 'Google-Anmeldung', html: anmeldung,
      stand: async () => !(await clientId()) ? ['fehlt', 'fr-d'] : Drive.bleibt() ? ['ein', 'ok'] : ['aus'] },
    { id: 'app', symbol: 'laden', titel: 'App und Updates', klein: 'Version ' + CONFIG.appVersion, html: appBereich },
    { id: 'fotos', symbol: 'foto', titel: 'Fotos sichern', klein: 'Kopie im Download-Ordner', html: fotos, stand: async () => await fotoKopie() ? ['ein', 'ok'] : ['aus'] },
    { id: 'sprache', symbol: 'mikro', titel: 'Sprachnotizen', klein: 'Mitschreiben in Begehungen', html: () => Dik.einstellung(), stand: async () => await Dik.an() ? ['ein', 'ok'] : ['aus'] },
    { id: 'kacheln', symbol: 'raster', titel: 'Kacheln anordnen', klein: 'Eigene Reihenfolge', html: () => Anordnen.einstellung(), stand: async () => [(await Anordnen.anzahl()) || ''] },
    { id: 'speicher', symbol: 'speicher', titel: 'Speicher im Gerät', klein: 'Schutz vor Löschen', html: speicher, stand: async () => await geschuetzt() ? ['geschützt', 'ok'] : ['ungeschützt', 'warn'] },
    { id: 'abgleich', symbol: 'abgleich', titel: 'Abgleich prüfen', klein: 'Stand und Fehler', html: abgleich, stand: async () => await DB.setting('letzterFehler') ? ['Fehler', 'fr-d'] : null },
    { id: 'geloescht', symbol: 'korb', titel: 'Gelöschte Kunden', klein: 'Wiederherstellen', html: geloescht, stand: async () => [(await geloeschte()).length], zeigen: async () => (await geloeschte()).length > 0 },
    { id: 'vorlagen', symbol: 'haken', titel: 'Checklisten-Vorlagen', klein: 'Aus myASI, bei Änderungen', html: () => Ckl.einstellungenHtml(), zeigen: () => Desktop.istDesk() },
    { id: 'ueber', symbol: 'info', titel: 'Über diese App', klein: 'Urheberrecht', html: ueber }
  ];

  async function anmeldung() {
    const cid = await clientId(), an = Drive.bleibt();
    return `<div class="card">
        <p>Auf diesem Gerät: <b>${an ? 'ein' : 'aus'}</b></p>
        <button class="btn" type="button" data-act="${an ? 'bleibenAus' : 'bleibenEin'}">${an ? 'Ausschalten' : 'Einschalten'}</button>
        <p class="mut">Die App erneuert die Google-Anmeldung beim Öffnen selbst, solange dieser Browser bei Google angemeldet ist. Dazu lädt sie kurz neu, nie während einer Bearbeitung. Ein Passwort speichert die App nicht. Nur auf eigenen, gesperrten Geräten einschalten.</p>
      </div>
      <div class="card"><h3>Anmeldung testen</h3><button class="btn" type="button" data-act="anmelden">Google-Anmeldung testen</button></div>
      <details class="card sec" ${cid ? '' : 'open'}><summary><b>Technische Angaben</b></summary>
        <form id="setForm">
          <label class="f"><span>Google OAuth-Client-ID</span><input type="text" name="clientId" value="${e(cid)}" placeholder="….apps.googleusercontent.com" autocomplete="off"></label>
          <button class="btn" type="submit">Speichern</button>
        </form>
        <p class="mut">Für „Angemeldet bleiben“ muss diese Adresse in der Google Cloud beim Web-Client unter „Autorisierte Weiterleitungs-URIs“ stehen, sonst zeigt Google „redirect_uri_mismatch“:<br><b style="user-select:all;overflow-wrap:anywhere">${e(Drive.rueckAdresse())}</b></p>
      </details>`;
  }

  function appBereich() {
    return `<div class="card"><p>Installiert ist Version <b>${CONFIG.appVersion}</b>, Checkliste ${CHECKLISTE.version}.</p>
        <button type="button" class="btn" data-act="updateSuchen">Nach Update suchen</button></div>
      <div class="card"><h3>App installieren</h3>
        ${api.istInstalliert() ? '<p>Die App läuft bereits als installierte App.</p>' : `
        <button type="button" class="btn" data-act="install">Jetzt installieren</button>
        <p class="mut">Falls nichts passiert: in Chrome oben rechts das Menü (⋮) öffnen und „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen. Steht dort „App öffnen“, ist sie schon installiert.</p>`}</div>`;
  }

  // Urheberrechtsvermerk (Marco 31.12.2026). Derselbe Text steht in LICENSE.md, Änderungen immer an beiden Stellen.
  function ueber() {
    return `<div class="card"><div class="row" style="gap:16px;flex-wrap:nowrap;align-items:center"><img src="img/wz_mg.png" alt="MG" style="height:35px;width:auto;flex:none"><p><b>MG-ASI</b>, Version ${CONFIG.appVersion}</p></div>
      <p><b>© 2026 Marco Guddack. Alle Rechte vorbehalten.</b></p>
      <p>Nutzung, Vervielfältigung und Weitergabe nur mit schriftlicher Zustimmung.</p>
      <p>Vorlagen, Logos und Fachinhalte Dritter (u. a. ASD, SVG, DGUV, BG BAU) bleiben Eigentum der jeweiligen Rechteinhaber.</p>
      <p class="mut">Mitgelieferte Open-Source-Bausteine (pdf-lib, PDF.js, jsQR, qrcode-generator, Tesseract) stehen unter ihren eigenen Lizenzen (MIT, Apache-2.0).</p></div>`;
  }

  async function fotos() {
    return `<div class="card">
      <label class="row"><input type="checkbox" data-act="fotoKopie" ${await fotoKopie() ? 'checked' : ''} style="width:22px;height:22px"> Mit der App aufgenommene Fotos zusätzlich als Original im Download-Ordner ablegen</label>
      <p class="mut">Die Galerie zeigt sie meist unter „Download“. So bleiben sie erhalten, auch wenn der Besuch in der App gelöscht wird. Alternativ mit der normalen Kamera fotografieren und mit „aus Galerie“ übernehmen.</p></div>`;
  }

  function speicher() {
    return `<div class="card"><p class="mut" id="speicher"></p>
      <button type="button" class="btn" data-act="persist">Dauerhaften Speicher anfordern</button>
      <p class="mut">Verhindert, dass der Browser die Daten bei Speichermangel löscht.</p></div>`;
  }

  async function abgleich() {
    const f = await DB.setting('letzterFehler'), z = await DB.setting('letzterAbgleich'), ans = await DB.setting('ansicht');
    const ind = (await DB.all('kunden')).filter(k => k.typ === 'ind').sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const aus = new Set(((ans || {}).ausgeblendet || {}).kunden || []);
    return `<div class="card"><p>Letzter Abgleich: ${z ? zeit(z) : 'noch keiner'}</p>
        ${f ? `<p><span class="badge warn">Letzter Abgleich fehlgeschlagen</span> ${zeit(f.zeit)}: ${e(f.text)}</p>` : '<p class="mut">Kein Fehler gespeichert.</p>'}</div>
      <div class="card"><h3>Individual-Kunden in Drive</h3>
        <table class="kv"><tbody>${ind.map(k => `<tr><td>${e(k.name)}</td><td>${k.driveFolderId ? 'in Drive' : '<b>nur im Gerät</b>'}${aus.has(api.kSchl(k)) ? ' · entfernt' : ''}${k.stammGeaendert ? ' · Änderung offen' : ''}</td></tr>`).join('') || '<tr><td colspan="2" class="mut">keine Individual-Kunden im Gerät</td></tr>'}</tbody></table>
        <p class="mut">Für Rückfragen einen Screenshot dieses Bereichs schicken.</p></div>`;
  }

  async function geloescht() {
    const g = await geloeschte();
    if (!g.length) return '<div class="card"><p>Keine gelöschten Kunden.</p></div>';
    return `<div class="card"><div class="list">${g.map(x => `<div class="lrow"><span class="grow">${e(x.name)}<br><span class="mut">${x.key.startsWith('asd-') ? 'ASD ' + e(x.key.slice(4)) : 'Individual'} · gelöscht ${new Date(x.am).toLocaleDateString('de-DE')}</span></span>
        <button type="button" class="btn" data-act="kundeWieder" data-key="${e(x.key)}">Wiederherstellen</button>
        <button type="button" class="btn del" data-act="kundeVerbergen" data-key="${e(x.key)}" data-name="${e(x.name)}">Aus Liste entfernen</button></div>`).join('')}</div>
      <p class="mut">Wiederhergestellte Kunden erscheinen nach dem nächsten Abgleich unter Kunden > „entfernte anzeigen“. „Aus Liste entfernen“ nimmt den Eintrag aus dieser Liste, der Kunde bleibt aber gelöscht und kommt beim Abgleich nicht wieder.</p></div>`;
  }

  const views = {
    async einstellungen(id) {
      const b = BEREICHE.find(x => x.id === id);
      if (b) return `<h2>${b.titel}</h2>${await b.html()}`;
      const k = [];
      for (const x of BEREICHE) {
        if (x.zeigen && !(await x.zeigen())) continue;
        const s = x.stand && await x.stand();
        k.push(Menue.kachel(`href="#einstellungen/${x.id}"`, x.symbol, x.titel, x.klein, s ? Menue.zahl(...s) : ''));
      }
      return `<h2>Einstellungen</h2><div class="mkacheln">${k.join('')}</div>`;
    }
  };
  return { init: a => { api = a; }, views };
})();
