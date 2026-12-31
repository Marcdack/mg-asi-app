// Modul Betriebsanweisung (Desktop).
// Farbvorlage wird automatisch aus Gegenstand und Beschreibung nach der Farblogik des Masterregelwerks V3 bestimmt
// (Stichwortregeln, keine KI), mit Begründung und Kennzeichnung „mehrdeutig“. Manuelle Korrektur nur als Ausnahme.
// Die Word-Datei erzeugt Claude aus der Originalvorlage (Auftrag „ba-erstellen“). Die App füllt keine docx.
// Ablage der Entwürfe: myASI/_app/ba/BA_<id>.json, damit Handy und PC denselben Stand sehen.
const BA = (() => {
  // Vorlagen in Drive: myASI/_Module/02_Betriebsanweisungen/10_Vorlagen (nur lesen/kopieren).
  // Rot Gefahrstoffe nach § 14 GefStoffV und TRGS 555, von Marco am 23.12.2026 freigegeben (ersetzt die Fassung 09/12).
  const BAV = [
    { k: 'Grau', f: 'Grau', n: 'Allgemein', id: '1muoUuyY1xvB1AJ9Q-14bQyU54X7R84z2', s: ['Anwendungsbereich', 'Gefährdungen für Mensch und Umwelt', 'Schutzmaßnahmen und Verhaltensregeln', 'Verhalten bei Störungen', 'Verhalten bei Unfällen, Erste Hilfe', 'Instandhaltung, Prüfungen, Entsorgung', 'Folgen der Nichtbeachtung'] },
    { k: 'Blau', f: 'Blau', n: 'Arbeitsmittel / Anlagen', id: '1FX8jWjYCebZWuuItFpaiRnL1DKkjPimQ', s: ['Arbeitsmittel / Anlagen', 'Gefährdungen für Mensch und Umwelt', 'Schutzmaßnahmen und Verhaltensregeln', 'Verhalten bei Störungen', 'Verhalten bei Unfällen, Erste Hilfe', 'Instandhaltung, Prüfungen', 'Folgen bei Nichtbeachtung'] },
    { k: 'Gelb', f: 'Gelb', n: 'Arbeitsverfahren', id: '1iRUD2fEUALBoXns7prYW1R1ErAi37Uva', s: ['Arbeitsverfahren', 'Gefährdungen für Mensch und Umwelt', 'Schutzmaßnahmen und Verhaltensregeln', 'Verhalten bei Störungen', 'Verhalten bei Unfällen, Erste Hilfe', 'Instandhaltung, Prüfungen', 'Folgen der Nichtbeachtung'] },
    { k: 'Rot-AV', f: 'Rot', n: 'Arbeitsverfahren gem. GefStoffV', id: '1tN4WW-jq_g_ikh5Cw9EmGawsNHtQvvvk', s: ['Arbeitsverfahren', 'Gefährdungen für Mensch und Umwelt', 'Schutzmaßnahmen und Verhaltensregeln', 'Verhalten bei Störungen', 'Verhalten bei Unfällen, Erste Hilfe', 'Instandhaltung, Prüfungen', 'Folgen der Nichtbeachtung'] },
    { k: 'Rot', f: 'Rot', n: 'Gefahrstoffe', id: '1WWj3M5UA3C7ypxEfl9PkX7G1S1ZAhWRx', s: ['Gefahrstoffbezeichnung', 'Gefahren für Mensch und Umwelt', 'Schutzmaßnahmen und Verhaltensregeln', 'Verhalten im Gefahrfall', 'Erste Hilfe', 'Sachgerechte Entsorgung'] },
    { k: 'Violett', f: 'Violett', n: 'Biologische Arbeitsstoffe (§ 14 BioStoffV)', id: '1-t-tpkjUWwk8DJqA7dx73gZVNuLFTnJ8', s: ['Anwendungsbereich', 'Gefährdungen für Mensch und Umwelt', 'Schutzmaßnahmen und Verhaltensregeln', 'Verhalten bei Störungen und im Gefahrfall', 'Verhalten bei Unfällen, Erste Hilfe', 'Folgen der Nichtbeachtung'] },
    { k: 'Grün', f: 'Grün', n: 'PSA / Sicherheitseinrichtungen', id: '193tn3uM-XTJpjqKmyp7TF4Ch7Tj3NKgU', s: ['Sicherheitseinrichtung, PSA', 'Gefährdungen für den Menschen', 'Schutzmaßnahmen und Verhaltensregeln', 'Verhalten bei Mängeln, Störungen', 'Verhalten bei Unfällen, Erste Hilfe', 'Instandhaltung, Prüfungen', 'Folgen der Nichtbeachtung'] }
  ];
  const BAVM = Object.fromEntries(BAV.map(v => [v.k, v]));
  const BAC = { Rot: '#c8102e', Blau: '#0057a8', Gelb: '#f2c200', Violett: '#7a2e8e', 'Grün': '#118c4f', Grau: '#6b6f73' };
  const MASTER_ID = '1KqXh4MVd98maJhFiYa3oDugiTxRvc2nh';
  const PIKTO_ORDNER = '1JPM0ROyPAJkEsoxDwv0wVTN389QWfSqG';
  const STATUS = ['Entwurf', 'FACHLICH PRÜFBAR', 'KLÄRUNG ERFORDERLICH', 'Word angefordert'];

  // Piktogramm-Bibliothek (Index piktogramme.json in Drive): [Code, Bedeutung, Abschnittsart]
  const PIKTO = [["M001","allgemeines Gebotszeichen","schutz"],["M002","Anleitung beachten","schutz"],["M003","Gehörschutz benutzen","schutz"],["M004","Augenschutz benutzen","schutz"],["M005","vor Benutzung erden","schutz"],["M006","Netzstecker ziehen","schutz"],["M007","lichtundurchlässigen Augenschutz benutzen","schutz"],["M008","Fußschutz benutzen","schutz"],["M009","Handschutz benutzen","schutz"],["M010","Schutzkleidung benutzen","schutz"],["M011","Hände waschen","schutz"],["M012","Handlauf benutzen","schutz"],["M013","Gesichtsschutz benutzen","schutz"],["M014","Kopfschutz benutzen","schutz"],["M015","Warnweste benutzen","schutz"],["M016","Maske benutzen","schutz"],["M017","Atemschutz benutzen","schutz"],["M018","Auffanggurt benutzen","schutz"],["M019","Schweißmaske benutzen","schutz"],["M020","Rückhaltesystem benutzen","schutz"],["M021","vor Wartung oder Reparatur freischalten","schutz"],["M022","Hautschutzmittel benutzen","schutz"],["M023","Übergang benutzen","schutz"],["M024","Fußgängerweg benutzen","schutz"],["M026","Schutzschürze benutzen","schutz"],
    ["W001","allgemeines Warnzeichen","gef"],["W002","explosionsgefährliche Stoffe","gef"],["W003","radioaktive Stoffe, ionisierende Strahlung","gef"],["W004","Laserstrahlen","gef"],["W005","nichtionisierende Strahlung","gef"],["W006","magnetisches Feld","gef"],["W007","Hindernisse am Boden","gef"],["W008","Absturzgefahr","gef"],["W009","Biogefährdung","gef"],["W010","niedrige Temperatur/Frost","gef"],["W011","Rutschgefahr","gef"],["W012","elektrische Spannung","gef"],["W014","Flurförderzeuge","gef"],["W015","schwebende Last","gef"],["W016","giftige Stoffe","gef"],["W017","heiße Oberfläche","gef"],["W018","automatischer Anlauf","gef"],["W019","Quetschgefahr","gef"],["W020","Hindernisse im Kopfbereich","gef"],["W021","feuergefährliche Stoffe","gef"],["W022","spitzer Gegenstand","gef"],["W023","ätzende Stoffe","gef"],["W024","Handverletzungen","gef"],["W025","gegenläufige Rollen","gef"],["W026","Aufladen von Batterien","gef"],["W027","optische Strahlung","gef"],["W028","brandfördernde Stoffe","gef"],["W029","Gasflaschen","gef"],
    ["P001","allgemeines Verbotszeichen","schutz"],["P002","Rauchen verboten","schutz"],["P003","Feuer, offene Zündquelle und Rauchen verboten","schutz"],["P004","für Fußgänger verboten","schutz"],["P006","für Flurförderzeuge verboten","schutz"],["P010","Berühren verboten","schutz"],["P011","mit Wasser löschen verboten","schutz"],["P012","keine schwere Last","schutz"],["P013","eingeschaltete Mobiltelefone verboten","schutz"],["P015","Hineinfassen verboten","schutz"],["P019","Aufsteigen verboten","schutz"],["P022","Essen und Trinken verboten","schutz"],["P023","Abstellen oder Lagern verboten","schutz"],["P024","Betreten der Fläche verboten","schutz"],["P027","Personenbeförderung verboten","schutz"],["P028","Benutzen von Handschuhen verboten","schutz"],["P031","Schalten verboten","schutz"],
    ["F001","Feuerlöscher","stoer"],["F002","Löschschlauch","stoer"],["F004","Mittel und Geräte zur Brandbekämpfung","stoer"],["F005","Brandmelder","stoer"],["F006","Brandmeldetelefon","stoer"],
    ["E003","Erste Hilfe","eh"],["E004","Notruftelefon","eh"],["E007","Sammelstelle","eh"],["E009","Arzt","eh"],["E010","AED (Defibrillator)","eh"],["E012","Notdusche","eh"],["E013","Krankentrage","eh"],
    ["GHS01","Explodierende Bombe","gef"],["GHS02","Flamme","gef"],["GHS03","Flamme über einem Kreis","gef"],["GHS04","Gasflasche","gef"],["GHS05","Ätzwirkung","gef"],["GHS06","Totenkopf mit gekreuzten Knochen","gef"],["GHS07","Ausrufezeichen","gef"],["GHS08","Gesundheitsgefahr","gef"],["GHS09","Umwelt","gef"]];
  const PKM = Object.fromEntries(PIKTO.map(x => [x[0], x]));
  const ART_RE = { gef: /gef(a|ä)hr/i, schutz: /schutzma/i, stoer: /störung|gefahrfall|mängel/i, eh: /erste hilfe/i };

  // ---------- Farblogik ----------
  // Farbe nach Hauptgegenstand, nie nach Gefährdungsgrad (Masterregelwerk V3, Abschnitte 4 und 5).
  // Rot-AV: App-Regel, von Marco am 13.12.2026 bestätigt: Arbeitsverfahren mit maßgeblicher Gefahrstoffgefährdung.
  const STICH = {
    Rot: ['gefahrstoff', 'chemikal', 'reiniger', 'reinigungsmittel', 'lösemittel', 'lösungsmittel', 'säure', 'lauge', 'klebstoff', 'kleber', 'lack', 'verdünnung', 'aceton', 'benzin', 'diesel', 'kraftstoff', 'motoröl', 'hydrauliköl', 'altöl', 'schmieröl', 'schmierstoff', 'desinfektionsmittel', 'flüssiggas', 'propan', 'acetylen', 'aerosol', 'spraydose', 'harz', 'epoxid', 'isocyanat', 'frostschutz', 'adblue', 'ammoniak', 'chlor', 'kältemittel', 'quarzstaub', 'holzstaub', 'schweißrauch', 'sicherheitsdatenblatt', 'sdb', 'ghs', 'clp', 'öl', 'gefahrstoffe'],
    Blau: ['maschine', 'gerät', 'werkzeug', 'säge', 'presse', 'stapler', 'flurförderzeug', 'hubwagen', 'hubarbeitsbühne', 'hebebühne', 'arbeitsbühne', 'kran', 'leiter', 'tritt', 'regal', 'fahrzeug', 'lkw', 'transporter', 'anlage', 'kompressor', 'bohrmaschine', 'schleifmaschine', 'winkelschleifer', 'hochdruckreiniger', 'waschanlage', 'waschstraße', 'portalwaschanlage', 'rolltor', 'tor', 'aufzug', 'mäher', 'häcksler', 'drehmaschine', 'fräse', 'ladegerät', 'ladestation', 'kehrmaschine', 'fritteuse', 'backofen', 'spülmaschine', 'scheuersaugmaschine', 'kettensäge', 'motorsäge', 'kreissäge', 'bandsäge', 'schweißgerät', 'reinigungsmaschine', 'staubsauger'],
    Gelb: ['verfahren', 'arbeitsverfahren', 'tätigkeit', 'arbeiten', 'umgang', 'umfüllen', 'befüllen', 'abfüllen', 'schweißen', 'löten', 'lackieren', 'kleben', 'reinigen', 'reinigung', 'heben', 'tragen', 'alleinarbeit', 'nachtarbeit', 'montage', 'demontage', 'instandhaltung', 'wartung', 'verladen', 'beladen', 'entladen', 'ladungssicherung', 'kommissionieren', 'schleifen', 'sägen', 'bohren', 'strahlen', 'spritzen', 'streichen', 'entsorgen', 'reparatur', 'arbeitsablauf', 'ablauf'],
    Violett: ['biostoff', 'biologisch', 'infekt', 'keim', 'schimmel', 'legionell', 'abwasser', 'fäkal', 'kanal', 'klärwerk', 'kläranlage', 'blut', 'mikroorganism', 'virus', 'viren', 'bakter', 'kompost', 'pilz', 'tierhaltung'],
    'Grün': ['psa', 'schutzausrüstung', 'atemschutz', 'gehörschutz', 'augenschutz', 'gesichtsschutz', 'schutzhandschuh', 'handschuh', 'schutzbrille', 'sicherheitsschuh', 'warnweste', 'warnkleidung', 'auffanggurt', 'anschlagpunkt', 'schutzhelm', 'helm', 'notdusche', 'augendusche', 'augenspül', 'feuerlöscher', 'lichtschranke', 'not-halt', 'nothalt', 'schutzeinrichtung', 'sicherheitseinrichtung', 'defibrillator', 'aed', 'rettungsgerät']
  };
  const NAME = { Rot: 'Gefahrstoff', Blau: 'Arbeitsmittel / Anlage', Gelb: 'Arbeitsverfahren / Tätigkeit', Violett: 'Biologischer Arbeitsstoff', 'Grün': 'PSA / Sicherheitseinrichtung' };

  // Jedes Wort wird der Kategorie mit dem längsten passenden Stichwort zugeordnet
  // (z. B. „Hochdruckreiniger“ = Blau, nicht Rot wegen „reiniger“). Kurze Stichwörter (≤ 3 Zeichen) nur als ganzes Wort.
  function treffer(text) {
    const out = {};
    for (const w of String(text || '').toLowerCase().split(/[^a-zäöüß0-9-]+/).filter(Boolean)) {
      let best = null;
      for (const [kat, liste] of Object.entries(STICH)) {
        for (const s of liste) {
          const ok = s.length <= 3 ? w === s : w.includes(s);
          if (ok && (!best || s.length > best.s.length)) best = { kat, s };
        }
      }
      if (best) (out[best.kat] = out[best.kat] || new Set()).add(w);
    }
    return out;
  }

  function farbe(b) {
    if (b.stoff) return { vorlage: 'Rot', eindeutig: true, alt: '', grund: `Hauptgegenstand: Gefahrstoff aus dem Gefahrstoffverzeichnis „${b.stoff.quelle.datei}“.`, mehr: '' };
    const k = b.kopf || {};
    const g = treffer(k.gegenstand);
    const r = treffer([k.taetigkeit, k.arbeitsplatz, k.notiz, k.unterlagen].join(' '));
    const pkt = {};
    for (const kat of Object.keys(STICH)) pkt[kat] = 3 * ((g[kat] || new Set()).size) + ((r[kat] || new Set()).size);
    const woerter = kat => [...new Set([...(g[kat] || []), ...(r[kat] || [])])].slice(0, 3).map(w => `„${w}“`).join(', ');

    // Rot-AV: Hauptgegenstand ist ein Verfahren und Gefahrstoffe sind im Spiel.
    if (g.Gelb && (g.Rot || r.Rot)) {
      const konkurrenz = g.Blau ? 'Blau' : '';
      return {
        vorlage: 'Rot-AV', eindeutig: !konkurrenz, alt: konkurrenz || 'Gelb',
        grund: `Hauptgegenstand ist ein Arbeitsverfahren (${woerter('Gelb')}) mit maßgeblicher Gefahrstoffgefährdung (${woerter('Rot')}). App-Regel Rot-Arbeitsverfahren gem. GefStoffV.`,
        mehr: konkurrenz ? `Im Gegenstand steht auch ein Arbeitsmittel (${woerter('Blau')}). Ist die BA für das Gerät gedacht, gilt Blau.` : ''
      };
    }
    const rang = Object.entries(pkt).filter(([, p]) => p > 0).sort((a, b2) => b2[1] - a[1]);
    if (!rang.length) {
      return { vorlage: 'Grau', eindeutig: false, alt: '', grund: 'Keine spezifische Kategorie erkannt, daher Grau (Allgemein).', mehr: 'Gegenstand genauer benennen, z. B. Gerät, Stoff oder Tätigkeit.' };
    }
    const [erst, zweit] = rang;
    const eindeutig = !zweit || erst[1] >= 2 * zweit[1];
    let vorlage = erst[0];
    return {
      vorlage, eindeutig, alt: zweit ? zweit[0] : '',
      grund: `Hauptgegenstand: ${NAME[vorlage]} (${woerter(vorlage)}). Farbe nach Hauptgegenstand, Nebengefährdungen ändern die Vorlage nicht.`,
      mehr: eindeutig ? '' : `Auch ${NAME[zweit[0]]} erkannt (${woerter(zweit[0])}). Bitte Hauptgegenstand prüfen.`
    };
  }

  // ---------- Piktogramm-Vorschläge ----------
  const PREGEL = [
    [['lärm', 'gehör', 'laut'], ['M003']], [['auge', 'spritz', 'splitter', 'späne', 'schleif', 'flex', 'säure', 'lauge'], ['M004']],
    [['hand', 'schnitt', 'messer', 'ätz', 'säure', 'lauge', 'kaltreiniger', 'lösemittel'], ['M009']], [['sicherheitsschuh', 'fuß', 'stapler', 'lager', 'last', 'regal'], ['M008']],
    [['atemschutz', 'staub', 'dampf', 'nebel', 'aerosol', 'spritzen', 'lackieren'], ['M017']], [['helm', 'kopf', 'kran', 'schwebend'], ['M014']],
    [['warnweste', 'verkehr', 'straße', 'hof'], ['M015']], [['absturz', 'auffanggurt', 'höhe', 'dach', 'bühne'], ['M018', 'W008']],
    [['schweiß'], ['M019', 'W027']], [['elektr', 'spannung', 'strom', 'netzstecker', 'kabel'], ['W012']], [['stapler', 'flurförder', 'hubwagen'], ['W014']],
    [['kran', 'schwebend', 'anschlag'], ['W015']], [['heiß', 'ofen', 'fritteuse', 'dampf', 'warm'], ['W017']], [['rutsch', 'nass', 'glatt'], ['W011']],
    [['quetsch', 'presse', 'tor', 'rolltor', 'schiebetor', 'walze', 'bürste'], ['W019']], [['entzünd', 'brennbar', 'benzin', 'lösemittel', 'verdünnung', 'aceton', 'flüssiggas', 'spraydose'], ['W021', 'P003']],
    [['gasflasche', 'druckgas', 'propan', 'acetylen'], ['W029']], [['biostoff', 'infekt', 'keim', 'blut', 'abwasser', 'fäkal', 'schimmel'], ['W009', 'M011', 'P022']],
    [['laser'], ['W004']], [['batterie', 'ladestation', 'ladegerät', 'akku'], ['W026']], [['frost', 'kälte', 'kühlhaus', 'tiefkühl'], ['W010']],
    [['automatisch', 'anlauf', 'waschanlage', 'waschstraße', 'roboter'], ['W018']], [['wartung', 'instandhaltung', 'reparatur', 'störung'], ['M021']],
    [['haut', 'hautschutz', 'feucht'], ['M022']], [['gefahrstoff', 'chemikal'], ['P022']], [['brand', 'feuer', 'löscher', 'entzünd'], ['F001']]
  ];
  // Stoff aus dem Gefahrstoffverzeichnis: GHS nur wie im Verzeichnis bzw. SDB, Gebote und Verbote als Vorschlag aus den H-Sätzen
  const HREGEL = [['P003', /^H(22[0-8]|24[0-2]|25[0-2]|26[01]|27[0-2])/], ['M009', /^H(31[012457])/], ['M004', /^H31[489]/], ['P022', /^H3/], ['F001', /^H(22[2-8]|24[12])/]];
  function piktoStoff(s) {
    const set = new Map(), h = GefBa.hListe(s.h);
    for (const c of String(s.ghs || '').match(/GHS0[1-9]/g) || []) set.set(c, 'Sicherheitsdatenblatt');
    for (const [c, re] of HREGEL) { const x = h.find(y => re.test(y)); if (x) set.set(c, x); }
    return set.set('E003', 'immer');
  }
  function piktoVorschlag(b) {
    if (b.stoff) return piktoStoff(b.stoff);
    const k = b.kopf || {};
    const woerter = [k.gegenstand, k.taetigkeit, k.arbeitsplatz, k.notiz].join(' ').toLowerCase().split(/[^a-zäöüß0-9-]+/).filter(Boolean);
    const passt = x => woerter.some(w => x.length <= 3 ? w === x : w.includes(x));
    const set = new Map();
    for (const [w, codes] of PREGEL) {
      const hit = w.find(passt);
      if (hit) codes.forEach(c => { if (!set.has(c)) set.set(c, hit); });
    }
    const t = BAVM[b.vorlage];
    if (t && t.f === 'Blau' && !set.has('M002')) set.set('M002', 'Arbeitsmittel');
    set.set('E003', set.get('E003') || 'immer');
    return set; // Code -> Stichwort
  }
  function abschnittFuer(t, art) {
    const i = t.s.findIndex((h, idx) => idx > 0 && ART_RE[art].test(h));
    return i < 0 ? 2 : i;
  }

  // ---------- Daten in Drive ----------
  let api, cur = null;
  async function baOrdner() {
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    return Drive.ensureFolder('ba', app);
  }
  async function listeLaden(neu) {
    const c = await DB.setting('driveBA');
    if (c && !neu) return c;
    const dir = await baOrdner();
    const files = await Drive.list(`'${dir}' in parents and trashed=false`, 'files(id,name,modifiedTime)');
    const liste = [], vorher = new Map(((c && c.liste) || []).map(x => [x.fileId, x]));
    for (const f of files) {
      const v = vorher.get(f.id);
      if (v && v._mod === f.modifiedTime) { liste.push(v); continue; }   // unverändert, nicht neu lesen
      try { const j = await Drive.readJson(f.id); if (j.format === 'mg-asi-ba/1') liste.push({ ...j, fileId: f.id, _mod: f.modifiedTime }); }
      catch (err) { console.warn('BA nicht lesbar', f.name, err); if (vorher.has(f.id)) liste.push(vorher.get(f.id)); }   // letzter bekannter Stand
    }
    liste.sort((a, b) => (b.geaendert || '').localeCompare(a.geaendert || ''));
    const out = { geladen: new Date().toISOString(), liste };
    await DB.setting('driveBA', out);
    return out;
  }
  // Inhalt ohne Hilfsfelder; _basis und _mod: Stand in Drive, auf dem die Bearbeitung beruht
  const blank = ({ _vorhanden, _open, _mod, _basis, ...daten }) => daten;
  const vergleich = b => { const { fileId, ...x } = blank(b); return x; };
  const LABEL = { gegenstand: 'Gegenstand', arbeitsplatz: 'Arbeitsplatz', taetigkeit: 'Tätigkeit', hersteller: 'Hersteller', unterlagen: 'Unterlagen', notiz: 'Beschreibung', status: 'Status', offen: 'Offene Punkte', vorlage: 'Farbvorlage', vw: 'Begründung der Farbe', pk: 'Piktogramme', kunde: 'Kunde', kundeId: 'Kunde (Kennung)', auftragId: 'Auftrag' };
  const label = p => p[0] === 's' ? (p.length > 1 ? `Abschnitt ${p[1] + 1}` : 'Abschnitte') : LABEL[p[p.length - 1]];
  async function speichern(b = cur) {
    const dir = await baOrdner();
    if (b.fileId) {   // auf einem anderen Gerät inzwischen gespeichert: zusammenführen, bei demselben Feld fragen
      const mod = (await Drive.meta(b.fileId, 'id,modifiedTime')).modifiedTime;
      if (mod !== b._mod) {
        const r = Schutz.mischen(b._basis, vergleich(b), vergleich(await Drive.readJson(b.fileId)), ['vw', 'pk', 'stoff', 'kunde']);
        if (r.konflikte.length) {
          const wahl = await Schutz.fragen('Diese Betriebsanweisung', r.konflikte, label);
          if (!wahl) throw new Error('Nicht gespeichert. Deine Eingaben stehen noch hier.');
          r.wert = Schutz.waehlen(r.wert, r.konflikte, wahl);
        }
        Object.assign(b, r.wert, { _mod: mod });
      }
    }
    b.geaendert = new Date().toISOString();
    const daten = blank(b);
    b.fileId = await Drive.upload(`BA_${b.id}.json`, 'application/json', new Blob([JSON.stringify({ ...daten, fileId: undefined }, null, 2)], { type: 'application/json' }), dir, b.fileId || undefined, b.fileId ? b._mod : null);
    b._mod = Drive.standNach(b.fileId); b._basis = Schutz.kopie(vergleich(b));
    const c = (await DB.setting('driveBA')) || { geladen: new Date().toISOString(), liste: [] };
    c.liste = [{ ...daten, fileId: b.fileId, _mod: b._mod }, ...c.liste.filter(x => x.id !== b.id)];
    await DB.setting('driveBA', c);
    if ((await Desktop.entfernt('ba')).has(b.id)) await Desktop.entfernen('ba', b.id, false);   // auf einem anderen Gerät entfernt, hier weiterbearbeitet
  }

  async function vorhandeneBA(k) {
    const root = CONFIG.rootFolderId;
    let kid = null;
    if (k.typ === 'ind' && k.driveFolderId) kid = k.driveFolderId;   // gilt auch für Standorte (Ordner unter <Hauptkunde>/Standorte)
    else if (k.typ === 'ind') {
      if (k.hauptId) return { text: 'Kundenordner noch nicht angelegt.' };
      kid = await Drive.findFolder(k.name, await Drive.findFolder(k.svg ? CONFIG.svgFolder : CONFIG.indFolder, root));
    } else {
      const asd = await Drive.findFolder(CONFIG.asdFolder, root);
      const t = await Drive.list(`name contains '${Drive.esc(k.nr)}' and '${asd}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      const f = t.find(x => x.name.startsWith(k.nr + '_')); kid = f ? f.id : null;
    }
    if (!kid) return { text: 'Kundenordner noch nicht angelegt.' };
    const f60 = await Drive.findFolder('060_Betriebsanweisungen', kid);
    if (!f60) return { text: 'Kein Ordner 060_Betriebsanweisungen.' };
    const files = await Drive.list(`'${f60}' in parents and trashed=false`, 'files(id,name,modifiedTime,webViewLink)');
    return { files };
  }

  // ---------- Ansichten ----------
  const kundeKurz = k => k ? { typ: k.typ, nr: k.nr || null, myasiId: k.myasiId || null, name: k.name } : null;
  const leer = k => ({ format: 'mg-asi-ba/1', id: DB.id('ba'), kundeId: k ? k.id : '', kunde: kundeKurz(k), kopf: {}, s: [], pk: [], vorlage: '', vw: null,
    status: 'Entwurf', offen: '', erstellt: new Date().toISOString(), fileId: null });
  function neuBerechnen(cur) {
    if (!cur.vw || !cur.vw.man) {
      const v = farbe(cur); cur.vorlage = v.vorlage; cur.vw = { ...v, man: false };
    }
    const t = BAVM[cur.vorlage];
    if (t && !cur.pkManuell) {
      cur.pk = t.s.map(() => []);
      for (const [c, w] of piktoVorschlag(cur)) {
        const i = abschnittFuer(t, PKM[c][2]);
        if (cur.pk[i].length < 4 || (cur.stoff && c.startsWith('GHS'))) cur.pk[i].push(c);
        cur.pkGrund = { ...(cur.pkGrund || {}), [c]: w };
      }
    }
  }

  // Angezeigter Status: Nach „Word angefordert“ zählt der Auftrag an Claude, die BA-Datei selbst ändert sich dadurch nicht
  async function stand(b) {
    if (b.status !== 'Word angefordert') return { text: b.status, kl: b.status === 'KLÄRUNG ERFORDERLICH' ? 'warn' : '' };
    const a = await Desktop.auftragZu('ba-erstellen', 'ba', b.id, b.auftragId), erg = (a && a.ergebnis) || {};
    const link = /^https:\/\//.test(erg.link || '') ? erg.link : '';
    if (a && a.status === 'erledigt') return { text: link ? 'Word erstellt' : 'Auftrag abgeschlossen, ohne Word', kl: link ? 'ok' : '', link, fertig: true, info: erg.text };
    if (a && a.status === 'klaerung') return { text: 'Klärung nötig', kl: 'warn', link, info: erg.text };
    return { text: a && a.status === 'in-arbeit' ? 'Word in Arbeit' : 'Word angefordert', kl: '' };
  }

  // Vor der Freigabe verlangte Abschnitte: § 14 Abs. 1 GefStoffV bei Gefahrstoffen, sonst fachlich nötig
  const NOETIG = /^(Gefähr|Gefahren|Schutzmaß|Verhalten|Erste Hilfe)/, frei = b => b.status === 'FACHLICH PRÜFBAR', stufe = t => t.f === 'Rot' ? 'G' : 'F';
  function luecken(b) {
    const t = BAVM[b.vorlage], f = k => `[data-baf="${k}"]`, l = [];
    if (!b.kundeId) l.push({ s: 'P', t: 'Kunde', z: f('kundeId') });
    if (Pflicht.fehlt(b.kopf.gegenstand)) l.push({ s: 'P', t: 'Gegenstand', z: f('kopf.gegenstand') });
    for (const [k, n] of [['arbeitsplatz', 'Arbeitsplatz / Bereich'], ['taetigkeit', 'Tätigkeit']]) if (Pflicht.fehlt(b.kopf[k])) l.push({ s: 'F', t: n, z: f('kopf.' + k) });
    if (t && frei(b)) t.s.forEach((h, i) => { if (NOETIG.test(h) && Pflicht.fehlt(b.s[i])) l.push({ s: stufe(t), t: `Abschnitt „${h}“`, z: f('s.' + i) }); });
    return l;
  }
  const views = {
    async ba(id) {
      const { e, datumDE } = api;
      if (id && !id.startsWith('-')) return editor(id);
      const c = await DB.setting('driveBA');
      const aus = await Desktop.entfernt('ba'), zeige = await Desktop.zeigeWeg('ba');
      const liste = c ? c.liste.filter(x => zeige || !aus.has(x.id)) : [], nAus = c ? c.liste.filter(x => aus.has(x.id)).length : 0;
      const st = new Map(); for (const x of liste) st.set(x.id, await stand(x));
      const tabelle = () => `
        <div class="hint">Farbvorlage wird automatisch aus Gegenstand und Beschreibung nach der Farblogik des Masterregelwerks V3 bestimmt. Die Word-Datei erstellt Claude aus der Originalvorlage, wenn du im Chat „Aufträge abarbeiten“ schreibst.</div>
        ${c ? `<table class="tab"><thead><tr><th>Gegenstand</th><th>Kunde</th><th>Vorlage</th><th>Status</th><th>Geändert</th><th></th></tr></thead><tbody>
          ${liste.map(x => { const t = BAVM[x.vorlage], s = st.get(x.id); return `<tr data-href="#ba/${e(x.id)}" tabindex="0" class="${aus.has(x.id) ? 'ausgebl' : ''}">
            <td><span class="farbpunkt" style="background:${t ? BAC[t.f] : 'var(--line)'}"></span>${e(x.kopf.gegenstand || 'ohne Gegenstand')}</td>
            <td>${e(x.kunde ? x.kunde.name : '')} ${x.kunde && x.kunde.typ === 'ind' ? '<span class="badge ind">Individual</span>' : ''}</td>
            <td>${t ? e(t.f + ' ' + t.n) : 'offen'}${x.vw && !x.vw.eindeutig && !x.vw.man ? ' <span class="badge warn">mehrdeutig</span>' : ''}</td>
            <td><span class="badge ${s.kl}">${e(s.text)}</span>${s.link ? ` <a href="${e(s.link)}" target="_blank" rel="noopener">öffnen ↗</a> ${s.fertig ? Pdf.knopfLink(s.link) : ''}` : ''}</td>
            <td>${datumDE((x.geaendert || '').slice(0, 10))}</td>
            <td>${Desktop.entfKnopf('ba', x.id, aus.has(x.id), `Betriebsanweisung „${x.kopf.gegenstand || 'ohne Gegenstand'}“${x.kunde ? ` (${x.kunde.name})` : ''}`)}</td></tr>`; }).join('') || '<tr><td colspan="6" class="mut">keine</td></tr>'}
        </tbody></table>
        <p class="mut">Stand ${new Date(c.geladen).toLocaleString('de-DE')}${Desktop.entferntHtml('ba', nAus, zeige)}</p>` : '<p class="mut">Noch nicht geladen. „Alles abgleichen“ holt die Entwürfe aus Drive.</p>'}`;
      return Menue.seite('ba', id, 'Betriebsanweisungen', [
        { act: 'baNeu', symbol: 'plus', titel: 'Neue Betriebs&shy;anweisung', klein: 'Farbe wird vorgeschlagen', haupt: 1 },
        { href: '#gef/-liste', symbol: 'flasche', titel: 'Aus Gefahrstoff&shy;verzeichnis', klein: 'Stoff wählen' },
        { id: 'liste', symbol: 'liste', titel: 'Vorhandene', klein: 'Entwürfe und Word-Dateien', marke: c ? liste.length : '', html: tabelle }]);
    }
  };

  function stoffKarte(s) {
    const { e } = api, z = s.zusatz || {}, l = [['Einstufung', s.clp], ['H-/EUH-Sätze', s.h], ['Signalwort', s.signal], ['GHS', s.ghs], ['CMR 1A/1B', s.cmr], ['Verwendung', z.verwendung], ['Lagerklasse', z.lgk], ['WGK', z.wgk], ['Sicherheitsdatenblatt', [s.sdb ? s.sdb.datei : s.datei, GefXlsx.stand(s)].filter(Boolean).join(', ')]].filter(x => x[1]);
    return `<div class="card"><h3>Aus dem Gefahrstoffverzeichnis</h3><table class="kv"><tbody>${l.map(([a, w]) => `<tr><td>${a}</td><td>${e(w)}</td></tr>`).join('')}</tbody></table>
      ${(s.klaeren || []).length ? `<div class="hint"><b>Zu klären</b><ul>${s.klaeren.map(x => `<li>${e(x)}</li>`).join('')}</ul></div>` : ''}
      <p class="mut">Diese Angaben und der Text des Sicherheitsdatenblatts gehen mit in den Auftrag. Geändert werden sie nur im Verzeichnis. <a href="#gef/ba~${e(s.quelle.driveId)}">Zur Stoffliste</a></p></div>`;
  }

  async function editor(id) {
    const { e } = api;
    const c = await DB.setting('driveBA'), x = c && c.liste.find(y => y.id === id);
    // Neuerer Stand aus Drive und hier nichts geändert: neu übernehmen
    if (cur && cur.id === id && x && x._mod && cur._mod !== x._mod && Schutz.gleich(vergleich(cur), cur._basis)) cur = null;
    if (!cur || cur.id !== id) {
      if (x) { cur = JSON.parse(JSON.stringify(x)); cur._basis = Schutz.kopie(vergleich(x)); }
      else if (id === 'neu') cur = leer(); else return '<p>Betriebsanweisung nicht gefunden. <a href="#ba">Zur Liste</a></p>';
    }
    const b = cur;
    const ans = await DB.setting('ansicht'); const aus = new Set(ans ? ans.ausgeblendet.kunden || [] : []);
    const alleK = await DB.all('kunden'), kunden = alleK.filter(k => k.id === b.kundeId || !aus.has(k.typ === 'ind' && k.driveFolderId ? 'ind-ordner:' + k.driveFolderId : k.id)).sort((x, y) => x.name.localeCompare(y.name, 'de'));
    const t = BAVM[b.vorlage];
    const vw = b.vw || {}, st = await stand(b);
    const KF = [['gegenstand', 'Gegenstand (Bezeichnung unter der Farbleiste)'], ['arbeitsplatz', 'Arbeitsplatz / Bereich'], ['taetigkeit', 'Tätigkeit'], ['hersteller', 'Hersteller / Typ'], ['unterlagen', 'Vorliegende Unterlagen (Betriebsanleitung, SDB)']];
    const farbe = t ? BAC[t.f] : 'var(--line)';
    return `
      <p><a href="#ba">← Betriebsanweisungen</a></p>
      <h2>${e(b.kopf.gegenstand || 'Neue Betriebsanweisung')}</h2>
      <div class="dgrid">
        <div class="card" style="border-left:8px solid ${farbe}">
          <label class="f"><span>Kunde</span><select data-baf="kundeId" data-pf="P" ${b.stoff ? 'disabled' : ''}>
            <option value="">wählen</option>
            ${Vorgang.kundenGruppe('ASD-Kunden (myASI)', kunden.filter(k => k.typ === 'asd').map(k => `<option value="${e(k.id)}" ${k.id === b.kundeId ? 'selected' : ''}>${e(k.name)} (${e(k.nr)})${k.gesperrt ? ' gesperrt' : ''}</option>`).join(''))}
            ${Vorgang.kundenGruppe('Individual-Kunden', kunden.filter(k => k.typ === 'ind').map(k => `<option value="${e(k.id)}" ${k.id === b.kundeId ? 'selected' : ''}>${e(k.name)}</option>`).join(''))}
          </select></label>${Vorgang.kundenLeer(kunden, alleK)}
          ${KF.slice(0, 3).map(([k, l], i) => `<label class="f"><span>${e(l)}</span><input type="text" data-pf="${i ? 'F' : 'P'}" data-baf="kopf.${k}" value="${e(b.kopf[k] || '')}"></label>`).join('')}
          <label class="f"><span>Aufgabe / Beschreibung (daraus werden Farbe und Piktogramme abgeleitet)</span><textarea rows="4" data-baf="kopf.notiz">${e(b.kopf.notiz || '')}</textarea></label>
          <details data-baopen="kopf" ${b._open && b._open.kopf ? 'open' : ''}><summary class="mut">Weitere Angaben (optional)${KF.slice(3).some(([k]) => b.kopf[k]) ? ', ausgefüllt' : ''}</summary>
          ${KF.slice(3).map(([k, l]) => `<label class="f"><span>${e(l)}</span><input type="text" data-baf="kopf.${k}" value="${e(b.kopf[k] || '')}"></label>`).join('')}
          </details>
          <label class="f"><span>Status</span><select data-baf="status">${STATUS.map(s => `<option ${s === b.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        </div>
        <div>
          <div class="card" style="border-left:8px solid ${farbe}">
            <div class="row"><h3 class="grow">Farbvorlage</h3><button class="btn" data-act="baFarbe">Neu bestimmen</button></div>
            ${t ? `<p><span class="badge" style="background:${farbe};color:${t.f === 'Gelb' ? '#1d1a00' : '#fff'}">${e(t.f)}</span> <b>${e(t.n)}</b>
              ${vw.man ? ' <span class="badge">manuell gewählt</span>' : vw.eindeutig ? ' <span class="badge ok">eindeutig</span>' : ' <span class="badge warn">mehrdeutig, bitte prüfen</span>'}</p>
              ${vw.grund && !vw.man ? `<p class="mut">${e(vw.grund)}</p>` : ''}
              ${!vw.man && vw.mehr ? `<div class="hint">${e(vw.mehr)}${vw.alt && BAVM[vw.alt] ? ` Alternative: ${e(BAVM[vw.alt].f + ' ' + BAVM[vw.alt].n)}.` : ''}</div>` : ''}`
              : '<p class="mut">Wird bestimmt, sobald Gegenstand oder Beschreibung eingetragen sind.</p>'}
            <details ${vw.man ? 'open' : ''}><summary class="mut">Vorlage manuell korrigieren (Ausnahme)</summary>
              <select data-baf="vorlageManuell"><option value="">automatisch</option>${BAV.map(v => `<option value="${v.k}" ${vw.man && v.k === b.vorlage ? 'selected' : ''}>${e(v.f)}: ${e(v.n)}</option>`).join('')}</select></details>
          </div>
          <div class="card"><div class="row"><h3 class="grow">Vorhandene BAs beim Kunden (060)</h3><button class="btn" data-act="baVorhanden" ${b.kundeId ? '' : 'disabled'}>anzeigen</button></div>
            ${b._vorhanden ? (b._vorhanden.files ? (b._vorhanden.files.map(f => `<div>${/^https:\/\//.test(f.webViewLink || '') ? `<a href="${e(f.webViewLink)}" target="_blank" rel="noopener">${e(f.name)}</a>` : e(f.name)} <span class="mut">${e((f.modifiedTime || '').slice(0, 10))}</span></div>`).join('') || '<p class="mut">Noch keine BA abgelegt.</p>') : `<p class="mut">${e(b._vorhanden.text)}</p>`) : '<p class="mut">Damit nichts doppelt entsteht, vorher kurz prüfen.</p>'}
          </div>
        </div>
      </div>
      ${b.stoff ? stoffKarte(b.stoff) : ''}
      ${t ? `<details class="card" data-baopen="abschn" ${b._open && b._open.abschn ? 'open' : ''}><summary><b>Abschnitte: Stichpunkte und Piktogramme</b> ${Pflicht.sum(stufe(t))} <span class="mut">${b.s.filter(x => (x || '').trim()).length} mit Text, ${b.pk.flat().length} Piktogramme: ${e(b.pk.flat().join(', ') || 'keine')}</span></summary>
        <div class="hint">Leere Abschnitte entwirft Claude nach dem Masterregelwerk V3, nichts erfunden, Unklares als „KLÄRUNG ERFORDERLICH“.</div>
        ${t.s.map((h, i) => `<div class="card" style="border-left:6px solid ${farbe}">
          <label class="f"><span><b>${i + 1}. ${e(h)}</b></span><textarea rows="3" ${frei(b) && NOETIG.test(h) ? `data-pf="${stufe(t)}"` : ''} data-baf="s.${i}">${e(b.s[i] || '')}</textarea></label>
          <div class="pkrow">${(b.pk[i] || []).map(c => `<button type="button" class="pk" data-act="baPkWeg" data-i="${i}" data-c="${c}" title="entfernen${b.pkGrund && b.pkGrund[c] ? ', Stichwort: ' + e(b.pkGrund[c]) : ''}">${e(c)} ${e(PKM[c] ? PKM[c][1] : '')} ×</button>`).join('')}
            <select data-baf="pkAdd.${i}"><option value="">+ Piktogramm</option>${PIKTO.filter(p => !(b.pk[i] || []).includes(p[0])).map(p => `<option value="${p[0]}">${p[0]} ${e(p[1])}</option>`).join('')}</select></div>
        </div>`).join('')}
        <p class="mut">Piktogramme aus der Bibliothek in Drive. GHS-Piktogramme nur bei verifizierter CLP-Kennzeichnung aus dem SDB. Vorschläge kommen aus Stichwörtern und sind zu prüfen.</p></details>` : ''}
      <details data-baopen="offen" ${(b._open && b._open.offen) || (b.offen || '').trim() ? 'open' : ''}><summary class="mut">Offene Punkte / KLÄRUNG ERFORDERLICH (optional)</summary>
      <label class="f"><textarea rows="3" data-baf="offen">${e(b.offen || '')}</textarea></label></details>
      <div class="row" style="margin-top:12px">
        <button class="btn pri" data-act="baSpeichern">Speichern (nach Drive)</button>
        <button class="btn ye" data-act="baWord">BA erstellen lassen</button>
      </div>
      <p class="mut">„BA erstellen lassen“ speichert den Entwurf und gibt ihn an Claude. Erstellt wird die Word-Datei aus der Originalvorlage, sobald du im Chat „Aufträge abarbeiten“ schreibst. Sie landet im Kundenordner unter 060_Betriebsanweisungen.${b.status === 'Word angefordert' ? ` <b>${st.fertig || st.info ? e(st.text) + '.' : 'Für diese BA ist die Erstellung bereits angefordert.'}</b>${st.info ? ' ' + e(st.info) : ''}${st.link ? ` <a href="${e(st.link)}" target="_blank" rel="noopener">öffnen ↗</a>` : ''}` : ''}</p>`;
  }

  // Eingaben direkt in cur übernehmen (Render ersetzt das HTML)
  async function eingabe(el, final) {
    if (!cur) return;
    const f = el.dataset.baf, v = el.value;
    if (f === 'kundeId') {
      cur.kundeId = v; cur._vorhanden = null;
      const k = v ? await DB.get('kunden', v) : null;
      cur.kunde = kundeKurz(k);
      if (final) api.render();
      return;
    }
    if (f.startsWith('kopf.')) { cur.kopf[f.slice(5)] = v; if (final && ['gegenstand', 'notiz', 'taetigkeit'].includes(f.slice(5))) { neuBerechnen(cur); api.render(); } return; }
    if (f.startsWith('s.')) { cur.s[+f.slice(2)] = v; return; }
    if (f.startsWith('pkAdd.') && v) { const i = +f.slice(6); (cur.pk[i] = cur.pk[i] || []).push(v); cur.pkManuell = true; api.render(); return; }
    if (f === 'vorlageManuell') {
      if (v) { cur.vorlage = v; cur.vw = { man: true, eindeutig: true }; } else { cur.vw = null; }
      cur.pkManuell = false; neuBerechnen(cur); api.render(); return;
    }
    if (f === 'status' || f === 'offen') cur[f] = v; if (f === 'status' && final) api.render();
  }

  async function wordAnfordern(b = cur) {
    if (!b.kunde) throw new Error('Kunde fehlt.');
    if (!(b.kopf.gegenstand || '').trim()) b.kopf.gegenstand = 'offen';
    // Stoff aus dem Gefahrstoffverzeichnis: SDB lesen, offene Punkte neu bestimmen
    const sdbText = b.stoff ? await GefBa.vorbereiten(b) : null, vorher = { status: b.status, auftragId: b.auftragId };
    if (b.stoff) neuBerechnen(b);
    const t = BAVM[b.vorlage];
    // Früher automatisch gesetzter Hinweis zur alten Gefahrstoffvorlage, erledigt mit der Fassung vom 23.12.2026.
    b.offen = (b.offen || '').split('\n').filter(z => !z.startsWith('Gefahrstoffvorlage liegt nur als Archivfassung')).join('\n').trim();
    b.status = 'Word angefordert'; b.auftragId = DB.id('a');
    try { await speichern(b); } catch (err) { Object.assign(b, vorher); throw err; }
    try { await auftragAnlegen(b, t, sdbText); }
    catch (err) { Object.assign(b, vorher); try { await speichern(b); } catch (_) { /* ohne Netz bleibt der Stand in Drive */ } throw err; }
  }
  async function auftragAnlegen(b, t, sdbText) {
    const jetzt = new Date().toISOString();
    const kd = await DB.get('kunden', b.kundeId);
    const auftrag = {
      format: 'mg-asi-auftrag/1', id: b.auftragId, typ: 'ba-erstellen', erstellt: jetzt, status: 'offen',
      kunde: b.kunde, ba: { fileId: b.fileId, id: b.id },
      vorlage: { key: b.vorlage, farbe: t.f, name: t.n, driveId: t.id, abschnitte: t.s },
      piktogramme: { ordner: PIKTO_ORDNER, jeAbschnitt: b.pk },
      masterregelwerk: MASTER_ID,
      hinweis: `Betriebsanweisung „${b.kopf.gegenstand}“ aus der Originalvorlage erstellen, Texte aus der BA-Datei übernehmen, leere Abschnitte nach Masterregelwerk V3 entwerfen. Einseitig, 9 pt, Status FACHLICH PRÜFBAR oder KLÄRUNG ERFORDERLICH.${b.stoff ? ' Stoffangaben aus dem Gefahrstoffverzeichnis und Text des Sicherheitsdatenblatts liegen bei, Punkte unter „klaeren“ beachten.' : ''}`,
      ...(b.stoff ? { stoff: { ...b.stoff, h: GefBa.hListe(b.stoff.h), arbeitsbereich: b.kopf.arbeitsplatz || '', taetigkeit: b.kopf.taetigkeit || '' }, sdbAbschnitte: sdbText, klaeren: b.stoff.klaeren } : {}),
      regeln: (b.kunde.typ === 'ind'
        ? 'Individual-Kunde: keine Übertragung nach myASI. Ablage nur unter ' + (kd ? await Dateien.kundenPfad(kd) : 'myASI/Individual_Kunden/<Firmenname>') + '/060_Betriebsanweisungen.'
        : 'ASD-Kunde: Ablage unter ASD_Kunden/<Nr>_<Name>/060_Betriebsanweisungen. Nach myASI nur nach ausdrücklichem Ja im Chat.') + ' Nichts erfinden, Unklares als NICHT VERIFIZIERT oder KLÄRUNG ERFORDERLICH.',
      ergebnis: null
    };
    const app = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    const auf = await Drive.ensureFolder('auftraege', app);
    const name = `Auftrag_${jetzt.slice(0, 10)}_ba-erstellen_${(b.kunde.nr || b.kunde.name).replace(/[\/\\:*?"<>|]/g, '_')}_${b.id}.json`;
    await Drive.upload(name, 'application/json', new Blob([JSON.stringify(auftrag, null, 2)], { type: 'application/json' }), auf);
  }

  async function aktion(t) {
    const run = async (fn, ok) => { try { await fn(); if (ok) api.toast(ok); } catch (err) { console.error(err); api.toast(err.message || String(err), 6000); } api.render(); return true; };
    switch (t.dataset.act) {
      case 'baNeu': cur = leer(Wf.fest() && await DB.get('kunden', Wf.fest())); location.hash = 'ba/' + cur.id; cur._neu = true; return true;
      case 'baFarbe': if (cur.vw) cur.vw.man = false; cur.pkManuell = false; neuBerechnen(cur); api.render(); return true;
      case 'baPkWeg': { const i = +t.dataset.i; cur.pk[i] = (cur.pk[i] || []).filter(c => c !== t.dataset.c); cur.pkManuell = true; api.render(); return true; }
      case 'baVorhanden': return run(async () => { const k = await DB.get('kunden', cur.kundeId); cur._vorhanden = await vorhandeneBA(k); });
      case 'baSpeichern': {
        const l = frei(cur) ? luecken(cur) : [];   // Entwurf speichern geht immer ohne Nachfrage nach Lücken
        const ok = await Pflicht.fragen('Betriebsanweisung', l, { folge: 'Leeres bleibt „KLÄRUNG ERFORDERLICH“. Speichern geht trotzdem, ergänzen kannst du jederzeit.' });
        if (!ok || (ok !== 'weiter' && !Vorgang.bestaetigen('Betriebsanweisung (Entwurf)'))) return true;
        return run(speichern, 'In Drive gespeichert (myASI/_app/ba).');
      }
      case 'baWord': {
        const b = cur, l = luecken(b).filter(x => x.s === 'P' || x.z.includes('kopf.')), k = b.kundeId && await DB.get('kunden', b.kundeId), t = BAVM[b.vorlage];
        for (const x of l) if (x.z.includes('kundeId')) x.halt = true;   // ohne Kunde keine Ablage
        if (!t) l.push({ s: 'P', t: 'Gegenstand oder Beschreibung, daraus folgt die Farbvorlage', z: '[data-baf="kopf.notiz"]', halt: true });
        if (!(await Pflicht.fragen('Betriebsanweisung', l, { kunde: k || undefined, folge: l.some(x => x.halt) ? 'Ohne Kunde und Farbvorlage gibt es keinen Auftrag. Den Entwurf kannst du trotzdem weiterbearbeiten und speichern.' : 'Fehlendes steht im Auftrag und im Entwurf als „KLÄRUNG ERFORDERLICH“.' }))) return true;
        const fehlt = l.map(x => x.t).join(', ');
        return run(async () => { if (fehlt && !String(b.offen || '').includes(`KLÄRUNG ERFORDERLICH: ${fehlt}`)) b.offen = [b.offen, `KLÄRUNG ERFORDERLICH: ${fehlt}`].filter(Boolean).join('\n'); await wordAnfordern(b); await Desktop.auftraegeLaden(true); }, 'An Claude übergeben. Im Chat „Aufträge abarbeiten“ schreiben.');
      }
    }
    return false;
  }

  function init(a) {
    api = a;
    document.addEventListener('input', ev => { const el = ev.target.closest('[data-baf]'); if (el && el.tagName !== 'SELECT') eingabe(el, false); });
    document.addEventListener('change', ev => { const el = ev.target.closest('[data-baf]'); if (el) eingabe(el, true); });
    document.addEventListener('toggle', ev => { const d = ev.target; if (cur && d.dataset && d.dataset.baopen) cur._open = { ...(cur._open || {}), [d.dataset.baopen]: d.open }; }, true);
  }

  return { views, aktion, init, listeLaden, farbe, piktoVorschlag, BAVM, leer, stand, vorhandeneBA, anfordern: wordAnfordern, oeffnen: b => { neuBerechnen(b); cur = b; } };
})();
