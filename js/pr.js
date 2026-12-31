// Regal- und Leiterprüfung (Modul 06, Marco 21.12.2026). Für ASD- und Individual-Kunden.
// Je Prüfung ein Teil: Regal (Prüfliste nach Vorlage „Regalprüfung Rev02“ vom 04.12.2026, Ampel nach DIN EN 15635 /
// DGUV Information 208-043) oder Leiter (Organisation einmal je Termin + Liste je Leiter, DGUV Information 208-016).
// Vor Ort: ankreuzen, Bemerkung, Fotos direkt am Prüfpunkt oder frei. Beim Abgleich entstehen in
// <Kundenordner>/200_Regal und Leiterprüfungen/<Datum>_<Regal|Leiter>/ Fotos, Erfassungsdatei (JSON) und ein
// Prüfprotokoll als Word (ENTWURF). Dazu ein Auftrag an Claude (freie Fotos zuordnen, Texte, Endfassung).
// Die App schreibt nie nach myASI. Eine Leistungsnummer ist optional und wird nur mitgeschrieben.
const Pr = (() => {
  let api;
  const ORDNER = '200_Regal und Leiterprüfungen';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const TEIL = { regal: 'Regalprüfung', leiter: 'Leiterprüfung' };
  const KURZ = { regal: 'Regal', leiter: 'Leiter' };
  const STATUS = { erfassung: 'in Erfassung', abgeschlossen: 'abgeschlossen, wartet auf Abgleich', synchronisiert: 'in Drive' };
  const PRUEFER = 'Marco Guddack';

  // ---------- Regal: Prüfliste nach Rev02 ----------
  const R_ARTEN = ['Palettenregal', 'Fachbodenregal', 'Kragarmregal', 'Weitspannregal', 'Durchlaufregal', 'Einfahrregal', 'Verschieberegal', 'Sonstiges'];
  const R_STAMM = [
    { k: 'bereich', t: 'Gebäude / Halle / Bereich' }, { k: 'prses', t: 'Regalverantwortliche Person (PRSES)' },
    { k: 'art', t: 'Regalart', opt: R_ARTEN }, { k: 'hersteller', t: 'Hersteller' }, { k: 'typ', t: 'Regaltyp / System' },
    { k: 'baujahr', t: 'Baujahr / Kommissions-Nr.' }, { k: 'umfang', t: 'Umfang (Regalzeilen / Felder / Ebenen)' },
    { k: 'fachlast', t: 'Max. Fachlast laut Belastungsschild [kg]', num: 1 }, { k: 'feldlast', t: 'Max. Feldlast laut Belastungsschild [kg]', num: 1 },
    { k: 'ladeeinheit', t: 'Max. Last je Ladeeinheit [kg]', num: 1 }, { k: 'anleitung', t: 'Montage- und Betriebsanleitung vorhanden', opt: ['ja', 'nein', 'nicht bekannt'] },
    { k: 'foerder', t: 'Eingesetzte Fördermittel (z. B. Stapler, Hand)' }
  ];
  const R = [
    { g: '1 Lagerumgebung', p: [
      { id: '1.1', q: 'Beleuchtung der Lagerfläche und Regalgänge ausreichend', kr: 'Gänge und Beschriftungen gut erkennbar, keine Blendung, Leuchten funktionsfähig', gr: 'ASR A3.4' },
      { id: '1.2', q: 'Breite der Verkehrswege mit Flurförderzeugen', kr: 'Fahrzeug- bzw. Ladungsbreite + Randzuschlag 2 × 0,50 m (bei < 20 km/h); bei gemeinsamem Fußgänger- und Fahrzeugverkehr 2 × 0,75 m', gr: 'ASR A1.8 Abschn. 4.3, Tab. 3' },
      { id: '1.3', q: 'Gangbreiten zwischen Lagereinrichtungen', kr: 'Wege zwischen Lagereinrichtungen ≥ 1,25 m; Nebengänge nur für Be- und Entladen von Hand ≥ 0,75 m', gr: 'ASR A1.8 Tab. 2 Nr. 10, 11' },
      { id: '1.4', q: 'Ordnung und Sauberkeit, Verkehrswege frei', kr: 'Keine abgestellten Paletten, Reifen oder Ware in Gängen; kein verschüttetes Lagergut; Fluchtwege frei', gr: 'ASR A1.8, ASR A2.3' },
      { id: '1.5', q: 'Zustand des Hallenbodens', kr: 'Keine Risse, Absenkungen oder Ausbrüche an Fußplatten; Stützen nicht eingesunken', gr: 'DIN EN 15635; DGUV FAQ Lagereinrichtungen' }] },
    { g: '2 Dokumentation und Kennzeichnung', p: [
      { id: '2.1', q: 'Montage- und Betriebsanleitung vorhanden; Aufbau entspricht Anleitung', kr: 'Fachhöhen, Feldaufteilung, Verbände und Zubehör unverändert oder Änderung vom Hersteller freigegeben', gr: 'DGUV I 208-043 Ziff. 4.1' },
      { id: '2.2', q: 'Belastungsschild vorhanden, lesbar, aktuell', kr: 'Hersteller/Einführer, Typ, Baujahr oder Kommissions-Nr., zulässige Fach- und Feldlasten, max. Last der Ladeeinheit; dauerhaft und gut sichtbar', gr: 'DGUV I 208-061 Ziff. 4.2.7.1' },
      { id: '2.3', q: 'Kragarmregale: Belastungsangaben je Kragarm und Stütze', kr: 'Zulässige Last je Kragarm und je Stütze angegeben', gr: 'DGUV I 208-061 Ziff. 4.2.7.2' },
      { id: '2.4', q: 'Mängel aus der letzten Prüfung beseitigt', kr: 'Vorheriger Prüfbericht liegt vor, Maßnahmen als erledigt dokumentiert', gr: '§ 14 Abs. 7 BetrSichV' },
      { id: '2.5', q: 'Regelmäßige Sichtkontrollen durchgeführt und dokumentiert', kr: 'Regalverantwortliche Person benannt; Kontrollnachweise lückenlos', gr: 'DIN EN 15635; DGUV I 208-043' }] },
    { g: '3 Ladungsträger und Ladeeinheiten', p: [
      { id: '3.1', q: 'Ladungsträger unbeschädigt', kr: 'Paletten ohne gebrochene oder fehlende Bretter, Klötze; Gitterboxen ohne verbogene Rahmen, Füße oder Gitter', gr: 'DGUV I 208-061 Anhang 3' },
      { id: '3.2', q: 'Ladeeinheiten stabil und gesichert', kr: 'Ladung gestretcht/umreift, keine Überstände, Lagergut kann nicht herabfallen', gr: 'DGUV I 208-043; DIN EN 15635' },
      { id: '3.3', q: 'Maximalmaße und -gewichte der Ladeeinheiten eingehalten', kr: 'Abmessungen und Gewicht entsprechen Auslegung und Belastungsschild', gr: 'DGUV I 208-043' },
      { id: '3.4', q: 'Lage der Ladeeinheiten im Regal', kr: 'Zentrisch auf den Trägern, Palettenkufen quer zu den Trägern, ausreichende Freiräume zu Stützen und Nachbarladung', gr: 'DIN EN 15635; DIN EN 15620' }] },
    { g: '4 Regalkonstruktion', p: [
      { id: '4.1', q: 'Stützen: Schäden durch Anfahren', kr: 'Grün ≤ 5 mm in Gassenrichtung und ≤ 3 mm quer je 1000 mm Messlänge; orange bis zum Doppelten; rot darüber. Risse oder Knicke stets rot.', gr: 'DIN EN 15635 Abschn. 9; DGUV I 208-043 Abschn. 4.2' },
      { id: '4.2', q: 'Aussteifungen (Diagonalen, Horizontalen)', kr: 'Vollständig, richtig angeordnet; Verformung grün ≤ 10 mm/m, orange bis 20 mm/m, rot darüber', gr: 'DIN EN 15635; DGUV I 208-043 Abschn. 4.2' },
      { id: '4.3', q: 'Traversen / Längsträger', kr: 'Bleibende vertikale Verformung (unbelastet) ≤ L/1000; Durchbiegung unter Nennlast ≤ L/200; Anschlüsse und Haken unbeschädigt', gr: 'DIN EN 15635; DGUV I 208-043 Abschn. 4.4' },
      { id: '4.4', q: 'Kragarme und Kragarmstützen', kr: 'Keine bleibende Verformung; Durchbiegung innerhalb der Herstellerangabe; Arme vollständig gesichert', gr: 'Herstellerangabe; DGUV I 208-061 Ziff. 4.3.1' },
      { id: '4.5', q: 'Lotrechter Stand der Stützen', kr: 'Schiefstellung ≤ 0,5 % der Höhe (H/200), sofern der Hersteller keine engeren Werte vorgibt; Messung mit 1-m-Wasserwaage', gr: 'DIN EN 15635; DGUV I 208-043 Abschn. 4.5' },
      { id: '4.6', q: 'Risse, Korrosion, Schweißnähte', kr: 'Keine Risse im Grundmaterial oder in Schweißnähten; keine tragfähigkeitsmindernde Korrosion', gr: 'DGUV I 208-043' },
      { id: '4.7', q: 'Fußplatten und Bodenverankerung', kr: 'Fußplatten vorhanden und vollflächig aufliegend; Anker vollständig und fest; Unterlegplatten nach Anleitung', gr: 'DGUV I 208-061 Ziff. 4.2.1; Herstellerangabe' },
      { id: '4.8', q: 'Aushebesicherungen der Traversen', kr: 'An jedem Trägeranschluss vorhanden und wirksam', gr: 'DGUV I 208-061 Ziff. 4.2.3.3' },
      { id: '4.9', q: 'Anfahrschutz an Eckbereichen und Durchfahrten', kr: 'Vorhanden bei Beschickung mit nicht leitliniengeführten Fördermitteln; nicht mit dem Regal verbunden; gelb-schwarz; unbeschädigt', gr: 'DGUV I 208-061 Ziff. 4.2.5; ASR A1.3' },
      { id: '4.10', q: 'Durchschiebesicherung bei Doppelregalen', kr: 'Bei beidseitiger Beschickung mit Fördermitteln wirksam oder ausreichender Sicherheitsabstand zwischen den Ladeeinheiten', gr: 'DGUV I 208-061 Ziff. 4.2.4.3/4.2.4.4' },
      { id: '4.11', q: 'Sicherung gegen Herabfallen', kr: 'Nicht beschickte Seiten und Bereiche über Durchgängen gegen Herabfallen von Ladeeinheiten und Lagergut gesichert', gr: 'DGUV I 208-061 Ziff. 4.2.4.1/4.2.4.2' },
      { id: '4.12', q: 'Auflagen, Fachböden, Gitterroste', kr: 'Vollständig, richtig eingelegt und gesichert; Tiefenauflagen bei Bedarf vorhanden', gr: 'DGUV I 208-061 Ziff. 4.2.3' },
      { id: '4.13', q: 'Belastung der Fächer und Felder', kr: 'Keine Überlastung gegenüber Belastungsschild; Punktlasten berücksichtigt', gr: 'DGUV I 208-043; DIN EN 15635' },
      { id: '4.14', q: 'Verbindungen, Abstandhalter, Wandanker', kr: 'Doppelregal-Abstandhalter und Wandverbindungen nach Montageanleitung vorhanden und fest', gr: 'Montageanleitung' }] }
  ];
  const R_PUNKTE = R.flatMap(g => g.p);
  const R_WERTE = [['io', 'i. O.'], ['gruen', 'grün'], ['orange', 'orange'], ['rot', 'rot'], ['nz', 'n. z.'], ['ng', 'n. g.']];
  const BEFUND = new Set(['gruen', 'orange', 'rot']);
  const FRIST = { gruen: 'bis zur nächsten Prüfung beobachten', orange: 'zeitnah, Vorschlag 4 Wochen', rot: 'sofort entladen und sperren' };
  const codesVon = v => Array.isArray(v.codes) ? v.codes : (v.code ? [v.code] : []);   // ab v0.6.24 mehrere Maßnahmen je Punkt
  const codesTxt = (v, sep) => codesVon(v).map(c => c + ': ' + wertTxt(CODES, c)).join(sep);
  const CODES = [['i', 'instand setzen'], ['m', 'montieren/ergänzen'], ['e', 'ersetzen'], ['z', 'zentrisch einlagern'], ['s', 'entladen und sperren'], ['u', 'umlagern/Last reduzieren'], ['o', 'organisieren'], ['io', 'i. O., keine Maßnahme erforderlich']];
  const PRUEFARTEN = ['Experteninspektion (wiederkehrend)', 'Prüfung nach Montage, vor erster Verwendung', 'Prüfung nach Änderung oder Schadensereignis'];

  // ---------- Leiter: Organisation (einmal je Termin) und Zustand je Leiter ----------
  const L_ARTEN = [['anlege', 'Anlegeleiter'], ['steh', 'Stehleiter'], ['mehrzweck', 'Mehrzweckleiter'], ['schiebe', 'Schiebeleiter'], ['podest', 'Podestleiter'], ['tritt', 'Tritt'], ['roll', 'Rollleiter (Regalleiter)'], ['sonst', 'Sonstige']];
  const L_WERKSTOFF = ['Aluminium', 'Holz', 'GFK', 'Stahl', 'Kunststoff'];
  const L_NORM = ['vorhanden', 'fehlt', 'nicht lesbar'];
  const L_ORG = [
    { id: 'L0.1', q: 'Leitern und Tritte nummeriert oder anders eindeutig gekennzeichnet, sodass bei Prüfungen jede erfasst wird' },
    { id: 'L0.2', q: 'Geeignete Leitern in ausreichender Zahl bereitgestellt und am Einsatzort leicht erreichbar' },
    { id: 'L0.3', q: 'Nicht benutzte Leitern geschützt aufbewahrt (mechanische Beschädigung, Nässe, Austrocknung)' },
    { id: 'L0.4', q: 'Leitern mit Schäden sofort aus dem Verkehr gezogen; nicht instandsetzbare unbrauchbar gemacht' },
    { id: 'L0.5', q: 'Für ausgesonderte Leitern Ersatz bereitgestellt' },
    { id: 'L0.6', q: 'Gefährdungsbeurteilung berücksichtigt Arbeiten mit Leitern (TRBS 2121 Teil 2); Beschäftigte unterwiesen' },
    { id: 'L0.7', q: 'Benutzer führen vor jeder Benutzung eine Sichtkontrolle durch; Mängel werden gemeldet' }
  ];
  const L_ZU = [
    { id: 'L2.1', q: 'Holme/Wangen ohne Risse, Brüche, Verformung; nicht behelfsmäßig verlängert' },
    { id: 'L2.2', q: 'Sprossen/Stufen vollzählig, fest verbunden, ohne Behelfsreparatur (Draht, aufgenagelte Latten, Rundeisen)' },
    { id: 'L2.3', q: 'Fußpunkte: Rutschsicherung (Gummifüße, Spitzen, Traverse) vorhanden und intakt' },
    { id: 'L2.4', q: 'Gelenke, Spreizsicherung, Beschläge und Verriegelungen funktionsfähig' },
    { id: 'L2.5', q: 'Kennzeichnung und Benutzungshinweise vorhanden und lesbar' },
    { id: 'L2.6', q: 'Ausreichend lang: Anlegeleiter ragt beim Übersteigen 1 m über die Austrittsstelle', arten: ['anlege', 'mehrzweck', 'schiebe'] },
    { id: 'L2.7', q: 'Stufenanlegeleiter: Aufsetz-/Einhakvorrichtung so angebracht, dass die Stufen waagerecht stehen', arten: ['anlege'] },
    { id: 'L2.8', q: 'Stehleiter: keine Widerlager an den Holmenden; Stufen/Plattform eben und fest', arten: ['steh', 'mehrzweck', 'podest'] },
    { id: 'L2.9', q: 'Rollleiter: beim Betreten selbsttätig gegen Verschieben gesichert, Kopfrollen gegen Aushängen gesichert, Endanschläge der Laufschienen in Ordnung', arten: ['roll'] },
    { id: 'L2.10', q: 'Haltebügel/Geländer fest; Rollen bei Belastung arretiert', arten: ['podest', 'tritt'] }
  ];
  const L_WERTE = [['io', 'i. O.'], ['mangel', 'Mangel'], ['nz', 'n. z.']];
  const O_WERTE = [['io', 'ja'], ['mangel', 'nein'], ['nz', 'n. z.']];
  const L_ERG = [['io', 'i. O., Plakette'], ['mangel', 'Mangel, instand setzen'], ['aus', 'ausgesondert']];

  const GRUNDLAGEN = {
    regal: ['Betriebssicherheitsverordnung (BetrSichV) §§ 3, 4, 14', 'TRBS 1201 Prüfungen und Kontrollen von Arbeitsmitteln', 'TRBS 1203 Zur Prüfung befähigte Personen',
      'DGUV Information 208-061 Lagereinrichtungen und Ladungsträger (11/2023, aktualisiert 07/2024; ersetzt die zurückgezogene DGUV Regel 108-007)',
      'DGUV Information 208-043 Sicherheit von Regalen (06/2020)', 'DIN EN 15635:2009-08 Ortsfeste Regalsysteme aus Stahl, Anwendung und Wartung', 'DIN EN 15620 Verstellbare Palettenregale, Grenzabweichungen',
      'ASR A1.8 Verkehrswege, ASR A1.3 Sicherheitskennzeichnung, ASR A3.4 Beleuchtung'],
    leiter: ['Betriebssicherheitsverordnung (BetrSichV) §§ 3, 4, 14', 'TRBS 1201 Prüfungen und Kontrollen von Arbeitsmitteln', 'TRBS 1203 Zur Prüfung befähigte Personen',
      'TRBS 2121 Teil 2 Gefährdung von Beschäftigten bei der Verwendung von Leitern', 'DGUV Information 208-016 Die Verwendung von Leitern und Tritten (08/2022)',
      'DIN EN 131 (Reihe) Leitern; DIN EN 14183 Tritte']
  };
  const HINWEISE = {
    regal: 'Regale sind Arbeitsmittel nach BetrSichV. Art, Umfang und Fristen der Prüfungen legt der Arbeitgeber in der Gefährdungsbeurteilung fest (§ 3 Abs. 6 BetrSichV). Die Experteninspektion durch eine zur Prüfung befähigte Person erfolgt in Abständen von höchstens 12 Monaten; dazwischen führt die regalverantwortliche Person regelmäßige Sichtkontrollen durch (üblich wöchentlich, Intervall nach Gefährdungsbeurteilung). Beschäftigte melden Schäden sofort. Schäden werden nach dem Ampelsystem der DIN EN 15635 bewertet: Rot: betroffenen Bereich sofort entladen und bis zur Instandsetzung sperren. Orange: gefährlicher Schaden, zeitnah instand setzen, bis dahin die betroffenen Felder nach Entnahme nicht wieder beladen. Grün: beobachten, bei der nächsten Prüfung erneut bewerten; beschädigte Bauteile kennzeichnen. Instandsetzung nur mit Originalteilen oder vom Hersteller freigegebenen Teilen; beschädigte Stützen werden ersetzt, nicht gerichtet. Prüfergebnisse sind mindestens bis zur nächsten Prüfung aufzubewahren (§ 14 Abs. 7 BetrSichV).',
    leiter: 'Leitern und Tritte sind Arbeitsmittel nach BetrSichV. Art, Umfang und Fristen der wiederkehrenden Prüfung legt der Arbeitgeber in der Gefährdungsbeurteilung fest; die DGUV Information 208-016 empfiehlt mindestens eine jährliche Prüfung durch eine zur Prüfung befähigte Person. Zusätzlich prüft der Benutzer vor jeder Benutzung den ordnungsgemäßen Zustand. Leitern mit Mängeln sind sofort zu kennzeichnen und der Benutzung zu entziehen; nicht instandsetzbare Leitern unbrauchbar machen. Nach einer Instandsetzung prüft eine befähigte Person den sicheren Zustand. Prüfergebnisse sind mindestens bis zur nächsten Prüfung aufzubewahren (§ 14 Abs. 7 BetrSichV).'
  };

  const e = s => api.e(s);
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const hhmm = iso => iso ? new Date(iso).toTimeString().slice(0, 5) : '';
  const zeitAus = (datum, hm) => hm ? new Date(`${datum}T${hm}:00`).toISOString() : null;
  const monatPlus = (datum, n) => { const d = new Date(datum + 'T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
  const monatDE = ym => ym ? ym.split('-').reverse().join('/') : '';
  const wertTxt = (liste, w) => (liste.find(x => x[0] === w) || [, ''])[1];
  const leiterZu = l => L_ZU.filter(p => !p.arten || !l.art || p.arten.includes(l.art));
  const domId = s => 'pp_' + String(s).replace(/[^\w]/g, '_');
  // Prüfpunkt-Nummern enthalten Punkte (4.1); in Pfaden daher als 4_1 geschrieben
  const pp = id => String(id).replace(/\./g, '_');
  function zerlegen(s) {
    const t = String(s).split('.');
    if (t[0] === 'o' && t[1]) t[1] = t[1].replace(/_/g, '.');
    if ((t[0] === 'a' || t[0] === 'l') && t[2] === 'p' && t[3]) t[3] = t[3].replace(/_/g, '.');
    return t;
  }

  // ---------- Daten ----------
  function neueAnlage(datum) { return { id: DB.id('an'), stamm: {}, punkte: {}, plakette: { an: false, bis: monatPlus(datum, 12) } }; }
  // Nächste freie Nummer: L-01 -> L-02 (Stellen bleiben), ohne Ziffern leer
  function naechsteNr(nr, leitern) {
    const m = String(nr || '').match(/^(.*?)(\d+)(\D*)$/); if (!m) return '';
    const belegt = new Set(leitern.map(l => l.nr));
    let z = parseInt(m[2], 10), kand;
    do { z++; kand = m[1] + String(z).padStart(m[2].length, '0') + m[3]; } while (belegt.has(kand));
    return kand;
  }
  function neueLeiter(datum, vorlage) {
    const l = { id: DB.id('le'), nr: '', art: '', werkstoff: '', standort: '', typ: '', norm: '', punkte: {}, erg: '', bis: monatPlus(datum, 12), n: '' };
    if (vorlage) Object.assign(l, { art: vorlage.art, werkstoff: vorlage.werkstoff, standort: vorlage.standort, typ: vorlage.typ, norm: vorlage.norm });
    return l;
  }
  // Zeile aus dem Regal-/Leiterbestand (js/bst.js): Stammdaten und Nummer übernommen, geprüft wird neu
  function ausBestand(p, x) {
    const vor = Bst.letzteText(x);
    if (p.teil === 'regal') return { ...neueAnlage(p.datum), stamm: { ...x.d }, bid: x.id, etikett: x.etikett, vor };
    return { ...neueLeiter(p.datum, x.d), nr: x.nr, bid: x.id, etikett: x.etikett, vor };
  }
  const ergebnis = (p, z) => p.teil === 'regal' ? anlageStand(z).ergebnis : wertTxt(L_ERG, z.erg);
  async function neu(kundeId, teil) {
    const k = await DB.get('kunden', kundeId);
    if (!k) throw new Error('Kunde nicht gefunden.');
    if (!TEIL[teil]) throw new Error('Unbekannter Prüfteil.');
    const datum = new Date().toLocaleDateString('sv-SE');
    const p = { id: DB.id('pr'), kundeId, teil, status: 'erfassung', datum, beginn: new Date().toISOString(), ende: null,
      pruefart: PRUEFARTEN[0], bemerkung: '', leistung: { nr: '' }, kundeName: '', fotoNr: 0, erstellt: new Date().toISOString() };
    if (teil === 'regal') p.anlagen = [neueAnlage(datum)];
    else { p.org = {}; p.leitern = [neueLeiter(datum)]; }
    await DB.put('pruefungen', p);
    return p;
  }
  // Was der Auftraggeber unterschreibt. Ändert es sich danach, gilt die Unterschrift nicht mehr (wie js/unterschrift.js).
  // Nicht dazu zählen Name, Status, Endzeit (setzt der Abschluss) und Bestandsverweise.
  const inhalt = p => JSON.stringify([p.datum, p.beginn, p.pruefart, p.anlagen, p.leitern, p.org, p.bemerkung, p.fotoNr], (k, v) => ['bid', 'geaendert'].includes(k) ? undefined : v);
  let kette = Promise.resolve();
  function aendern(id, fn) {
    const lauf = kette.then(async () => {
      const p = await DB.get('pruefungen', id);
      if (!p) throw new Error('Prüfung nicht gefunden.');
      const vorher = inhalt(p), sig = p.sig;
      fn(p); p.geaendert = new Date().toISOString();
      const weg = sig && p.sig === sig && p.status === 'erfassung' && inhalt(p) !== vorher;
      if (weg) { p.sig = null; p.sigAm = null; }
      await DB.put('pruefungen', p);
      if (weg) { api.toast('Inhalt geändert: Die Unterschrift des Auftraggebers wurde verworfen, bitte neu einholen.', 6000); setTimeout(() => api.render(), 0); }
      return p;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }
  // Pfad-Ziel im Datensatz: a.<anlage>.p.<punkt> | a.<anlage>.stamm | a.<anlage>.plakette | o.<punkt> | l.<leiter> | l.<leiter>.p.<punkt>
  function ziel(p, pfad, anlegen) {
    const t = zerlegen(pfad);
    if (t[0] === 'a') {
      const a = p.anlagen.find(x => x.id === t[1]); if (!a) return null;
      if (t[2] === 'p') return a.punkte[t[3]] || (anlegen ? (a.punkte[t[3]] = {}) : null);
      if (t[2] === 'stamm') return a.stamm;
      if (t[2] === 'plakette') return a.plakette;
      return a;
    }
    if (t[0] === 'o') return p.org[t[1]] || (anlegen ? (p.org[t[1]] = {}) : null);
    if (t[0] === 'l') {
      const l = p.leitern.find(x => x.id === t[1]); if (!l) return null;
      if (t[2] === 'p') return l.punkte[t[3]] || (anlegen ? (l.punkte[t[3]] = {}) : null);
      return l;
    }
    if (t[0] === 'leistung') return p.leistung;
    return p;
  }
  // Bezeichnung einer Foto-Zuordnung für Liste, Dateiname und Bericht
  function refText(p, ref, kurz) {
    if (!ref) return kurz ? 'frei' : 'ohne Zuordnung';
    const t = zerlegen(ref);
    if (t[0] === 'a') {
      const i = p.anlagen.findIndex(x => x.id === t[1]); if (i < 0) return '?';
      const a = p.anlagen[i], an = `Anlage ${i + 1}${a.stamm.bereich && !kurz ? ' (' + a.stamm.bereich + ')' : ''}`;
      if (t[2] !== 'p') return kurz ? `A${i + 1}` : an;
      const pk = R_PUNKTE.find(x => x.id === t[3]);
      return kurz ? `A${i + 1}_${t[3]}` : `${an}, ${t[3]} ${pk ? pk.q : ''}`;
    }
    if (t[0] === 'o') { const pk = L_ORG.find(x => x.id === t[1]); return kurz ? t[1] : `${t[1]} ${pk ? pk.q : ''}`; }
    if (t[0] === 'l') {
      const i = p.leitern.findIndex(x => x.id === t[1]); if (i < 0) return '?';
      const l = p.leitern[i], ln = `Leiter ${l.nr || i + 1}`;
      if (t[2] !== 'p') return kurz ? `L${i + 1}` : ln;
      const pk = L_ZU.find(x => x.id === t[3]);
      return kurz ? `L${i + 1}_${t[3]}` : `${ln}, ${t[3]} ${pk ? pk.q : ''}`;
    }
    return '?';
  }
  // Zusammenfassung je Anlage (Ampel) bzw. Leiter
  function anlageStand(a) {
    const z = { gruen: 0, orange: 0, rot: 0, ng: 0, offen: 0 };
    for (const pk of R_PUNKTE) {
      const w = (a.punkte[pk.id] || {}).w;
      if (!w) z.offen++; else if (z[w] !== undefined) z[w]++;
    }
    z.ergebnis = z.rot ? 'Befund ROT: betroffene Bereiche sofort entladen und sperren' : (z.orange || z.gruen) ? 'mit Befunden' : (z.ng || z.offen) ? 'Prüfung unvollständig' : 'ohne Befund';
    return z;
  }
  function leiterStand(p) {
    const z = { io: 0, mangel: 0, aus: 0, offen: 0 };
    for (const l of p.leitern) { if (z[l.erg] !== undefined) z[l.erg]++; else z.offen++; }
    return z;
  }
  async function fotosVon(id) { return (await DB.byIndex('dateien', 'besuch', id)).filter(d => d.art === 'prfoto').sort((a, b) => a.nr - b.nr); }

  // ---------- Ansichten ----------
  const segBtns = (pfad, liste, w, dis, klasse, pf) => `<div class="seg prw ${klasse || ''}" role="group" ${pf ? `data-pf="${pf}" data-pfo` : ''}>${liste.map(([v, t]) =>
    `<button type="button" data-act="prw" data-pfad="${e(pfad)}" data-v="${v}" aria-pressed="${w === v}" ${dis}>${e(t)}</button>`).join('')}</div>`;
  const kamera = (ref, dis) => dis ? '' : `<label class="btn prcam" title="Foto zu diesem Punkt aufnehmen">Foto<input type="file" accept="image/*" capture="environment" hidden data-prfoto="${e(ref)}" data-kamera="1"></label><label class="btn prcam" title="Foto(s) aus der Galerie zu diesem Punkt">Galerie<input type="file" accept="image/*" multiple hidden data-prfoto="${e(ref)}"></label>`;
  const daumen = (fotos, ref, dis) => { const f = fotos.filter(x => (x.ref || '') === ref); return f.length ? `<div class="prthumbs">${f.map(x => `<img data-prthumb="${e(x.id)}" data-foto="${e(x.id)}" data-fototitel="Foto ${x.nr}" ${dis ? 'data-fotoweg="0"' : ''} alt="Foto ${x.nr}" title="Foto ${x.nr} antippen: öffnen oder aus der App entfernen">`).join('')}</div>` : ''; };

  function regalPunkt(p, a, pk, fotos, dis) {
    const pfad = `a.${a.id}.p.${pp(pk.id)}`, v = a.punkte[pk.id] || {};
    return `<div class="ck pp" id="${domId(pfad)}">
      <div class="q"><b>${e(pk.id)}</b> ${e(pk.q)}</div>
      <div class="mut prkr">${e(pk.kr)} <i>(${e(pk.gr)})</i></div>
      ${segBtns(pfad, R_WERTE, v.w, dis, 'ampel', 'G')}
      ${BEFUND.has(v.w) ? `<div class="prbef">
        <div class="row"><label class="f grow"><span>Ort (Gang/Feld/Ebene)</span><input type="text" data-pf="F" data-prf="${pfad}.ort" value="${e(v.ort || '')}" ${dis}></label>
          <label class="f grow"><span>Bauteil</span><input type="text" data-prf="${pfad}.bauteil" value="${e(v.bauteil || '')}" ${dis}></label></div>
        <div class="f" data-pf="F" data-prmass="${pfad}"><span>Maßnahmen (mehrere möglich)</span><div class="prcodes">${CODES.map(([c, t]) => `<label class="chk"><input type="checkbox" data-prcode="${pfad}" value="${c}" ${codesVon(v).includes(c) ? 'checked' : ''} ${dis}> ${c}: ${e(t)}</label>`).join('')}</div></div>
        <label class="f"><span>Frist</span><input type="text" data-prf="${pfad}.frist" value="${e(v.frist || '')}" ${dis}></label></div>` : ''}
      <div class="row prnote"><input type="text" class="grow" placeholder="${BEFUND.has(v.w) ? 'Befund / Art der Abweichung' : 'Bemerkung'}" data-prf="${pfad}.n" value="${e(v.n || '')}" ${dis}>${kamera(pfad, dis)}</div>
      ${daumen(fotos, pfad, dis)}
    </div>`;
  }
  function orgPunkt(p, pk, fotos, dis) {
    const pfad = `o.${pp(pk.id)}`, v = p.org[pk.id] || {};
    return `<div class="ck pp" id="${domId(pfad)}"><div class="q"><b>${e(pk.id)}</b> ${e(pk.q)}</div>
      ${segBtns(pfad, O_WERTE, v.w, dis, '', 'F')}
      <div class="row prnote"><input type="text" class="grow" placeholder="Bemerkung" data-prf="${pfad}.n" value="${e(v.n || '')}" ${dis}>${kamera(pfad, dis)}</div>
      ${daumen(fotos, pfad, dis)}</div>`;
  }
  function leiterPunkt(l, pk, fotos, dis) {
    const pfad = `l.${l.id}.p.${pp(pk.id)}`, v = l.punkte[pk.id] || {};
    return `<div class="ck pp" id="${domId(pfad)}"><div class="q"><b>${e(pk.id)}</b> ${e(pk.q)}</div>
      ${segBtns(pfad, L_WERTE, v.w, dis, 'lw')}
      <div class="row prnote"><input type="text" class="grow" placeholder="${v.w === 'mangel' ? 'Mangel beschreiben' : 'Bemerkung'}" data-prf="${pfad}.n" value="${e(v.n || '')}" ${dis}>${kamera(pfad, dis)}</div>
      ${daumen(fotos, pfad, dis)}</div>`;
  }
  // Texterkennung Belastungsschild: Knopf, Vorschläge mit Bestätigung, erkannter Rohtext
  let offenSchild = null;   // Anlage, deren Stammdaten nach dem Neuzeichnen offen bleiben
  const SCHILD_FELDER = ['hersteller', 'typ', 'baujahr', 'fachlast', 'feldlast', 'ladeeinheit'];
  function schildHtml(a, fotos, dis) {
    const n = fotos.filter(x => x.ref === `a.${a.id}`).length, s = a.schild;
    let h = '';
    if (!dis && n) h += `<div class="row"><button type="button" class="btn" data-act="prSchild" data-aid="${e(a.id)}">Schild auslesen${n > 1 ? ` (${n} Fotos)` : ''}</button>
      <span class="mut" data-ocrstatus></span></div>`;
    else if (!dis) h += `<p class="mut">Foto vom Belastungsschild aufnehmen, dann „Schild auslesen“: die erkannten Werte erscheinen als Vorschlag. <span data-ocrstatus></span></p>`;
    if (s && s.vorschlag && Object.keys(s.vorschlag).length && !dis) {
      h += `<div class="prschild"><b>Vom Schild erkannt</b> <span class="mut">(Vorschlag, bitte mit dem Schild vergleichen${s.konfidenz < 70 ? `; Lesesicherheit nur ${s.konfidenz} %` : ''})</span>
        ${SCHILD_FELDER.filter(k => s.vorschlag[k]).map(k => { const f = R_STAMM.find(x => x.k === k), v = s.vorschlag[k], alt = a.stamm[k] || '';
          return `<div class="prschildz"><label class="chk"><input type="checkbox" data-schildk="${k}" ${!alt || alt === v.wert ? 'checked' : ''}> ${e(f.t)}</label>
            <input type="text" data-schildv="${k}" value="${e(v.wert)}" ${f.num ? 'inputmode="numeric"' : ''}>
            <div class="mut">gelesen: „${e(v.zeile || v.roh || '')}“${v.hinweis ? ` · berechnet aus ${e(v.hinweis)}` : ''}${alt && alt !== v.wert ? ` · bisher eingetragen: ${e(alt)}` : ''}</div></div>`; }).join('')}
        <div class="row"><button type="button" class="btn ye" data-act="prSchildUebernehmen" data-aid="${e(a.id)}">Ausgewählte übernehmen</button>
          <button type="button" class="btn" data-act="prSchildWeg" data-aid="${e(a.id)}">Verwerfen</button></div></div>`;
    } else if (s && s.vorschlag && !Object.keys(s.vorschlag).length && !dis) {
      h += `<div class="hint">Auf dem Schildfoto wurden keine Lastangaben erkannt. Bitte Werte von Hand eintragen oder ein schärferes, gerade aufgenommenes Foto ohne Spiegelung versuchen.</div>`;
    }
    if (s && s.text) h += `<details class="prschildt"><summary class="mut">Erkannter Text vom Schild</summary><pre>${e(s.text)}</pre></details>`;
    return h;
  }

  function anlageHtml(p, a, i, fotos, dis) {
    const z = anlageStand(a);
    const feld = f => f.opt
      ? `<label class="f"><span>${e(f.t)}</span><select ${f.k === 'bereich' ? 'data-pf="G"' : ''} data-prf="a.${a.id}.stamm.${f.k}" ${dis}><option value=""></option>${f.opt.map(o => `<option ${a.stamm[f.k] === o ? 'selected' : ''}>${e(o)}</option>`).join('')}</select></label>`
      : `<label class="f"><span>${e(f.t)}${(a.stammQuelle || {})[f.k] === 'schild' ? ' <span class="badge prschildb" title="per Texterkennung vom Schildfoto übernommen, vom Prüfer bestätigt">vom Schild</span>' : ''}</span><input type="text" ${f.k === 'bereich' ? 'data-pf="G"' : ''} ${f.num ? 'inputmode="numeric"' : ''} data-prf="a.${a.id}.stamm.${f.k}" value="${e(a.stamm[f.k] || '')}" ${dis}></label>`;
    return `<details class="card pran" id="an_${e(a.id)}" ${i === 0 || !a.stamm.bereich ? 'open' : ''}>
      <summary><b>Anlage ${i + 1}${a.stamm.bereich ? ': ' + e(a.stamm.bereich) : ''}</b> <span class="badge ${z.rot ? 'warn' : ''}">${e(z.ergebnis)}</span>
        <span class="mut">${z.rot ? z.rot + ' rot · ' : ''}${z.orange ? z.orange + ' orange · ' : ''}${z.gruen ? z.gruen + ' grün · ' : ''}${z.offen ? z.offen + ' offen' : ''}</span></summary>
      <div class="row">${R_STAMM.filter(f => ['bereich', 'art'].includes(f.k)).map(f => `<div class="grow">${feld(f)}</div>`).join('')}</div>
      ${Bst.etikettZeile(a, `a.${a.id}`, dis)}
      <details class="sec" ${a.id === offenSchild || (a.schild && a.schild.vorschlag) ? 'open' : ''}><summary>Weitere Stammdaten der Anlage (Schild, PRSES, Lasten)</summary><div class="body">${R_STAMM.filter(f => !['bereich', 'art'].includes(f.k)).map(feld).join('')}
        <div class="row">${kamera(`a.${a.id}`, dis)}<span class="mut">Foto Belastungsschild/Typenschild</span></div>${daumen(fotos, `a.${a.id}`, dis)}${schildHtml(a, fotos, dis)}</div></details>
      ${R.map((g, gi) => `<h3 class="prg">${e(g.g)}${gi ? '' : '<span data-pfsum="G"></span>'}</h3>${g.p.map(pk => regalPunkt(p, a, pk, fotos, dis)).join('')}`).join('')}
      <h3 class="prg">Prüfplakette</h3>
      <div class="row"><label class="chk"><input type="checkbox" data-prf="a.${a.id}.plakette.an" ${a.plakette.an ? 'checked' : ''} ${dis}> Prüfplakette angebracht</label>
        <label class="f"><span>nächste Prüfung (Monat/Jahr)</span><input type="month" data-prf="a.${a.id}.plakette.bis" value="${e(a.plakette.bis || '')}" ${dis}></label></div>
      ${z.rot ? '<div class="hint">Befund rot: Plakette nur nach Instandsetzung bzw. betroffene Bereiche gesperrt kennzeichnen.</div>' : ''}
      ${!dis && p.anlagen.length > 1 ? `<p><button type="button" class="btn del" data-act="prAnlageWeg" data-aid="${e(a.id)}">Anlage entfernen</button></p>` : ''}
    </details>`;
  }
  function leiterHtml(p, l, i, fotos, dis) {
    const sel = (k, liste, leer) => `<select ${{ erg: 'data-pf="P"', art: 'data-pf="G"' }[k] || ''} data-prf="l.${l.id}.${k}" ${dis}><option value="">${leer || ''}</option>${liste.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${e(v)}" ${l[k] === v ? 'selected' : ''}>${e(t)}</option>`; }).join('')}</select>`;
    const nM = Object.values(l.punkte).filter(v => v.w === 'mangel').length;
    return `<details class="card prle" id="le_${e(l.id)}" ${!l.erg || i === p.leitern.length - 1 || l.id === p._neu ? 'open' : ''}>
      <summary><b>Leiter ${e(l.nr || i + 1)}</b> ${l.art ? e(wertTxt(L_ARTEN, l.art)) : ''} ${l.erg ? `<span class="badge ${l.erg === 'io' ? 'ok' : 'warn'}">${e(wertTxt(L_ERG, l.erg))}</span>` : '<span class="badge">offen</span>'}${nM ? ` <span class="mut">${nM} Mangel</span>` : ''}</summary>
      <div class="row"><label class="f grow"><span>Nr. beim Kunden</span><input type="text" data-pf="G" data-prf="l.${l.id}.nr" value="${e(l.nr)}" ${dis}></label>
        <label class="f grow"><span>Art</span>${sel('art', L_ARTEN)}</label></div>
      <div class="row"><label class="f grow"><span>Werkstoff</span>${sel('werkstoff', L_WERKSTOFF)}</label>
        <label class="f grow"><span>Standort</span><input type="text" data-prf="l.${l.id}.standort" value="${e(l.standort)}" ${dis}></label></div>
      <div class="row"><label class="f grow"><span>Hersteller, Typ, Sprossen/Stufen</span><input type="text" data-prf="l.${l.id}.typ" value="${e(l.typ)}" ${dis}></label>
        <label class="f grow"><span>Normkennzeichnung (EN 131 / EN 14183)</span>${sel('norm', L_NORM)}</label></div>
      ${Bst.etikettZeile(l, `l.${l.id}`, dis)}
      ${leiterZu(l).map(pk => leiterPunkt(l, pk, fotos, dis)).join('')}
      <div class="row" style="margin-top:8px"><label class="f grow"><span>Ergebnis</span>${sel('erg', L_ERG, 'wählen')}</label>
        <label class="f grow"><span>Plakette bis (Monat/Jahr)</span><input type="month" data-prf="l.${l.id}.bis" value="${e(l.bis || '')}" ${dis || l.erg === 'aus' ? 'disabled' : ''}></label></div>
      <div class="row prnote"><input type="text" class="grow" placeholder="Bemerkung zur Leiter" data-prf="l.${l.id}.n" value="${e(l.n || '')}" ${dis}>${kamera(`l.${l.id}`, dis)}</div>
      ${daumen(fotos, `l.${l.id}`, dis)}
      ${!dis ? `<div class="row prmehr"><span class="mut">Weitere gleiche Leitern mit diesem Ergebnis:</span>
        <input type="number" min="1" max="50" value="1" inputmode="numeric" data-anz="${e(l.id)}" aria-label="Anzahl">
        <button type="button" class="btn ye" data-act="prLeiterMehrfach" data-lid="${e(l.id)}">übernehmen</button></div>
      <p><button type="button" class="btn" data-act="prLeiterKopie" data-lid="${e(l.id)}">Kopieren (gleicher Typ, neu prüfen)</button>${p.leitern.length > 1 ? ` <button type="button" class="btn del" data-act="prLeiterWeg" data-lid="${e(l.id)}">Entfernen</button>` : ''}</p>` : ''}
    </details>`;
  }
  // Auswahlliste für die Zuordnung freier Fotos
  function refOptionen(p, akt) {
    const o = [['', 'ohne Zuordnung']];
    if (p.teil === 'regal') p.anlagen.forEach((a, i) => { o.push([`a.${a.id}`, `Anlage ${i + 1} allgemein / Schild`]); R_PUNKTE.forEach(pk => o.push([`a.${a.id}.p.${pp(pk.id)}`, `A${i + 1} ${pk.id} ${pk.q}`])); });
    else { L_ORG.forEach(pk => o.push([`o.${pp(pk.id)}`, `${pk.id} ${pk.q}`])); p.leitern.forEach((l, i) => { o.push([`l.${l.id}`, `Leiter ${l.nr || i + 1} allgemein`]); leiterZu(l).forEach(pk => o.push([`l.${l.id}.p.${pp(pk.id)}`, `Leiter ${l.nr || i + 1} ${pk.id} ${pk.q}`])); }); }
    return o.map(([v, t]) => `<option value="${e(v)}" ${v === (akt || '') ? 'selected' : ''}>${e(t.length > 70 ? t.slice(0, 69) + '…' : t)}</option>`).join('');
  }

  const views = {
    async pr(arg) {
      if (!arg || arg.startsWith('-')) return liste(arg);
      if (arg.startsWith('neu~')) {
        const [, kid, teil] = arg.split('~');
        const p = await neu(kid, teil);
        location.replace('#pr/' + p.id);
        return '<p class="mut">Wird angelegt …</p>';
      }
      const p = await DB.get('pruefungen', arg);
      if (!p) return '<p>Prüfung nicht gefunden.</p>';
      const k = await DB.get('kunden', p.kundeId) || {};
      const fotos = await fotosVon(p.id);
      const zu = p.status !== 'erfassung', dis = zu ? 'disabled' : '';
      const frei = fotos.filter(f => !f.ref);
      let inhalt;
      if (p.teil === 'regal') {
        inhalt = `${p.anlagen.map((a, i) => anlageHtml(p, a, i, fotos, dis)).join('')}
          ${!zu ? '<p><button type="button" class="btn" data-act="prAnlageNeu">+ Weitere Regalanlage</button></p>' : ''}`;
      } else {
        const z = leiterStand(p);
        inhalt = `<details class="card" open><summary><b>Organisation (einmal je Termin)</b><span data-pfsum="F"></span></summary>${L_ORG.map(pk => orgPunkt(p, pk, fotos, dis)).join('')}</details>
          <h3>Leitern und Tritte (${p.leitern.length}) <span class="mut">${z.io} i. O. · ${z.mangel} Mangel · ${z.aus} ausgesondert${z.offen ? ' · ' + z.offen + ' offen' : ''}</span></h3>
          ${p.leitern.map((l, i) => leiterHtml(p, l, i, fotos, dis)).join('')}
          ${!zu ? '<p><button type="button" class="btn" data-act="prLeiterNeu">+ Weitere Leiter</button></p>' : ''}`;
      }
      return `<h2>${TEIL[p.teil]}</h2>
        <p class="mut">${e(k.name || '')} · ${e(kundeArt(k))}</p>
        <div class="card">
          <div class="row"><span class="badge ${p.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[p.status]}</span>${Pflicht.badge(p)}</div>${zu ? Pflicht.kasten(p) : ''}
          <div class="row" style="margin-top:8px">
            <label class="f grow"><span>Datum</span><input type="date" data-pf="P" data-prf="datum" value="${e(p.datum)}" ${dis}></label>
            <label class="f grow"><span>Beginn</span><input type="time" data-prf="beginn" value="${e(hhmm(p.beginn))}" ${dis}></label>
            <label class="f grow"><span>Ende</span><input type="time" data-prf="ende" value="${e(hhmm(p.ende))}" ${dis}></label>
          </div>
          ${p.teil === 'regal' ? `<label class="f"><span>Prüfart</span><select data-pf="G" data-prf="pruefart" ${dis}>${PRUEFARTEN.map(x => `<option ${p.pruefart === x ? 'selected' : ''}>${e(x)}</option>`).join('')}</select></label>` : ''}
          ${k.typ === 'asd' ? `<label class="f"><span>Leistungsnummer ASD (optional)</span><input type="text" inputmode="numeric" data-prf="leistung.nr" value="${e(p.leistung.nr || '')}" ${dis}></label>
            <p class="mut">Wird nur mitgeschrieben, nichts geht nach myASI. Nummer vorher gegen den Leistungskatalog prüfen; eine eigene Nummer für Regal-/Leiterprüfung ist bisher nicht bekannt.</p>` : ''}
        </div>
        <div class="hint">Bewertung: ${p.teil === 'regal' ? 'i. O. ohne Befund · grün/orange/rot Schaden nach Ampel DIN EN 15635 · n. z. nicht zutreffend · n. g. nicht geprüft' : 'i. O. · Mangel · n. z. nicht zutreffend'}. Fotos am Prüfpunkt werden direkt zugeordnet, freie Fotos unten.</div>
        ${zu ? '' : await Bst.karte(p, k)}
        ${inhalt}
        <div class="card"><h3>Weitere Fotos (ohne Zuordnung)</h3>
          ${!zu ? `<p><label class="btn ye">Foto aufnehmen<input type="file" accept="image/*" capture="environment" hidden data-prfoto="" data-kamera="1"></label>
            <label class="btn">Aus Galerie<input type="file" accept="image/*" multiple hidden data-prfoto=""></label></p>` : ''}
          ${fotos.length ? `<div class="prfotoliste">${fotos.map(f => `<div class="prfz"><img data-prthumb="${e(f.id)}" data-foto="${e(f.id)}" data-fototitel="Foto ${f.nr}" ${zu ? 'data-fotoweg="0"' : ''} alt="Foto ${f.nr}"><div class="grow"><b>Foto ${f.nr}</b>
            <select data-prref="${e(f.id)}" ${dis}>${refOptionen(p, f.ref)}</select></div>${!zu ? `<button type="button" class="btn del" data-act="prFotoWeg" data-fid="${e(f.id)}" aria-label="Foto aus der App entfernen">×</button>` : ''}</div>`).join('')}</div>` : '<p class="mut">keine Fotos</p>'}
          ${frei.length ? `<p class="mut">${frei.length} Foto(s) ohne Zuordnung: Claude ordnet sie bei der Auswertung per Bildanalyse zu (als Vorschlag gekennzeichnet). Du kannst sie hier auch selbst zuordnen.</p>` : ''}
        </div>
        <div class="card"><h3>Bemerkungen des Prüfers</h3><textarea data-prf="bemerkung" rows="4" ${dis}>${e(p.bemerkung || '')}</textarea></div>
        <div class="card"><h3>Abschluss</h3>
          ${Kopf.wahl(p.kopf, 'data-prf="kopf"', dis)}
          ${await Logo.wahl(k, p.logo, 'data-prf="logo"', dis)}
          ${p.status === 'erfassung' ? `<label class="f"><span>Name des Auftraggebers (Druckschrift)</span><input type="text" data-prf="kundeName" value="${e(p.kundeName || '')}"></label>
            ${p.sig ? `<p>Auftraggeber: unterschrieben ${p.sigAm ? 'am ' + new Date(p.sigAm).toLocaleString('de-DE') : ''}</p><img class="bn-sig" data-prsig="${e(p.id)}" alt="Unterschrift Auftraggeber">
              <p><button type="button" class="btn" data-act="prUnterschrift">Unterschrift neu einholen</button> <button type="button" class="btn" data-act="prSigWeg">Unterschrift verwerfen</button></p>`
              : `<p><button type="button" class="btn ye" data-act="prUnterschrift">1. Unterschrift des Auftraggebers einholen</button></p>`}
            <p><button type="button" class="btn ${p.sig ? 'ye' : ''}" data-act="prAbschluss">${p.sig ? '2. ' : ''}Speichern &amp; abgleichen</button></p>
            <p class="mut">Ablauf: zuerst die Unterschrift des Auftraggebers einholen, danach „Speichern &amp; abgleichen“. Es folgt die Rückfrage, ob alles in Ordnung ist, und die Bestätigung zum Hochladen. Hochgeladen wird nur diese Prüfung (Fotos, Erfassungsdatei, Prüfprotokoll Word als ENTWURF nach ${e(ORDNER)}). Ändert sich nach der Unterschrift noch etwas, wird sie verworfen und muss neu eingeholt werden.</p>` : ''}
          ${p.status !== 'erfassung' ? `<label class="f"><span>Name des Auftraggebers (Druckschrift)</span><input type="text" data-prf="kundeName" value="${e(p.kundeName || '')}" ${p.status === 'synchronisiert' && p.sig ? 'disabled' : ''}></label>
            ${p.sig ? `<p>Auftraggeber: unterschrieben ${p.sigAm ? 'am ' + new Date(p.sigAm).toLocaleString('de-DE') : ''}</p><img class="bn-sig" data-prsig="${e(p.id)}" alt="Unterschrift Auftraggeber">`
              : `<p><button type="button" class="btn" data-act="prUnterschrift">Nachträglich vom Auftraggeber unterschreiben lassen</button></p>`}
            <p><button type="button" class="btn" data-act="prOeffnen">Wieder öffnen und bearbeiten</button></p>` : ''}
          ${p.ablage ? `<p>Ablage: ${e(p.ablage.pfad)} <a href="https://drive.google.com/drive/folders/${e(p.ablage.ordnerId)}" target="_blank" rel="noopener">öffnen ↗</a></p>
            ${p.docxId ? `<p><a class="btn" href="https://drive.google.com/file/d/${e(p.docxId)}/view" target="_blank" rel="noopener">Protokoll (Word)</a> ${Pdf.knopf(p.docxId, p.pdfId)}${p.pdfId ? ` <a class="btn" href="https://drive.google.com/file/d/${e(p.pdfId)}/view" target="_blank" rel="noopener">PDF</a>` : ''}</p>` : ''}
            ${p.pdfFehler ? `<p><span class="badge warn">PDF nicht erzeugt</span> ${e(p.pdfFehler)}</p>` : ''}` : ''}
          <p><button type="button" class="btn" data-act="prWord">Protokoll-Vorschau (Word) herunterladen</button>
            ${Vorgang.wegKnopf('prLoeschen', p.id, 'Aus der App entfernen', 'style="margin-left:8px"')}</p>
        </div>`;
    }
  };
  async function liste(arg) {
    const alle = (await DB.all('pruefungen')).sort((a, b) => (b.datum + b.id).localeCompare(a.datum + a.id));
    const kunden = Object.fromEntries((await DB.all('kunden')).map(k => [k.id, k]));
    const pruefungen = () => `
      <div class="list card">${alle.map(p => `<div class="lrow"><a href="#pr/${e(p.id)}"><span class="grow">${e(kunden[p.kundeId] ? kunden[p.kundeId].name : '?')}<br><span class="mut">${TEIL[p.teil]} · ${api.datumDE(p.datum)}</span></span>${Pflicht.badge(p)}<span class="badge ${p.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[p.status]}</span></a>${Vorgang.wegKnopf('prLoeschen', p.id)}</div>`).join('') || '<span class="mut">keine Prüfungen in diesem Gerät</span>'}</div>
      <p class="mut">Grundlagen: Regal nach Vorlage Rev02 (DIN EN 15635, DGUV Information 208-043 und 208-061), Leiter nach DGUV Information 208-016 und TRBS 2121 Teil 2. Wissensbasis in Drive: myASI/_Module/06_Regal_und_Leiterpruefung.</p>`;
    const waehlen = teil => () => Menue.kundeWaehlen('pr', k => `#pr/neu~${encodeURIComponent(k.id)}~${teil}`);
    return Menue.seite('pr', arg, 'Regal- und Leiterprüfung', [
      { id: 'regal', symbol: 'regal', titel: 'Neue Regalprüfung', klein: 'Kunde wählen', haupt: 1, html: waehlen('regal') },
      { id: 'leiter', symbol: 'leiter', titel: 'Neue Leiterprüfung', klein: 'Kunde wählen', haupt: 1, html: waehlen('leiter') },
      { id: 'liste', symbol: 'liste', titel: 'Prüfungen', klein: 'in diesem Gerät', marke: alle.length, html: pruefungen },
      { href: '#bst', symbol: 'fach', titel: 'Bestand', klein: 'Regale und Leitern je Kunde' },
      { act: 'bstFinden', symbol: 'code', titel: 'Etikett scannen', klein: 'Regal oder Leiter' },
      { href: '#bst/druck', symbol: 'drucker', titel: 'Etiketten drucken', klein: 'freiwillig' }]);
  }
  // teil: 'regal' oder 'leiter' für einen eigenen Abschnitt (Handy), sonst beide zusammen (PC)
  async function kundenBlock(k, teil = '') {
    if (!k) return '';
    const l = (await DB.byIndex('pruefungen', 'kunde', k.id)).filter(p => !teil || p.teil === teil).sort((a, b) => b.datum.localeCompare(a.datum));
    const neu = t => `<a class="btn pri" href="#pr/neu~${e(k.id)}~${t}">Neue ${TEIL[t]}</a>`;
    return `<details class="card" id="kPr${teil}"><summary class="btn"><b>${teil ? TEIL[teil] + 'en' : 'Regal- und Leiterprüfungen'} (${l.length})</b></summary>
      <div class="list card">${l.map(p => `<div class="lrow"><a href="#pr/${e(p.id)}"><span class="grow">${api.datumDE(p.datum)} · ${TEIL[p.teil]}</span>${Pflicht.badge(p)}<span class="badge ${p.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[p.status]}</span></a>${Vorgang.wegKnopf('prLoeschen', p.id)}</div>`).join('') || '<span class="mut">keine in diesem Gerät</span>'}</div>
      <p>${teil ? neu(teil) : `${neu('regal')} ${neu('leiter')}`} ${await Bst.knopf(k, teil)}</p>
    </details>`;
  }

  // ---------- Eingaben ----------
  async function eingabe(el, still) {
    const id = api.aktuell().arg;
    if (el.dataset.prref !== undefined) {
      const f = await DB.get('dateien', el.dataset.prref); if (!f) return;
      f.ref = el.value; await DB.put('dateien', f); api.toast('Zuordnung gespeichert.'); return;
    }
    const pfad = el.dataset.prf, t = pfad.split('.'), feld = t.pop();
    const wert = el.type === 'checkbox' ? el.checked : el.value;
    if (pfad === 'datum' && !wert) { if (!still) { api.toast('Ohne Datum geht es nicht, das bisherige bleibt.', 4000); api.render(); } return; }
    const p = await aendern(id, x => {
      if (['beginn', 'ende'].includes(pfad)) { x[pfad] = zeitAus(x.datum, wert); return; }
      if (pfad === 'datum') { const b = hhmm(x.beginn), en = hhmm(x.ende); x.datum = wert; x.beginn = zeitAus(wert, b); x.ende = zeitAus(wert, en); return; }
      const z = t.length ? ziel(x, t.join('.'), true) : x;
      if (z) z[feld] = wert;
      if (t[0] === 'a' && t[2] === 'stamm') { const a = x.anlagen.find(y => y.id === t[1]); if (a && a.stammQuelle) delete a.stammQuelle[feld]; }
    });
    // Zusammenfassungen (Kopfzeile Anlage/Leiter) nachziehen, wenn sich Art oder Ergebnis ändert
    if (!still && ['art', 'erg', 'bereich'].includes(feld)) { api.render(); return; }
    return p;
  }
  async function massnahme(el) {
    const pfad = el.dataset.prcode, c = el.value, an = el.checked;
    await aendern(api.aktuell().arg, x => {
      const z = ziel(x, pfad, true); if (!z) return;
      const l = codesVon(z).filter(v => v !== c); if (an) l.push(c);
      z.codes = CODES.map(([k]) => k).filter(k => l.includes(k)); delete z.code;
    });
  }
  async function fotoAufnahme(el) {
    const files = [...el.files]; el.value = '';
    const id = api.aktuell().arg, ref = el.dataset.prfoto || '';
    for (const file of files) {
      const zeit = await api.aufnahmezeit(file);
      const blob = await api.verkleinern(file, CONFIG.foto.maxKante, CONFIG.foto.qualitaet);
      const thumb = await api.verkleinern(blob, 320, 0.7);
      const p = await aendern(id, x => { x.fotoNr = (x.fotoNr || 0) + 1; });
      await DB.put('dateien', { id: DB.id('pf'), besuchId: p.id, art: 'prfoto', nr: p.fotoNr, ref, aufgenommen: zeit, blob, thumb, mime: 'image/jpeg', driveId: null });
      if (el.dataset.kamera && (await DB.setting('fotoKopie')) !== false) {
        const k = await DB.get('kunden', p.kundeId);
        api.speichern(file, `MG-ASI_${p.datum}_${KURZ[p.teil]}_${san(k ? k.name : 'Kunde').replace(/\s+/g, '_')}_${String(p.fotoNr).padStart(3, '0')}.jpg`);
      }
    }
    api.toast(files.length > 1 ? `${files.length} Fotos gespeichert.` : 'Foto gespeichert.');
    api.render();
  }
  async function punktNeuZeichnen(pfad) {
    const p = await DB.get('pruefungen', api.aktuell().arg);
    const el = document.getElementById(domId(pfad)); if (!p || !el) return api.render();
    const fotos = await fotosVon(p.id), dis = p.status !== 'erfassung' ? 'disabled' : '';
    const t = zerlegen(pfad);
    let html = '';
    if (t[0] === 'a') { const a = p.anlagen.find(x => x.id === t[1]); html = regalPunkt(p, a, R_PUNKTE.find(x => x.id === t[3]), fotos, dis); }
    else if (t[0] === 'o') html = orgPunkt(p, L_ORG.find(x => x.id === t[1]), fotos, dis);
    else { const l = p.leitern.find(x => x.id === t[1]); html = leiterPunkt(l, L_ZU.find(x => x.id === t[3]), fotos, dis); }
    el.outerHTML = html;
    // Kopf der Anlage (Zähler) aktualisieren
    if (t[0] === 'a') {
      const a = p.anlagen.find(x => x.id === t[1]), z = anlageStand(a), s = document.querySelector(`#an_${CSS.escape(a.id)} > summary`);
      if (s) s.innerHTML = `<b>Anlage ${p.anlagen.indexOf(a) + 1}${a.stamm.bereich ? ': ' + e(a.stamm.bereich) : ''}</b> <span class="badge ${z.rot ? 'warn' : ''}">${e(z.ergebnis)}</span> <span class="mut">${z.rot ? z.rot + ' rot · ' : ''}${z.orange ? z.orange + ' orange · ' : ''}${z.gruen ? z.gruen + ' grün · ' : ''}${z.offen ? z.offen + ' offen' : ''}</span>`;
    }
    nachRender();
  }

  // ---------- Bestand ----------
  const zeilen = p => p.teil === 'regal' ? p.anlagen : p.leitern;
  const zeigen = zid => { const el = document.getElementById('an_' + zid) || document.getElementById('le_' + zid); if (el) { el.open = true; el.scrollIntoView(); } };
  // Zeilen anfügen; eine noch leere erste Zeile entfällt dabei
  async function einfuegen(id, neue, hin) {
    if (!neue.length) return;
    const fotos = await fotosVon(id);
    await aendern(id, x => { const l = zeilen(x).filter(z => !Bst.leerZeile(x, z) || fotos.some(f => (f.ref || '').split('.')[1] === z.id)); l.push(...neue); if (x.teil === 'regal') x.anlagen = l; else x.leitern = l; });
    await api.render();
    if (hin) setTimeout(() => zeigen(neue[0].id), 100);
  }
  // Geprüfte Stücke in den Bestand schreiben; liefert die Anzahl der Zeilen mit Bestandskennung
  async function inBestand(id) {
    const p = await DB.get('pruefungen', id), k = await DB.get('kunden', p.kundeId); if (!k) return 0;
    await Bst.uebernehmen(p, k);   // ergänzt bid in p
    const bid = new Map(zeilen(p).map(z => [z.id, z.bid]));
    await aendern(id, x => { for (const z of zeilen(x)) if (bid.get(z.id)) z.bid = bid.get(z.id); });
    return [...bid.values()].filter(Boolean).length;
  }

  // ---------- Knöpfe ----------
  async function aktion(t) {
    const id = api.aktuell().arg;
    switch (t.dataset.act) {
      case 'prw': {
        const pfad = t.dataset.pfad, v = t.dataset.v;
        await aendern(id, x => {
          const z = ziel(x, pfad, true);
          z.w = z.w === v ? '' : v;   // erneutes Tippen hebt die Auswahl auf
          if (BEFUND.has(z.w) && (!z.frist || Object.values(FRIST).includes(z.frist))) z.frist = FRIST[z.w];
          if (z.w === 'rot' && !codesVon(z).length) { z.codes = ['s']; delete z.code; }
        });
        await punktNeuZeichnen(pfad);
        return true;
      }
      case 'prAnlageNeu': { const p = await aendern(id, x => x.anlagen.push(neueAnlage(x.datum))); api.render(); setTimeout(() => { const el = document.getElementById('an_' + p.anlagen[p.anlagen.length - 1].id); if (el) el.scrollIntoView(); }, 300); return true; }
      case 'prBestand': {
        const p = await DB.get('pruefungen', id), offen = (await Bst.offenIn(p, await DB.get('kunden', p.kundeId))).filter(x => !t.dataset.bid || x.id === t.dataset.bid);
        await einfuegen(id, offen.map(x => ausBestand(p, x)), !!t.dataset.bid);
        if (!t.dataset.bid) api.toast(`${offen.length} Stück aus dem Bestand übernommen.`);
        return true;
      }
      case 'prScan': {
        const n = await Bst.scannen(); if (!n) return true;
        const p = await DB.get('pruefungen', id), k = await DB.get('kunden', p.kundeId), da = zeilen(p).find(z => z.etikett === n);
        if (da) { zeigen(da.id); return true; }
        const x = await Bst.belegt(n);
        if (!x) {
          if (await Vorgang.dialog('Noch nicht zugeordnet', `${n} gehört noch zu keinem Stück. Neu anlegen? Für ein Stück, das schon in dieser Prüfung steht, dort „Etikett zuordnen“ tippen.`, [['neu', p.teil === 'regal' ? 'Neue Regalanlage' : 'Neue Leiter', 'pri'], ['ab', 'Abbrechen']]) === 'neu')
            await einfuegen(id, [{ ...(p.teil === 'regal' ? neueAnlage(p.datum) : neueLeiter(p.datum)), etikett: n }], true);
        } else if ((await Bst.offenIn(p, k)).some(y => y.id === x.id)) await einfuegen(id, [ausBestand(p, x)], true);
        else if (zeilen(p).some(z => z.bid === x.id)) zeigen(zeilen(p).find(z => z.bid === x.id).id);
        else await Bst.frei(n);   // gehört zu einem anderen Kunden oder zur anderen Prüfart
        return true;
      }
      case 'prEtikett': {
        const pfad = t.dataset.pfad, n = await Bst.scannen(); if (!n) return true;
        const p = await DB.get('pruefungen', id), z = ziel(p, pfad), doppelt = zeilen(p).find(y => y !== z && y.etikett === n);
        if (doppelt) { await Vorgang.meldung('Etikett schon vergeben', `${n} ist in dieser Prüfung schon zugeordnet: ${p.teil === 'regal' ? 'Anlage' : 'Leiter'} ${doppelt.nr || zeilen(p).indexOf(doppelt) + 1}.`); return true; }
        if (!(await Bst.frei(n, z.bid))) return true;
        await aendern(id, y => { ziel(y, pfad).etikett = n; });
        api.toast(`${n} zugeordnet.`); await api.render(); return true;
      }
      case 'prEtikettWeg': await aendern(id, y => { ziel(y, t.dataset.pfad).etikett = ''; }); await api.render(); return true;
      case 'prSchild': {
        const aid = t.dataset.aid; offenSchild = aid;
        const fotos = (await fotosVon(id)).filter(f => f.ref === `a.${aid}`);
        if (!fotos.length) { api.toast('Zuerst ein Foto vom Schild aufnehmen.'); return true; }
        const r = await Ocr.lesen(fotos.map(f => f.blob), txt => Busy.text(txt));
        const vorschlag = Ocr.schild(r.text);
        await aendern(id, x => { const a = x.anlagen.find(y => y.id === aid); if (a) a.schild = { fotos: fotos.map(f => f.nr), text: r.text, konfidenz: r.konfidenz, vorschlag, am: new Date().toISOString(), uebernommen: (a.schild && a.schild.uebernommen) || [] }; });
        const n = Object.keys(vorschlag).length;
        api.toast(n ? `${n} Wert(e) erkannt. Bitte prüfen und übernehmen.` : 'Keine Lastangaben erkannt.', 5000);
        api.render();
        setTimeout(() => { const el = document.querySelector(`#an_${CSS.escape(aid)} .prschild, #an_${CSS.escape(aid)} .hint`); if (el) el.scrollIntoView({ block: 'center' }); }, 300);
        return true;
      }
      case 'prSchildUebernehmen': {
        const aid = t.dataset.aid, box = t.closest('.prschild'), werte = {}; offenSchild = aid;
        box.querySelectorAll('input[data-schildk]').forEach(c => { if (c.checked) { const v = box.querySelector(`input[data-schildv="${c.dataset.schildk}"]`).value.trim(); if (v) werte[c.dataset.schildk] = v; } });
        if (!Object.keys(werte).length) { api.toast('Kein Wert ausgewählt.'); return true; }
        await aendern(id, x => {
          const a = x.anlagen.find(y => y.id === aid); if (!a) return;
          a.stammQuelle = a.stammQuelle || {};
          for (const [k, v] of Object.entries(werte)) { a.stamm[k] = v; a.stammQuelle[k] = 'schild'; }
          a.schild.uebernommen = [...new Set([...(a.schild.uebernommen || []), ...Object.keys(werte)])];
          a.schild.vorschlag = null;
        });
        api.toast(`${Object.keys(werte).length} Wert(e) in die Stammdaten übernommen.`); api.render(); return true;
      }
      case 'prSchildWeg': {
        const aid = t.dataset.aid; offenSchild = aid;
        await aendern(id, x => { const a = x.anlagen.find(y => y.id === aid); if (a && a.schild) a.schild.vorschlag = null; });
        api.render(); return true;
      }
      case 'prOcrLaden': {
        await Ocr.vorladen(txt => Busy.text(txt));
        api.toast('Texterkennung ist jetzt offline verfügbar.'); api.render(); return true;
      }
      case 'prAnlageWeg': {
        if (!confirm('Diese Regalanlage mit allen Eintragungen entfernen? Fotos bleiben, werden aber „ohne Zuordnung“.')) return true;
        await aendern(id, x => { x.anlagen = x.anlagen.filter(a => a.id !== t.dataset.aid); });
        for (const f of await fotosVon(id)) if ((f.ref || '').startsWith(`a.${t.dataset.aid}`)) { f.ref = ''; await DB.put('dateien', f); }
        api.render(); return true;
      }
      case 'prLeiterNeu': case 'prLeiterKopie': {
        const p = await aendern(id, x => {
          const v = t.dataset.lid && x.leitern.find(l => l.id === t.dataset.lid);
          const n = neueLeiter(x.datum, v);
          if (v) x.leitern.splice(x.leitern.indexOf(v) + 1, 0, n); else x.leitern.push(n);
          x._neu = n.id;
        });
        api.render(); setTimeout(() => { const el = document.getElementById('le_' + p._neu); if (el) { el.scrollIntoView(); const i = el.querySelector('input'); if (i) i.focus(); } }, 300);
        return true;
      }
      case 'prLeiterMehrfach': {
        // Gleiche Leitern mit gleichem Prüfergebnis in einem Schritt anlegen (Stammdaten, Prüfpunkte, Ergebnis, Plakette; keine Fotos)
        const lid = t.dataset.lid, feld = document.querySelector(`input[data-anz="${CSS.escape(lid)}"]`);
        const anz = Math.max(1, Math.min(50, parseInt(feld && feld.value, 10) || 1));
        const p0 = await DB.get('pruefungen', id), v0 = p0.leitern.find(l => l.id === lid);
        if (!v0) return true;
        const ok = v0.erg ? 'ok' : await Pflicht.fragen('Leitern übernehmen', [{ s: 'P', t: 'Ergebnis dieser Leiter', z: `[data-prf="l.${lid}.erg"]` }], { folge: `${anz === 1 ? 'Die weitere Leiter wird' : `${anz} weitere Leitern werden`} ohne Ergebnis angelegt und ${anz === 1 ? 'gilt' : 'gelten'} als nicht geprüft.` });
        if (!ok) return true;
        if (ok === 'ok' && !confirm(`${anz} weitere Leiter(n) wie Leiter ${v0.nr || p0.leitern.indexOf(v0) + 1} anlegen?\n\nÜbernommen werden Art, Werkstoff, Standort, Typ, Norm, alle Prüfpunkte, Ergebnis „${wertTxt(L_ERG, v0.erg)}“ und Plakette. Fotos und Bemerkungen nicht.`)) return true;
        const p = await aendern(id, x => {
          const v = x.leitern.find(l => l.id === lid); if (!v) return;
          let pos = x.leitern.indexOf(v), nr = v.nr;
          for (let j = 0; j < anz; j++) {
            const n = neueLeiter(x.datum, v);
            nr = naechsteNr(nr, x.leitern); n.nr = nr;
            for (const [k, w] of Object.entries(v.punkte || {})) if (w && w.w) n.punkte[k] = { w: w.w };
            n.erg = v.erg; n.bis = v.bis;
            x.leitern.splice(++pos, 0, n); x._neu = n.id;
          }
        });
        api.toast(`${anz} Leiter(n) übernommen.`); api.render();
        setTimeout(() => { const el = document.getElementById('le_' + p._neu); if (el) el.scrollIntoView(); }, 300);
        return true;
      }
      case 'prLeiterWeg': {
        if (!confirm('Diese Leiter aus der Liste entfernen? Fotos bleiben, werden aber „ohne Zuordnung“.')) return true;
        await aendern(id, x => { x.leitern = x.leitern.filter(l => l.id !== t.dataset.lid); });
        for (const f of await fotosVon(id)) if ((f.ref || '').startsWith(`l.${t.dataset.lid}`)) { f.ref = ''; await DB.put('dateien', f); }
        api.render(); return true;
      }
      case 'prFotoWeg': {
        if (!confirm('Foto aus der App entfernen?\n\nDas Original in der Galerie bzw. im Download-Ordner bleibt erhalten.')) return true;
        await DB.del('dateien', t.dataset.fid); api.render(); return true;
      }
      case 'prAbschluss': {
        const p = await DB.get('pruefungen', id);
        if (await Logo.fehlt(p.logo, await DB.get('kunden', p.kundeId))) return true;
        const fotos = await fotosVon(id);
        const { luecken, warn } = pruefen(p, fotos), fehlt = await Bst.offenIn(p, await DB.get('kunden', p.kundeId));
        if (fehlt.length) warn.push(`Im Bestand, aber nicht in dieser Prüfung: ${fehlt.slice(0, 8).map(Bst.name).join('; ')}${fehlt.length > 8 ? ` und ${fehlt.length - 8} weitere` : ''}`);
        const ende = p.ende || new Date().toISOString();
        if (!p.ende) warn.push({ t: `Kein Ende eingetragen. „Trotzdem weiter“ setzt das Ende auf jetzt (${hhmm(ende)} Uhr).`, z: '[data-prf="ende"]' });
        if (p.beginn && new Date(ende) <= new Date(p.beginn)) { api.toast('Ende liegt vor dem Beginn. Bitte Zeiten prüfen.', 6000); return true; }
        if (!(await Uf.sifa(true))) luecken.push({ s: 'G', t: 'Unterschrift des Prüfers (in Drive nicht gefunden, das Feld bleibt leer)' });
        // Unterschrift ist ein eigener Schritt davor (Marco 22.12.); hier nur noch prüfen, ob sie vorliegt
        if (!p.sig) warn.push('Keine Unterschrift des Auftraggebers, das Feld bleibt frei für die Unterschrift auf Papier');
        const ok = await Pflicht.fragen(TEIL[p.teil], luecken, { hin: warn, kunde: await DB.get('kunden', p.kundeId), folge: 'Fehlendes steht im Protokoll als „offen“ oder „nicht geprüft“, nie als „i. O.“. Die Prüfung bleibt als unvollständig markiert und lässt sich ergänzen.' });
        if (!ok) return true;
        Busy.aus();
        const png = p.sig || null;
        if (ok !== 'weiter' && !Vorgang.okFrage(TEIL[p.teil])) return true;
        await Vorgang.abschliessen({ was: TEIL[p.teil], okSchonGefragt: true, sync: () => api.sync({ art: 'pruefung', id }), render: api.render, toast: api.toast,
          angekommen: async () => ((await DB.get('pruefungen', id)) || {}).status === 'synchronisiert',
          setzen: async () => {
            await aendern(id, x => { x.ende = ende; if (png && !x.sig) { x.sig = png; x.sigAm = new Date().toISOString(); } x.pfOffen = Pflicht.vermerk(luecken); x.status = 'abgeschlossen'; x.abgeschlossenAm = new Date().toISOString(); });
            await inBestand(id);
          } });
        return true;
      }
      case 'prUnterschrift': {
        const p = await DB.get('pruefungen', id);
        const k = await DB.get('kunden', p.kundeId) || {};
        Busy.aus();
        const png = await Bn.pad(`<b>${e(TEIL[p.teil])}</b> · ${e(k.name || '')} · ${api.datumDE(p.datum)}<br><span>Kenntnisnahme des Prüfergebnisses durch den Auftraggeber</span>`,
          `Unterschrift (Auftraggeber)${p.kundeName ? ': ' + e(p.kundeName) : ''}`);
        if (!png) return true;
        const nachher = p.status !== 'erfassung';
        await aendern(id, x => { x.sig = png; x.sigAm = new Date().toISOString(); if (x.status === 'synchronisiert') x.status = 'abgeschlossen'; });
        if (!nachher) { api.toast('Unterschrift übernommen. Jetzt „Speichern & abgleichen“.', 5000); api.render(); return true; }
        api.toast('Unterschrift gespeichert. Das Protokoll wird beim nächsten Abgleich neu erzeugt.', 5000);
        if (navigator.onLine) await api.sync({ art: 'pruefung', id }, true); else api.render();
        return true;
      }
      case 'prSigWeg': {
        if (!confirm('Unterschrift des Auftraggebers verwerfen?')) return true;
        await aendern(id, x => { x.sig = null; x.sigAm = null; });
        api.render(); return true;
      }
      case 'prOeffnen': {
        const p = await DB.get('pruefungen', id);
        if (!confirm((p.sig ? 'Die Unterschrift des Auftraggebers wird verworfen. ' : '') + (p.status === 'synchronisiert' ? 'Nach erneutem Abschluss ersetzt der Abgleich die Dateien in Drive. ' : '') + 'Fortfahren?')) return true;
        await aendern(id, x => { x.status = 'erfassung'; x.sig = null; x.sigAm = null; });
        api.render(); return true;
      }
      case 'prWord': {
        const p = await DB.get('pruefungen', id);
        const blob = await protokoll(p, await DB.get('kunden', p.kundeId) || {}, await fotosVon(id));
        api.speichern(blob, 'VORSCHAU_' + dateiname(p, 'docx'));
        return true;
      }
      case 'prLoeschen': {
        const pid = t.dataset.id, p = await DB.get('pruefungen', pid);
        if (!p) { await api.render(); return true; }
        const k = await DB.get('kunden', p.kundeId) || {}, imDrive = p.status === 'synchronisiert' || !!p.ablage, offen = p.status !== 'synchronisiert';
        if (!Vorgang.entfernenOk({ was: `${TEIL[p.teil]} ${k.name || ''} vom ${api.datumDE(p.datum)} mit allen Fotos`, imDrive,
          zusatz: (offen && p.sig ? 'Achtung: Die Unterschrift des Kunden geht verloren. ' : '') + (offen && imDrive ? 'Noch nicht übertragene Änderungen gehen verloren. ' : '') + 'Originale in Galerie/Download bleiben erhalten.' })) return true;
        for (const f of await fotosVon(pid)) await DB.del('dateien', f.id);
        await DB.del('pruefungen', pid);
        api.toast('Aus der App entfernt.');
        if (id === pid) location.hash = 'kunde/' + p.kundeId; else await api.render();
        return true;
      }
    }
    return false;
  }
  // Hinweise vor dem Abschluss (nicht blockierend)
  // luecken: fehlende Angaben nach Stufen (js/pflicht.js), warn: übrige Hinweise
  function pruefen(p, fotos) {
    const w = [], L = [], dazu = (s, t, z) => L.push({ s, t, z });
    const mitFoto = new Set(fotos.map(f => f.ref || ''));
    if (p.teil === 'regal') {
      p.anlagen.forEach((a, i) => {
        const z = anlageStand(a);
        if (z.offen) dazu('G', `Anlage ${i + 1}: ${z.offen} Prüfpunkt(e) ohne Eintrag`, `#an_${a.id} .seg.pflicht`);
        if (!a.stamm.bereich) dazu('G', `Anlage ${i + 1}: Bereich/Halle`, `[data-prf="a.${a.id}.stamm.bereich"]`);
        const bef = R_PUNKTE.filter(pk => BEFUND.has((a.punkte[pk.id] || {}).w)), pf = pk => `a.${a.id}.p.${pp(pk.id)}`, namen = l => l.map(x => x.id).join(', ');
        const ort = bef.filter(pk => !(a.punkte[pk.id].ort || '').trim()), mass = bef.filter(pk => !codesVon(a.punkte[pk.id]).length), foto = bef.filter(pk => !mitFoto.has(pf(pk)));
        if (ort.length) dazu('F', `Anlage ${i + 1}: Ort des Befunds bei ${namen(ort)}`, `[data-prf="${pf(ort[0])}.ort"]`);
        if (mass.length) dazu('F', `Anlage ${i + 1}: Maßnahme zum Befund bei ${namen(mass)}`, `[data-prmass="${pf(mass[0])}"]`);
        if (foto.length) w.push(`Anlage ${i + 1}: Befund ohne Foto bei ${namen(foto)}`);
      });
    } else {
      const oOffen = L_ORG.filter(pk => !(p.org[pk.id] || {}).w).length;
      if (oOffen) dazu('F', `Organisation: ${oOffen} Punkt(e) ohne Eintrag`, '.seg.pflicht');
      p.leitern.forEach((l, i) => {
        if (!l.erg) dazu('P', `Leiter ${l.nr || i + 1}: Ergebnis`, `[data-prf="l.${l.id}.erg"]`);
        if (!(l.nr || '').trim()) dazu('G', `Leiter ${i + 1}: Nummer beim Kunden`, `[data-prf="l.${l.id}.nr"]`);
        if (!l.art) dazu('G', `Leiter ${l.nr || i + 1}: Art`, `[data-prf="l.${l.id}.art"]`);
        if (l.erg === 'io' && Object.values(l.punkte).some(v => v.w === 'mangel')) w.push(`Leiter ${l.nr || i + 1}: Ergebnis i. O., aber Mangel angekreuzt`);
      });
    }
    return { luecken: L, warn: w };
  }

  // ---------- Prüfprotokoll als Word (ohne Vorlage, Arial 10 pt) ----------
  const { x, run, par, txt, titel, tabelle, kv } = Word;
  const FARBE = { gruen: '92D050', orange: 'FFC000', rot: 'FF4B4B', io: 'E2EFDA', mangel: 'FFC7C7', aus: 'FF4B4B' };

  async function protokoll(p, k, fotos, mitFotos = true) {
    const { bild, masse, fertig } = Word.dokument();
    const fotoNr = new Map(fotos.map(f => [f.id, f.nr]));
    // Fotos einmal verkleinern; im Protokoll stehen sie direkt unter dem Prüfpunkt, zu dem sie gehören
    const vorb = new Map();
    if (mitFotos) for (const f of fotos) { const kl = await api.verkleinern(f.blob, 1200, 0.8); vorb.set(f.id, { kl, mm: await masse(kl) }); }
    const genutzt = new Set();
    // Zeile mit allen Fotos zu einer Zuordnung (bis 3 nebeneinander, je ca. 5,3 x 4 cm), über die ganze Tabellenbreite
    // Fotos in der Spalte „Foto“ derselben Zeile (wie Begehungsbericht und Endfassung): je Foto max. 3,6 x 3,8 cm,
    // zentriert, darunter „Foto n“ in 7 pt; mehrere Fotos untereinander. Ohne Foto bleibt die Zelle leer.
    const fotoZelle = (pruef) => {
      const fs = fotos.filter(f => vorb.has(f.id) && pruef(f.ref || ''));
      if (!fs.length) return '';
      fs.forEach(f => genutzt.add(f.id));
      return { xml: fs.map(f => { const v = vorb.get(f.id); return par(bild(v.kl, v.mm.w, v.mm.h, 3.6 * 360000, 3.8 * 360000, `Foto ${f.nr}`), { after: 0, jc: 'center' }) +
        par(run(`Foto ${f.nr}`, { sz: 14, c: '566A6C' }), { after: 60, jc: 'center' }); }).join('') };
    };
    const fotosZu = ref => fotos.filter(f => (f.ref || '') === ref).map(f => fotoNr.get(f.id)).join(', ');
    const adr = [k.anschrift, [k.plz, k.ort && !(k.anschrift || '').includes(k.ort) ? k.ort : ''].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const B = [];
    if (p.logo) { const l = await Logo.bild(k); B.push(par(bild(l.blob, l.w, l.h, 4.5 * 360000, 1.6 * 360000, 'Kundenlogo'), { after: 40, jc: 'right' })); }
    B.push(par(run(`Prüfprotokoll ${p.teil === 'regal' ? 'Regalinspektion' : 'Leitern und Tritte'}`, { b: 1, sz: 32 }), { after: 40 }));
    B.push(txt(p.teil === 'regal' ? 'Prüfung von Lagereinrichtungen nach § 14 BetrSichV i. V. m. DIN EN 15635, DGUV Information 208-043 und DGUV Information 208-061'
      : 'Prüfung von Leitern und Tritten nach § 14 BetrSichV i. V. m. TRBS 2121 Teil 2 und DGUV Information 208-016', { i: 1 }));
    B.push(txt(`ENTWURF, Stand ${new Date().toLocaleString('de-DE')}. Endfassung nach Prüfung durch den Prüfer.`, { c: 'C62F22', sz: 18, after: 160 }));
    B.push(titel('Auftraggeber und Prüfdaten', { before: 0 }));
    const z = [['Auftraggeber / Firma', `${k.name || ''}${k.typ === 'asd' && k.nr ? ' (ASD ' + k.nr + ')' : ''}`], ['Anschrift Standort', adr],
      ['Datum der Prüfung', api.datumDE(p.datum)], ['Zeit', `${hhmm(p.beginn)} bis ${hhmm(p.ende) || 'offen'} Uhr`]];
    if (p.teil === 'regal') z.push(['Prüfart', p.pruefart || '']);
    z.push(['Prüfer', `${PRUEFER}, zur Prüfung befähigte Person nach TRBS 1203`]);
    if (p.leistung && p.leistung.nr) z.push(['Leistungsnummer ASD', p.leistung.nr]);
    B.push(kv(z));

    if (p.teil === 'regal') {
      B.push(titel('Ergebnis der Prüfung'));
      B.push(tabelle([600, 2700, 1000, 1000, 1000, 1000, 2338], ['Nr.', 'Anlage / Bereich', 'rot', 'orange', 'grün', 'n. g. / offen', 'Ergebnis, Plakette'],
        p.anlagen.map((a, i) => { const s = anlageStand(a); return [String(i + 1), [a.stamm.bereich, a.stamm.art].filter(Boolean).join(', '),
          { t: s.rot, fill: s.rot ? FARBE.rot : '' }, { t: s.orange, fill: s.orange ? FARBE.orange : '' }, { t: s.gruen, fill: s.gruen ? FARBE.gruen : '' }, `${s.ng} / ${s.offen}`,
          `${s.ergebnis}\n${a.plakette.an ? 'Plakette angebracht, nächste Prüfung ' + monatDE(a.plakette.bis) : 'keine Plakette angebracht'}`]; })));
      // Mängel und Maßnahmen
      const m = [];
      p.anlagen.forEach((a, i) => R_PUNKTE.forEach(pk => { const v = a.punkte[pk.id] || {}; if (BEFUND.has(v.w)) m.push({ a, i, pk, v }); }));
      B.push(titel('Mängel und Maßnahmen'));
      B.push(m.length ? tabelle([450, 1100, 1700, 2450, 850, 2100, 988], ['Nr.', 'Anlage, Ort', 'Prüfpunkt, Bauteil', 'Befund', 'Ampel', 'Maßnahme, Frist', 'Foto'],
        m.map((r, j) => [String(j + 1), `A${r.i + 1}${r.v.ort ? ', ' + r.v.ort : ''}`, `${r.pk.id} ${r.pk.q}${r.v.bauteil ? '\n' + r.v.bauteil : ''}`, r.v.n || '',
          { t: wertTxt(R_WERTE, r.v.w), fill: FARBE[r.v.w], b: 1 }, `${codesTxt(r.v, '\n') || 'Maßnahme offen'}${r.v.frist ? '\n' + r.v.frist : ''}`, fotosZu(`a.${r.a.id}.p.${pp(r.pk.id)}`)]))
        : txt('Zum Zeitpunkt der Prüfung wurden keine Schäden festgestellt.'));
      B.push(txt('Maßnahmen-Code: i instand setzen, m montieren/ergänzen, e ersetzen, z zentrisch einlagern, s entladen und sperren, u umlagern/Last reduzieren, o organisieren, io in Ordnung (keine Maßnahme). Spalten „verantwortlich“ und „erledigt am“ führt der Betreiber.', { sz: 18, before: 60 }));
      // Je Anlage: Stammdaten und Prüfliste
      p.anlagen.forEach((a, i) => {
        B.push(titel(`Anlage ${i + 1}${a.stamm.bereich ? ': ' + a.stamm.bereich : ''}`, { brk: 1, before: 0 }));
        B.push(kv(R_STAMM.map(f => [f.t, (a.stamm[f.k] || '') + (a.stamm[f.k] && (a.stammQuelle || {})[f.k] === 'schild' ? ' (lt. Schildfoto)' : '')]).concat(a.etikett ? [['Inventar-Etikett', a.etikett]] : []).concat([['Prüfplakette', a.plakette.an ? 'angebracht, nächste Prüfung ' + monatDE(a.plakette.bis) : 'nicht angebracht']])));
        const schild = fotoZelle(r => r === `a.${a.id}`);
        if (schild) B.push(tabelle([3200, 6438], null, [[{ t: 'Fotos Anlage / Belastungsschild', b: 1, fill: 'EEF3F3' }, schild]]));
        B.push(par('', { after: 80 }));
        B.push(tabelle([550, 2900, 1100, 2888, 2200], ['Nr.', 'Prüfpunkt', 'Ergebnis', 'Ort, Befund / Bemerkung, Maßnahmen', 'Foto'],
          R.flatMap(g => [[{ t: g.g, b: 1, fill: 'EEF3F3', span: 5 }],
            ...g.p.flatMap(pk => { const v = a.punkte[pk.id] || {}, ref = `a.${a.id}.p.${pp(pk.id)}`; return [[pk.id, `${pk.q}\n(${pk.gr})`, { t: wertTxt(R_WERTE, v.w) || 'offen', fill: FARBE[v.w] || '' },
              [[v.ort, v.bauteil, v.n].filter(Boolean).join('; '), codesTxt(v, '\n'), v.frist ? 'Frist: ' + v.frist : ''].filter(Boolean).join('\n'), fotoZelle(r => r === ref)]]; })])));
      });
    } else {
      const s = leiterStand(p);
      B.push(titel('Ergebnis der Prüfung'));
      B.push(txt(`${s.offen ? `${p.leitern.length} Leiter(n) und Tritt(e) erfasst, ${p.leitern.length - s.offen} geprüft:` : `${p.leitern.length} Leiter(n) und Tritt(e) geprüft:`} ${s.io} ohne Mangel, ${s.mangel} mit Mangel (instand setzen), ${s.aus} ausgesondert${s.offen ? ', ' + s.offen + ' nicht geprüft' : ''}.`));
      B.push(tabelle([800, 1700, 1200, 1900, 1800, 1100, 1138], ['Nr.', 'Art', 'Werkstoff', 'Standort', 'Ergebnis', 'Plakette bis', 'Foto'],
        p.leitern.flatMap((l, i) => [[l.nr || String(i + 1), wertTxt(L_ARTEN, l.art) || 'offen', l.werkstoff, [l.standort, l.etikett ? 'Etikett ' + l.etikett : ''].filter(Boolean).join('\n'), { t: wertTxt(L_ERG, l.erg) || 'nicht geprüft', fill: FARBE[l.erg] || '' },
          l.erg === 'aus' || !l.erg ? '' : monatDE(l.bis), fotos.filter(f => (f.ref || '').startsWith(`l.${l.id}`)).map(f => f.nr).join(', ')]])));
      const m = [];
      p.leitern.forEach((l, i) => { leiterZu(l).forEach(pk => { const v = l.punkte[pk.id] || {}, ref = `l.${l.id}.p.${pp(pk.id)}`, mitFoto = fotos.some(f => f.ref === ref);
          if (v.w === 'mangel' || mitFoto) m.push([l.nr || String(i + 1), `${pk.id} ${pk.q}`, v.n || (v.w === 'mangel' ? '' : wertTxt(L_WERTE, v.w) || ''), v.w === 'mangel' ? wertTxt(L_ERG, l.erg) : '', fotoZelle(r => r === ref)]); });
        const allg = fotos.some(f => f.ref === `l.${l.id}`);
        if (l.n || allg) m.push([l.nr || String(i + 1), 'Leiter allgemein', l.n || '', l.n ? wertTxt(L_ERG, l.erg) : '', fotoZelle(r => r === `l.${l.id}`)]); });
      B.push(titel('Mängel und Fotos je Leiter'));
      B.push(m.length ? tabelle([700, 2900, 2338, 1500, 2200], ['Leiter', 'Prüfpunkt', 'Befund / Bemerkung', 'Maßnahme', 'Foto'], m) : txt('Keine Mängel festgestellt.'));
      B.push(titel('Organisation'));
      B.push(tabelle([550, 3750, 1100, 2038, 2200], ['Nr.', 'Prüfpunkt', 'Ergebnis', 'Bemerkung', 'Foto'],
        L_ORG.flatMap(pk => { const v = p.org[pk.id] || {}, ref = `o.${pp(pk.id)}`; return [[pk.id, pk.q, { t: wertTxt(O_WERTE, v.w) || 'offen', fill: v.w === 'mangel' ? FARBE.mangel : '' }, v.n || '', fotoZelle(r => r === ref)]]; })));
    }
    if ((p.bemerkung || '').trim()) { B.push(titel('Bemerkungen des Prüfers')); String(p.bemerkung).split('\n').forEach(l => B.push(txt(l))); }

    // Nur Fotos, die noch keinem Prüfpunkt zugeordnet sind, stehen gesammelt am Ende (Claude ordnet sie in der Endfassung zu)
    const rest = fotos.filter(f => !genutzt.has(f.id));
    if (mitFotos && rest.length) {
      B.push(titel('Fotos ohne Zuordnung', { before: 200 }));
      B.push(txt('Diese Fotos sind noch keinem Prüfpunkt zugeordnet. In der Endfassung stehen sie beim passenden Prüfpunkt.', { sz: 18, i: 1 }));
      const zellen = [];
      for (const f of rest) {
        const kl = vorb.get(f.id).kl, mm = vorb.get(f.id).mm;
        const v = refWert(p, f.ref);
        zellen.push({ xml: par(bild(kl, mm.w, mm.h, 7.0 * 360000, 5.2 * 360000, `Foto ${f.nr}`), { after: 40, jc: 'center' }) +
          par(run(`Foto ${f.nr}: `, { b: 1, sz: 18 }) + run(refText(p, f.ref) + (v ? '. ' + v : ''), { sz: 18 }), { after: 0 }) });
      }
      const reihen = [];
      for (let i = 0; i < zellen.length; i += 2) reihen.push([zellen[i], zellen[i + 1] || '']);
      B.push(tabelle([4819, 4819], null, reihen));
    }
    // Hinweise, Grundlagen, Unterschriften
    B.push(titel('Grundsätzliche Hinweise'));
    B.push(txt(HINWEISE[p.teil]));
    B.push(titel('Rechtsgrundlagen und Regelwerke'));
    GRUNDLAGEN[p.teil].forEach(g => B.push(txt('• ' + g, { after: 20 })));
    B.push(txt('Gesetze und Verordnungen sind verbindlich; Technische Regeln lösen bei Einhaltung die Vermutungswirkung aus; DGUV Informationen und DIN-Normen sind Erkenntnisquellen. Herstellerangaben haben Vorrang, wenn sie strenger sind.', { sz: 18, before: 60 }));
    const v = await DB.setting('bnVorlage');
    const sigSifa = v && v.sifa ? bild(v.sifa, ...(await (async () => { const m = await masse(v.sifa); return [m.w, m.h]; })()), 5 * 360000, 1.3 * 360000, 'Unterschrift Prüfer') : '';
    const sigKunde = p.sig ? bild(p.sig, ...(await (async () => { const m = await masse(p.sig); return [m.w, m.h]; })()), 5 * 360000, 1.3 * 360000, 'Unterschrift Auftraggeber') : '';
    B.push(titel('Unterschriften'));
    B.push(tabelle([4819, 4819], null, [[{ xml: par(sigSifa || run(' '), { after: 0 }) }, { xml: par(sigKunde || run(' '), { after: 0 }) }],
      [`${api.datumDE(p.datum)}, ${PRUEFER}\nPrüfer, zur Prüfung befähigte Person`, `${p.sigAm ? api.datumDE(p.sigAm.slice(0, 10)) + ', ' : ''}${p.kundeName || ''}\nAuftraggeber (Kenntnisnahme)`]]));

    return fertig(B, `${TEIL[p.teil]} ${k.name || ''}, ${api.datumDE(p.datum)}`, { kopf: [Kopf.art(p.kopf), `Arbeitssicherheit | Prüfprotokoll ${p.teil === 'regal' ? 'Regale' : 'Leitern und Tritte'}`] });
  }
  // Kurztext zum Foto aus dem zugeordneten Punkt (Ampel/Ergebnis, Ort, Befund)
  function refWert(p, ref) {
    if (!ref) return '';
    const t = zerlegen(ref);
    let v = null, liste = R_WERTE;
    if (t[0] === 'a' && t[2] === 'p') { const a = p.anlagen.find(q => q.id === t[1]); v = a && a.punkte[t[3]]; }
    else if (t[0] === 'o') { v = p.org[t[1]]; liste = O_WERTE; }
    else if (t[0] === 'l' && t[2] === 'p') { const l = p.leitern.find(q => q.id === t[1]); v = l && l.punkte[t[3]]; liste = L_WERTE; }
    if (!v) return '';
    return [wertTxt(liste, v.w), v.ort, v.bauteil, v.n].filter(Boolean).join(', ');
  }
  const dateiname = (p, ext) => `${p.teil === 'regal' ? 'Regalpruefung' : 'Leiterpruefung'}_${p.datum}_${hhmm(p.beginn).replace(':', '') || '0000'}${ext === 'json' ? '' : '_ENTWURF'}.${ext}`;

  // ---------- Abgleich (aus app.js sync) ----------
  async function abgleich(kundenOrdner, appDir, nurId) {
    let anzahl = 0;
    const offen = (await DB.all('pruefungen')).filter(p => p.status === 'abgeschlossen' && (!nurId || p.id === nurId));
    let i = 0;
    for (const p of offen) {
      i++;
      const k = await DB.get('kunden', p.kundeId);
      if (!k) continue;
      Busy.text(`Abgleich: ${TEIL[p.teil]} ${i} von ${offen.length} …`);
      const kid = await kundenOrdner(k);
      const dir = await Drive.ensureFolder(`${p.datum}_${KURZ[p.teil]}`, await Drive.ensureFolder(ORDNER, kid));
      const fotos = await fotosVon(p.id);
      let fDir = null, fN = 0;
      for (const f of fotos) {
        fN++;
        const name = `Foto_${String(f.nr).padStart(3, '0')}_${p.datum}_${hhmm(p.beginn).replace(':', '') || '0000'}_${san(refText(p, f.ref, true))}.jpg`;
        if (f.driveId && f.dateiname === name) continue;
        Busy.text(`Abgleich: ${TEIL[p.teil]} ${i} von ${offen.length}, Foto ${fN} von ${fotos.length} …`);
        fDir = fDir || await Drive.ensureFolder('Fotos', dir);
        f.driveId = await Drive.upload(name, 'image/jpeg', f.blob, fDir, f.driveId || undefined);
        f.dateiname = name; await DB.put('dateien', f); anzahl++;
      }
      // Erfassungsdatei für Claude und andere Geräte
      const daten = {
        format: 'mg-asi-pruefung/1', app: CONFIG.appVersion, teil: p.teil, vorlage: p.teil === 'regal' ? 'Regalprüfung Rev02 (04.12.2026)' : 'Leiterprüfung DGUV I 208-016 (App 21.12.2026)',
        kunde: { typ: k.typ, nr: k.nr || null, myasiId: k.myasiId || null, name: k.name },
        datum: p.datum, beginn: p.beginn, ende: p.ende, pruefart: p.pruefart || '', pruefer: PRUEFER, leistung: k.typ === 'asd' ? p.leistung : null,
        kundenlogo: !!p.logo, kopf: Kopf.art(p.kopf), bemerkung: p.bemerkung || '', kundeName: p.kundeName || '', unterschriebenAm: p.sigAm || null,
        anlagen: p.teil === 'regal' ? p.anlagen.map((a, j) => ({ nr: j + 1, etikett: a.etikett || '', bestandId: a.bid || null, stamm: a.stamm, stammVomSchild: Object.keys(a.stammQuelle || {}).filter(k => a.stammQuelle[k] === 'schild'),
          schild: a.schild ? { fotos: a.schild.fotos, erkannterText: a.schild.text, lesesicherheit: a.schild.konfidenz, am: a.schild.am } : null, plakette: a.plakette, stand: anlageStand(a),
          punkte: R_PUNKTE.map(pk => ({ id: pk.id, frage: pk.q, kriterium: pk.kr, grundlage: pk.gr, ...(a.punkte[pk.id] || {}) })) })) : undefined,
        organisation: p.teil === 'leiter' ? L_ORG.map(pk => ({ id: pk.id, frage: pk.q, ...(p.org[pk.id] || {}) })) : undefined,
        leitern: p.teil === 'leiter' ? p.leitern.map((l, j) => ({ nr: l.nr || String(j + 1), etikett: l.etikett || '', bestandId: l.bid || null, art: wertTxt(L_ARTEN, l.art), werkstoff: l.werkstoff, standort: l.standort, typ: l.typ, norm: l.norm,
          ergebnis: wertTxt(L_ERG, l.erg) || 'nicht geprüft', plaketteBis: l.erg === 'aus' || !l.erg ? null : l.bis, bemerkung: l.n || '',
          punkte: leiterZu(l).map(pk => ({ id: pk.id, frage: pk.q, ...(l.punkte[pk.id] || {}) })) })) : undefined,
        fotos: fotos.map(f => ({ nr: f.nr, datei: f.dateiname, driveId: f.driveId, zuordnung: f.ref || null, zuordnungText: refText(p, f.ref), aufgenommen: f.aufgenommen })),
        uebertragen: new Date().toISOString()
      };
      const pfad = `${await Dateien.kundenPfad(k)}/${ORDNER}/${p.datum}_${KURZ[p.teil]}`;
      daten.ablage = { pfad, ordnerId: dir, kundenordnerId: kid };
      Busy.text(`Abgleich: ${TEIL[p.teil]} ${i} von ${offen.length}, Protokoll erzeugen …`);
      p.docxId = await Drive.upload(dateiname(p, 'docx'), DOCX, await protokoll(p, k, fotos), dir, p.docxId || undefined);
      if (p.pdfId) try {   // PDF nur auf Wunsch (Marco 31.12.2026), nur ein schon vorhandenes PDF wird mit erneuert (js/pdf.js)
        const pdf = await Drive.pdfAusWord(p.docxId, appDir || dir);
        p.pdfId = await Drive.upload(dateiname(p, 'pdf'), 'application/pdf', pdf, dir, p.pdfId || undefined);
        p.pdfFehler = null;
      } catch (err) { console.warn('PDF', err); p.pdfFehler = err.message || String(err); }
      daten.protokoll = { docxId: p.docxId, pdfId: p.pdfId || null };
      p.jsonId = await Drive.upload(dateiname(p, 'json'), 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, p.jsonId || undefined);
      // Auftrag an Claude: freie Fotos zuordnen, Texte prüfen, Endfassung (Briefkopf) erzeugen. Nur einmal je Prüfung.
      if (appDir && !p.auftragAngelegt) {
        const frei = fotos.filter(f => !f.ref).length;
        const jetzt = new Date().toISOString();
        const auftrag = { format: 'mg-asi-auftrag/1', id: DB.id('a'), typ: 'pruefbericht', erstellt: jetzt, status: 'offen', kunde: daten.kunde,
          pruefung: { fileId: p.jsonId, teil: p.teil, datum: p.datum, ordnerId: dir, protokollDocx: p.docxId }, kopf: Kopf.art(p.kopf),
          hinweis: `${TEIL[p.teil]}: Protokoll-Entwurf liegt vor. ${frei ? frei + ' Foto(s) ohne Zuordnung per Bildanalyse Prüfpunkten zuordnen (als Vorschlag kennzeichnen). ' : ''}${p.teil === 'regal' ? 'Stammdaten jeder Anlage gegen die Fotos von Belastungs-/Typenschild prüfen (Felder in stammVomSchild stammen aus der Texterkennung im Handy), Abweichungen melden. ' : ''}Mangeltexte und Maßnahmen ausformulieren, Endfassung als Word neben den Entwurf (PDF nur auf Marcos Wunsch). Fotos in der Endfassung verkleinert direkt beim jeweiligen Prüfpunkt, keine Fotosammlung am Ende.${zeilen(p).some(z => z.etikett) ? ' Inventar-Etikett (Feld etikett) bei der Leiter bzw. Regalanlage mit angeben.' : ''}${p.logo ? ' Mit Kundenlogo oben rechts (Datei „Logo“ im Kundenordner, bei Standorten ohne eigenes Logo das des Hauptstandorts).' : ''}`,
          regeln: k.typ === 'ind' ? 'Individual-Kunde: keine Übertragung nach myASI, Ablage nur im Kundenordner unter myASI/Individual_Kunden oder myASI/SVG_SiGeKo.' : 'ASD-Kunde: nach myASI nur nach ausdrücklichem Ja im Chat, je Vorgang. Leistung nur nach Prüfung gegen den Leistungskatalog.',
          ergebnis: null };
        const auf = await Drive.ensureFolder('auftraege', appDir);
        await Drive.upload(`Auftrag_${jetzt.slice(0, 10)}_pruefbericht_${san(k.nr || k.name)}_${p.teil}_${p.id}.json`, 'application/json', new Blob([JSON.stringify(auftrag, null, 2)], { type: 'application/json' }), auf);
        p.auftragAngelegt = jetzt;
      }
      p.ablage = daten.ablage; p.status = 'synchronisiert'; p.syncAm = new Date().toISOString();
      await DB.put('pruefungen', p); anzahl++;
    }
    return anzahl;
  }

  let ocrVorladen = false;
  function ocrStatus() {
    const els = document.querySelectorAll('[data-ocrstatus]'); if (!els.length || typeof Ocr === 'undefined') return;
    Ocr.bereit().then(ok => {
      if (ok) { els.forEach(el => { el.textContent = 'Texterkennung offline bereit.'; }); return; }
      // Mit Netz im Hintergrund laden, damit es vor Ort ohne Netz geht
      if (navigator.onLine && !ocrVorladen) {
        ocrVorladen = true;
        els.forEach(el => { el.textContent = 'Texterkennung wird für offline geladen …'; });
        Ocr.vorladen().then(() => document.querySelectorAll('[data-ocrstatus]').forEach(el => { el.textContent = 'Texterkennung offline bereit.'; }))
          .catch(() => { ocrVorladen = false; document.querySelectorAll('[data-ocrstatus]').forEach(el => { el.innerHTML = '<button type="button" class="btn" data-act="prOcrLaden">Texterkennung laden</button>'; }); });
      } else if (!navigator.onLine) els.forEach(el => { el.textContent = 'Texterkennung noch nicht geladen (braucht einmal Netz, ca. 5 MB).'; });
    }).catch(() => {});
  }
  function nachRender() {
    ocrStatus();
    document.querySelectorAll('img[data-prthumb]:not([src])').forEach(async img => {
      const f = await DB.get('dateien', img.dataset.prthumb);
      if (f && (f.thumb || f.blob)) { const u = URL.createObjectURL(f.thumb || f.blob); img.src = u; img.onload = () => URL.revokeObjectURL(u); }
    });
    document.querySelectorAll('img[data-prsig]').forEach(async img => {
      const p = await DB.get('pruefungen', img.dataset.prsig);
      if (p && p.sig) { const u = URL.createObjectURL(p.sig); img.src = u; img.onload = () => URL.revokeObjectURL(u); }
    });
  }
  function init(a) {
    api = a;
    document.addEventListener('change', ev => {
      const el = ev.target;
      if (!el.matches) return;
      if (el.matches('input[data-prfoto]') && el.files && el.files.length) { Busy.lauf('Foto wird gespeichert …', fotoAufnahme(el)).catch(err => api.toast(err.message || String(err), 6000)); return; }
      if (el.matches('[data-prcode]')) { massnahme(el).catch(err => api.toast(err.message || String(err), 6000)); return; }
      if (el.matches('[data-prf],[data-prref]')) eingabe(el).catch(err => api.toast(err.message || String(err), 6000));
    });
    // Texte schon während der Eingabe sichern (ohne neu zu zeichnen), damit nichts verloren geht
    const warte = new WeakMap();
    document.addEventListener('input', ev => {
      const el = ev.target;
      if (!el.matches || !el.matches('input[data-prf]:not([type=checkbox]),textarea[data-prf]')) return;
      clearTimeout(warte.get(el));
      warte.set(el, setTimeout(() => eingabe(el, true).catch(() => {}), 600));
    });
  }
  const felder = { regal: R_STAMM, leiterArten: L_ARTEN, werkstoff: L_WERKSTOFF, norm: L_NORM };   // auch für js/bst.js
  return { views, aktion, init, nachRender, kundenBlock, abgleich, protokoll, felder, ergebnis, monatPlus, inBestand, _test: { R, R_PUNKTE, L_ORG, L_ZU, anlageStand, refText, pruefen } };
})();
