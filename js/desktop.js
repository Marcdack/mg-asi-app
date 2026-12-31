// Desktop-Ansicht: Begehungen aus Drive öffnen, ansehen, Aufträge an Claude anlegen.
// Die App ruft keine KI auf. Aufträge liegen als JSON in myASI/_app/auftraege und werden von Claude
// im Chat abgearbeitet („Aufträge abarbeiten“). Claude setzt dort Status und Ergebnis.
const Desktop = (() => {
  const AUFTRAGSTYPEN = {
    'bericht': { name: 'Begehungsbericht', kurz: 'Fotos, Checklisten und Feststellungen fachlich auswerten, abgabereifer Bericht nach Vorlage V5', nurAsd: false },
    'gfb-entwurf': { name: 'Gefährdungsbeurteilung', kurz: 'Entwurf nach myASI-Matrix aus Fotoauswertung, Checklisten und Feststellungen, abgabereif zur Leseprüfung', nurAsd: false },
    'ba-vorschlaege': { name: 'Betriebsanweisungen', kurz: 'Vorschläge aus Fotoanalyse und Feststellungen, Farbe nach Masterregelwerk V3', nurAsd: false },
    'gefahrstoffverzeichnis': { name: 'Gefahrstoffverzeichnis', kurz: 'Aus den erfassten Sicherheitsdatenblättern', nurAsd: false }
  };
  // Die Seite „Desktop“ behält ihr Aussehen aus v0.6.85 (Marco 29.12.2026), nicht auf die Kacheln aus js/menue.js umstellen.
  // Reihenfolge der Kacheln auf dem Desktop (Startseite am PC). Die Seitenleiste in index.html hat dieselbe Reihenfolge, bei Änderungen beide anpassen.
  const MODS = [
    { id: 'kunden', name: 'Kunden', kurz: 'ASD- und Individual-Kunden, Stammdaten, Dateien.', c: '#5b6fd0', href: '#kunden' },
    { id: 'wf', name: 'Workflow', kurz: 'Kunden von Termin bis Ablage führen.', c: '#6a4fb3', href: '#wf' },
    { id: 'beg-as', name: 'ASI-Begehung (Arbeitssicherheit)', kurz: 'Erfassung mobil, Auswertung hier.', c: '#0d5c63', href: '#dbeg' },
    { id: 'sig', name: 'SiGeKo', kurz: 'Baustellenbetreuung, SiGe-Plan, Arbeits- und Sicherheitsplan, Asbest.', c: '#b86e00', href: '#sig' },
    { id: 'reg', name: 'Regal- und Leiterprüfung', kurz: 'Prüfliste mit Ampel, Fotos am Prüfpunkt, Protokoll.', c: '#8a5a00', href: '#pr' },
    { id: 'psa', name: 'PSA und PSA gegen Absturz', kurz: 'PSA-Plan, Prüfung PSAgA mit Protokoll, Bestand.', c: '#3f6b2a', href: '#psa' },
    { id: 'bra', name: 'Brandschutz', kurz: 'Begehung, Löscherbedarf, Fristen, Brandschutzordnung.', c: '#9c2b12', href: '#bra' },
    { id: 'gfb', name: 'Gefährdungsbeurteilung', kurz: 'Basis-Checkliste aus myASI ausfüllen, Freigabepaket an Claude.', c: '#c62f22', href: '#gfb' },
    { id: 'kd', name: 'Kundendokumente', kurz: 'Alarmplan und weitere Vorlagen mit Kundendaten füllen und übergeben.', c: '#7a3e9d', href: '#kd' },
    { id: 'asa', name: 'ASA-Sitzung', kurz: 'Einladung, Protokoll, Maßnahmen.', c: '#566a6c', href: '#asa' },
    { id: 'gef', name: 'Gefahrstoffe', kurz: 'Gefahrstoffverzeichnis aus Sicherheitsdatenblättern, lang oder kurz.', c: '#a8480f', href: '#gef' },
    { id: 'ba', name: 'Betriebsanweisung', kurz: 'Farbe automatisch nach Masterregelwerk V3.', c: '#0057a8', href: '#ba' },
    { id: 'lei', name: 'Leistung', kurz: 'Zeiten zusammenstellen, gegen den Leistungskatalog prüfen, freigeben.', c: '#1d7f45', href: '#lei' },
    { id: 'fri', name: 'Fristen und Mängel', kurz: 'Je Kunde: was fällig ist und welche Mängel offen sind.', c: '#b3261e', href: '#fri' }
  ];
  // Einträge der Seite „Mehr“ (Handy): [Ansicht, Symbol aus js/menue.js, Name, kurz]
  const MODULE = [
    ['sig', 'helm', 'SiGeKo', 'Baustellen, SiGe-Plan, Angebot'],
    ['pr', 'regal', 'Regale und Leitern', 'Prüfungen, Bestand, Etiketten'],
    ['psa', 'schild', 'PSA', 'PSA-Plan, Prüfung PSAgA'],
    ['bra', 'feuer', 'Brandschutz', 'Begehung, Brandschutzordnung'],
    ['gfb', 'haken', 'Gefährdungs&shy;beurteilung', 'Checklisten, GfB aus myASI'],
    ['kd', 'blatt', 'Kunden&shy;dokumente', 'Alarmplan, Bestellungen'],
    ['asa', 'gruppe', 'ASA-Sitzung', 'Einladung, Protokoll'],
    ['gef', 'flasche', 'Gefahrstoffe', 'Verzeichnisse'],
    ['lei', 'euro', 'Leistung', 'Zeiten prüfen, freigeben']
  ];
  const WEITERE_TYPEN = { 'ba-erstellen': { name: 'Betriebsanweisung als Word' }, 'gfb-paket': { name: 'GfB-Freigabepaket (myASI)' }, 'pruefbericht': { name: 'Regal-/Leiterprüfbericht' }, 'leistung-erfassen': { name: 'Leistung in myASI erfassen' }, 'baustellenprotokoll': { name: 'Baustellenprotokoll' }, 'brandschutzbericht': { name: 'Begehungsbericht Brandschutz' }, 'unterlagen-auswertung': { name: 'Kundenunterlagen auswerten' }, 'workflow-auswertung': { name: 'Gemeinsame Auswertung (Workflow)' } };
  const STATUS_TXT = { offen: 'offen', 'in-arbeit': 'in Arbeit', erledigt: 'erledigt', 'klaerung': 'Klärung nötig', zurueckgezogen: 'zurückgezogen' };

  let api;                 // Hilfsfunktionen aus app.js
  let ckEdit = null;       // Begehung, deren Checkliste gerade bearbeitet wird
  let ckStand = null;      // dazu die Fassung, die im Formular steht
  const blobCache = new Map();

  async function ordner() {
    const root = CONFIG.rootFolderId;
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, root);
    const auf = await Drive.ensureFolder('auftraege', app);
    return { root, app, auf };
  }

  // Antworten der Gesprächs-Checkliste für den Workflow (js/wf.js), ohne Freitexte
  function gespraech(j) {
    const l = (j.checkliste || []).flatMap(a => a.punkte || []).filter(p => p.antwort);
    return { gespraech: l.length, ck: Object.fromEntries(l.filter(p => p.typ !== 'text').map(p => [p.id, p.antwort])) };
  }
  async function begehungenLaden(neu) {
    const c = await DB.setting('driveBegehungen');
    if (c && !neu) return c;
    const files = await Drive.list("name contains 'Begehung_' and mimeType='application/json' and trashed=false",
      'files(id,name,modifiedTime,parents)');
    const liste = [];
    const vorher = new Map(((c && c.liste) || []).map(x => [x.id, x]));
    for (const f of files) {
      const v = vorher.get(f.id);
      if (v && v.geaendert === f.modifiedTime && v.maengel) { liste.push(v); continue; }   // unverändert, nicht neu lesen
      try {
        const j = await Drive.readJson(f.id);
        if (j.format !== 'mg-asi-begehung/1') continue;
        await api.besuchStand(f.id, j, f.modifiedTime);   // Kopie im erfassenden Gerät nachziehen
        liste.push({ id: f.id, name: f.name, geaendert: f.modifiedTime, kunde: j.kunde, datum: j.datum, beginn: j.beginn, ende: j.ende,
          anlass: j.anlass, fotos: (j.fotos || []).length, sdb: (j.sdb || []).length, workflow: j.workflow || null, ...gespraech(j),
          maengel: Fst.mangelListe(j), ordner: (j.ablage && j.ablage.kundenordnerId) || null });   // für Fristen und offene Mängel (js/fri.js)
      } catch (err) { console.warn('Begehung nicht lesbar', f.name, err); if (v) liste.push(v); }   // letzter bekannter Stand
    }
    liste.sort((a, b) => (b.datum + b.beginn).localeCompare(a.datum + a.beginn));
    const out = { geladen: new Date().toISOString(), liste };
    await DB.setting('driveBegehungen', out);
    return out;
  }

  async function auftraegeLaden(neu) {
    const c = await DB.setting('driveAuftraege');
    if (c && !neu) return c;
    const o = await ordner();
    const files = await Drive.list(`'${o.auf}' in parents and trashed=false`, 'files(id,name,modifiedTime)');
    const liste = [];
    // Unveränderte Dateien nicht erneut lesen. Nicht lesbare zählen als Fehler, ein früher gelesener Stand bleibt gültig.
    const alt = (await DB.setting('auftragCache')) || {}, cache = {};
    let fehler = 0;
    const lesen = async f => {
      const c = alt[f.id];
      if (c && c.g === f.modifiedTime) return (cache[f.id] = c).j;
      try { return (cache[f.id] = { g: f.modifiedTime, j: await Drive.readJson(f.id) }).j; }
      catch (err) { console.warn('Nicht lesbar', f.name, err); fehler++; if (c) return (cache[f.id] = c).j; throw err; }
    };
    for (const f of files) {
      try { const j = await lesen(f); liste.push({ ...j, fileId: f.id, geaendert: f.modifiedTime }); } catch (_) {}
    }
    // Ergebnisse legt Claude als eigene Dateien an (die Drive-Verknüpfung kann App-Dateien nicht ändern):
    // myASI/_app/ergebnisse/<auftrag-id>.json  {auftragId, status, ergebnis:{text, link, titel}, bearbeitet}
    // Der Ordner wird von Claude angelegt; die App liest nur. Bei mehreren Dateien gilt die neueste.
    const erg = await Drive.findFolder('ergebnisse', o.app);
    if (erg) {
      const ef = await Drive.list(`'${erg}' in parents and trashed=false`, 'files(id,name,modifiedTime)');
      ef.sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));
      for (const f of ef) {
        try {
          const r = await lesen(f);
          const id = r.auftragId || f.name.replace(/\.json$/, '');
          const a = liste.find(x => x.id === id);
          if (a && a.status !== 'zurueckgezogen') Object.assign(a, { status: r.status || a.status, ergebnis: r.ergebnis || a.ergebnis, bearbeitet: r.bearbeitet || f.modifiedTime });
        } catch (_) {}
      }
    }
    liste.sort((a, b) => b.erstellt.localeCompare(a.erstellt));
    const out = { geladen: new Date().toISOString(), liste, fehler };
    await DB.setting('auftragCache', cache);
    await DB.setting('driveAuftraege', out);
    await Unt.alleSelbst();   // Ergebnisse der Unterlagenauswertung in die Baustellen übernehmen
    return out;
  }

  // Seitenleiste am PC, „Aufträge abarbeiten“ (Marco 30.12.2026): kopiert den Text und öffnet den Projektchat. Absenden muss Marco selbst.
  // Die Adresse legt Claude in Drive ab (myASI/_app/claude_link.json), die App liest sie nur.
  const CHAT_TEXT = 'Aufträge abarbeiten';
  async function claudeLinkLaden(app) {
    const id = await Drive.findFile(CONFIG.claudeLinkDatei, app), url = id ? String((await Drive.readJson(id.id || id)).url || '') : '';
    await DB.setting('claudeLink', { url: /^https:\/\/claude\.ai\//.test(url) ? url : '' });
  }
  // Anzahl wie im Infocenter: auch aus der Liste entfernte Aufträge zählen, solange sie nicht erledigt sind
  async function claudeLinkZeigen() {
    const a = document.getElementById('claudeLink'), m = a.querySelector('.badge');
    const l = await DB.setting('claudeLink'), c = await DB.setting('driveAuftraege');
    const n = c ? c.liste.filter(x => !['erledigt', 'klaerung', 'zurueckgezogen'].includes(x.status)).length : '?';
    if (l && l.url) a.href = l.url; else a.removeAttribute('href');
    m.textContent = n; m.hidden = n === 0;
    const t = c ? `${n} offene${n === 1 ? 'r Auftrag' : ' Aufträge'}, Stand ${new Date(c.geladen).toLocaleString('de-DE')}` : 'Aufträge noch nicht geladen';
    a.title = t; a.setAttribute('aria-label', `${CHAT_TEXT}, ${t}`);
  }
  // Sofort im Klick kopieren: Nach dem Öffnen des neuen Fensters hat die App keinen Zugriff auf die Zwischenablage mehr
  function kopieren(text) {
    const t = document.createElement('textarea');
    t.value = text; t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
    t.remove(); return ok;
  }
  function claudeLinkKlick(ev) {
    if (!ev.currentTarget.hasAttribute('href')) { api.toast('Die Adresse des Projektchats ist noch nicht geladen. Bitte einmal „Alles abgleichen“.', 6000); return; }
    api.toast(kopieren(CHAT_TEXT) ? `„${CHAT_TEXT}“ ist kopiert. Im Chat mit Strg+V einfügen und absenden.` : `Kopieren nicht möglich. Im Chat bitte „${CHAT_TEXT}“ schreiben.`, 10000);
  }

  // Ausblenden: reine Ansichtssache, Drive-Dateien und Stammdaten bleiben unverändert.
  // Gespeichert geräteübergreifend in myASI/_app/ansicht.json {ausgeblendet:{begehungen:[fileId]}}.
  // aendern(j): weitere Änderung am frisch gelesenen Stand. Hat ein anderes Gerät dazwischen geschrieben, läuft alles noch einmal.
  const ansichtLaden = aendern => Drive.wiederholen(() => ansichtEinmal(aendern));
  async function ansichtEinmal(aendern) {
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const x0 = await Drive.listeLesen('ansicht.json', app, { format: 'mg-asi-ansicht/1', ausgeblendet: { begehungen: [] } }), j = x0.l;
    j.fileId = x0.id; j.app = app;
    // Hier entfernte oder zurückgeholte Einträge, die noch nicht in Drive stehen (offline oder ohne Anmeldung)
    const neu = (await DB.setting('ausNeu')) || [];
    if (neu.length || aendern) {
      for (const x of neu) ausSetzen(j, x);
      if (aendern) aendern(j);
      const { fileId, app: _, ...daten } = j;
      j.fileId = await Drive.listeSchreiben('ansicht.json', app, daten, x0);
      const erledigt = new Set(neu.map(x => x.nr));
      await DB.setting('ausNeu', ((await DB.setting('ausNeu')) || []).filter(x => !erledigt.has(x.nr)));
    }
    await DB.setting('ansicht', j); return j;
  }
  function ausSetzen(j, { art, id, an }) {
    const set = new Set(j.ausgeblendet[art] || []);
    an ? set.add(id) : set.delete(id);
    j.ausgeblendet[art] = [...set];
  }
  // Einträge aus einer Liste entfernen oder zurückholen, auch offline: sofort im Gerät, in Drive gleich oder beim nächsten Abgleich.
  // Arten: begehungen (Datei-ID), ba (BA-ID), auftraege (Auftrags-ID), nachweise (Nachweis-ID), leistungen (Leistungs-ID), baustellen (Baustellen-ID), pruefungen (Datei-ID, nur Fristenübersicht), leistungszeiten (Schlüssel aus Lei.quellen)
  async function entfernen(art, id, an = true) {
    const x = { nr: DB.id('x'), art, id, an };
    const j = (await DB.setting('ansicht')) || { format: 'mg-asi-ansicht/1', ausgeblendet: { begehungen: [] } };
    ausSetzen(j, x);
    await DB.setting('ansicht', j);
    await DB.setting('ausNeu', [...((await DB.setting('ausNeu')) || []), x]);
    if (navigator.onLine && Drive.angemeldet) { try { await ansichtLaden(); return true; } catch (err) { console.warn('Ansicht', err); } }
    return false;
  }
  async function entfernt(art) { const a = await DB.setting('ansicht'); return new Set((a && a.ausgeblendet[art]) || []); }
  // Hinweiszeile unter einer Liste: wie viele Einträge entfernt sind, mit Umschalter
  const entferntHtml = (art, n, zeige) => n ? ` · ${n} entfernt <button type="button" class="btn" data-act="zeigeAus" data-art="${art}">${zeige ? 'entfernte verbergen' : 'entfernte anzeigen'}</button>` : '';
  const entfKnopf = (art, id, weg, titel) => weg
    ? `<button type="button" class="btn" data-act="entf" data-art="${art}" data-id="${api.e(id)}" data-an="0">Zurückholen</button>`
    : Vorgang.wegKnopf('entf', id, 'Entfernen', `data-art="${art}" data-an="1" data-titel="${api.e(titel)}"`);
  const zeigeWeg = async art => !!(await DB.setting('zeigeAus_' + art));

  // Auftrag zu einem Vorgang aus dem geladenen Auftragsstand (BA: feld 'ba', GfB: feld 'paket'). Den Status setzt Claude über
  // die Ergebnisdatei, der Vorgang selbst kennt nur „angefordert“. auftragId kennzeichnet die letzte Anforderung.
  async function auftragZu(typ, feld, id, auftragId) {
    const c = await DB.setting('driveAuftraege'), l = ((c && c.liste) || []).filter(x => x.typ === typ && x[feld] && x[feld].id === id);
    return (auftragId ? l.find(x => x.id === auftragId) : l.sort((a, b) => b.erstellt.localeCompare(a.erstellt))[0]) || null;
  }
  async function ausblenden(id, an, art = 'begehungen') {
    await ansichtLaden(j => ausSetzen(j, { art, id, an }));
  }

  // Endgültig gelöschte Kunden: ansicht.json ausgeblendet.geloescht [{key,name,am}]. Gilt auf allen Geräten,
  // verhindert das Wiederkommen über kunden_asd.json bzw. Drive-Ordner. Drive selbst bleibt unverändert.
  async function geloescht(eintrag, entfernen) {
    await ansichtLaden(j => {
      const l = (j.ausgeblendet.geloescht || []).filter(x => x.key !== (eintrag.key));
      if (!entfernen) l.push(eintrag);
      j.ausgeblendet.geloescht = l;
    });
  }

  // Adressänderungen bei ASD-Kunden (nur in der App, nie nach myASI): ansicht.json adressen {<kundenId>: {anschrift, plz, ort, am, basis:{anschrift, ort}}}.
  // basis = Adresse laut myASI beim Ändern; weicht myASI später davon ab, zeigt die App das an. wert = null entfernt die Änderung.
  async function adresse(id, wert) {
    const alt = (((await DB.setting('ansicht')) || {}).adressen || {})[id]; let da;
    await ansichtLaden(j => {
      j.adressen = j.adressen || {}; da = j.adressen[id];
      if (wert) j.adressen[id] = wert; else delete j.adressen[id];
    });
    // Inzwischen auf einem anderen Gerät geändert: Die neue Adresse gilt, die ersetzte steht im Infocenter
    const adr = x => x ? [x.anschrift, x.plz, x.ort].filter(Boolean).join(', ') : '';
    if (da && adr(da) !== adr(alt) && adr(da) !== adr(wert)) await Schutz.hinweis('Adresse ASD-Kunde', [`Ersetzt wurde die auf einem anderen Gerät eingetragene Adresse „${adr(da)}“`], '#kunde/' + id);
  }

  async function geloeschtVerbergen(key) {
    await ansichtLaden(j => { j.ausgeblendet.geloescht = (j.ausgeblendet.geloescht || []).map(x => x.key === key ? { ...x, verborgen: true } : x); });
  }

  const dauer = (a, b) => {
    if (!a || !b) return '';
    const min = Math.round((new Date(b) - new Date(a)) / 60000);
    return min > 0 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} Std` : '';
  };

  // Kachel für Startseite und Modulübersichten (js/sig.js)
  const kachel = m => {
    const { e } = api;
    return m.plan
      ? `<div class="dtile plan" style="--c:${m.c}"><b>${e(m.name)}</b><span>${e(m.kurz)}</span><span class="badge">geplant</span></div>`
      : `<a class="dtile" style="--c:${m.c}" href="${m.href}"><b>${e(m.name)}</b><span>${e(m.kurz)}</span><span class="go">öffnen</span></a>`;
  };

  const views = {
    async desk() {
      return `
        <h2>Desktop</h2>
        <div class="tiles dtiles">
          ${MODS.map(kachel).join('')}
        </div>
        ${await Info.block()}
        <div class="hint">Aufträge arbeitet Claude im Chat ab. Dort schreiben: „Aufträge abarbeiten“.</div>`;
    },

    async dbeg(id) {
      if (id && !id.startsWith('-')) return detail(id);
      const { e, datumDE, uhr } = api;
      const c = await DB.setting('driveBegehungen');
      const aus = await entfernt('begehungen'), zeige = await zeigeWeg('begehungen');
      const liste = c ? c.liste.filter(x => zeige || !aus.has(x.id)) : [];
      const nAus = c ? c.liste.filter(x => aus.has(x.id)).length : 0;
      const tabelle = () => `
        ${c ? `<p class="mut">Stand ${new Date(c.geladen).toLocaleString('de-DE')}${entferntHtml('begehungen', nAus, zeige)}</p>` : '<div class="hint">Noch nicht geladen. „Alles abgleichen“ holt alle abgeglichenen Begehungen aus Drive.</div>'}
        ${c ? `<table class="tab"><thead><tr><th>Datum</th><th>Kunde</th><th>Anlass</th><th>Zeit</th><th>Fotos</th><th>SDB</th><th></th></tr></thead><tbody>
          ${liste.map(x => `<tr data-href="#dbeg/${e(x.id)}" tabindex="0" class="${aus.has(x.id) ? 'ausgebl' : ''}">
            <td>${datumDE(x.datum)}</td>
            <td>${e(x.kunde.name)} <span class="badge ${x.kunde.typ === 'ind' ? 'ind' : ''}">${x.kunde.typ === 'ind' ? 'Individual' : e(x.kunde.nr || 'ASD')}</span></td>
            <td>${e(x.anlass || '')}</td><td>${uhr(x.beginn)}–${uhr(x.ende) || '?'}</td><td>${x.fotos}</td><td>${x.sdb}</td>
            <td>${entfKnopf('begehungen', x.id, aus.has(x.id), `Begehung ${x.kunde.name} vom ${datumDE(x.datum)}, ${uhr(x.beginn)} Uhr`)}</td></tr>`).join('') || '<tr><td colspan="7" class="mut">keine</td></tr>'}
        </tbody></table>
        <p class="mut">Entfernen ändert nur diese Liste, auf allen Geräten. Dateien in Drive und Stammdaten bleiben unverändert.</p>` : ''}`;
      const besuche = await DB.all('besuche'), offen = besuche.filter(b => b.status === 'erfassung').length, warten = besuche.filter(b => b.status === 'abgeschlossen' || b.ckGeaendert).length;
      return Menue.seite('dbeg', id, 'Begehungen', [
        { href: '#begneu', symbol: 'plus', titel: 'Neue Begehung', klein: 'Kunde wählen', haupt: 1 },
        { id: 'drive', symbol: 'wolke', titel: 'Begehungen aus Drive', klein: 'ansehen und auswerten lassen', marke: c ? liste.length : '', html: tabelle },
        { href: '#besuche/-geraet', symbol: 'stift', titel: 'In Erfassung', klein: 'in diesem Gerät', marke: offen },
        { href: '#info/wartet', symbol: 'abgleich', titel: 'Wartet auf Abgleich', klein: 'noch nicht in Drive', marke: warten }]);
    },
    async auftraege(arg) {
      const { e, datumDE } = api;
      const c = await DB.setting('driveAuftraege');
      const aus = await entfernt('auftraege'), zeige = await zeigeWeg('auftraege');
      const name = x => (AUFTRAGSTYPEN[x.typ] || WEITERE_TYPEN[x.typ] || {}).name || x.typ;
      const liste = c ? c.liste.filter(x => zeige || !aus.has(x.id)) : [], nAus = c ? c.liste.filter(x => aus.has(x.id)).length : 0;
      const tabelle = l => () => `${c ? `<table class="tab"><thead><tr><th>Erstellt</th><th>Auftrag</th><th>Kunde</th><th>Status</th><th>Ergebnis</th><th></th></tr></thead><tbody>
          ${l.map(x => `<tr class="${aus.has(x.id) ? 'ausgebl' : ''}"><td>${datumDE(x.erstellt.slice(0, 10))}</td><td>${e(name(x))}${x.typ === 'ba-erstellen' && x.vorlage ? ` <span class="mut">${e(x.vorlage.farbe + ' ' + x.vorlage.name)}</span>` : ''}${x.hinweis ? `<div class="mut">${e(x.hinweis)}</div>` : ''}</td>
            <td>${e(x.kunde.name)}</td><td><span class="badge ${x.status === 'erledigt' ? 'ok' : x.status === 'klaerung' ? 'warn' : ''}">${e(STATUS_TXT[x.status] || x.status)}</span></td>
            <td>${x.ergebnis && x.ergebnis.link && /^https:\/\//.test(x.ergebnis.link) ? `<a href="${e(x.ergebnis.link)}" target="_blank" rel="noopener">${e(x.ergebnis.titel || 'öffnen')}</a> ${Pdf.knopfLink(x.ergebnis.link, x.ergebnis.titel)}` : e((x.ergebnis && x.ergebnis.text) || '')}</td>
            <td>${entfKnopf('auftraege', x.id, aus.has(x.id), `Auftrag „${name(x)}“ (${x.kunde.name})`)}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">keine</td></tr>'}
        </tbody></table>
        <p class="mut">Stand ${new Date(c.geladen).toLocaleString('de-DE')}${entferntHtml('auftraege', nAus, zeige)}</p>` : '<p class="mut">Noch nicht geladen.</p>'}`;
      const von = (...st) => liste.filter(x => st.includes(x.status)), fertig = von('erledigt', 'zurueckgezogen'), klaer = von('klaerung'), offen = liste.filter(x => !fertig.includes(x) && !klaer.includes(x));
      const n = l => c ? l.filter(x => !aus.has(x.id)).length : '?';
      return Menue.seite('auftraege', arg, 'Aufträge an Claude', [
        { id: 'offen', symbol: 'brief', titel: 'Offen', klein: 'noch nicht bearbeitet', marke: n(offen), html: tabelle(offen) },
        { id: 'klaerung', symbol: 'frage', titel: 'Klärung nötig', klein: 'Rückfrage von Claude', marke: n(klaer) ? [n(klaer), c ? 'fr-d' : ''] : 0, html: tabelle(klaer) },
        { id: 'erledigt', symbol: 'haken', titel: 'Erledigt', klein: 'mit Ergebnis', marke: n(fertig), html: tabelle(fertig) },
        { id: 'alle', symbol: 'liste', titel: 'Alle Aufträge', klein: 'nach Datum', marke: n(liste), html: tabelle(liste) }],
        '<div class="hint">Claude bearbeitet die Aufträge, wenn du im Chat „Aufträge abarbeiten“ schreibst, und trägt hier Status und Ergebnis ein.</div>');
    }
  };

  async function detail(id) {
    const { e, datumDE, uhr } = api;
    const j = await Drive.readJson(id);
    if (ckEdit === id) ckStand = j;
    Fst.zuruecksetzen(id);
    const a = await DB.setting('driveAuftraege');
    const zuDiesem = a ? a.liste.filter(x => x.begehung && x.begehung.fileId === id) : [];
    const beantwortet = j.checkliste.map(s => ({ ...s, punkte: s.punkte.filter(p => p.antwort || p.notiz) }));
    const offenePunkte = j.checkliste.reduce((n, s) => n + s.punkte.filter(p => !p.antwort && !p.notiz).length, 0);
    return `
      <p><a href="#dbeg">← Begehungen</a></p>
      <div class="row"><h2 class="grow">${e(j.kunde.name)}</h2>
        <span class="badge ${j.kunde.typ === 'ind' ? 'ind' : ''}">${j.kunde.typ === 'ind' ? 'Individual-Kunde' : 'ASD ' + e(j.kunde.nr || '')}</span></div>
      <div class="dgrid">
        <div class="card"><h3>Begehung</h3>
          <table class="kv"><tbody>
            <tr><td>Datum</td><td>${datumDE(j.datum)}</td></tr>
            <tr><td>Zeit</td><td>${uhr(j.beginn)} bis ${uhr(j.ende) || '<span class="badge warn">Ende fehlt</span>'} ${dauer(j.beginn, j.ende)}</td></tr>
            <tr><td>Anlass</td><td>${e(j.anlass || '')}</td></tr>
            <tr><td>Teilnehmer</td><td>${e(j.teilnehmer || '')}</td></tr>
            <tr><td>Bereiche</td><td>${e((j.bereiche || []).join(', '))}</td></tr>
            <tr><td>Übertragen</td><td>${new Date(j.uebertragen).toLocaleString('de-DE')}</td></tr>
          </tbody></table>
        </div>
        <div class="card"><h3>Aufträge an Claude</h3>
          ${Object.entries(AUFTRAGSTYPEN).map(([k, t]) => {
            const da = zuDiesem.find(x => x.typ === k);
            return `<div class="auf"><div class="grow"><b>${e(t.name)}</b><div class="mut">${e(t.kurz)}</div></div>
              ${da ? `<span class="badge ${da.status === 'erledigt' ? 'ok' : ''}">${e(STATUS_TXT[da.status] || da.status)}</span>`
                   : `<button class="btn" data-act="auftrag" data-typ="${k}" data-id="${e(id)}">anlegen</button>`}</div>`;
          }).join('')}
          ${(j.checklisten || []).length || (j.fotos || []).length ? '<p class="mut">Bericht, GfB und Betriebsanweisungen übernehmen die Liste „Mängel und Feststellungen“ und die Fotoauswertung. Vorschläge aus Fotos sind im Entwurf gekennzeichnet, bis du sie bestätigst.</p>' : ''}
          ${Kopf.wahl(j.kopf, 'id="aufKopf"', '', { titel: 'Dokumentenkopf für den Begehungsbericht' })}
          <label class="f" style="margin-top:8px"><span>Hinweis an Claude zum nächsten Auftrag (optional)</span><input type="text" id="aufHinweis"></label>
        </div>
      </div>
      ${j.notizen ? `<div class="card"><h3>Allgemeine Notizen</h3><p style="white-space:pre-wrap;overflow-wrap:anywhere">${e(j.notizen)}</p></div>` : ''}
      ${await Fst.block(id, j)}
      <h3>Fotos (${(j.fotos || []).length})</h3>
      <div class="photos dphotos">${(j.fotos || []).map(f => `<button type="button" class="ph" data-act="fotoGross" data-id="${e(f.driveId)}">
        <img alt="${e(f.bereich)} ${f.nr}" data-drive="${e(f.driveId)}"><span class="cap">${e(f.bereich)} ${f.nr} · ${new Date(f.aufgenommen).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span></button>`).join('')}</div>
      ${window.ablageHtml ? window.ablageHtml(j.ablage) : ''}
      <div class="row" style="margin-top:14px"><h3 class="grow">Checkliste ${ckEdit === id ? '' : `<span class="mut">(${offenePunkte} Punkte ohne Angabe ausgeblendet)</span>`}</h3>
        ${ckEdit === id ? `<button class="btn" data-act="ckAbbr">Abbrechen</button><button class="btn pri" data-act="ckSpeichern" data-id="${e(id)}">Speichern und Word neu erzeugen</button>`
          : `<button class="btn" data-act="ckBearb" data-id="${e(id)}">Checkliste bearbeiten</button>`}</div>
      ${ckEdit === id ? j.checkliste.map((s, si) => `<div class="card"><h3>${e(s.abschnitt)}</h3><table class="kv"><tbody>
        ${s.punkte.map((p, pi) => `<tr><td>${e(p.frage)}</td><td>
          ${p.typ === 'jnn' ? `<select data-dck="${si}.${pi}">${['', 'ja', 'nein', 'NV'].map(o => `<option ${p.antwort === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`
            : `<input type="${p.typ === 'zahl' ? 'number' : p.typ === 'datum' ? 'date' : 'text'}" data-dck="${si}.${pi}" value="${e(p.antwort || '')}">`}
          <input type="text" placeholder="Notiz" data-dckn="${si}.${pi}" value="${e(p.notiz || '')}" style="margin-top:4px"></td></tr>`).join('')}
      </tbody></table></div>`).join('')
      : (beantwortet.filter(s => s.punkte.length).map(s => `<div class="card"><h3>${e(s.abschnitt)}</h3><table class="kv"><tbody>
        ${s.punkte.map(p => `<tr><td>${e(p.frage)}</td><td>${p.typ === 'datum' && p.antwort ? datumDE(p.antwort) : e(p.antwort)}${p.notiz ? `<div class="mut">${e(p.notiz)}</div>` : ''}</td></tr>`).join('')}
      </tbody></table></div>`).join('') || '<p class="mut">Keine Angaben.</p>')}
      ${(j.checklisten || []).length ? `<h3>Checklisten aus myASI (${j.checklisten.length})</h3>${j.checklisten.map(c => `<div class="card"><h3>${e(c.name)} <span class="mut">${e(c.art)} · ${c.beantwortet}/${c.fragenGesamt} beantwortet · ${c.fragen.filter(f => f.mangel).length} Mängel</span>
        ${c.docxId ? ` <a href="https://drive.google.com/file/d/${e(c.docxId)}/view" target="_blank" rel="noopener">Word ↗</a> ${Pdf.knopf(c.docxId)}` : ''}</h3>
        <table class="kv"><tbody>${c.fragen.map(f => `<tr class="${f.mangel ? 'mangel' : ''}"><td>${f.nr ? e(f.nr) + ' ' : ''}${e(f.frage)}${f.abschnitt ? `<div class="mut">${e(f.abschnitt)}</div>` : ''}</td>
          <td>${f.mangel ? '<span class="badge warn">Mangel</span> ' : ''}${e([f.antwort, ...f.optionen, f.angabe].filter(Boolean).join(' · '))}${f.bemerkung ? `<div class="mut">${e(f.bemerkung)}</div>` : ''}${f.fotos.length ? `<div class="mut">Foto ${e(f.fotos.join(', '))}</div>` : ''}${f.mangel && f.massnahmeVorlage ? `<div class="mut">Maßnahme laut Vorlage: ${e(f.massnahmeVorlage)}</div>` : ''}</td></tr>`).join('') || '<tr><td class="mut">keine Angaben</td></tr>'}</tbody></table></div>`).join('')}` : ''}
      ${(j.sdb || []).length ? `<h3>Sicherheitsdatenblätter</h3><div class="card">${j.sdb.map(s => `<div>${e(s.produkt || s.datei)}</div>`).join('')}</div>` : ''}
      <div id="lightbox" hidden><button type="button" class="btn" data-act="lbZu">Schließen</button><img alt=""></div>`;
  }

  async function bilderLaden() {
    const imgs = [...document.querySelectorAll('img[data-drive]')];
    for (const img of imgs) {
      const id = img.dataset.drive;
      try {
        if (!blobCache.has(id)) blobCache.set(id, URL.createObjectURL(await Drive.blob(id)));
        if (img.isConnected) img.src = blobCache.get(id);
      } catch (err) { console.warn(err); }
    }
  }

  // zusatz: weitere Felder des Auftrags (js/wf.js), dann gelten die Eingabefelder der Seite nicht. Liefert die Kennung des Auftrags.
  async function auftragAnlegen(typ, begId, zusatz = null) {
    const j = await Drive.readJson(begId);
    const t = AUFTRAGSTYPEN[typ];
    if (t.nurAsd && j.kunde.typ !== 'asd') throw new Error('Nur für ASD-Kunden.');
    const hinweis = zusatz ? zusatz.hinweis || '' : (document.getElementById('aufHinweis') || {}).value || '';
    const jetzt = new Date().toISOString();
    const auftrag = {
      format: 'mg-asi-auftrag/1', id: DB.id('a'), typ, erstellt: jetzt, status: 'offen',
      kunde: j.kunde, begehung: { fileId: begId, datum: j.datum, beginn: j.beginn || null, ...(j.kennung ? { kennung: j.kennung } : {}) },
      hinweis: hinweis.trim(), ...(typ === 'bericht' ? { kopf: Kopf.art((document.getElementById('aufKopf') || {}).value || j.kopf) } : {}), ...(j.notizen ? { notizen: j.notizen } : {}),
      regeln: j.kunde.typ === 'ind'
        ? 'Individual-Kunde: keine Übertragung nach myASI, Ablage nur im Kundenordner unter myASI/Individual_Kunden oder myASI/SVG_SiGeKo.'
        : 'ASD-Kunde: nach myASI nur nach ausdrücklichem Ja im Chat, je Vorgang.',
      ergebnis: null,
      ...(await Fst.fuerAuftrag(typ, begId, j))
    };
    if (zusatz) { const { hinweis: _, ...rest } = zusatz; Object.assign(auftrag, rest); }
    await auftragSpeichern(auftrag);
    api.toast(`Auftrag „${t.name}“ angelegt.`);
    return auftrag.id;
  }
  async function auftragSpeichern(auftrag) {
    const o = await ordner(), { typ, kunde: { nr, name: kn }, erstellt } = auftrag;
    const name = `Auftrag_${erstellt.slice(0, 10)}_${typ}_${(nr || kn).replace(/[\/\\:*?"<>|]/g, '_')}_${auftrag.id}.json`;
    await Drive.upload(name, 'application/json', new Blob([JSON.stringify(auftrag, null, 2)], { type: 'application/json' }), o.auf);
    await auftraegeLaden(true);
  }

  async function aktion(t) {
    if (await Fst.aktion(t)) return true;
    switch (t.dataset.act) {
      case 'entf': {
        const { art, id, titel } = t.dataset, an = t.dataset.an === '1';
        if (an) {
          const c = art === 'auftraege' && await DB.setting('driveAuftraege'), a = c && c.liste.find(x => x.id === id);
          if (!Vorgang.entfernenOk({ was: titel, imDrive: true, ueberall: true,
            zusatz: a && !['erledigt', 'zurueckgezogen'].includes(a.status) ? 'Achtung: Der Auftrag ist noch nicht erledigt. Entfernen zieht ihn nicht zurück, bei „Aufträge abarbeiten“ wird er trotzdem bearbeitet.' : '' })) return true;
        }
        const drive = await entfernen(art, id, an);
        api.toast((an ? 'Aus der App entfernt.' : 'Wieder in der Liste.') + (drive ? '' : ' Für die anderen Geräte bitte noch abgleichen.'), 5000);
        await api.render(); return true;
      }
      case 'zeigeAus': await DB.setting('zeigeAus_' + t.dataset.art, !(await zeigeWeg(t.dataset.art))); await api.render(); return true;
      case 'auftrag': t.disabled = true; await auftragAnlegen(t.dataset.typ, t.dataset.id); return api.render();
      case 'ckBearb': ckEdit = t.dataset.id; return api.render();
      case 'ckAbbr': ckEdit = null; return api.render();
      case 'ckSpeichern': {
        if (!Vorgang.bestaetigen('Checkliste')) return true;
        t.disabled = true;
        try {
          const id = t.dataset.id, mod = (await Drive.meta(id, 'id,modifiedTime')).modifiedTime, j = await Drive.readJson(id);
          const werte = x => Object.fromEntries(x.checkliste.flatMap(a => a.punkte).map(p => [p.id, { antwort: p.antwort || '', notiz: p.notiz || '' }]));
          const basis = werte(ckStand), hier = werte(ckStand), fragen = Object.fromEntries(ckStand.checkliste.flatMap(a => a.punkte).map(p => [p.id, p.frage]));
          document.querySelectorAll('[data-dck],[data-dckn]').forEach(el => { const [a, b] = (el.dataset.dck || el.dataset.dckn).split('.').map(Number); hier[ckStand.checkliste[a].punkte[b].id][el.dataset.dck ? 'antwort' : 'notiz'] = el.value; });
          // Seit dem Öffnen des Formulars auf einem anderen Gerät geändert: zusammenführen, bei demselben Feld fragen
          const r = Schutz.mischen(basis, hier, werte(j));
          if (r.konflikte.length) {
            const wahl = await Schutz.fragen('Die Checkliste', r.konflikte, p => `${fragen[p[0]] || p[0]}${p[1] === 'notiz' ? ' (Notiz)' : ''}`);
            if (!wahl) { t.disabled = false; return true; }
            r.wert = Schutz.waehlen(r.wert, r.konflikte, wahl);
          }
          for (const p of j.checkliste.flatMap(a => a.punkte)) Object.assign(p, { antwort: '', notiz: '' }, r.wert[p.id]);
          j.geaendert = new Date().toISOString();
          const dir = (j.ablage && j.ablage.begehung && j.ablage.begehung.ordnerId) || await Drive.parents(id);
          const hhmm = j.kennung ? j.kennung : j.beginn ? new Date(j.beginn).toTimeString().slice(0, 5).replace(':', '') : 'ohneZeit';
          const docxId = await Drive.upload(`Checkliste_${j.datum}_${hhmm}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await Docx.checkliste(j), dir,
            (j.ablage && j.ablage.checklisteDocx) || ((await Drive.findFile(`Checkliste_${j.datum}_${hhmm}.docx`, dir)) || {}).id || undefined);
          const pfad = `myASI/${j.kunde.typ === 'ind' ? CONFIG.indFolder + '/' + j.kunde.name : CONFIG.asdFolder + '/' + j.kunde.nr + '_' + j.kunde.name}/040_Begehungen/${j.datum}`;
          j.ablage = { ...(j.ablage || { begehung: { pfad, ordnerId: dir } }), checklisteDocx: docxId };
          await Drive.upload(null, 'application/json', new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' }), dir, id, mod);
          ckEdit = null; api.toast('Checkliste gespeichert, Word-Datei aktualisiert.');
        } catch (err) { console.error(err); api.toast(`Nicht gespeichert, deine Eingaben stehen noch hier. ${err.message || err}`, 7000); t.disabled = false; return true; }
        return api.render();
      }
      case 'fotoGross': {
        const lb = document.getElementById('lightbox'); const id = t.dataset.id;
        lb.querySelector('img').src = blobCache.get(id) || ''; lb.hidden = false; return true;
      }
      case 'lbZu': document.getElementById('lightbox').hidden = true; return true;
    }
    return false;
  }

  function init(a) {
    api = a;
    Fst.init(a);
    document.getElementById('claudeLink').addEventListener('click', claudeLinkKlick);
    const desk = () => document.documentElement.classList.toggle('desk', window.innerWidth >= 900);
    desk(); window.addEventListener('resize', desk);
    document.addEventListener('click', ev => {
      if (ev.target.closest('button,a')) return;
      const tr = ev.target.closest('tr[data-href]'); if (tr) location.hash = tr.getAttribute('data-href').slice(1);
    });
  }

  const auftragName = typ => (AUFTRAGSTYPEN[typ] || WEITERE_TYPEN[typ] || {}).name || '';
  return { views, aktion, init, module: MODULE, auftragName, nachRender: bilderLaden, istDesk: () => window.innerWidth >= 900, begehungenLaden, auftraegeLaden, claudeLinkLaden, claudeLinkZeigen, ansichtLaden, ausblenden, geloescht, geloeschtVerbergen, adresse, entfernen, entfernt, entferntHtml, entfKnopf, zeigeWeg, auftragZu, auftragAnlegen, auftragSpeichern };
})();
