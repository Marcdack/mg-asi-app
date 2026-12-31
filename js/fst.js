// Feststellungen aus den Mängeln der Checklisten (Desktop, Begehung im Detail).
// In den myASI-Checklisten markierte Mängel werden hier zu Feststellungen: Titel, Code P1–P4/NV, Maßnahmen (T/O/P/S, mehrere),
// vorgeschlagener GfB-Faktor (myASI-Matrix 1.1–11.10) und BA-Vorschlag mit Farbe nach Masterregelwerk V3 (BA.farbe).
// Ablage: Feststellungen_<Datum>_<Kennung>.json (Kennung = HHMM, bei gleicher Uhrzeit HHMM-2, siehe app.js) neben der Begehungsdatei. Eigene Datei, damit ein erneuter Abgleich vom Handy
// (überschreibt Begehung_*.json) die Bearbeitung am Desktop nicht löscht. Die Aufträge Bericht, GfB und Betriebsanweisungen
// bekommen die Liste mit (Format mg-asi-feststellungen/1) und zusätzlich fertig umgesetzt in das jeweilige Zielformat.
// Vor Ort erfasste Feststellungen (js/vof.js, quelle 'vorort') stehen am Anfang der Liste, mit Zuständigem und Frist.
// Die App bewertet nichts selbst: Faktor, Code und Farbe sind Vorschläge per Stichwort, EW/ES legt Claude bzw. Marco fest.
// Fotoauswertung: Claude legt beim Bearbeiten eines Auftrags Fotoauswertung_<Datum>_<HHMM>.json (mg-asi-fotoauswertung/1) neben die
// Begehungsdatei. Jeder Punkt daraus steht hier als Vorschlag (quelle 'foto') und geht wie die Mängel in Bericht, GfB und BA, bis zur
// Bestätigung gekennzeichnet. art 'gefaehrdung' = erkennbare Gefährdung ohne Mangel, sie geht nur in die GfB (und in BA-Vorschläge).
const Fst = (() => {
  let api;
  let cur = null;          // { begId, liste, geaendert }
  const offen = new Set(); // aufgeklappte Einträge (Schlüssel)

  const FAKTOREN = [
    ['1.1', 'ungeschützt bewegte Maschinenteile'], ['1.2', 'Teile mit gefährlichen Oberflächen'], ['1.3', 'bew. Transport- u. Arbeitsmittel'], ['1.4', 'unkontrolliert bewegte Teile'],
    ['1.5', 'Stolpern, Rutschen, Stürzen, Umknicken'], ['1.6', 'Absturz'], ['1.7', 'sonstige mech. Gefährdungen'],
    ['2.1', 'Elektrischer Schlag'], ['2.2', 'Lichtbögen'], ['2.3', 'Elektrostatische Aufladung'], ['2.4', 'Freileitungen, Starkstromanlagen'],
    ['3.1', 'Hautkontakt'], ['3.2', 'Einatmen'], ['3.3', 'Verschlucken'], ['3.4', 'physikalchemische Reaktion'], ['3.5', 'Gefahrgutbeförderung'],
    ['4.1', 'Infektionsgefährdung'], ['4.2', 'Mikroorganismen (z.B. Schimmelpilz)'],
    ['5.1', 'brennbare Stoffe (alle Klassen)'], ['5.2', 'Explosionsfähige Atmosphäre'], ['5.3', 'Explosivstoffe'], ['5.4', 'Mängel bei der Brandbekämpfung'],
    ['6.1', 'heiße Medien, Oberflächen'], ['6.2', 'kalte Medien, Oberflächen'],
    ['7.1', 'Lärm'], ['7.2', 'Ultraschall, Infraschall'], ['7.3', 'Ganzkörpervibrationen'], ['7.4', 'Hand-Arm-Vibration'], ['7.5', 'nicht ionisierende Strahlung (z.B. Laser)'],
    ['7.6', 'ionisierende Strahlung'], ['7.7', 'elektromagnetische Felder'], ['7.8', 'Unter- oder Überdruck'],
    ['8.1', 'Klima (innen, außen)'], ['8.2', 'Beleuchtung, Licht'], ['8.3', 'Ersticken, Ertrinken'], ['8.4', 'Flucht- und Verkehrswege'], ['8.5', 'Arbeitsplatz, ~umgebung, ~ergonomie'],
    ['8.6', 'Verhalten in Notfällen'], ['8.7', 'fehlende Motivation zum Arbeitsschutz'], ['8.8', 'Mängel an PSA'], ['8.9', 'Arbeitsstätte'],
    ['9.1', 'schwere dynamische Arbeit'], ['9.2', 'einseitige dynamische Arbeit'], ['9.3', 'Zwangshaltung, Haltearbeit'], ['9.4', 'Kombinationen aus statischer und dynamischer Arbeit'],
    ['10.1', 'Arbeitsaufgabe (Routine, Qualifikation)'], ['10.2', 'Arbeitsorganisation, (z.B. Stress)'], ['10.3', 'soziale Bindungen (Mobbing)'], ['10.4', 'Arbeitsumgebung (z.B. Klima)'], ['10.5', 'Suchtmittel'],
    ['11.1', 'Menschen (z.B. Überfall)'], ['11.2', 'Tiere (z.B. Bisse)'], ['11.3', 'Pflanzen, pflanzl. Produkte'], ['11.4', 'Verwendung von Fahrzeugen'], ['11.5', 'Telekommunikationsmittel'],
    ['11.6', 'Sozialvorschriften'], ['11.7', 'Gefährdungen durch Arbeitsmittel'], ['11.8', 'Gefährdungen durch Fahrtätigkeiten'], ['11.9', 'Arbmed. Vorsorge'], ['11.10', 'Besch.beschränk.']
  ];
  const FNAME = Object.fromEntries(FAKTOREN);

  // Stichwortregeln für den Faktor-Vorschlag, erste passende gewinnt (spezifische zuerst).
  // Geprüft wird zuerst Frage + Bemerkung, erst danach Listenname + Abschnitt.
  const FREGELN = [
    [/explosi|ex-bereich|ex-zone|atex/, '5.2'],
    [/feuerlösch|löschmittel|löschdecke|brandschutz|brandmelde|rauchmelder|brandschutzhelfer|feuerwehr|brandschutzordnung|brandabschnitt|brandschutztür/, '5.4'],
    [/entzündbar|brennbar|lösemittel|benzin|gasflasche|flüssiggas|druckgas/, '5.1'],
    [/gefahrgut/, '3.5'],
    [/einatm|staub|dampf|rauch|absaug|atemschutz|aerosol|abgas/, '3.2'],
    [/gefahrstoff|sicherheitsdatenblatt|chemikal|reinigungsmittel|ätzend|hautschutz|substitution/, '3.1'],
    [/biostoff|biolog|infekt|keim|legionell|abwasser|fäkal|blut/, '4.1'],
    [/schimmel/, '4.2'],
    [/absturz|leiter|tritt|podest|geländer|dach|bühne|höher gelegen|absturzsicher/, '1.6'],
    [/stapler|flurförder|hubwagen|kran|ladungssicher|ladung|regalbedien|transportmittel/, '1.3'],
    [/schutzeinrichtung|schutzhaube|verdeckung|bewegte maschinenteile|einzug|quetsch|scher|walze|not-halt|nothalt|maschine/, '1.1'],
    [/schnitt|messer|scharfkant|spitz/, '1.2'],
    [/regal|herabfall|umstürz|lagerung|stapel/, '1.4'],
    [/stolper|rutsch|sturz|fußboden|bodenbelag|treppe|stufe|umknick/, '1.5'],
    [/elektr|steckdose|kabel|verlängerung|mehrfachsteck|verteiler|spannung|ortsveränderlich|dguv vorschrift 3|dguv v3/, '2.1'],
    [/heiß|verbrenn|verbrüh|thermisch/, '6.1'],
    [/kälte|kühlhaus|tiefkühl|frost/, '6.2'],
    [/lärm|gehörschutz/, '7.1'],
    [/vibration/, '7.4'],
    [/laser|uv-|strahlung/, '7.5'],
    [/flucht|rettungsweg|notausgang|notausstieg|verkehrsweg|sicherheitskennzeichn|sicherheitsbeleucht/, '8.4'],
    [/erste hilfe|ersthelfer|notfall|alarm|verbandkasten|sanitätsraum|rettungskette|unfallanzeige|verbandbuch/, '8.6'],
    [/psa|schutzausrüstung|schutzhandschuh|schutzbrille|sicherheitsschuh|warnweste|schutzhelm|schutzkleidung/, '8.8'],
    [/beleucht|licht|blend/, '8.2'],
    [/klima|raumtemperatur|temperatur|lüftung|zugluft/, '8.1'],
    [/bildschirm|ergonom|homeoffice|bürostuhl|arbeitsplatzgestalt|sitzarbeit/, '8.5'],
    [/heben|tragen|manuelle handhabung|lastenhandhabung/, '9.1'],
    [/zwangshaltung|haltearbeit|überkopf/, '9.3'],
    [/psychisch|stress|arbeitszeit|pausen|überlastung|arbeitsorganisation/, '10.2'],
    [/sucht|alkohol|drogen/, '10.5'],
    [/überfall|gewalt|aggress|bedrohung/, '11.1'],
    [/vorsorge|arbeitsmedizin|betriebsarzt|betriebsärzt/, '11.9'],
    [/jugendlich|jarbschg|mutterschutz|muschg|schwanger|stillend|beschäftigungsverbot|beschäftigungsbeschränk/, '11.10'],
    [/dienstwagen|dienstfahrt|fahrtätigkeit|lkw|pkw|kraftfahrer|fahrzeug/, '11.8'],
    [/prüfung|prüffrist|prüfplakette|prüfnachweis|arbeitsmittel|befähigte person/, '11.7'],
    [/sanitär|toilette|pausenraum|umkleide|waschraum|arbeitsstätte|arbeitsraum/, '8.9'],
    [/unterweis|betriebsanweisung|gefährdungsbeurteilung|bestell|sicherheitsbeauftragt|fachkraft für arbeitssicherheit|arbeitsschutzausschuss|asa|organisation|verantwortlich|delegation|pflichtenübertrag/, '8.7']
  ];
  const CODES = ['P1', 'P2', 'P3', 'P4', 'NV'];
  const CODE_TXT = { P1: 'Sofortmaßnahme', P2: 'hohe Priorität', P3: 'mittlere Priorität', P4: 'Verbesserung', NV: 'nicht verifiziert' };
  const KATS = { T: 'technisch', O: 'organisatorisch', P: 'personenbezogen', S: 'Substitution' };
  const BA_TYP = { Rot: 'Gefahrstoff', 'Rot-AV': 'Tätigkeit (Gefahrstoff)', Blau: 'Maschine/Arbeitsmittel', Gelb: 'Tätigkeit', 'Grün': 'PSA', Violett: 'Biostoff', Grau: 'Allgemein' };

  const klein = s => String(s || '').toLowerCase();
  function faktorVorschlag(f, liste) {
    const a = klein([f.frage, f.bemerkung, f.angabe].join(' ')), b = klein([liste, f.abschnitt].join(' '));
    for (const txt of [a, b]) for (const [re, nr] of FREGELN) if (re.test(txt)) return nr;
    return '';
  }
  function katVorschlag(text) {
    const t = klein(text);
    if (/ersetz|substitu/.test(t)) return 'S';
    if (/\bpsa\b|schutzausrüstung|schutzbrille|handschuh|gehörschutz|atemschutz|sicherheitsschuh|tragen lassen/.test(t)) return 'P';
    if (/anbring|install|einbau|montier|nachrüst|kennzeichn|austausch|reparier|instand|befestig|sichern|beschaff|aufstell/.test(t)) return 'T';
    return 'O';
  }
  const schluessel = (c, f) => `${c.id}|${f.nr || ''}|${String(f.frage || '').slice(0, 80)}`;
  const kurz = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 2).replace(/\s+\S*$/, '') + ' …' : s; };

  function ausMangel(c, f) {
    const titel = kurz(f.frage, 80);
    const beob = [f.antwort ? `Antwort in der Checkliste: ${f.antwort}` : '', ...f.optionen, f.angabe, f.bemerkung].filter(Boolean).join('. ');
    const m = f.massnahmeVorlage ? [{ kat: katVorschlag(f.massnahmeVorlage), text: f.massnahmeVorlage }] : [];
    return {
      key: schluessel(c, f), quelle: 'checkliste', liste: c.name, listeId: c.id, art: c.art, nr: f.nr || '', abschnitt: f.abschnitt || '',
      frage: f.frage, antwort: f.antwort || '', bemerkung: f.bemerkung || '', fotos: f.fotos || [], massnahmeVorlage: f.massnahmeVorlage || '',
      titel, feststellung: beob, code: /unklar|nicht beantwortet/i.test(f.antwort || '') ? 'NV' : 'P3', massnahmen: m,
      faktor: faktorVorschlag(f, c.name), ba: { an: /betriebsanweisung/i.test(f.frage + ' ' + f.bemerkung), gegenstand: '' }, aktiv: true
    };
  }

  // Vor Ort erfasste Feststellung (js/vof.js). „sofort“ hat Marco gewählt, daher P1. Ohne Notiz ist der Sachverhalt offen: NV.
  function ausVorOrt(x) {
    const notiz = String(x.notiz || ''), f = { frage: '', bemerkung: notiz, abschnitt: x.bereich || '' };
    return {
      key: 'vo|' + x.id, quelle: 'vorort', liste: '', listeId: '', art: '', nr: String(x.nr || ''), abschnitt: x.bereich || '', frage: '', antwort: '', bemerkung: notiz, fotos: x.fotos || [], massnahmeVorlage: '',
      titel: kurz(notiz.split(/\n|[.!?](?=\s)/)[0], 80) || `${x.bereich || 'Begehung'}: Notiz fehlt`, feststellung: notiz, code: x.sofort ? 'P1' : notiz ? 'P3' : 'NV', massnahmen: x.massnahme ? [{ kat: katVorschlag(x.massnahme), text: x.massnahme }] : [],
      faktor: faktorVorschlag(f, ''), ba: { an: /betriebsanweisung/i.test(notiz), gegenstand: '' }, wer: x.wer || '', frist: x.frist || '', aktiv: true
    };
  }

  function mangelListe(j) {
    const out = [];
    for (const x of j.feststellungen || []) out.push(ausVorOrt(x));
    for (const c of j.checklisten || []) for (const f of c.fragen || []) if (f.mangel) out.push(ausMangel(c, f));
    return out;
  }

  // ---------- Fotoauswertung von Claude ----------
  const skala = w => { const n = Number(w); return Number.isInteger(n) && n >= 1 && n <= 10 ? n : ''; };
  const texte = l => (Array.isArray(l) ? l : []).filter(x => typeof x === 'string' && x);
  function ausFoto(p) {
    return {
      key: 'foto|' + p.id, quelle: 'foto', art: p.art === 'gefaehrdung' ? 'gefaehrdung' : 'mangel', liste: '', listeId: '', nr: '', abschnitt: String(p.ort || ''), frage: '', antwort: '', bemerkung: '',
      fotos: texte(p.fotos), massnahmeVorlage: '', titel: kurz(p.titel, 80), feststellung: String(p.feststellung || ''), code: CODES.includes(p.code) ? p.code : 'NV',
      massnahmen: (Array.isArray(p.massnahmen) ? p.massnahmen : []).filter(m => m && m.text).map(m => ({ kat: KATS[m.kat] ? m.kat : 'O', text: String(m.text) })),
      faktor: FNAME[p.faktor] ? p.faktor : '', ew: skala(p.ew), es: skala(p.es), begruendung: String(p.begruendung || ''), klaeren: String(p.klaeren || ''),
      ba: { an: !!(p.ba && p.ba.an), gegenstand: String((p.ba && p.ba.gegenstand) || '') }, gleich: p.gleich || '', bestaetigt: false, aktiv: true
    };
  }
  const auswertungName = j => dateiName(j).replace('Feststellungen_', 'Fotoauswertung_');
  // null = keine Auswertung vorhanden. Bei mehreren gleichnamigen Dateien gilt die neueste (Claude kann Dateien nur neu anlegen).
  async function auswertungLesen(begId, j) {
    const dir = await ordnerVon(begId, j);
    const [f] = await Drive.list(`name='${Drive.esc(auswertungName(j))}' and '${Drive.esc(dir)}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc');
    if (!f) return null;
    const d = await Drive.readJson(f.id);
    if (d.format !== 'mg-asi-fotoauswertung/1' || (d.begehung && d.begehung.fileId && d.begehung.fileId !== begId)) throw new Error('Fotoauswertung passt nicht zu dieser Begehung');
    return { fileId: f.id, stand: d.stand || f.modifiedTime, fotos: (d.fotos || []).map(x => typeof x === 'string' ? x : x.datei), punkte: (d.punkte || []).filter(p => p && p.id).map(ausFoto) };
  }
  const offeneFotos = (j, a) => (j.fotos || []).map(f => f.datei).filter(n => !a || !a.fotos.includes(n));
  const vorschlag = x => x.quelle === 'foto' && !x.bestaetigt;
  // Zählt als offener Mangel (js/fri.js): unbestätigte Fotovorschläge und Gefährdungen ohne Mangel nicht
  const istMangel = x => x.aktiv && !vorschlag(x) && x.art !== 'gefaehrdung';

  // Gespeicherte bzw. bearbeitete Liste mit den aktuellen Mängeln zusammenführen:
  // neue Mängel kommen dazu, nicht mehr markierte fallen weg (außer selbst angelegte Feststellungen).
  // foto: Punkte der Fotoauswertung. Ohne Angabe bleiben die gespeicherten Fotopunkte, wie sie sind. Bestätigte und bearbeitete
  // Punkte ändert eine neue Auswertung nicht. Nennt ein Punkt in „gleich“ eine vorhandene Feststellung, ergänzt er nur diese.
  function zusammen(gesp, j, foto) {   // j: Begehungsdatei oder fertige Mängelliste (js/fri.js)
    const neu = Array.isArray(j) ? j : mangelListe(j), alt = new Map((gesp || []).map(x => [x.key, x]));
    const liste = neu.map(n => {
      const a = alt.get(n.key);
      return a ? { ...a, frage: n.frage, antwort: n.antwort, bemerkung: n.bemerkung, fotos: n.fotos, massnahmeVorlage: n.massnahmeVorlage, liste: n.liste } : n;
    });
    for (const a of gesp || []) if (a.quelle === 'manuell') liste.push(a);
    if (foto) {
      const fest = a => a.bestaetigt || a.bearbeitet, ziel = new Map(liste.map((x, i) => [x.key, i]));
      for (const x of liste) delete x.ausFoto;
      for (const p of foto) {
        const a = alt.get(p.key), i = ziel.get(p.gleich);
        if (i !== undefined && !(a && fest(a))) {
          const v = liste[i].ausFoto;   // mehrere Fotopunkte zu einer Feststellung: Fotos sammeln, Einstufung des ersten behalten
          liste[i] = { ...liste[i], ausFoto: v ? { ...v, fotos: [...new Set([...v.fotos, ...p.fotos])] } : { id: p.key, text: p.feststellung, fotos: p.fotos, ew: p.ew, es: p.es, massnahmen: p.massnahmen, begruendung: p.begruendung, klaeren: p.klaeren } };
        } else liste.push(a ? (fest(a) ? a : { ...p, aktiv: a.aktiv }) : p);
      }
      for (const a of gesp || []) if (a.quelle === 'foto' && fest(a) && !foto.some(p => p.key === a.key)) liste.push(a);
    } else for (const a of gesp || []) if (a.quelle === 'foto') liste.push(a);
    const weg = (gesp || []).filter(a => !['manuell', 'foto'].includes(a.quelle) && !neu.some(n => n.key === a.key)).length;
    return { liste, weg };
  }

  const dateiName = j => `Feststellungen_${j.datum}_${j.kennung ? j.kennung : j.beginn ? new Date(j.beginn).toTimeString().slice(0, 5).replace(':', '') : 'ohneZeit'}.json`;
  async function ordnerVon(begId, j) { return (j.ablage && j.ablage.begehung && j.ablage.begehung.ordnerId) || Drive.parents(begId); }

  // Eine neue Fotoauswertung kann eintreffen, während die Begehung offen ist: höchstens einmal je Minute nachsehen, vor Aufträgen immer
  async function auswertungHolen(c, j, sofort) {
    if (!(j.fotos || []).length || (!sofort && Date.now() - (c.geprueft || 0) < 60000)) return c;
    c.geprueft = Date.now();
    try {
      const a = await auswertungLesen(c.begId, j); c.fotoFehler = '';
      if (a && (!c.foto || a.fileId !== c.foto.fileId || a.stand !== c.foto.stand)) { const z = zusammen(c.liste, j, a.punkte); c.liste = z.liste; if (c.basis) c.basis = Schutz.kopie(zusammen(c.basis, j, a.punkte).liste); c.foto = a; }
    } catch (err) { console.warn('Fotoauswertung nicht gelesen', err); c.fotoFehler = err.message || String(err); }
    return c;
  }
  async function laden(begId, j, sofort) {
    // Hier nichts geändert, aber auf einem anderen Gerät gespeichert: neu aus Drive lesen (höchstens einmal je Minute nachsehen)
    if (cur && cur.begId === begId && !cur.geaendert && cur.fileId && (sofort || Date.now() - cur.gesehen > 60000)) {
      try { cur.gesehen = Date.now(); if ((await Drive.meta(cur.fileId, 'id,modifiedTime')).modifiedTime !== cur.mod) cur = null; } catch (err) { console.warn('Feststellungen nicht geprüft', err); }
    }
    if (cur && cur.begId === begId) return auswertungHolen(cur, j, sofort);
    const entwurf = await DB.setting('fst_' + begId);
    let gesp = null, fileId = null, gespeichert = null, mod = null, basis = null;
    if (entwurf && entwurf.geaendert) { gesp = entwurf.liste; fileId = entwurf.fileId || null; gespeichert = entwurf.gespeichert || null; mod = entwurf.mod || null; basis = entwurf.basis || null; }
    else {
      try {
        const dir = await ordnerVon(begId, j), f = await Drive.findFile(dateiName(j), dir);
        if (f) { mod = (await Drive.meta(f.id, 'id,modifiedTime')).modifiedTime; const d = await Drive.readJson(f.id); gesp = d.liste || []; fileId = f.id; gespeichert = d.stand || null; }
      } catch (err) { console.warn('Feststellungen nicht gelesen', err); }
    }
    const z = zusammen(gesp, j);
    cur = { begId, liste: z.liste, weg: z.weg, fileId, gespeichert, geaendert: !!(entwurf && entwurf.geaendert), mod, gesehen: Date.now(), basis: basis || (entwurf && entwurf.geaendert ? null : Schutz.kopie(z.liste)) };
    return auswertungHolen(cur, j, true);
  }
  const entwurfSichern = () => cur && DB.setting('fst_' + cur.begId, { liste: cur.liste, fileId: cur.fileId, gespeichert: cur.gespeichert, geaendert: cur.geaendert, mod: cur.mod, basis: cur.basis });

  const LABEL = { titel: 'Titel', feststellung: 'Feststellung', code: 'Priorität', massnahmen: 'Maßnahmen', faktor: 'GfB-Faktor', ew: 'EW', es: 'ES', ba: 'Betriebsanweisung', aktiv: 'übernehmen', wer: 'Zuständig', frist: 'Frist', bestaetigt: 'bestätigt' };
  async function speichern(begId, j) {
    const c = await laden(begId, j);
    const dir = await ordnerVon(begId, j);
    // Inzwischen auf einem anderen Gerät gespeichert: zusammenführen, bei demselben Feld fragen
    if (!c.fileId) c.fileId = ((await Drive.findFile(dateiName(j), dir)) || {}).id || null;
    if (c.fileId) {
      const mod = (await Drive.meta(c.fileId, 'id,modifiedTime')).modifiedTime;
      if (mod !== c.mod) {
        const dort = zusammen((await Drive.readJson(c.fileId)).liste || [], j, c.foto ? c.foto.punkte : null).liste, r = Schutz.mischen(c.basis, c.liste, dort, ['ausFoto']);
        if (r.konflikte.length) {
          const alle = [...c.liste, ...dort], wahl = await Schutz.fragen('Die Liste der Feststellungen', r.konflikte, p => { const x = p[0] && alle.find(y => y.key === p[0].key); return `${(x && x.titel) || 'Feststellung'}, ${LABEL[p[1]] || p[1] || 'Eintrag'}`; });
          if (!wahl) throw new Error('Abgebrochen, es wurde nichts ersetzt');
          r.wert = Schutz.waehlen(r.wert, r.konflikte, wahl);
        }
        c.liste = r.wert; c.basis = Schutz.kopie(dort); c.mod = mod; c.geaendert = true; await entwurfSichern();
      }
    }
    const stand = new Date().toISOString();
    const daten = { format: 'mg-asi-feststellungen/1', begehung: { fileId: begId, datum: j.datum }, kunde: j.kunde, stand, liste: c.liste };
    c.fileId = await Drive.upload(dateiName(j), 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, c.fileId || undefined, c.fileId ? c.mod : null);
    c.gespeichert = stand; c.geaendert = false; c.mod = Drive.standNach(c.fileId); c.gesehen = Date.now(); c.basis = Schutz.kopie(c.liste);
    await DB.setting('fst_' + begId, null);
    return c;
  }

  // ---------- Umsetzung in die Zielformate ----------
  const nr2 = i => String(i + 1).padStart(2, '0');
  const alleFotos = x => [...new Set([...x.fotos, ...((x.ausFoto && x.ausFoto.fotos) || [])])];
  const massn = x => x.massnahmen.length ? x.massnahmen : (x.ausFoto && x.ausFoto.massnahmen) || [];   // Maßnahmen aus dem Foto nur, wenn noch keine eingetragen ist
  const wert = (x, k) => skala(x[k]) || skala(x.ausFoto && x.ausFoto[k]) || null;
  const BESTAETIGEN = 'Vorschlag, vor Ort zu bestätigen';
  const grundlage = x => x.quelle === 'foto' ? 'Begehung' : x.quelle === 'checkliste' ? `${/^checkliste/i.test(x.liste) ? '' : 'Checkliste '}${x.liste}${x.nr ? ' Nr. ' + x.nr : ''}` : 'Feststellung bei der Begehung';
  function baInfo(x) {
    const g = x.ba.gegenstand || x.titel;
    const fb = BA.farbe({ kopf: { gegenstand: g, taetigkeit: [x.titel, x.feststellung].join(' ') } });
    return { gegenstand: g, farbe: fb.vorlage, eindeutig: fb.eindeutig, grund: fb.grund + (fb.mehr ? ' ' + fb.mehr : ''), typ: BA_TYP[fb.vorlage] || 'Allgemein' };
  }
  function bericht(liste) {
    const akt = liste.filter(x => x.aktiv), mg = akt.filter(x => x.art !== 'gefaehrdung'), fNr = x => mg.includes(x) ? nr2(mg.indexOf(x)) : '';
    const feststellungen = mg.map(x => ({
      nr: fNr(x), fotos: alleFotos(x), ort: x.abschnitt || '', titel: kurz(x.titel, 80) || 'ohne Titel', feststellung: x.feststellung || x.frage || 'offen', bewertung: '',
      katalog_id: '', rg_manuell: '', code: x.code, begruendung: '', sicherheit: x.code === 'NV' ? 'niedrig' : 'mittel',
      sofort: x.code === 'P1' ? massn(x).map(m => m.text).join('; ') : '', dauerhaft: x.code === 'P1' ? '' : massn(x).map(m => m.text).join('; '),
      stop: [...new Set(massn(x).map(m => m.kat))].join(', '), verantwortlich: x.wer || '', frist: x.frist || '', verifikation: vorschlag(x) ? BESTAETIGEN : '', status: 'offen',
      quelle: grundlage(x), gfb_faktor: x.faktor || '', bestaetigt: !vorschlag(x)
    }));
    const ba_vorschlaege = akt.filter(x => x.ba.an).map((x, k) => {
      const b = baInfo(x), n = fNr(x), fotos = alleFotos(x);
      return { nr: String(k + 1), bezug: n, fotos, gegenstand: b.gegenstand, typ: b.typ, anlass: kurz(x.titel, 120), vorhanden: 'NV', beauftragt: 'nein',
        bemerkung: vorschlag(x) ? BESTAETIGEN : '', farbe: b.farbe, farbe_eindeutig: b.eindeutig, farbe_grund: b.grund, grundlage: [n ? 'F-' + n : 'GfB ' + (x.faktor || 'ohne Faktor'), fotos.join(', ')].filter(Boolean).join(' / '),
        was_fehlt: x.ba.gegenstand ? 'Betriebsanweisung' : 'Gegenstand der BA klären', prioritaet: x.code };
    });
    return { feststellungen, ba_vorschlaege };
  }
  function gfb(liste) {
    const fakt = new Map();
    for (const x of liste.filter(y => y.aktiv)) {
      const nr = x.faktor || 'ohne', ew = wert(x, 'ew'), es = wert(x, 'es'), f = x.ausFoto || x, fotos = alleFotos(x);
      if (!fakt.has(nr)) fakt.set(nr, []);
      fakt.get(nr).push({ key: x.key, text: [x.titel, x.feststellung].filter(Boolean).join(': '), ew, es, handlungsbedarf: x.art !== 'gefaehrdung' || (ew && es ? ew * es >= 10 : null),
        massnahmen: massn(x).map(m => ({ kat: m.kat, text: m.text })), grundlage: grundlage(x) + (fotos.length ? ', Foto ' + fotos.join(', ') : ''), begruendung: f.begruendung || '',
        klaeren: [vorschlag(x) ? BESTAETIGEN : '', ew && es ? '' : 'EW und ES festlegen', x.code === 'NV' ? 'Sachverhalt vor Ort klären' : '', f.klaeren].filter(Boolean).join('; '),
        code: x.code, art: x.art === 'gefaehrdung' ? 'gefaehrdung' : 'mangel', herkunft: x.quelle, bestaetigt: !vorschlag(x) });
    }
    return { faktoren: [...fakt].sort((a, b) => a[0].localeCompare(b[0], 'de', { numeric: true })).map(([nr, g]) => ({ nr, name: FNAME[nr] || 'Faktor noch zuordnen', gefaehrdungen: g })) };
  }

  // Für auftragAnlegen: aktuelle Liste (bearbeitet oder aus den Mängeln) sichern und passend zum Auftragstyp beilegen.
  async function fuerAuftrag(typ, begId, j) {
    if (!['bericht', 'gfb-entwurf', 'ba-vorschlaege'].includes(typ)) return {};
    const c = await laden(begId, j, true);
    if (c.fotoFehler) throw new Error('Die Fotoauswertung konnte nicht gelesen werden, Auftrag nicht angelegt: ' + c.fotoFehler);
    // Eine Auswertung für alle drei Aufträge. „offen“ sind Fotos, die noch nicht ausgewertet sind, Claude ergänzt sie.
    const offeneF = offeneFotos(j, c.foto);
    const foto = (j.fotos || []).length ? { fotoauswertung: { format: 'mg-asi-fotoauswertung/1', datei: auswertungName(j), ordnerId: await ordnerVon(begId, j), fileId: c.foto ? c.foto.fileId : null, stand: c.foto ? c.foto.stand : null, offen: offeneF,
      regel: 'Vorgehen nach ANWEISUNG_feststellungen.md, Abschnitt Fotoauswertung. Offene Fotos auswerten, alle Punkte in den Entwurf übernehmen, unbestätigte kennzeichnen.' } } : {};
    if (!c.liste.length) return foto;
    if (c.geaendert || !c.fileId) await speichern(begId, j);
    const basis = { ...foto, feststellungen: { format: 'mg-asi-feststellungen/1', fileId: c.fileId, datei: dateiName(j), stand: c.gespeichert, liste: c.liste.filter(x => x.aktiv) } };
    if (typ === 'bericht') return { ...basis, uebernahme: { ziel: 'Begehungsbericht V5 (Datenmodell 5.0)', ...bericht(c.liste) } };
    if (typ === 'gfb-entwurf') return { ...basis, uebernahme: { ziel: 'mg-asi-gfb-entwurf/1 (faktoren)', ...gfb(c.liste) } };
    return { ...basis, uebernahme: { ziel: 'BA-Vorschläge (Abschnitt 7 Begehungsbericht V5)', ba_vorschlaege: bericht(c.liste).ba_vorschlaege } };
  }

  // ---------- Ansicht ----------
  async function block(begId, j) {
    const { e } = api;
    const c = await laden(begId, j);
    if (!c.liste.length && !(j.checklisten || []).length && !(j.fotos || []).length && !(j.feststellungen || []).length) return '';
    const fotoId = Object.fromEntries((j.fotos || []).map(f => [f.datei, f.driveId]));
    const opt = (wert, liste) => liste.map(([v, t]) => `<option value="${e(v)}" ${v === wert ? 'selected' : ''}>${e(t)}</option>`).join('');
    const akt = c.liste.filter(x => x.aktiv), nBa = akt.filter(x => x.ba.an).length, nOhne = akt.filter(x => !x.faktor).length, nVor = akt.filter(vorschlag).length;
    const nF = (j.fotos || []).length, offenF = offeneFotos(j, c.foto).length;
    const fotoStand = !nF ? '' : c.fotoFehler ? '<span class="badge warn">Fotoauswertung nicht lesbar</span> ' + e(c.fotoFehler)
      : !c.foto ? `Die ${nF} Fotos sind noch nicht ausgewertet. Das macht Claude mit dem nächsten Auftrag Begehungsbericht, Gefährdungsbeurteilung oder Betriebsanweisungen.`
        : `Fotoauswertung vom ${new Date(c.foto.stand).toLocaleString('de-DE')}: ${nF - offenF} von ${nF} Fotos ausgewertet${nVor ? `, <span class="badge warn">${nVor} ${nVor === 1 ? 'Vorschlag' : 'Vorschläge'} zu bestätigen</span>` : ''}.`;
    const zahlen = w => [['', 'legt Claude fest'], ...Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)])].map(([v, t]) => `<option value="${v}" ${v === String(w || '') ? 'selected' : ''}>${t}</option>`).join('');
    const eintrag = (x, i) => {
      const b = x.ba.an ? baInfo(x) : null, an = s => x.aktiv ? `data-pf="${s}"` : '';   // nicht übernommene Einträge brauchen nichts
      return `<details class="fst ${x.aktiv ? '' : 'aus'}" data-fstkey="${e(x.key)}" ${offen.has(x.key) ? 'open' : ''}>
        <summary><span class="badge fst-${x.code}">${x.code}</span> <b>${e(x.titel || '(ohne Titel)')}</b>${vorschlag(x) ? ' <span class="badge warn">Fotovorschlag</span>' : ''}${x.art === 'gefaehrdung' ? ' <span class="badge">Gefährdung ohne Mangel</span>' : ''}
          <span class="mut">${x.faktor ? 'GfB ' + e(x.faktor) : 'GfB-Faktor fehlt'}${b ? ' · BA ' + e(b.farbe) : ''}${x.massnahmen.length ? ' · ' + x.massnahmen.length + ' Maßnahme(n)' : ' · keine Maßnahme'}${x.aktiv ? '' : ' · nicht übernehmen'}</span> ${x.aktiv ? Pflicht.sum('GF') : ''}</summary>
        <div class="fst-body">
          <p class="mut">${x.quelle === 'foto' ? `Aus der Fotoauswertung, ${x.bestaetigt ? 'bestätigt' : 'vor Ort nicht aufgenommen, bitte bestätigen'}${x.abschnitt ? ' · ' + e(x.abschnitt) : ''}${x.klaeren ? '<br>Vor Ort klären: ' + e(x.klaeren) : ''}` : x.quelle === 'checkliste' ? `${e(x.liste)}${x.nr ? ' · Nr. ' + e(x.nr) : ''}${x.abschnitt ? ' · ' + e(x.abschnitt) : ''}<br>Frage: ${e(x.frage)}${x.antwort ? ' · Antwort: ' + e(x.antwort) : ''}${x.bemerkung ? '<br>Bemerkung: ' + e(x.bemerkung) : ''}${x.massnahmeVorlage ? '<br>Maßnahme laut Vorlage: ' + e(x.massnahmeVorlage) : ''}` : x.quelle === 'vorort' ? `Vor Ort erfasst, Nr. ${e(x.nr)}${x.abschnitt ? ' · ' + e(x.abschnitt) : ''}${x.bemerkung ? '<br>Notiz: ' + e(x.bemerkung) : ''}` : 'Eigene Feststellung (nicht aus einer Checkliste)'}${x.ausFoto ? `<br>Ergänzt aus der Fotoauswertung: ${e(x.ausFoto.text)}${!x.massnahmen.length && x.ausFoto.massnahmen.length ? ' Vorgeschlagene Maßnahmen: ' + e(x.ausFoto.massnahmen.map(m => m.text).join('; ')) : ''}` : ''}</p>
          ${alleFotos(x).length ? `<div class="prthumbs">${alleFotos(x).map(n => fotoId[n] ? `<button type="button" class="ph" data-act="fotoGross" data-id="${e(fotoId[n])}"><img alt="${e(n)}" data-drive="${e(fotoId[n])}"></button>` : `<span class="mut">${e(n)}</span>`).join('')}</div>` : ''}
          <label class="f"><span>Titel (höchstens 80 Zeichen)</span><input type="text" maxlength="80" ${an('F')} data-fst="${i}.titel" value="${e(x.titel)}"></label>
          <label class="f"><span>Feststellung (Zustand bei der Begehung)</span><textarea rows="3" ${an('F')} data-fst="${i}.feststellung">${e(x.feststellung)}</textarea></label>
          <div class="row wrap">
            <label class="f grow"><span>Bewertung</span><select data-fst="${i}.code" data-neu="1">${opt(x.code, CODES.map(k => [k, k + ' ' + CODE_TXT[k]]))}</select></label>
            <label class="f grow"><span>GfB-Faktor (Vorschlag)</span><select ${an('F')} data-fst="${i}.faktor" data-neu="1"><option value="">noch zuordnen</option>${opt(x.faktor, FAKTOREN.map(([n, t]) => [n, n + ' ' + t]))}</select></label>
          </div>
          <div class="row wrap">
            <label class="f grow"><span>GfB: Eintrittswahrscheinlichkeit (EW)</span><select data-fst="${i}.ew" data-neu="1">${zahlen(wert(x, 'ew'))}</select></label>
            <label class="f grow"><span>GfB: Schadensschwere (ES)</span><select data-fst="${i}.es" data-neu="1">${zahlen(wert(x, 'es'))}</select></label>
          </div>
          ${wert(x, 'ew') && wert(x, 'es') ? `<p class="mut">RPZ ${wert(x, 'ew') * wert(x, 'es')}, Handlungsbedarf ab 10.${(x.ausFoto || x).begruendung ? ` Begründung des Vorschlags: ${e((x.ausFoto || x).begruendung)}` : ''}</p>` : ''}
          <div class="f" ${x.art === 'gefaehrdung' ? '' : an('G')} data-pfleer="${massn(x).some(m => (m.text || '').trim()) ? 0 : 1}"><span>Maßnahmen</span>
            ${x.massnahmen.map((m, mi) => `<div class="row fst-m"><select data-fst="${i}.m.${mi}.kat">${opt(m.kat, Object.entries(KATS).map(([k, t]) => [k, k + ' ' + t]))}</select>
              <input type="text" class="grow" data-neu="1" data-fst="${i}.m.${mi}.text" value="${e(m.text)}"><button type="button" class="btn del" data-act="fstMWeg" data-i="${i}" data-mi="${mi}">Entfernen</button></div>`).join('') || '<div class="mut">noch keine</div>'}
            <button type="button" class="btn" data-act="fstMNeu" data-i="${i}">+ Maßnahme</button>
            ${x.massnahmeVorlage && !x.massnahmen.some(m => m.text === x.massnahmeVorlage) ? `<button type="button" class="btn" data-act="fstMVorlage" data-i="${i}">+ Maßnahme laut Vorlage</button>` : ''}
          </div>
          ${x.art === 'gefaehrdung' ? '' : `<div class="row wrap"><label class="f grow"><span>Zuständig im Betrieb</span><input type="text" data-fst="${i}.wer" value="${e(x.wer || '')}"></label>
            <label class="f"><span>Frist (leer = nach Bewertung)</span><input type="date" data-fst="${i}.frist" value="${e(x.frist || '')}"></label></div>`}
          <label class="fst-ck"><input type="checkbox" data-fst="${i}.ba.an" data-neu="1" ${x.ba.an ? 'checked' : ''}> Betriebsanweisung vorschlagen</label>
          ${b ? `<label class="f"><span>Gegenstand der BA (Stoff, Maschine, Tätigkeit)</span><input type="text" ${an('F')} data-fst="${i}.ba.gegenstand" data-neu="1" value="${e(x.ba.gegenstand)}" placeholder="${e(x.titel)}"></label>
            <p class="mut">Farbe: <b>${e(b.farbe)}</b> (${e(b.typ)})${b.eindeutig ? '' : ' <span class="badge warn">mehrdeutig</span>'} · ${e(b.grund)}</p>` : ''}
          <div class="row"><label class="fst-ck grow"><input type="checkbox" data-fst="${i}.aktiv" data-neu="1" ${x.aktiv ? 'checked' : ''}> ${x.art === 'gefaehrdung' ? 'in GfB und BA-Vorschläge übernehmen' : 'in Bericht, GfB und BA-Vorschläge übernehmen'}</label>
            ${x.quelle === 'foto' && x.aktiv ? `<button type="button" class="btn" data-act="fstJa" data-i="${i}">${x.bestaetigt ? 'Bestätigung zurücknehmen' : 'Bestätigen'}</button>` : ''}
            ${x.quelle === 'manuell' ? `<button type="button" class="btn del" data-act="fstWeg" data-i="${i}">Entfernen</button>` : ''}</div>
        </div></details>`;
    };
    return `<div class="card fst-card"><div class="row"><h3 class="grow">Mängel und Feststellungen (${akt.length}) <span class="mut">für Bericht, GfB und Betriebsanweisungen</span></h3>
        <button class="btn" data-act="fstNeu">+ Feststellung</button>
        <button class="btn" data-act="fstSpeichern" data-id="${e(begId)}">Speichern & abgleichen</button></div>
      <p class="mut">${c.liste.length ? `${akt.length} übernommen, davon ${nBa} mit BA-Vorschlag${nOhne ? `, <span class="badge warn">${nOhne} ohne GfB-Faktor</span>` : ''}.` : (j.checklisten || []).length ? 'In den Checklisten ist noch kein Mangel markiert.' : 'Noch keine Feststellungen.'}
        ${c.geaendert ? ' <span class="badge warn">Änderungen noch nicht in Drive</span>' : c.gespeichert ? ` Stand in Drive: ${new Date(c.gespeichert).toLocaleString('de-DE')}.` : ' Noch nicht in Drive gespeichert, übernommen aus der Begehung.'}
        ${c.weg ? ` ${c.weg} früher übernommene Mängel sind in der Begehung nicht mehr enthalten und wurden herausgenommen.` : ''}
        Faktor, Bewertung und Farbe sind Vorschläge. Die Aufträge nehmen diese Liste mit.</p>
      ${fotoStand ? `<p class="mut">${fotoStand}</p>` : ''}
      ${c.liste.map(eintrag).join('')}
      ${c.liste.length ? `<p><button class="btn" data-act="fstNeuAufbau" data-id="${e(begId)}">Aus der Begehung neu aufbauen</button></p>` : ''}</div>`;
  }

  function setzen(i, pfad, wert) {
    const x = cur.liste[i]; if (!x) return;
    const p = pfad.split('.');
    if (p[0] === 'm') x.massnahmen[+p[1]][p[2]] = wert;
    else if (p[0] === 'ba') x.ba[p[1]] = wert;
    else x[p[0]] = wert;
    if (x.quelle === 'foto' && p[0] !== 'aktiv') x.bearbeitet = true;
    cur.geaendert = true;
  }
  let timer = null;
  function eingabe(ev) {
    const t = ev.target; if (!t.dataset || t.dataset.fst === undefined || !cur) return;
    const [i, ...rest] = t.dataset.fst.split('.');
    setzen(+i, rest.join('.'), t.type === 'checkbox' ? t.checked : t.value);
    clearTimeout(timer); timer = setTimeout(entwurfSichern, 400);
    if (ev.type === 'change' && t.dataset.neu) { entwurfSichern(); api.render(); }
  }

  function luecken(liste) {
    const l = liste.map((x, i) => ({ x, i })).filter(({ x }) => x.aktiv), z = f => ({ i }) => `[data-fst="${i}.${f}"]`, out = [];
    const dazu = (s, t, treffer, ziel) => { if (treffer.length) out.push({ s, t: `${t}: ${treffer.length} ${treffer.length === 1 ? 'Eintrag' : 'Einträge'}`, z: ziel(treffer[0]) }); };
    dazu('G', 'Maßnahme', l.filter(({ x }) => x.art !== 'gefaehrdung' && !massn(x).some(m => (m.text || '').trim())), ({ i }) => `[data-act=fstMNeu][data-i="${i}"]`);
    dazu('F', 'Titel', l.filter(({ x }) => Pflicht.fehlt(x.titel)), z('titel')); dazu('F', 'Feststellung', l.filter(({ x }) => Pflicht.fehlt(x.feststellung)), z('feststellung'));
    dazu('F', 'GfB-Faktor', l.filter(({ x }) => !x.faktor), z('faktor')); dazu('F', 'Gegenstand der Betriebsanweisung', l.filter(({ x }) => x.ba.an && Pflicht.fehlt(x.ba.gegenstand)), z('ba.gegenstand'));
    return out;
  }
  async function aktion(t) {
    const a = t.dataset.act; if (!a || !a.startsWith('fst')) return false;
    if (!cur && a !== 'fstSpeichern' && a !== 'fstNeuAufbau') return true;
    const i = +t.dataset.i;
    switch (a) {
      case 'fstMNeu': cur.liste[i].massnahmen.push({ kat: 'O', text: '' }); cur.liste[i].bearbeitet = true; offen.add(cur.liste[i].key); break;
      case 'fstMVorlage': { const x = cur.liste[i]; x.massnahmen.push({ kat: katVorschlag(x.massnahmeVorlage), text: x.massnahmeVorlage }); offen.add(x.key); break; }
      case 'fstMWeg': cur.liste[i].massnahmen.splice(+t.dataset.mi, 1); cur.liste[i].bearbeitet = true; break;
      case 'fstJa': cur.liste[i].bestaetigt = !cur.liste[i].bestaetigt; break;
      case 'fstWeg': if (!confirm('Diese eigene Feststellung entfernen?')) return true; cur.liste.splice(i, 1); break;
      case 'fstNeu': {
        const key = 'm-' + DB.id('f');
        cur.liste.push({ key, quelle: 'manuell', liste: '', listeId: '', art: '', nr: '', abschnitt: '', frage: '', antwort: '', bemerkung: '', fotos: [], massnahmeVorlage: '',
          titel: '', feststellung: '', code: 'P3', massnahmen: [], faktor: '', ba: { an: false, gegenstand: '' }, aktiv: true });
        offen.add(key); break;
      }
      case 'fstNeuAufbau': {
        if (!confirm('Alle Bearbeitungen verwerfen und die Feststellungen neu aus der Begehung (vor Ort erfasst und markierte Mängel) aufbauen? Eigene Feststellungen und Punkte aus der Fotoauswertung bleiben erhalten. Drive ändert sich erst beim Speichern.')) return true;
        const j = await Drive.readJson(t.dataset.id);
        const eig = cur ? cur.liste.filter(x => !['checkliste', 'vorort'].includes(x.quelle)) : [];
        cur = { ...(cur || { begId: t.dataset.id }), liste: zusammen(eig, j, cur && cur.foto ? cur.foto.punkte : null).liste, weg: 0, geaendert: true };
        break;
      }
      case 'fstSpeichern': {
        const ok = await Pflicht.fragen('Feststellungen', cur ? luecken(cur.liste) : [], { folge: 'Fehlendes ergänzt Claude im Entwurf nicht von sich aus, es steht dort als „offen“ oder zu klären. Speichern und Aufträge gehen trotzdem, ergänzen kannst du jederzeit.' });
        if (!ok || (ok !== 'weiter' && !Vorgang.bestaetigen('Feststellungen'))) return true;
        t.disabled = true;
        try {
          const j = await Drive.readJson(t.dataset.id);
          await speichern(t.dataset.id, j);
          await Vorgang.meldung('Upload abgeschlossen', 'Die Feststellungen sind in Drive gespeichert (neben der Begehungsdatei). Übertragen wurde nur dieser Vorgang.');
        } catch (err) { console.error(err); await Vorgang.meldung('Upload fehlgeschlagen', 'Die Feststellungen sind im Gerät gespeichert, aber nicht in Drive angekommen. Grund: ' + (err.message || err)); }
        await api.render(); return true;
      }
    }
    cur.geaendert = true; await entwurfSichern(); await api.render(); return true;
  }

  function init(a) {
    api = a;
    document.addEventListener('input', eingabe);
    document.addEventListener('change', eingabe);
    document.addEventListener('toggle', ev => {
      const d = ev.target; if (!d.dataset || !d.dataset.fstkey) return;
      if (d.open) offen.add(d.dataset.fstkey); else offen.delete(d.dataset.fstkey);
    }, true);
  }
  // Beim Öffnen einer anderen Begehung neu laden
  const zuruecksetzen = begId => { if (cur && cur.begId !== begId) { cur = null; offen.clear(); } };

  return { init, block, aktion, fuerAuftrag, istMangel, zuruecksetzen, faktorVorschlag, mangelListe, zusammen, bericht, gfb, FAKTOREN };
})();
