// SiGeKo, Unterpunkt „Baustellenbetreuung allgemein“ (Marco 23.12.2026). Aufträge der SVG (Vorgabe, Ablage SVG_SiGeKo, auch für ASD-Kunden) und private Aufträge (nur Individual-Kunden), Marco 24.12.2026.
// Baustelle: Stammdaten, Firmen, offene Mängel. Gilt über Monate und auf allen Geräten: myASI/_app/baustellen/Baustelle_<id>.json.
//   Geräte überschreiben sich nicht: Stammdaten, jede Firma, jeder Mangel und jede Begehung tragen einen Zeitstempel (g),
//   beim Zusammenführen gilt je Eintrag der neueste Stand. Entfernte Einträge bleiben als weg:true erhalten.
// Baustellenbegehung: ein Vorgang im Gerät wie die Regalprüfung. Abgleich nach
//   <Kundenordner>/040_Begehungen/Baustelle_<Name>/<Datum>_Nr<n>/ mit Fotos, Erfassungsdatei, Protokoll (Word, ENTWURF) und Auftrag.
// Die App schreibt nie nach myASI.
const Bau = (() => {
  let api;
  const ORDNER = '040_Begehungen';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const STATUS = { erfassung: 'in Erfassung', abgeschlossen: 'abgeschlossen, wartet auf Abgleich', synchronisiert: 'in Drive' };
  const PERSON = 'Marco Guddack';
  const ROLLEN = ['Koordinator nach Baustellenverordnung (SiGeKo)', 'SiFa'];

  // Stammdaten der Baustelle
  const STAMM = [
    { k: 'name', t: 'Bezeichnung der Baustelle' }, { k: 'art', t: 'Art des Bauvorhabens' },
    { k: 'strasse', t: 'Straße, Hausnummer' }, { k: 'plz', t: 'PLZ', num: 1 }, { k: 'ort', t: 'Ort' },
    { k: 'bauherr', t: 'Bauherr (Name, Anschrift)' }, { k: 'dritter', t: 'Beauftragter Dritter nach § 4 BaustellV (falls vorhanden)' },
    { k: 'bauleitung', t: 'Bauleitung (Name)' }, { k: 'bauleitungTel', t: 'Bauleitung Telefon', tel: 1 },
    { k: 'beginn', t: 'Baubeginn', datum: 1 }, { k: 'ende', t: 'voraussichtliches Ende', datum: 1 }
  ];
  // Anhang II BaustellV, Fassung nach Änderung vom 17.12.2025 (gesetze-im-internet.de, Abruf 23.12.2026), gekürzt
  const ANHANG2 = [
    ['1', 'Versinken oder Verschütten in Baugruben/Gräben tiefer als 5 m, Absturz aus mehr als 7 m'],
    ['2', 'Biostoffe Risikogruppe 3/4, explosive, entzündbare (Kat. 1/2), akut toxische (Kat. 1/2) oder krebserzeugende, keimzellmutagene, reproduktionstoxische Stoffe (Kat. 1A/1B)'],
    ['3', 'ionisierende Strahlung mit Kontroll- oder Überwachungsbereich'], ['4', 'weniger als 5 m Abstand zu Hochspannungsleitungen'],
    ['5', 'unmittelbare Gefahr des Ertrinkens'], ['6', 'Brunnenbau, unterirdische Erdarbeiten, Tunnelbau'], ['7', 'Arbeiten mit Tauchgeräten'],
    ['8', 'Arbeiten in Druckluft'], ['9', 'Sprengstoff oder Sprengschnüre'], ['10', 'Massivbauelemente, die mit kraftbetriebenen Hebezeugen versetzt werden']
  ];

  // RAB 10 „Begriffsbestimmungen“, Stand 12.11.2003 (Volltext gelesen 23.12.2026). Ihr Anhang-II-Text ist älter als die Verordnung (Nr. 2 alte Einstufung, Nr. 10 noch „mehr als 10 t“), maßgeblich ist ANHANG2.
  const BEGRIFFE = [
    'Mehrere Arbeitgeber: Beschäftigte von mindestens zwei Arbeitgebern arbeiten gleichzeitig oder nacheinander, ein Nachunternehmer genügt. Nicht mitgezählt werden Arbeitgeber, deren Beschäftigte nur kurz anliefern, prüfen, Proben nehmen oder vermessen oder ausschließlich kontrollieren und koordinieren (Nr. 12, RAB 32 Tabelle 1).',
    'Mehr als 20 gleichzeitig: planmäßig mindestens 21 Beschäftigte zur selben Zeit, mindestens eine Arbeitsschicht lang (Nr. 7).', 'Personentag: Arbeitsleistung einer Person über eine Arbeitsschicht (Nr. 8).',
    'Einrichtung der Baustelle: beginnt mit den wesentlichen vorbereitenden Arbeiten vor Ort, zum Beispiel Sozialeinrichtungen, Ver- und Entsorgung, erste Anlieferungen (Nr. 9).',
    'Hochspannungsleitung (Anhang II Nr. 4): nicht isoliert, über 1 kV Wechsel- oder 1,5 kV Gleichspannung. Der Abstand zählt ab der größten Reichweite von Person, Arbeitsmittel, Maschine oder Last, das Ausschwingen der Leitung ist zu berücksichtigen (Nr. 25).',
    'Ertrinken (Anhang II Nr. 5): Tätigkeit an, auf oder über Flüssigkeit, weniger als 2 m von der Absturzkante, ohne technische Schutzmaßnahme (Nr. 25).', 'Einfache Instandhaltung und Reparatur geringen Umfangs ist keine Änderung einer baulichen Anlage, solange die Schwellen der Vorankündigung nicht überschritten sind (Nr. 4).'];

  // Checkliste, ENTWURF 23.12.2026, von Marco zu prüfen. Zahlenwerte aus DGUV Vorschrift 38 (November 2019).
  const C = [
    { g: '1 Organisation und Koordination', p: [
      { id: '1.1', q: 'Vorankündigung sichtbar ausgehängt und aktuell', gr: '§ 2 Abs. 2 BaustellV' },
      { id: '1.2', q: 'SiGe-Plan vorhanden, an den Bauablauf angepasst und den Firmen bekannt', gr: '§§ 2, 3 BaustellV' },
      { id: '1.3', q: 'Aufsichtführende der Firmen benannt und erreichbar, Verständigung auf Deutsch möglich', gr: 'DGUV Vorschrift 38 § 3' },
      { id: '1.4', q: 'Gefährdungsbeurteilungen und Unterweisungen der Firmen liegen vor', gr: 'ArbSchG §§ 5, 6, 12' },
      { id: '1.5', q: 'Gegenseitige Gefährdungen abgestimmt, keine ungeschützten Arbeiten übereinander', gr: 'ArbSchG § 8; DGUV Vorschrift 38 § 11' },
      { id: '1.6', q: 'Schriftliche Montage-, Abbruch- oder Rückbauanweisung liegt vor, soweit erforderlich', gr: 'DGUV Vorschrift 38 § 4' }] },
    { g: '2 Baustelleneinrichtung', p: [
      { id: '2.1', q: 'Baustelle abgegrenzt und gegen unbefugtes Betreten gesichert', gr: 'DGUV Vorschrift 1 § 9; Landesbauordnung' },
      { id: '2.2', q: 'Verkehrswege sicher begehbar und befahrbar, aufgeräumt, beleuchtet', gr: 'DGUV Vorschrift 38 § 8' },
      { id: '2.3', q: 'Baustellenverkehr geregelt, Fahrer haben ausreichende Sicht', gr: 'DGUV Vorschrift 38 § 7' },
      { id: '2.4', q: 'Toiletten, Waschgelegenheiten und Pausenraum ausreichend und sauber', gr: 'ArbStättV Anhang Nr. 4; ASR A4.1' },
      { id: '2.5', q: 'Erste Hilfe: Ersthelfer, Material, Notruf und Rettungsweg geregelt', gr: 'DGUV Vorschrift 1 §§ 24 bis 28' },
      { id: '2.6', q: 'Brandschutz: Feuerlöscher, freie Fluchtwege, Regelung für feuergefährliche Arbeiten', gr: 'ASR A2.2, ASR A2.3' }] },
    { g: '3 Absturz und herabfallende Gegenstände', p: [
      { id: '3.1', q: 'Absturzsicherungen vorhanden', kr: 'an Wasser und Stoffen zum Versinken unabhängig von der Höhe; über 1,00 m an Treppen, Wandöffnungen, Verkehrswegen; über 2,00 m an allen übrigen Arbeitsplätzen (Ausnahme bis 3,00 m siehe § 9 Abs. 2)', gr: 'DGUV Vorschrift 38 § 9' },
      { id: '3.2', q: 'Öffnungen und Vertiefungen gesichert oder unverschieblich abgedeckt', gr: 'DGUV Vorschrift 38 § 10' },
      { id: '3.3', q: 'Auffangeinrichtungen und PSA gegen Absturz nur nachrangig, Anschlagpunkte festgelegt, Rettung unterwiesen', gr: 'DGUV Vorschrift 38 § 9 Abs. 3, 4' },
      { id: '3.4', q: 'Schutz vor herabfallenden Gegenständen, Gefahrenbereiche abgesperrt', gr: 'DGUV Vorschrift 38 § 11' },
      { id: '3.5', q: 'Dacharbeiten: Schutz an nicht begehbaren Bauteilen, besondere Arbeitsplätze ab mehr als 45° Neigung', gr: 'DGUV Vorschrift 38 § 8 Abs. 2, 5' }] },
    { g: '4 Gerüste und Leitern', p: [
      { id: '4.1', q: 'Gerüste geprüft, gekennzeichnet und für die Nutzung freigegeben', gr: 'BetrSichV § 14; TRBS 2121 Teil 1; DGUV Information 201-011' },
      { id: '4.2', q: 'Gerüste vollständig: Belag, Seitenschutz, Verankerung, sicherer Zugang', gr: 'TRBS 2121 Teil 1; DGUV Information 201-011' },
      { id: '4.3', q: 'Fahrgerüste und Hubarbeitsbühnen bestimmungsgemäß verwendet', gr: 'BetrSichV §§ 4, 5' },
      { id: '4.4', q: 'Leitern als Arbeitsplatz nur zulässig verwendet', kr: 'Standhöhe bis 2,00 m; über 2,00 m bis 5,00 m nur zeitweilig (bis 2 Std. je Schicht); Stand auf Stufe oder Plattform, Sprossen nur nach Gefährdungsbeurteilung', gr: 'DGUV Vorschrift 38 § 8 Abs. 7; TRBS 2121 Teil 2' }] },
    { g: '5 Erdarbeiten und Standsicherheit', p: [
      { id: '5.1', q: 'Baugruben und Gräben geböscht oder verbaut', kr: 'senkrechte Wände ohne Sicherung höchstens bis 1,25 m Tiefe und nur bei geeigneten Verhältnissen', gr: 'DGUV Vorschrift 38 § 5 Abs. 3' },
      { id: '5.2', q: 'Vorhandene Leitungen und Anlagen ermittelt und gesichert', gr: 'DGUV Vorschrift 38 § 6' },
      { id: '5.3', q: 'Bauzustände standsicher, Material gegen Umkippen und Verrutschen gesichert', gr: 'DGUV Vorschrift 38 § 5 Abs. 1, 2' }] },
    { g: '6 Maschinen, Elektro, Krane', p: [
      { id: '6.1', q: 'Arbeitsmittel ohne erkennbare Mängel, Prüfungen nachgewiesen', gr: 'BetrSichV §§ 4, 14' },
      { id: '6.2', q: 'Baustromverteiler, Leitungen und Geräte in Ordnung und geprüft', gr: 'DGUV Vorschrift 3; DGUV Information 203-006' },
      { id: '6.3', q: 'Krane und Anschlagmittel in Ordnung, kein Aufenthalt unter schwebenden Lasten', gr: 'BetrSichV Anhang 1 Nr. 2' }] },
    { g: '7 Gefahrstoffe, Gesundheit, PSA', p: [
      { id: '7.1', q: 'Gefahrstoffe gekennzeichnet und sicher gelagert, Betriebsanweisungen vorhanden', gr: 'GefStoffV §§ 8, 14' },
      { id: '7.2', q: 'Asbest und andere Schadstoffe vor Eingriffen in den Bestand geklärt', gr: 'GefStoffV; TRGS 519; TRGS 524' },
      { id: '7.3', q: 'Staub an der Entstehungsstelle erfasst', gr: 'GefStoffV; TRGS 559' },
      { id: '7.4', q: 'Lärm und Vibration gemindert, Gehörschutz wird benutzt', gr: 'LärmVibrationsArbSchV' },
      { id: '7.5', q: 'PSA vorhanden und benutzt (Helm, Schuhe, Warnkleidung, weitere nach Tätigkeit)', gr: 'PSA-BV' }] }
  ];
  const PUNKTE = C.flatMap(g => g.p);
  const WERTE = [['io', 'i. O.'], ['mangel', 'Mangel'], ['nz', 'n. z.']];
  const STUFEN = [['gefahr', 'Gefahr, sofort'], ['mangel', 'Mangel mit Frist'], ['hinweis', 'Hinweis']];
  const FARBE = { gefahr: 'FF4B4B', mangel: 'FFC000', hinweis: 'E2EFDA', io: 'E2EFDA', erledigt: 'E2EFDA', offen: 'FFC7C7' };
  const GRUNDLAGEN = ['Arbeitsschutzgesetz (ArbSchG)', 'Baustellenverordnung (BaustellV)', 'Arbeitsstättenverordnung (ArbStättV) mit Technischen Regeln (ASR)',
    'Betriebssicherheitsverordnung (BetrSichV) mit TRBS 2121', 'Gefahrstoffverordnung (GefStoffV) mit TRGS', 'DGUV Vorschrift 38 Bauarbeiten (November 2019)'];

  const e = s => api.e(s);
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const jetzt = () => new Date().toISOString();
  const hhmm = iso => iso ? new Date(iso).toTimeString().slice(0, 5) : '';
  const zeitAus = (datum, hm) => hm ? new Date(`${datum}T${hm}:00`).toISOString() : null;
  const heute = () => new Date().toLocaleDateString('sv-SE');
  const plusTage = (datum, n) => { const d = new Date(datum + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const txtVon = (liste, w) => (liste.find(x => x[0] === w) || ['', ''])[1];
  const da = l => (l || []).filter(x => !x.weg);
  const firmaName = (b, id) => { const f = (b.firmen || []).find(x => x.id === id); return f ? f.name || 'Firma ohne Name' : ''; };
  const offeneMaengel = b => da(b.maengel).filter(m => m.status !== 'erledigt').sort((x, y) => (x.frist || '9999').localeCompare(y.frist || '9999'));
  const kundeVon = async b => (await DB.all('kunden')).find(k => api.kSchl(k) === b.kunde.key || k.id === b.kundeId) || null;
  const adresse = b => [b.stamm.strasse, [b.stamm.plz, b.stamm.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');

  // Pflichten nach BaustellV aus den Angaben. null = Angabe fehlt, true/false = Ergebnis
  function pflichten(s) {
    const z = v => v === undefined || v === '' ? null : Number(v), t = z(s.arbeitstage), n = z(s.gleichzeitig), pt = z(s.personentage);
    const mehrere = s.arbeitgeber === 'mehrere' ? true : s.arbeitgeber === 'einer' ? false : null;
    const und = (a, b) => a === false || b === false ? false : a === null || b === null ? null : true;
    const oder = (a, b) => a === true || b === true ? true : a === null || b === null ? null : false;
    const gross = oder(und(t === null ? null : t > 30, n === null ? null : n > 20), pt === null ? null : pt > 500);
    const gef = (s.anhang2 || []).length ? true : s.keinAnhang2 ? false : null;
    return { vorankuendigung: gross, koordinator: mehrere, sigeplan: und(mehrere, oder(gross, gef)), unterlage: mehrere, unterrichtung: und(mehrere === null ? null : !mehrere, oder(gross, gef)) };
  }

  // ---------- Daten ----------
  const ketten = {};
  function aendern(store, id, fn) {
    const lauf = (ketten[store] || Promise.resolve()).then(async () => {
      const x = await DB.get(store, id);
      if (!x) throw new Error('Vorgang nicht gefunden.');
      fn(x); x.geaendert = jetzt();
      await DB.put(store, x);
      return x;
    });
    ketten[store] = lauf.catch(() => {});
    return lauf;
  }
  const baustelle = (id, fn) => aendern('baustellen', id, x => { fn(x); x.offen = true; });
  const begehung = (id, fn) => aendern('baubegehungen', id, fn);
  // Neuer Individual-Kunde nur mit Firmennamen. Gibt es den Namen schon, wird der vorhandene Datensatz angeboten: gleicher Name hieße gleicher Ordner in Drive.
  let neuName = '', neuFuer = 'svg', neuKunde = '';
  // Neue Aufträge laufen für die SVG, auch bei Individual-Kunden; „privat“ nur nach Auswahl und nie bei ASD- oder SVG-Kunden (Marco 30.12.2026).
  // Vorhandene Baustellen bleiben unverändert.
  const FUER = [['svg', 'SVG'], ['privat', 'privat']], fuerNeu = (k, art) => k.typ === 'ind' && !k.svg && art === 'privat' ? 'privat' : 'svg', fuer = b => b.stamm.fuer || (b.kunde.typ === 'ind' ? 'privat' : ''), istSvg = b => b.stamm.fuer === 'svg';
  // Dokumentenkopf ist auch bei privaten Aufträgen SVG, bis der MG-Kopf ausgewählt wird (Marco 30.12.2026)
  const kopfOpt = b => fuer(b) === 'privat' ? { hinweis: 'Dieser Auftrag ist als privat geführt. Für deinen eigenen Kopf hier „MG Marco Guddack“ wählen.' } : {};
  const fuerBadge = b => fuer(b) ? `<span class="badge ${fuer(b) === 'svg' ? 'ok' : 'ind'}">${fuer(b) === 'svg' ? 'SVG' : 'privat'}</span>` : '';
  // Kacheln „Baustellen für die SVG“, „Private Baustellen“, „Ohne Zuordnung“, in allen SiGeKo-Seiten gleich. html(Baustellen) liefert die Liste, zahl(Baustellen) die Anzahl.
  const nachAuftrag = (l, html, zahl = x => x.length, klein = 'öffnen') => [['svg', 'firma', 'Baustellen für die SVG', klein], ['privat', 'person', 'Private Baustellen', klein], ['ohne', 'frage', 'Ohne Zuordnung', 'SVG oder privat fehlt']].map(([id, symbol, titel, k]) => {
    const t = l.filter(b => (['svg', 'privat'].includes(fuer(b)) ? fuer(b) : 'ohne') === id);
    return { id, symbol, titel, klein: k, marke: zahl(t), wenn: id !== 'ohne' || t.length > 0, html: () => `<div class="list card">${html(t) || '<span class="mut">keine</span>'}</div>` };
  });
  const REGEL = (k, b) => istSvg(b) ? `SiGeKo-Auftrag der SVG: keine Übertragung nach myASI, Ablage nur unter myASI/${k.typ === 'ind' && !k.svg ? CONFIG.indFolder : `${CONFIG.svgFolder}, nicht unter ASD_Kunden`}.` : k.typ === 'ind' ? 'Privater SiGeKo-Auftrag: keine Übertragung nach myASI, Ablage nur unter myASI/Individual_Kunden.' : 'ASD-Kunde: nach myASI nur nach ausdrücklichem Ja im Chat, je Vorgang.';
  async function neuerKunde(name, svg) {
    const ans = ((await DB.setting('ansicht')) || {}).ausgeblendet || {}, gleich = x => api.sauber(x.name).replace(/\s+/g, ' ').toLowerCase() === name.toLowerCase();
    const weg = new Set((ans.geloescht || []).map(x => x.key)), da = (await DB.all('kunden')).filter(k => k.typ === 'ind' && !k.hauptId && gleich(k) && !weg.has(api.kSchl(k))), vor = da.find(k => !!k.svg === svg) || (svg ? da[0] : null);
    if (vor) {
      const aus = (ans.kunden || []).includes(api.kSchl(vor));
      if (!confirm(`Den ${vor.svg ? 'SVG' : 'Individual'}-Kunden „${vor.name}“ gibt es schon${aus ? ', er ist in der App entfernt' : ''}. Vorhandenen Kunden ${aus ? 'wieder anzeigen und ' : ''}verwenden?`)) return null;
      if (aus && !navigator.onLine) { api.toast('Wieder anzeigen gilt für alle Geräte und braucht deshalb Netz.', 5000); return null; }
      if (aus) await Desktop.ausblenden(api.kSchl(vor), false, 'kunden');
      return vor.id;
    }
    if ((ans.geloescht || []).some(x => /^ind/.test(x.key) && gleich(x))) { api.toast('Ein Kunde mit diesem Namen wurde endgültig gelöscht. Bitte einen abweichenden Namen verwenden, z. B. mit Ort.', 7000); return null; }
    const k = api.indNeu(name, svg ? { svg: true } : {}); await DB.put('kunden', k); return k.id;
  }
  // Kunde aus kundeFormular(), ein neuer Kunde wird dabei angelegt. Liefert die ID oder null, der Hinweis steht dann schon da.
  // dazu: weitere Lücken derselben Seite, damit es bei einer Nachfrage bleibt. Ohne Kunde geht es mit einem Platzhalter weiter.
  async function kundeAusFormular(was = 'Neue Baustelle', dazu = []) {
    const name = api.sauber(neuName).replace(/\s+/g, ' '); let k = document.getElementById('bauKunde').value;
    if (k && name) { api.toast('Bitte entweder einen Kunden wählen oder einen neuen Firmennamen eintragen.', 5000); return null; }
    const ohne = !k && !name;
    if ((ohne || dazu.length) && !await Pflicht.fragen(was, [...(ohne ? [{ s: 'P', t: 'Kunde oder Firmenname eines neuen Kunden', z: '#bauKunde' }] : []), ...dazu], { folge: `${ohne ? 'Ohne Kunde bleibt die Baustelle als Entwurf in diesem Gerät, nur die Ablage in Drive wartet. ' : ''}Du kannst sofort weiterarbeiten und alles später ergänzen.` })) return null;
    if (ohne) return (await Pflicht.platzhalter(neuFuer === 'svg' ? { svg: true } : {})).id;
    if (name) k = await neuerKunde(name, neuFuer === 'svg');
    if (k) neuName = neuKunde = '';
    return k;
  }
  async function neueBaustelle(kundeId, art) {   // art: 'privat' nur nach Auswahl
    const k = await DB.get('kunden', kundeId); if (!k) throw new Error('Kunde nicht gefunden.');
    const b = { id: DB.id('bs'), kundeId, kunde: { key: api.kSchl(k), typ: k.typ, ...(k.svg ? { svg: true } : {}), nr: k.nr || null, name: k.name }, status: 'aktiv', stamm: { fuer: fuerNeu(k, art), rolle: ROLLEN[0], bauherr: k.name }, stammG: jetzt(),
      firmen: [], maengel: [], begehungen: [], erstellt: jetzt(), geaendert: jetzt(), offen: true };
    await DB.put('baustellen', b); return b;
  }
  async function neueBegehung(bid) {
    const b = await DB.get('baustellen', bid); if (!b) throw new Error('Baustelle nicht gefunden.');
    const k = await kundeVon(b); if (!k) throw new Error('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.');
    const g = { id: DB.id('bb'), baustelleId: bid, kundeId: k.id, status: 'erfassung', datum: heute(), beginn: jetzt(), ende: null, wetter: '', teilnehmer: '', arbeiten: '', bemerkung: '',
      anwesend: [], punkte: {}, maengel: [], kontrolle: {}, fotoNr: 0, erstellt: jetzt() };
    await DB.put('baubegehungen', g); return g;
  }
  const neuerMangel = (punkt, datum) => ({ id: DB.id('m'), punkt: punkt || '', text: '', ort: '', firmaId: '', stufe: 'mangel', massnahme: '', frist: plusTage(datum, 7) });
  async function fotosVon(id) { return (await DB.byIndex('dateien', 'besuch', id)).filter(d => d.art === 'baufoto').sort((a, b) => a.nr - b.nr); }

  // Zwei Stände derselben Baustelle zusammenführen. a.basis = zuletzt gemeinsamer Stand: Verschiedene Felder werden vereint, bei
  // demselben Feld gilt der neuere Eintrag und die ersetzte Angabe steht im Infocenter (hin). Ohne basis gilt je Eintrag der neuere.
  const LISTEN = ['firmen', 'vorgaenge', 'einrichtungen', 'ueber', 'staende', 'fach', 'fachteile', 'fachstaende', 'unterlagen', 'auswertungen', 'aufwand', 'herkunft', 'angebote', 'fotos'];
  function mischen(a, b, hin = []) {
    const bs = a.basis, eins = (z, x, y, was) => { const r = Schutz.eintrag(z, x, y, false); if (r.konflikte.length) hin.push([was, r]); return r.wert; };
    const liste = (n, was) => { const m = new Map((a[n] || []).map(q => [q.id, q])), z = new Map(((bs && bs[n]) || []).map(q => [q.id, q])); for (const q of b[n] || []) { const v = m.get(q.id); m.set(q.id, v ? eins(z.get(q.id), v, q, was) : q); } return [...m.values()]; };
    const teil = (n, was) => { const h = x => x && { ...n(x) }, r = eins(bs && h(bs), h(a), h(b), was); return r; };
    const plan = teil(x => ({ w: x.plan, g: x.planG }), 'Angaben zum SiGe-Plan'), st = teil(x => ({ stamm: x.stamm, kunde: x.kunde, status: x.status, g: x.stammG }), 'Stammdaten');
    return { ...a, kunde: st.kunde, stamm: st.stamm, status: st.status, stammG: st.g, plan: plan.w, planG: plan.g, ...Object.fromEntries(LISTEN.map(k => [k, liste(k, k === 'firmen' ? 'Firma' : k === 'fotos' ? 'Foto' : 'Eintrag')])), maengel: liste('maengel', 'Mangel'), begehungen: liste('begehungen', 'Begehung') };
  }
  const inhalt = b => ({ format: 'mg-asi-baustelle/1', id: b.id, kunde: b.kunde, status: b.status, stamm: b.stamm, stammG: b.stammG, plan: b.plan, planG: b.planG, ...Object.fromEntries(LISTEN.map(k => [k, b[k] || []])), maengel: b.maengel, begehungen: b.begehungen, erstellt: b.erstellt });
  const abdruck = b => JSON.stringify([b.status, b.kunde, b.stamm, b.plan || null, ...[...LISTEN, 'maengel', 'begehungen'].map(k => [...(b[k] || [])].sort((x, y) => x.id.localeCompare(y.id)))]);

  // ---------- Bausteine der Ansichten ----------
  const kopfZeile = (b, k) => `<p class="mut">${e((k || b.kunde).name)} · ${e(kundeArt(b.kunde))} ${fuerBadge(b)}</p>`;
  const feldHtml = (f, w, attr, dis = '') => `<label class="f"><span>${e(f.t)}</span><input type="${f.datum ? 'date' : f.tel ? 'tel' : 'text'}" ${f.num ? 'inputmode="numeric"' : ''} ${attr} value="${e(w || '')}" ${dis}></label>`;
  const wahlHtml = (opt, w, attr, dis = '', leer = '') => `<select ${attr} ${dis}>${leer === null ? '' : `<option value="">${e(leer)}</option>`}${opt.map(([v, t]) => `<option value="${e(v)}" ${v === w ? 'selected' : ''}>${e(t)}</option>`).join('')}</select>`;
  const kamera = (ref, dis) => dis ? '' : `<label class="btn prcam">Foto<input type="file" accept="image/*" capture="environment" hidden data-baufoto="${e(ref)}" data-kamera="1"></label><label class="btn prcam">Galerie<input type="file" accept="image/*" multiple hidden data-baufoto="${e(ref)}"></label>`;
  const daumen = (fotos, ref, dis) => { const l = fotos.filter(f => f.ref === ref); return l.length ? `<div class="prthumbs">${l.map(f => `<img data-fthumb="${e(f.id)}" data-foto="${e(f.id)}" data-fototitel="Foto ${f.nr}" ${dis ? 'data-fotoweg="0"' : ''} alt="Foto ${f.nr}">`).join('')}</div>` : ''; };
  const fristHtml = m => m.frist ? `<span class="badge ${m.status !== 'erledigt' && m.frist < heute() ? 'warn' : ''}">${m.status !== 'erledigt' && m.frist < heute() ? 'überfällig, ' : ''}Frist ${api.datumDE(m.frist)}</span>` : '';
  const baustelleZeile = (b, mitKunde) => { const n = offeneMaengel(b), ue = n.filter(m => m.frist && m.frist < heute()).length;
    return `<a href="#bau/${e(b.id)}"><span class="grow">${e(b.stamm.name || 'ohne Bezeichnung')}<br><span class="mut">${mitKunde ? fuerBadge(b) + ' ' + e(b.kunde.name) + ' · ' : ''}${e(b.stamm.ort || 'Ort fehlt')} · ${n.length} offene Mängel${ue ? `, ${ue} überfällig` : ''}</span></span>
      <span class="badge ${b.offen ? '' : 'ok'}">${b.status === 'beendet' ? 'beendet' : b.offen ? 'wartet auf Abgleich' : 'aktiv'}</span></a>`; };
  const sortiert = l => l.sort((a, b) => (a.status === 'beendet') - (b.status === 'beendet') || (a.stamm.name || '').localeCompare(b.stamm.name || '', 'de'));
  // Noch nie übertragene Baustellen werden im Gerät gelöscht, alle anderen nur ausgeblendet (geräteübergreifend)
  const wegKnopf = (b, weg) => b.driveId ? Desktop.entfKnopf('baustellen', b.id, weg, `Baustelle ${b.stamm.name || ''}`) : Vorgang.wegKnopf('bauWeg', b.id);

  const views = {
    async bau(arg) {
      if (!arg || arg.startsWith('-')) return liste(arg);
      if (arg.startsWith('neu~')) { const [, kid, art] = arg.split('~'), b = await neueBaustelle(kid, art); location.replace('#bau/' + b.id); return '<p class="mut">Wird angelegt …</p>'; }
      const b = await DB.get('baustellen', arg);
      return b ? baustelleHtml(b) : '<p>Baustelle nicht im Gerät. „Alles abgleichen“ holt sie aus Drive.</p>';
    },
    async baub(arg) {
      if (arg.startsWith('neu~')) { const g = await neueBegehung(arg.slice(4)); location.replace('#baub/' + g.id); return '<p class="mut">Wird angelegt …</p>'; }
      const g = await DB.get('baubegehungen', arg), b = g && await DB.get('baustellen', g.baustelleId);
      return b ? begehungHtml(g, b) : '<p>Begehung nicht gefunden.</p>';
    }
  };

  // Auftrag, Kunde wählen oder neu anlegen: gleicher Formularteil in „Neue Baustelle“ und „Kundendaten einlesen“ (js/unt.js)
  async function kundeFormular(titel = 'Neue Baustelle für Kunde') {
    const ans = await DB.setting('ansicht'), kWeg = new Set([...((ans && ans.ausgeblendet.kunden) || []), ...(((ans && ans.ausgeblendet.geloescht) || []).map(x => x.key))]);
    const alleK = await DB.all('kunden'), kunden = alleK.filter(k => !kWeg.has(api.kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    // Im Workflow steht der Kunde fest. Unter „privat“ sind ASD- und SVG-Kunden weiter nicht wählbar.
    const wk = kunden.find(k => k.id === Wf.fest()), fest = !!wk && (neuFuer === 'svg' || (wk.typ === 'ind' && !wk.svg));
    if (fest) { neuKunde = wk.id; neuName = ''; }
    const opt = f => kunden.filter(f).map(k => `<option value="${e(k.id)}" ${k.id === neuKunde ? 'selected' : ''}>${e(k.name)}</option>`).join('');
    return `<label class="f"><span>Auftrag für</span>${wahlHtml([['svg', 'SVG'], ['privat', 'privat (optional)']], neuFuer, 'id="bauFuer"', '', null)}</label>
        <label class="f"><span>${titel}</span><select id="bauKunde" data-pf="P" ${fest ? 'disabled' : ''}${neuName.trim() ? ' data-pfleer="0"' : ''}><option value="">bitte wählen</option>${neuFuer === 'svg' ? `${Vorgang.kundenGruppe('Individual-Kunden', opt(k => k.typ === 'ind' && !k.svg))}${Vorgang.kundenGruppe('SVG-Kunden ohne ASD', opt(k => k.typ === 'ind' && k.svg))}${Vorgang.kundenGruppe('ASD-Kunden', opt(k => k.typ === 'asd'))}` : opt(k => k.typ === 'ind' && !k.svg)}</select></label>${Vorgang.kundenLeer(kunden, alleK)}
        ${fest ? '' : `<label class="f"><span>oder neuer Kunde: Firmenname</span><input type="text" id="bauKundeNeu" autocomplete="off" value="${e(neuName)}"></label><p class="mut">Der neue Kunde wird als ${neuFuer === 'svg' ? 'SVG-Kunde' : 'Individual-Kunde'} angelegt und steht auch in der Kundenliste. Alle weiteren Angaben können später nachgetragen werden.</p>`}
        <p class="mut">${neuFuer === 'svg' ? `Ablage unter myASI/${CONFIG.svgFolder}, getrennt von den ASD-Unterlagen, bei vorhandenen Individual-Kunden in deren Kundenordner.` : 'Ablage unter myASI/Individual_Kunden. ASD-Kunden sind hier nicht wählbar.'} Nichts geht nach myASI.</p>`;
  }
  async function liste(arg) {
    const aus = await Desktop.entfernt('baustellen'), zeige = await Desktop.zeigeWeg('baustellen'), alle = sortiert(await DB.all('baustellen'));
    const entwuerfe = (await DB.all('baubegehungen')).filter(g => g.status !== 'synchronisiert'), nach = Object.fromEntries(alle.map(b => [b.id, b]));
    const neu = async () => `<div class="card">${await kundeFormular()}
        <p><button type="button" class="btn ye" data-act="bauNeu">Baustelle anlegen</button></p></div>`;
    const offene = () => `<div class="list card">${entwuerfe.map(g => `<div class="lrow"><a href="#baub/${e(g.id)}"><span class="grow">${e(nach[g.baustelleId] ? nach[g.baustelleId].stamm.name : '?')}<br><span class="mut">${api.datumDE(g.datum)}</span></span><span class="badge">${STATUS[g.status]}</span></a>${Vorgang.wegKnopf('bauBegWeg', g.id)}</div>`).join('') || '<span class="mut">keine</span>'}</div>`;
    const fuss = `<p class="mut">Entfernen nimmt die Baustelle nur aus der App, Dateien in Drive bleiben.${Desktop.entferntHtml('baustellen', alle.filter(b => aus.has(b.id)).length, zeige)}</p>`;
    const baustellen = nachAuftrag(alle.filter(b => zeige || !aus.has(b.id)), l => l.map(b => `<div class="lrow ${aus.has(b.id) ? 'ausgebl' : ''}">${baustelleZeile(b, true)}${wegKnopf(b, aus.has(b.id))}</div>`).join(''), l => l.filter(b => !aus.has(b.id)).length, 'öffnen und begehen').map(x => ({ ...x, html: () => x.html() + fuss }));
    return Menue.seite('bau', arg, 'Baustellenbetreuung', [
      { id: 'neu', symbol: 'plus', titel: 'Neue Baustelle', klein: 'Kunde wählen oder anlegen', haupt: 1, html: neu },
      ...baustellen,
      { id: 'begehungen', symbol: 'beg', titel: 'Offene Begehungen', klein: 'in diesem Gerät', marke: entwuerfe.length, html: offene }]);
  }
  async function kundenBlock(k) {
    if (!k) return '';
    const aus = await Desktop.entfernt('baustellen'), l = sortiert((await DB.all('baustellen')).filter(b => (b.kunde.key === api.kSchl(k) || b.kundeId === k.id) && !aus.has(b.id)));
    return `<details class="card" id="kBau"><summary class="btn"><b>Baustellen (${l.length})</b></summary>
      <div class="list card">${l.map(b => `<div class="lrow">${baustelleZeile(b)}</div>`).join('') || '<span class="mut">keine</span>'}</div>
      <p><a class="btn pri" href="#bau/neu~${e(k.id)}">Neue Baustelle (SVG)</a>${fuerNeu(k, 'privat') === 'privat' ? ` <a class="btn" href="#bau/neu~${e(k.id)}~privat">Privater Auftrag</a>` : ''}</p></details>`;
  }

  function pflichtHtml(s) {
    const p = pflichten(s), z = (t, w, gr) => `<tr><td>${t}<br><span class="mut">${gr}</span></td><td><span class="badge ${w === true ? 'warn' : w === false ? 'ok' : ''}">${w === true ? 'erforderlich' : w === false ? 'nicht erforderlich' : 'Angaben fehlen'}</span></td></tr>`;
    return `<table class="kv"><tbody>${z('Vorankündigung an die Behörde, spätestens 2 Wochen vor Einrichtung', p.vorankuendigung, '§ 2 Abs. 2 BaustellV: mehr als 30 Arbeitstage und mehr als 20 gleichzeitig, oder mehr als 500 Personentage')}
      ${z('Koordinator', p.koordinator, '§ 3 Abs. 1 BaustellV: Beschäftigte mehrerer Arbeitgeber')}
      ${z('SiGe-Plan', p.sigeplan, '§ 2 Abs. 3 BaustellV: mehrere Arbeitgeber und Vorankündigung oder besonders gefährliche Arbeiten')}
      ${z('Unterlage für spätere Arbeiten', p.unterlage, '§ 3 Abs. 2 Nr. 3 BaustellV: Beschäftigte mehrerer Arbeitgeber')}
      ${z('Unterrichtung des Arbeitgebers über die Umstände auf dem Gelände, vor Einrichtung', p.unterrichtung, '§ 2 Abs. 4 BaustellV: nur ein Arbeitgeber und Vorankündigung oder besonders gefährliche Arbeiten')}</tbody></table>
      <details id="bauBegriffe"><summary>Begriffe zur Einordnung (RAB 10)</summary><ul>${BEGRIFFE.map(x => `<li>${x}</li>`).join('')}</ul></details>`;
  }
  async function baustelleHtml(b) {
    const s = b.stamm, k = await kundeVon(b), firmen = da(b.firmen), maengel = offeneMaengel(b), erledigt = da(b.maengel).filter(m => m.status === 'erledigt');
    const lokal = (await DB.byIndex('baubegehungen', 'baustelle', b.id)), drive = da(b.begehungen).filter(x => !lokal.some(g => g.id === x.id));
    const beg = [...lokal.map(g => ({ d: g.datum + g.beginn, h: `<div class="lrow"><a href="#baub/${e(g.id)}"><span class="grow">${g.nr ? `Nr. ${g.nr} · ` : ''}${api.datumDE(g.datum)}</span>${Pflicht.badge(g)}<span class="badge ${g.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[g.status]}</span></a>${Vorgang.wegKnopf('bauBegWeg', g.id)}</div>` })),
      ...drive.map(g => ({ d: g.datum, h: `<div class="lrow"><a href="https://drive.google.com/file/d/${e(g.pdfId || g.docxId)}/view" target="_blank" rel="noopener"><span class="grow">Nr. ${g.nr} · ${api.datumDE(g.datum)}<br><span class="mut">Protokoll öffnen ↗</span></span><span class="badge ok">in Drive</span></a></div>` }))].sort((x, y) => y.d.localeCompare(x.d));
    const mangel = m => `<div class="lrow fremd"><span class="grow"><b>${e(m.nr)}</b> ${e(m.text || 'ohne Beschreibung')}<br><span class="mut">${e([m.ort, firmaName(b, m.firmaId) || 'ohne Firma', txtVon(STUFEN, m.stufe)].filter(Boolean).join(' · '))}${m.status === 'erledigt' ? ` · erledigt ${api.datumDE(m.erledigtAm)}${m.erledigtNotiz ? ', ' + e(m.erledigtNotiz) : ''}` : ''}</span><br>${fristHtml(m)}</span>
      <button type="button" class="btn" data-act="bauMangelStatus" data-id="${e(m.id)}">${m.status === 'erledigt' ? 'Wieder offen' : 'Erledigt'}</button></div>`;
    const sf = kk => STAMM.filter(f => kk.includes(f.k)).map(f => `<div class="grow">${feldHtml(f, s[f.k], `data-baus="${f.k}"${Pflicht.attr('P', f.k === 'name')}`)}${Unt.herkunft(b, 's.' + f.k, s[f.k])}</div>`).join('');
    const nz = (key, t) => `<label class="f grow"><span>${t}</span><input type="number" min="0" inputmode="numeric" data-pf="G" data-baus="${key}" value="${e(s[key] ?? '')}">${Unt.herkunft(b, 's.' + key, s[key])}</label>`;
    const ziel = adresse(b), plan = Sige.staende(b)[0], ueber = maengel.filter(m => m.frist && m.frist < heute()).length;
    return `<h2>${e(s.name || 'Neue Baustelle')}</h2>${kopfZeile(b, k)}
      ${k ? '' : '<div class="hint">Der Kunde ist nicht in diesem Gerät. Bitte „Alles abgleichen“.</div>'}
      ${k && k.typ === 'ind' && !(k.anschrift && k.ort) ? `<div class="hint">Beim Kunden fehlt noch die Anschrift. <a href="#ind-bearbeiten/${e(k.id)}">Kundendaten nachtragen</a></div>` : ''}
      <p><span class="badge ${b.offen ? '' : 'ok'}">${b.offen ? 'wartet auf Abgleich' : 'in Drive'}</span> ${b.status === 'beendet' ? '<span class="badge">beendet</span>' : ''}</p>
      ${Menue.klein([Menue.kachel(`href="#baub/neu~${e(b.id)}"`, 'beg', 'Neue Begehung', '', '', 'haupt voll'),
        Menue.kachel(`href="#sige/${e(b.id)}"`, 'blatt', 'SiGe-Plan', plan ? 'Stand ' + plan.nr : 'noch kein Stand'), Menue.kachel(`href="#unt/${e(b.id)}"`, 'brief', 'Unterlagen, Kalkulation', '', Menue.zahl(da(b.unterlagen).length)),
        ziel && Menue.kachel(`href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ziel)}" target="_blank" rel="noopener"`, 'route', 'Navigation', '')])}
      <h3 class="mg">Zu dieser Baustelle</h3>
      ${Menue.klein([Menue.auf('bauOffen', 'warnung', 'Offene Mängel', ueber ? ueber + ' überfällig' : '', Menue.zahl(maengel.length, ueber ? 'fr-d' : '')), Menue.auf('bauFach', 'fach', 'Fach&shy;unterlagen', '', Menue.zahl(Fach.anzahl(b))), Menue.auf('bauBeg', 'beg', 'Begehungen', '', Menue.zahl(beg.length)),
        Menue.auf('bauStamm', 'stift', 'Stamm&shy;daten', Pflicht.fehlt(s.name) ? 'Bezeichnung offen' : ''), Menue.auf('bauPflicht', 'buch', 'Pflichten', luecken(b).some(x => x.s === 'G') ? 'Angaben offen' : 'BaustellV'), Menue.auf('bauFirmen', 'gruppe', 'Firmen', 'und Gewerke', Menue.zahl(firmen.length)),
        erledigt.length && Menue.auf('bauErl', 'haken', 'Erledigte Mängel', '', Menue.zahl(erledigt.length))])}
      <div class="mteile">
      <details class="card" id="bauOffen"><summary><b>Offene Mängel (${maengel.length})</b></summary><div class="list">${maengel.map(mangel).join('') || '<span class="mut">keine</span>'}</div></details>
      ${Fach.block(b)}
      ${erledigt.length ? `<details class="card" id="bauErl"><summary><b>Erledigte Mängel (${erledigt.length})</b></summary><div class="list">${erledigt.map(mangel).join('')}</div></details>` : ''}
      <details class="card" id="bauBeg"><summary><b>Begehungen (${beg.length})</b></summary><div class="list">${beg.map(x => x.h).join('') || '<span class="mut">keine</span>'}</div></details>
      <details class="card" id="bauStamm" ${s.name && s.ort ? '' : 'open'}><summary><b>Stammdaten der Baustelle</b>${Pflicht.sum('P')}</summary>
        ${sf(['name'])}${sf(['art'])}${sf(['strasse'])}<div class="row">${sf(['plz', 'ort'])}</div>${sf(['bauherr'])}${sf(['dritter'])}
        <div class="row">${sf(['bauleitung', 'bauleitungTel'])}</div><div class="row">${sf(['beginn', 'ende'])}</div>
        <label class="f"><span>Meine Rolle</span>${wahlHtml(ROLLEN.map(r => [r, r]), s.rolle, 'data-baus="rolle"', '', null)}</label></details>
      <details class="card" id="bauPflicht"><summary><b>Pflichten nach Baustellenverordnung</b>${Pflicht.sum('G')}</summary>
        <label class="f"><span>Beschäftigte wie vieler Arbeitgeber</span>${wahlHtml([['mehrere', 'mehrerer Arbeitgeber'], ['einer', 'eines Arbeitgebers']], s.arbeitgeber, 'data-baus="arbeitgeber" data-pf="G"', '', 'bitte wählen')}${Unt.herkunft(b, 's.arbeitgeber', s.arbeitgeber)}</label>
        <div class="row">${nz('arbeitstage', 'Arbeitstage')}${nz('gleichzeitig', 'höchstens gleichzeitig Beschäftigte')}${nz('personentage', 'Personentage gesamt')}</div>
        <div class="f" data-pf="G" id="bauAnh"><span class="mut">Besonders gefährliche Arbeiten (Anhang II) oder „keine davon“</span>${ANHANG2.map(([n, t]) => `<label class="chk"><input type="checkbox" data-bauanh="${n}" ${(s.anhang2 || []).includes(n) ? 'checked' : ''}> <span>${n}. ${e(t)}</span></label>${(s.anhang2 || []).includes(n) ? Unt.herkunft(b, 'h.' + n) : ''}`).join('')}
          <label class="chk"><input type="checkbox" data-bauanh="keine" ${s.keinAnhang2 ? 'checked' : ''}> <span>keine davon</span></label></div>
        ${pflichtHtml(s)}<p class="mut">Hilfe zur Einordnung nach den eingetragenen Werten, kein Ersatz für die Prüfung im Einzelfall.</p></details>
      <details class="card" id="bauFirmen"><summary><b>Firmen und Gewerke (${firmen.length})</b></summary>
        ${firmen.map(f => `<div class="ck">${[['name', 'Firma'], ['gewerk', 'Gewerk'], ['ansprech', 'Aufsichtführender / Ansprechpartner'], ['telefon', 'Telefon']].map(([kk, t]) => feldHtml({ t, tel: kk === 'telefon' }, f[kk], `data-baufirma="${e(f.id)}.${kk}"`)).join('')}${Unt.herkunft(b, 'f.' + f.id, f.name)}
          <p><button type="button" class="btn del" data-act="bauFirmaWeg" data-id="${e(f.id)}">Firma entfernen</button></p></div>`).join('')}
        <p><button type="button" class="btn" data-act="bauFirmaNeu">+ Firma</button></p></details></div>
      <div class="card"><p class="row"><button type="button" class="btn ye" data-act="bauSpeichern">Speichern &amp; abgleichen</button>
        <button type="button" class="btn" data-act="bauEnde">${b.status === 'beendet' ? 'Baustelle wieder aktivieren' : 'Baustelle beenden'}</button></p>
        <p class="mut">Eingaben werden sofort im Gerät gespeichert. Der Abgleich überträgt nur diese Baustelle, danach ist sie auf allen Geräten.</p></div>`;
  }

  function mangelHtml(g, b, m, fotos, dis) {
    const ref = 'm.' + m.id, fi = da(b.firmen);
    return `<div class="prbef" id="bm_${e(m.id)}">
      <label class="f"><span>Feststellung</span><textarea rows="2" data-pf="F" data-baum="${e(m.id)}.text" ${dis}>${e(m.text)}</textarea></label>${Dik.knopf(`[data-baum="${m.id}.text"]`, dis)}
      <div class="row"><label class="f grow"><span>Ort (Bauteil, Geschoss, Achse)</span><input type="text" data-baum="${e(m.id)}.ort" value="${e(m.ort)}" ${dis}></label>
        <label class="f grow"><span>Verantwortliche Firma</span>${wahlHtml(fi.map(f => [f.id, f.name || 'Firma ohne Name']), m.firmaId, `data-pf="F" data-baum="${e(m.id)}.firmaId"`, dis, fi.length ? 'bitte wählen' : 'noch keine Firma angelegt')}</label></div>
      <div class="row"><label class="f grow"><span>Einstufung</span>${wahlHtml(STUFEN, m.stufe, `data-baum="${e(m.id)}.stufe"`, dis, null)}</label>
        <label class="f grow"><span>Frist (Vorschlag, änderbar)</span><input type="date" ${m.stufe === 'hinweis' ? '' : 'data-pf="F"'} data-baum="${e(m.id)}.frist" value="${e(m.frist)}" ${dis}></label></div>
      <label class="f"><span>Maßnahme</span><textarea rows="2" data-baum="${e(m.id)}.massnahme" ${dis}>${e(m.massnahme)}</textarea></label>${Dik.knopf(`[data-baum="${m.id}.massnahme"]`, dis)}
      ${dis ? '' : `<div class="row">${kamera(ref, dis)}<button type="button" class="btn del" data-act="bauMangelWeg" data-id="${e(m.id)}">Mangel entfernen</button></div>`}
      ${daumen(fotos, ref, dis)}</div>`;
  }
  const altOffen = (g, b) => g.status === 'erfassung' ? da(b.maengel).filter(m => m.begehungId !== g.id && (m.status !== 'erledigt' || m.erledigtBei === g.id)) : da(b.maengel).filter(m => g.kontrolle[m.id] && m.begehungId !== g.id);

  async function begehungHtml(g, b) {
    const k = await kundeVon(b), fotos = await fotosVon(g.id), zu = g.status !== 'erfassung', dis = zu ? 'disabled' : '', alt = altOffen(g, b), frei = g.maengel.filter(m => !m.punkt);
    const seg = (act, id, werte, w) => `<div class="seg prw" role="group" data-pf="F" data-pfo data-bauseg="${e(id)}">${werte.map(([v, t]) => `<button type="button" data-act="${act}" data-id="${e(id)}" data-v="${v}" aria-pressed="${w === v}" ${dis}>${e(t)}</button>`).join('')}</div>`;
    return `<h2>Baustellenbegehung${g.nr ? ' Nr. ' + g.nr : ''}</h2><p><a href="#bau/${e(b.id)}">${e(b.stamm.name)}</a></p>${kopfZeile(b, k)}
      <div class="card"><span class="badge ${g.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[g.status]}</span>${zu ? Pflicht.kasten(g) : ''}
        <div class="row" style="margin-top:8px"><label class="f grow"><span>Datum</span><input type="date" data-pf="P" data-baug="datum" value="${e(g.datum)}" ${dis}></label>
          <label class="f grow"><span>Beginn</span><input type="time" data-baug="beginn" value="${e(hhmm(g.beginn))}" ${dis}></label><label class="f grow"><span>Ende</span><input type="time" data-baug="ende" value="${e(hhmm(g.ende))}" ${dis}></label></div>
        <label class="f"><span>Wetter</span><input type="text" data-baug="wetter" value="${e(g.wetter)}" ${dis}></label>
        <label class="f"><span>Teilnehmer</span><input type="text" data-baug="teilnehmer" value="${e(g.teilnehmer)}" ${dis}></label>
        <label class="f"><span>Bautenstand und laufende Arbeiten</span><textarea rows="3" data-baug="arbeiten" ${dis}>${e(g.arbeiten)}</textarea></label>${Dik.knopf('[data-baug="arbeiten"]', dis)}
        ${da(b.firmen).length ? `<div class="f"><span class="mut">Angetroffene Firmen</span>${da(b.firmen).map(f => `<label class="chk"><input type="checkbox" data-bauda="${e(f.id)}" ${g.anwesend.includes(f.id) ? 'checked' : ''} ${dis}> <span>${e(f.name || 'Firma ohne Name')}${f.gewerk ? ', ' + e(f.gewerk) : ''}</span></label>`).join('')}</div>` : '<p class="mut">Noch keine Firmen angelegt. Das geht auf der Seite der Baustelle.</p>'}</div>
      ${alt.length ? `<details class="card" id="bauAlt" ${zu ? '' : 'open'}><summary><b>Mängel aus früheren Begehungen (${alt.length})</b>${Pflicht.sum('F')}</summary>${alt.map(m => { const v = g.kontrolle[m.id] || {}, ref = 'k.' + m.id;
        return `<div class="ck"><div class="q"><b>${e(m.nr)}</b> ${e(m.text || 'ohne Beschreibung')}</div><div class="mut">${e([m.ort, firmaName(b, m.firmaId), m.massnahme].filter(Boolean).join(' · '))}</div>${fristHtml({ ...m, status: v.w === 'erledigt' ? 'erledigt' : 'offen' })}
          ${seg('bauKontrolle', m.id, [['erledigt', 'erledigt'], ['offen', 'weiter offen']], v.w)}
          <div class="row prnote"><input type="text" class="grow" placeholder="Bemerkung" data-bauk="${e(m.id)}" value="${e(v.n || '')}" ${dis}>${kamera(ref, dis)}</div>
          ${v.w === 'offen' ? `<label class="f"><span>Neue Frist (leer = bisherige Frist bleibt)</span><input type="date" data-baukf="${e(m.id)}" value="${e(v.frist || '')}" ${dis}></label>` : ''}${daumen(fotos, ref, dis)}</div>`; }).join('')}</details>` : ''}
      <h3>Checkliste</h3>
      ${C.map((gr, i) => { const off = gr.p.filter(p => !(g.punkte[p.id] || {}).w).length, ma = g.maengel.filter(m => gr.p.some(p => p.id === m.punkt)).length;
        return `<details class="card" id="bauG${i}"><summary><b>${e(gr.g)}</b> <span class="mut">${off ? off + ' offen' : 'vollständig'}</span>${ma ? ` <span class="badge warn">${ma} Mängel</span>` : ''}${Pflicht.sum('F')}</summary>
        ${off && !zu ? `<p><button type="button" class="btn" data-act="bauRestNz" data-id="${i}">Offene Punkte auf „nicht zutreffend“ setzen</button></p>` : ''}
        ${gr.p.map(p => { const v = g.punkte[p.id] || {}, ml = g.maengel.filter(m => m.punkt === p.id);
          return `<div class="ck"><div class="q"><b>${p.id}</b> ${e(p.q)}</div><div class="mut prkr">${p.kr ? e(p.kr) + ' ' : ''}<i>(${e(p.gr)})</i></div>${seg('bauWert', p.id, WERTE, v.w)}
            ${ml.map(m => mangelHtml(g, b, m, fotos, dis)).join('')}${ml.length && !zu ? `<p><button type="button" class="btn" data-act="bauMangelNeu" data-id="${p.id}">+ weiterer Mangel zu ${p.id}</button></p>` : ''}
            <div class="prnote"><input type="text" placeholder="Bemerkung" data-baup="${p.id}" value="${e(v.n || '')}" ${dis}></div></div>`; }).join('')}</details>`; }).join('')}
      <h3>Weitere Mängel ohne Prüfpunkt (${frei.length})</h3>
      <div class="card">${frei.map(m => mangelHtml(g, b, m, fotos, dis)).join('') || '<p class="mut">keine</p>'}${zu ? '' : '<p><button type="button" class="btn ye" data-act="bauMangelNeu" data-id="">+ Mangel</button></p>'}</div>
      <div class="card"><h3>Weitere Fotos</h3>${zu ? '' : `<div class="row">${kamera('', dis)}</div>`}${daumen(fotos, '', dis) || '<p class="mut">keine</p>'}</div>
      <div class="card"><h3>Bemerkungen</h3><textarea rows="4" data-baug="bemerkung" ${dis}>${e(g.bemerkung)}</textarea>${Dik.knopf('[data-baug="bemerkung"]', dis)}</div>
      ${await Kb.block('baub', g.id)}
      <div class="card"><h3>Abschluss</h3>${Kopf.wahl(g.kopf, 'data-baug="kopf"', dis, kopfOpt(b))}${k ? await Logo.wahl(k, g.logo, 'data-baug="logo"', dis) : ''}
        ${await Uf.sifaZeile()}${Uf.feldFrei('baubeg', g.id, g.sig, sigAbdruck(g, fotos), g.sigName, 'data-baug="sigName"', { wer: 'Auftraggeber oder Bauleitung', dis: zu })}
        ${zu ? '<p><button type="button" class="btn" data-act="bauOeffnen">Wieder öffnen und bearbeiten</button></p>' : `<p><button type="button" class="btn ye" data-act="bauAbschluss">Speichern &amp; abgleichen</button></p>
          <p class="mut">Hochgeladen wird nur diese Begehung mit ihrer Baustelle: Fotos, Erfassungsdatei und Protokoll (Word, ENTWURF) nach ${ORDNER}.</p>`}
        ${g.ablage ? `<p>Ablage: ${e(g.ablage.pfad)} <a href="https://drive.google.com/drive/folders/${e(g.ablage.ordnerId)}" target="_blank" rel="noopener">öffnen ↗</a></p>
          <p><a class="btn" href="https://drive.google.com/file/d/${e(g.docxId)}/view" target="_blank" rel="noopener">Protokoll (Word)</a> ${Pdf.knopf(g.docxId, g.pdfId)}${g.pdfId ? ` <a class="btn" href="https://drive.google.com/file/d/${e(g.pdfId)}/view" target="_blank" rel="noopener">PDF</a>` : ''}</p>
          ${g.pdfFehler ? `<p><span class="badge warn">PDF nicht erzeugt</span> ${e(g.pdfFehler)}</p>` : ''}` : ''}
        <p><button type="button" class="btn" data-act="bauWord">Protokoll-Vorschau (Word) herunterladen</button> ${Vorgang.wegKnopf('bauBegWeg', g.id, 'Aus der App entfernen')}</p></div>`;
  }

  // Nach einer Eingabe neu zeichnen, ohne den Klick zu verlieren, der das Feld verlassen hat, und ohne den Cursor aus dem nächsten Feld zu nehmen
  let gedrueckt = false;
  for (const [ev, w] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) document.addEventListener(ev, () => { gedrueckt = w; }, true);
  async function ruhigZeichnen() {
    const vor = api.aktuell();
    do { await new Promise(r => setTimeout(r, 60)); } while (gedrueckt);
    if (api.aktuell().name !== vor.name || api.aktuell().arg !== vor.arg) return;
    const a = document.activeElement, attr = a && [...a.attributes].find(x => x.name.startsWith('data-') && x.value), y = window.scrollY;
    await api.render();
    const n = attr && document.querySelector(`[${attr.name}="${CSS.escape(attr.value)}"]`);
    if (n) n.focus({ preventScroll: true });
    window.scrollTo(0, y);
  }

  // ---------- Eingaben ----------
  async function eingabe(el, still) {
    const id = api.aktuell().arg, d = el.dataset, w = el.type === 'checkbox' ? el.checked : el.value;
    if (d.baus !== undefined) { await baustelle(id, b => { b.stamm = { ...b.stamm, [d.baus]: w }; b.stammG = jetzt(); }); if (!still && ['name', 'ort', 'arbeitgeber', 'arbeitstage', 'gleichzeitig', 'personentage'].includes(d.baus)) await ruhigZeichnen(); return; }
    if (d.bauanh !== undefined) {
      await baustelle(id, b => { const s = b.stamm = { ...b.stamm }; if (d.bauanh === 'keine') { s.keinAnhang2 = w; if (w) s.anhang2 = []; } else { s.anhang2 = (s.anhang2 || []).filter(x => x !== d.bauanh).concat(w ? [d.bauanh] : []); if (w) s.keinAnhang2 = false; } b.stammG = jetzt(); });
      return api.render();
    }
    if (d.baufirma !== undefined) { const [fid, f] = d.baufirma.split('.'); return baustelle(id, b => { const x = b.firmen.find(q => q.id === fid); if (x) { x[f] = w; x.g = jetzt(); } }); }
    if (d.bauda !== undefined) return begehung(id, g => { g.anwesend = g.anwesend.filter(x => x !== d.bauda).concat(w ? [d.bauda] : []); });
    if (d.baup !== undefined) return begehung(id, g => { g.punkte[d.baup] = { ...g.punkte[d.baup], n: w }; });
    if (d.bauk !== undefined) return begehung(id, g => { g.kontrolle[d.bauk] = { ...g.kontrolle[d.bauk], n: w }; });
    if (d.baukf !== undefined) return begehung(id, g => { g.kontrolle[d.baukf] = { ...g.kontrolle[d.baukf], frist: w }; });
    if (d.baum !== undefined) {
      const [mid, f] = d.baum.split('.');
      await begehung(id, g => { const m = g.maengel.find(q => q.id === mid); if (!m) return;
        if (f === 'stufe') { const vor = { gefahr: g.datum, mangel: plusTage(g.datum, 7), hinweis: '' }; if (m.frist === vor[m.stufe]) m.frist = vor[w]; }   // Fristvorschlag nur mitziehen, wenn er nicht geändert wurde
        m[f] = w; });
      if (f === 'stufe') api.render();
      return;
    }
    if (d.baug !== undefined) return begehung(id, g => {
      if (d.baug === 'beginn' || d.baug === 'ende') g[d.baug] = zeitAus(g.datum, w);
      else if (d.baug === 'datum') { if (!w) return; const a = hhmm(g.beginn), z = hhmm(g.ende); g.datum = w; g.beginn = zeitAus(w, a); g.ende = zeitAus(w, z); }
      else g[d.baug] = w;
    });
  }
  async function fotoAufnahme(el) {
    const files = [...el.files], ref = el.dataset.baufoto, id = api.aktuell().arg; el.value = '';
    for (const file of files) {
      const zeit = await api.aufnahmezeit(file), blob = await api.verkleinern(file, CONFIG.foto.maxKante, CONFIG.foto.qualitaet), thumb = await api.verkleinern(blob, 320, 0.7);
      const g = await begehung(id, x => { x.fotoNr++; });
      await DB.put('dateien', { id: DB.id('bf'), besuchId: id, art: 'baufoto', nr: g.fotoNr, ref, aufgenommen: zeit, blob, thumb, mime: 'image/jpeg', driveId: null });
      if (el.dataset.kamera && (await DB.setting('fotoKopie')) !== false) {
        const b = await DB.get('baustellen', g.baustelleId);
        api.speichern(file, `MG-ASI_${g.datum}_Baustelle_${san(b.stamm.name).replace(/\s+/g, '_')}_${String(g.fotoNr).padStart(3, '0')}.jpg`);
      }
    }
    api.toast(files.length > 1 ? `${files.length} Fotos gespeichert.` : 'Foto gespeichert.'); api.render();
  }

  // ---------- Knöpfe ----------
  async function aktion(t) {
    const id = api.aktuell().arg, x = t.dataset.id;
    switch (t.dataset.act) {
      case 'bauNeu': { const k = await kundeAusFormular(); if (k) location.hash = `bau/neu~${k}~${neuFuer}`; return true; }
      case 'bauFirmaNeu': await baustelle(id, b => b.firmen.push({ id: DB.id('f'), name: '', gewerk: '', ansprech: '', telefon: '', g: jetzt() })); await api.render(); { const l = document.querySelectorAll('#bauFirmen input'); if (l.length) l[l.length - 4].focus(); } return true;
      case 'bauFirmaWeg':
        if (!confirm('Firma aus der Baustelle entfernen? Bereits erfasste Mängel behalten den Firmennamen.')) return true;
        await baustelle(id, b => { const f = b.firmen.find(q => q.id === x); if (f) { f.weg = true; f.g = jetzt(); } }); await api.render(); return true;
      case 'bauMangelStatus': {
        const b0 = await DB.get('baustellen', id), m0 = b0.maengel.find(q => q.id === x); if (!m0) return true;
        const zu = m0.status !== 'erledigt'; let notiz = '';
        Busy.aus();
        if (zu) { notiz = prompt('Mangel als erledigt eintragen. Wodurch ist die Erledigung belegt? (z. B. Foto der Firma vom …)', ''); if (notiz === null) return true; }
        else if (!confirm('Mangel wieder als offen eintragen?')) return true;
        await baustelle(id, b => { const m = b.maengel.find(q => q.id === x); Object.assign(m, zu ? { status: 'erledigt', erledigtAm: heute(), erledigtNotiz: notiz.trim() } : { status: 'offen', erledigtAm: null, erledigtNotiz: '' }, { g: jetzt() }); });
        await api.render(); return true;
      }
      case 'bauEnde': {
        const b0 = await DB.get('baustellen', id), n = offeneMaengel(b0).length, ende = b0.status !== 'beendet';
        if (!confirm(ende ? `Baustelle beenden?${n ? ` Es sind noch ${n} Mängel offen.` : ''}` : 'Baustelle wieder aktivieren?')) return true;
        await baustelle(id, b => { b.status = ende ? 'beendet' : 'aktiv'; b.stammG = jetzt(); }); await api.render(); return true;
      }
      case 'bauSpeichern': {
        const b = await DB.get('baustellen', id);
        const ok = await Pflicht.fragen('Baustelle', luecken(b), { kunde: await kundeVon(b), folge: 'Fehlende Zahlen stehen als „noch nicht beurteilt“, eine fehlende Bezeichnung ersetzt die App durch „ohne Bezeichnung“ mit Datum. Alles lässt sich später ergänzen.' }); if (!ok) return true;
        await Vorgang.abschliessen({ was: 'Baustelle', okSchonGefragt: ok === 'weiter', setzen: () => nameSetzen(id), sync: () => api.sync({ art: 'baustelle', id }), render: api.render, toast: api.toast, angekommen: async () => !((await DB.get('baustellen', id)) || { offen: 1 }).offen });
        return true;
      }
      case 'bauWeg': {
        const b = await DB.get('baustellen', x), l = await DB.byIndex('baubegehungen', 'baustelle', x);
        if (!Vorgang.entfernenOk({ was: `Baustelle ${b.stamm.name || ''}`, zusatz: l.length ? `Auch ${l.length} Begehung(en) mit Fotos werden aus dem Gerät entfernt.` : '' })) return true;
        for (const g of l) await begehungLoeschen(g.id);
        await Unt.lokalWeg(x); await BFoto.lokalWeg(x); await DB.del('baustellen', x); await api.render(); return true;
      }
      case 'bauWert': {
        const v = t.dataset.v;
        await begehung(id, g => { const p = g.punkte[x] = { ...g.punkte[x] }; p.w = p.w === v ? '' : v;
          if (p.w === 'mangel') { if (!g.maengel.some(m => m.punkt === x)) g.maengel.push(neuerMangel(x, g.datum)); }
          else g.maengel = g.maengel.filter(m => m.punkt !== x || m.text || m.ort || m.massnahme || m.firmaId); });
        await fotosFrei(id);
        if ((await DB.get('baubegehungen', id)).maengel.some(m => m.punkt === x) && v !== 'mangel') api.toast(`Zu ${x} ist noch ein Mangel eingetragen. Bitte entfernen, falls er nicht zutrifft.`, 6000);
        await api.render(); return true;
      }
      case 'bauRestNz': await begehung(id, g => { for (const p of C[+x].p) if (!(g.punkte[p.id] || {}).w) g.punkte[p.id] = { ...g.punkte[p.id], w: 'nz' }; }); await api.render(); return true;
      case 'bauKontrolle': { const v = t.dataset.v; await begehung(id, g => { const p = g.kontrolle[x] = { ...g.kontrolle[x] }; p.w = p.w === v ? '' : v; }); await api.render(); return true; }
      case 'bauMangelNeu': { let mid; await begehung(id, g => { const m = neuerMangel(x, g.datum); mid = m.id; g.maengel.push(m); }); await api.render(); const el = document.querySelector(`#bm_${CSS.escape(mid)} textarea`); if (el) el.focus(); return true; }
      case 'bauMangelWeg':
        if (!confirm('Mangel entfernen? Zugehörige Fotos bleiben unter „Weitere Fotos“.')) return true;
        await begehung(id, g => { const m = g.maengel.find(q => q.id === x); g.maengel = g.maengel.filter(q => q.id !== x); if (m && m.punkt && !g.maengel.some(q => q.punkt === m.punkt) && g.punkte[m.punkt]) g.punkte[m.punkt].w = ''; });
        await fotosFrei(id); await api.render(); return true;
      case 'bauAbschluss': return abschluss(id);
      case 'bauOeffnen': {
        const g = await DB.get('baubegehungen', id);
        if (!confirm((g.ablage ? 'Nach erneutem Abschluss ersetzt der Abgleich die Dateien in Drive. ' : '') + 'Fortfahren?')) return true;
        await begehung(id, q => { q.status = 'erfassung'; }); await api.render(); return true;
      }
      case 'bauWord': { const g = await DB.get('baubegehungen', id), b = await DB.get('baustellen', g.baustelleId); api.speichern(await protokoll(g, b, await kundeVon(b) || b.kunde, await fotosVon(id)), 'VORSCHAU_' + dateiname(g, 'docx')); return true; }
      case 'bauBegWeg': {
        const g = await DB.get('baubegehungen', x); if (!g) { await api.render(); return true; }
        if (!Vorgang.entfernenOk({ was: `Baustellenbegehung vom ${api.datumDE(g.datum)} mit allen Fotos`, imDrive: !!g.ablage, zusatz: g.ablage && g.status !== 'synchronisiert' ? 'Noch nicht übertragene Änderungen gehen verloren.' : '' })) return true;
        // Nie übertragene Begehung: ihre Mängel und Erledigungen gehören nicht in die Baustelle
        if (!g.ablage && g.status === 'abgeschlossen') await baustelle(g.baustelleId, b => { for (const m of b.maengel) { if (m.begehungId === x) { m.weg = true; m.g = jetzt(); } else if (m.erledigtBei === x) Object.assign(m, { status: 'offen', erledigtAm: null, erledigtNotiz: '', erledigtBei: null, g: jetzt() }); } });
        await begehungLoeschen(x); api.toast('Aus der App entfernt.');
        if (id === x) location.hash = 'bau/' + g.baustelleId; else await api.render();
        return true;
      }
    }
    return false;
  }
  async function begehungLoeschen(id) { for (const f of await fotosVon(id)) await DB.del('dateien', f.id); await DB.del('baubegehungen', id); }
  // Fotos entfernter Mängel werden zu „Weitere Fotos“
  async function fotosFrei(id) { const g = await DB.get('baubegehungen', id); for (const f of await fotosVon(id)) if (f.ref.startsWith('m.') && !g.maengel.some(m => 'm.' + m.id === f.ref)) { f.ref = ''; await DB.put('dateien', f); } }

  // Fehlende Angaben der Baustelle. nurName: für Unterlagen, die nur den Ordnernamen brauchen
  function luecken(b, nurName) {
    const s = b.stamm, h = '#bau/' + b.id, g = [['arbeitgeber', 'Zahl der Arbeitgeber'], ['arbeitstage', 'Arbeitstage'], ['gleichzeitig', 'gleichzeitig Beschäftigte'], ['personentage', 'Personentage']].filter(([q]) => Pflicht.fehlt(s[q]));
    return [Pflicht.fehlt(s.name) && { s: 'P', t: 'Bezeichnung der Baustelle', h, z: '[data-baus="name"]' }, ...(nurName ? [] : [g.length && { s: 'G', t: `${g.map(q => q[1]).join(', ')} (davon hängen Vorankündigung, Koordinator und SiGe-Plan ab)`, h, z: `[data-baus="${g[0][0]}"]` },
      !(s.anhang2 || []).length && !s.keinAnhang2 && { s: 'G', t: 'Besonders gefährliche Arbeiten oder „keine davon“', h, z: '#bauAnh' }])].filter(Boolean);
  }
  // Ohne Bezeichnung fehlt der Ordnername: Ersatz mit Datum, bis sie eingetragen ist
  const nameSetzen = async id => { if (!((await DB.get('baustellen', id)).stamm.name || '').trim()) await baustelle(id, b => { b.stamm = { ...b.stamm, name: Pflicht.ohneName() }; b.stammG = jetzt(); }); };
  function pruefen(g, b, fotos) {
    const l = luecken(b, true), hin = [], ma = (f, t, feld) => { const x = g.maengel.filter(f); if (x.length) l.push({ s: 'F', t: `${t}: bei ${x.length === 1 ? 'einem Mangel' : x.length + ' Mängeln'}`, z: `[data-baum="${x[0].id}.${feld}"]` }); };
    const off = PUNKTE.filter(p => !(g.punkte[p.id] || {}).w), alt = altOffen(g, b).filter(m => !(g.kontrolle[m.id] || {}).w), of = g.maengel.filter(m => !fotos.some(f => f.ref === 'm.' + m.id)).length;
    if (!g.datum) l.push({ s: 'P', t: 'Datum der Begehung', z: '[data-baug="datum"]' });
    if (off.length) l.push({ s: 'F', t: off.length === 1 ? '1 Prüfpunkt ohne Eintrag' : `${off.length} Prüfpunkte ohne Eintrag`, z: `[data-bauseg="${off[0].id}"]` });
    if (alt.length) l.push({ s: 'F', t: `${alt.length === 1 ? '1 früherer Mangel' : alt.length + ' frühere Mängel'} nicht kontrolliert`, z: `[data-bauseg="${alt[0].id}"]` });
    ma(m => Pflicht.fehlt(m.text), 'Beschreibung', 'text'); ma(m => !m.firmaId, 'Verantwortliche Firma', 'firmaId'); ma(m => m.stufe !== 'hinweis' && !m.frist, 'Frist', 'frist');
    if (of) hin.push(`${of} ${of === 1 ? 'Mangel' : 'Mängel'} ohne Foto`);
    return { luecken: l, hin };
  }
  const sigAbdruck = (g, fotos) => Uf.abdruck([g.datum, g.wetter, g.teilnehmer, g.anwesend, g.arbeiten, g.punkte, g.maengel, Object.entries(g.kontrolle || {}).filter(([, x]) => Object.keys(x).length), g.bemerkung, fotos.map(f => f.id)]);
  async function abschluss(id) {
    const g = await DB.get('baubegehungen', id), b = await DB.get('baustellen', g.baustelleId), k = await kundeVon(b);
    if (!k) { api.toast('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.', 6000); return true; }
    if (await Logo.fehlt(g.logo, k)) return true;
    const { luecken: fehlt, hin } = pruefen(g, b, await fotosVon(id)); let ende = g.ende;
    if (!ende) { ende = jetzt(); hin.push({ t: `Kein Ende eingetragen, die App setzt ${hhmm(ende)} Uhr`, z: '[data-baug="ende"]' }); }
    if (g.beginn && new Date(ende) <= new Date(g.beginn)) { api.toast('Ende liegt vor dem Beginn. Bitte Zeiten prüfen.', 6000); return true; }
    const ok = await Pflicht.fragen('Baustellenbegehung', fehlt, { hin, kunde: k, folge: 'Im Protokoll steht dann „nicht geprüft“ oder „offen“, nie „i. O.“. Nicht kontrollierte Mängel bleiben offen. Die Begehung ist als unvollständig markiert und lässt sich ergänzen.' }); if (!ok) return true;
    await Vorgang.abschliessen({ was: 'Baustellenbegehung', okSchonGefragt: ok === 'weiter', sync: () => api.sync({ art: 'baubegehung', id }), render: api.render, toast: api.toast,
      angekommen: async () => ((await DB.get('baubegehungen', id)) || {}).status === 'synchronisiert',
      setzen: async () => {
        await nameSetzen(b.id);
        const fertig = await begehung(id, q => { for (const m of altOffen(q, b)) q.kontrolle[m.id] = q.kontrolle[m.id] || {}; q.ende = ende; q.datum = q.datum || heute(); q.nr = q.nr || naechsteNr(b, id); q.pfOffen = Pflicht.vermerk(fehlt); q.status = 'abgeschlossen'; });
        await baustelle(b.id, q => uebernehmen(q, fertig));
      } });
    return true;
  }
  const naechsteNr = (b, id) => 1 + Math.max(0, ...da(b.begehungen).filter(x => x.id !== id).map(x => x.nr), ...da(b.maengel).filter(m => m.begehungId !== id).map(m => parseInt(m.nr, 10) || 0));
  // Frist, die vor dieser Begehung galt
  const fristVor = (m, g) => m.fristBei === g.id ? m.fristVor || '' : m.frist;
  // Mängel und Kontrollergebnisse der Begehung in die Baustelle übernehmen (auch nach erneutem Öffnen)
  function uebernehmen(b, g) {
    const g1 = jetzt();
    g.maengel.forEach((m, i) => {
      const alt = b.maengel.find(q => q.id === m.id), neu = { status: 'offen', ...alt, ...m, begehungId: g.id, datum: g.datum, nr: `${g.nr}.${i + 1}`, weg: false, g: g1 };
      if (alt && alt.fristBei) Object.assign(neu, { frist: alt.frist, fristVor: m.frist });   // bei einer späteren Begehung verlängert
      if (alt) Object.assign(alt, neu); else b.maengel.push(neu);
    });
    for (const m of b.maengel) if (m.begehungId === g.id && !g.maengel.some(q => q.id === m.id)) { m.weg = true; m.g = g1; }
    for (const m of b.maengel) {
      const v = g.kontrolle[m.id]; if (m.begehungId === g.id) continue;
      if (v && v.w === 'offen' && v.frist) Object.assign(m, { fristVor: fristVor(m, g), frist: v.frist, fristBei: g.id, g: g1 });
      else if (m.fristBei === g.id) Object.assign(m, { frist: m.fristVor, fristVor: '', fristBei: null, g: g1 });
      if (v && v.w === 'erledigt') Object.assign(m, { status: 'erledigt', erledigtAm: g.datum, erledigtNotiz: v.n || `kontrolliert bei Begehung Nr. ${g.nr}`, erledigtBei: g.id, g: g1 });
      else if (m.erledigtBei === g.id) Object.assign(m, { status: 'offen', erledigtAm: null, erledigtNotiz: '', erledigtBei: null, g: g1 });
    }
  }

  // ---------- Protokoll (Word) ----------
  async function protokoll(g, b, k, fotos) {
    const DD = Word.dokument();
    const { run, par, txt, titel, tabelle, kv } = Word, { bild, masse, fertig } = DD, CM = 360000, B = [], s = b.stamm, nr = g.nr || naechsteNr(b, g.id);
    const vorb = new Map();
    for (const f of fotos) { const kl = await api.verkleinern(f.blob, 1200, 0.8); vorb.set(f.id, { kl, m: await masse(kl) }); }
    const fotoXml = (f, w, h) => { const v = vorb.get(f.id); return par(bild(v.kl, v.m.w, v.m.h, w * CM, h * CM, `Foto ${f.nr}`), { after: 0, jc: 'center' }) + par(run(`Foto ${f.nr}`, { sz: 14, c: '566A6C' }), { after: 60, jc: 'center' }); };
    const fotoZelle = ref => { const l = fotos.filter(f => f.ref === ref); return l.length ? { xml: l.map(f => fotoXml(f, 3.6, 3.8)).join('') } : ''; };
    if (g.logo && k.id) { const l = await Logo.bild(k); if (l) B.push(par(bild(l.blob, l.w, l.h, 4.5 * CM, 1.6 * CM, 'Kundenlogo'), { after: 40, jc: 'right' })); }
    B.push(par(run(`Baustellenbegehung Nr. ${nr}`, { b: 1, sz: 32 }), { after: 40 }), txt(s.name, { b: 1, sz: 24 }));
    B.push(txt(`ENTWURF, Stand ${new Date().toLocaleString('de-DE')}. Endfassung nach Prüfung durch den Verfasser.`, { c: 'C62F22', sz: 18, after: 160 }));
    const zeilen = [['Baustelle', [s.name, adresse(b)].filter(Boolean).join('\n')], ['Art des Bauvorhabens', s.art], ['Bauherr', s.bauherr], ['Beauftragter Dritter (§ 4 BaustellV)', s.dritter], ['Bauleitung', [s.bauleitung, s.bauleitungTel].filter(Boolean).join(', ')],
      ['Datum, Zeit', `${api.datumDE(g.datum)}, ${hhmm(g.beginn)} bis ${hhmm(g.ende) || 'offen'} Uhr`], ['Wetter', g.wetter], ['Begehung durch', `${PERSON}, ${s.rolle}`], ['Teilnehmer', g.teilnehmer],
      ['Angetroffene Firmen', da(b.firmen).filter(f => g.anwesend.includes(f.id)).map(f => [f.name, f.gewerk].filter(Boolean).join(', ')).join('\n')], ['Bautenstand, laufende Arbeiten', g.arbeiten]];
    B.push(kv(zeilen.filter(z => z[1])));
    const alt = altOffen(g, b), n = st => g.maengel.filter(m => m.stufe === st).length, erl = alt.filter(m => (g.kontrolle[m.id] || {}).w === 'erledigt').length;
    B.push(titel('Ergebnis'));
    B.push(txt(g.maengel.length ? `Neue Feststellungen: ${g.maengel.length}, davon ${n('gefahr')} mit sofortigem Handlungsbedarf, ${n('mangel') === 1 ? '1 Mangel' : `${n('mangel')} Mängel`} mit Frist, ${n('hinweis') === 1 ? '1 Hinweis' : `${n('hinweis')} Hinweise`}.` : 'Bei der Begehung wurden in den geprüften Punkten keine Mängel eingetragen.'));
    if (alt.length) B.push(txt(`Frühere Mängel: ${erl} erledigt, ${alt.length - erl} weiter offen.`));
    if (n('gefahr')) B.push(txt('Bei Feststellungen mit der Einstufung „Gefahr, sofort“ sind die betroffenen Arbeiten bis zur Beseitigung einzustellen.', { b: 1 }));
    if (g.maengel.length) {
      B.push(titel('Neue Feststellungen'));
      B.push(tabelle([650, 1750, 2750, 2288, 2200], ['Nr.', 'Ort, Firma', 'Feststellung', 'Maßnahme, Frist', 'Foto'], g.maengel.map((m, i) => { const p = PUNKTE.find(q => q.id === m.punkt);
        return [{ t: `${nr}.${i + 1}`, b: 1, fill: FARBE[m.stufe] }, [m.ort, firmaName(b, m.firmaId) || 'Firma offen'].filter(Boolean).join('\n'), `${m.text || 'Beschreibung offen'}${p ? `\n(Prüfpunkt ${p.id}: ${p.gr})` : ''}`, [txtVon(STUFEN, m.stufe), m.massnahme, m.frist ? 'Frist: ' + api.datumDE(m.frist) : m.stufe === 'hinweis' ? '' : 'Frist: offen'].filter(Boolean).join('\n'), fotoZelle('m.' + m.id)]; })));
    }
    if (alt.length) {
      B.push(titel('Kontrolle früherer Mängel'));
      B.push(tabelle([650, 1750, 2750, 2288, 2200], ['Nr.', 'Ort, Firma', 'Feststellung', 'Stand', 'Foto'], alt.map(m => { const v = g.kontrolle[m.id] || {}, ok = v.w === 'erledigt';
        return [m.nr, [m.ort, firmaName(b, m.firmaId)].filter(Boolean).join('\n'), `${m.text}\n(vom ${api.datumDE(m.datum)})`, { t: [ok ? 'erledigt' : v.w ? 'weiter offen' : 'nicht kontrolliert, weiter offen', !ok && fristVor(m, g) ? `Frist: ${api.datumDE(fristVor(m, g))}${fristVor(m, g) < g.datum ? ', überschritten' : ''}` : '', v.w === 'offen' && v.frist ? `Neue Frist: ${api.datumDE(v.frist)}` : '', v.n].filter(Boolean).join('\n'), fill: ok ? FARBE.erledigt : FARBE.offen }, fotoZelle('k.' + m.id)]; })));
    }
    B.push(titel('Prüfpunkte'));
    B.push(tabelle([650, 4700, 1100, 3188], ['Nr.', 'Prüfpunkt', 'Ergebnis', 'Bemerkung'], C.flatMap(gr => [[{ t: gr.g, b: 1, fill: 'EEF3F3', span: 4, keep: 1 }], ...gr.p.map(p => { const v = g.punkte[p.id] || {}, l = g.maengel.map((m, i) => m.punkt === p.id ? `${nr}.${i + 1}` : '').filter(Boolean);
      return [p.id, `${p.q}\n(${p.gr})`, { t: txtVon(WERTE, v.w) || 'nicht geprüft', fill: v.w === 'mangel' ? FARBE.offen : '' }, [l.length ? 'siehe ' + l.join(', ') : '', v.n].filter(Boolean).join('\n')]; })])));
    B.push(txt('i. O. = zum Zeitpunkt der Begehung kein Mangel festgestellt; n. z. = nicht zutreffend. Die Begehung ist eine Stichprobe.', { sz: 18, before: 60 }));
    if (g.bemerkung.trim()) { B.push(titel('Bemerkungen')); g.bemerkung.split('\n').forEach(l => B.push(txt(l))); }
    const rest = fotos.filter(f => !f.ref || (f.ref.startsWith('k.') && !alt.some(m => 'k.' + m.id === f.ref)));
    if (rest.length) { B.push(titel('Weitere Fotos')); const r = []; for (let i = 0; i < rest.length; i += 2) r.push([{ xml: fotoXml(rest[i], 7, 5.2) }, rest[i + 1] ? { xml: fotoXml(rest[i + 1], 7, 5.2) } : '']); B.push(tabelle([4819, 4819], null, r)); }
    B.push(titel('Hinweise'));
    B.push(txt('Die verantwortlichen Firmen beseitigen die Mängel innerhalb der Frist und melden die Erledigung. Die Verantwortung der Arbeitgeber für ihre Arbeitsschutzpflichten bleibt durch die Koordination unberührt (§ 5 Abs. 3 BaustellV).'));
    B.push(txt('Grundlagen: ' + GRUNDLAGEN.join('; ') + '.', { sz: 18 }));
    const v = await DB.setting('bnVorlage'), sig = v && v.sifa ? await masse(v.sifa) : null;
    const sigK = Uf.gilt(g.sig, sigAbdruck(g, fotos));
    if (sigK) B.push(titel('Unterschriften'), await Uf.block(DD, [{ titel: 'Protokoll erstellt', sig: v.sifa, unter: `${api.datumDE(g.datum)}, ${PERSON}${s.rolle ? ', ' + s.rolle : ''}` }, { titel: 'Auftraggeber oder Bauleitung (Protokoll erhalten)', sig: sigK, unter: Uf.unter(sigK, g.sigName, api.datumDE) }]));
    else B.push(titel('Unterschrift'), par(sig ? bild(v.sifa, sig.w, sig.h, 5 * CM, 1.3 * CM, 'Unterschrift') : run(' '), { after: 0, keep: 1 }), txt(`${api.datumDE(g.datum)}, ${PERSON}${s.rolle ? ', ' + s.rolle : ''}`));
    return fertig(B, `Baustellenbegehung Nr. ${nr}, ${s.name}, ${api.datumDE(g.datum)}`, { kopf: [Kopf.art(g.kopf), 'Baustellenkoordination (SiGeKo) | Begehungsprotokoll'] });
  }
  const dateiname = (g, ext) => `Baustellenbegehung_${g.datum}${g.nr ? '_Nr' + g.nr : ''}${ext === 'json' ? '' : '_ENTWURF'}.${ext}`;

  // ---------- Abgleich ----------
  const ablageOrdner = async appDir => Drive.ensureFolder('baustellen', appDir);
  // Stand aus Drive holen und mit dem Gerät zusammenführen
  async function laden(appDir) {
    const dir = await ablageOrdner(appDir), dateien = await Drive.list(`'${dir}' in parents and trashed=false`, 'files(id,name,modifiedTime)');
    const kunden = await DB.all('kunden');
    for (const f of dateien) {
      if (!/^Baustelle_.*\.json$/.test(f.name)) continue;
      const id = f.name.slice(10, -5), vor = await DB.get('baustellen', id);
      if (vor && vor.driveMod === f.modifiedTime) continue;
      const j = await Drive.readJson(f.id);
      if (j.format !== 'mg-asi-baustelle/1' || j.id !== id) throw new Error(`${f.name}: unbekanntes Format.`);
      const k = kunden.find(q => api.kSchl(q) === j.kunde.key);
      if (!vor) { await DB.put('baustellen', { ...j, kundeId: k ? k.id : null, driveId: f.id, driveMod: f.modifiedTime, basis: Schutz.kopie(inhalt(j)), offen: false, geaendert: jetzt() }); continue; }
      let hin = [];
      const b2 = await aendern('baustellen', id, b => { hin = []; const m = mischen(b, j, hin); Object.assign(b, m, { kundeId: k ? k.id : b.kundeId, driveId: f.id, driveMod: f.modifiedTime, basis: Schutz.kopie(inhalt(j)), offen: abdruck(m) !== abdruck(j) }); });
      for (const [was, r] of hin) await Schutz.ersetzt(`Baustelle ${b2.stamm.name || ''}: ${was}`, r, p => (STAMM.find(s => s.k === p[p.length - 1]) || {}).t, '#bau/' + id);
    }
  }
  // Zwischen Laden und Hochladen liegen Fotos und Dokumente. Hat ein anderes Gerät in dieser Zeit geschrieben: neu laden, zusammenführen
  const baustelleHochladen = (id, dir, appDir) => Drive.wiederholen(async () => {
    try { return await baustelleEinmal(id, dir); } catch (err) { if (err.konflikt) await laden(appDir); throw err; }
  });
  async function baustelleEinmal(id, dir) {
    const b = await DB.get('baustellen', id), stand = b.geaendert, daten = inhalt(b);
    const fid = await Drive.upload(`Baustelle_${id}.json`, 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, b.driveId || undefined, b.driveId ? b.driveMod : null);
    const mod = Drive.standNach(fid);
    // Während des Hochladens geändert: bleibt offen
    await aendern('baustellen', id, x => { x.driveId = fid; x.driveMod = mod; x.basis = Schutz.kopie(daten); if (x.geaendert === stand) x.offen = false; });
  }
  async function abgleich(kundenOrdner, appDir, nur) {
    await laden(appDir); await Unt.kalkAbgleich(appDir);
    const dir = await ablageOrdner(appDir), fehler = []; let n = 0;
    const beg = (await DB.all('baubegehungen')).filter(g => g.status === 'abgeschlossen' && (!nur || (nur.art === 'baubegehung' && g.id === nur.id)));
    for (const g of beg) { try { n += await begehungHochladen(g, kundenOrdner, appDir); } catch (err) { console.error('Baustellenbegehung', err); fehler.push(`Begehung ${g.datum}: ${err.message || err}`); } }
    const ziel = nur && (nur.art === 'baustelle' ? nur.id : ((await DB.get('baubegehungen', nur.id)) || {}).baustelleId);
    for (const b of await DB.all('baustellen')) {
      if (!b.offen || !(b.stamm.name || '').trim() || (nur && b.id !== ziel)) continue;
      if (!nur && ((await kundeVon(b)) || {}).offen) continue;   // Kunde steht noch nicht fest: bleibt Entwurf im Gerät
      try {
        // Kunde erst nach der Baustelle angelegt: Ordner anlegen und Schlüssel nachziehen, sonst findet ihn kein anderes Gerät
        const k = await kundeVon(b); if (k && k.typ === 'ind' && !k.driveFolderId) await kundenOrdner(k);
        const key = k && api.kSchl(await DB.get('kunden', k.id)); if (key && key !== b.kunde.key) await baustelle(b.id, x => { x.kunde = { ...x.kunde, key }; x.stammG = jetzt(); });
        n += await BFoto.hochladen(await DB.get('baustellen', b.id), kundenOrdner); n += await Sige.hochladen(await DB.get('baustellen', b.id), kundenOrdner, appDir); n += await Fach.hochladen(await DB.get('baustellen', b.id), kundenOrdner, appDir); n += await Unt.hochladen(await DB.get('baustellen', b.id), kundenOrdner, appDir); n += await Ang.hochladen(await DB.get('baustellen', b.id), kundenOrdner, appDir); await baustelleHochladen(b.id, dir, appDir); n++;
      } catch (err) { console.error('Baustelle', err); fehler.push(`${b.stamm.name}: ${err.message || err}`); }
    }
    if (!nur && (await DB.all('baustellen')).length) try { await Mpl.laden(); } catch (err) { console.error('Mutterplan', err); fehler.push(err.message || String(err)); }
    if (fehler.length) throw new Error('Baustellen: ' + fehler.join('; '));
    return n;
  }
  async function begehungHochladen(g, kundenOrdner, appDir) {
    let b = await DB.get('baustellen', g.baustelleId), n = 0;
    const k = await kundeVon(b); if (!k) throw new Error('Kunde nicht im Gerät');
    const kid = await kundenOrdner(k, istSvg(b)), k2 = await DB.get('kunden', k.id), key = api.kSchl(k2);
    if (key !== b.kunde.key) b = await baustelle(b.id, x => { x.kunde = { ...x.kunde, key }; x.stammG = jetzt(); });   // Ordner gerade erst angelegt
    // Nummer inzwischen auf einem anderen Gerät vergeben: neu vergeben
    if (!g.docxId && da(b.begehungen).some(x => x.id !== g.id && x.nr === g.nr)) { g = await begehung(g.id, x => { x.nr = naechsteNr(b, x.id); }); b = await baustelle(b.id, x => uebernehmen(x, g)); }
    const bsOrdner = san(`Baustelle_${b.stamm.name}`), dir = g.ablage ? g.ablage.ordnerId : await Drive.ensureFolder(`${g.datum}_Nr${g.nr}`, await Drive.ensureFolder(bsOrdner, await Drive.ensureFolder(ORDNER, kid)));
    const fotos = await fotosVon(g.id); let fDir = null;
    const refTxt = f => { const m = g.maengel.findIndex(q => 'm.' + q.id === f.ref), a = b.maengel.find(q => 'k.' + q.id === f.ref); return m >= 0 ? `Mangel_${g.nr}.${m + 1}` : a ? `Kontrolle_${a.nr}` : 'allgemein'; };
    for (const f of fotos) {
      const name = `Foto_${String(f.nr).padStart(3, '0')}_${refTxt(f)}.jpg`; if (f.driveId && f.dateiname === name) continue;
      Busy.text(`Abgleich: Baustellenbegehung, Foto ${f.nr} von ${fotos.length} …`);
      fDir = fDir || await Drive.ensureFolder('Fotos', dir);
      f.driveId = await Drive.upload(name, 'image/jpeg', f.blob, fDir, f.driveId || undefined); f.dateiname = name; await DB.put('dateien', f); n++;
    }
    Busy.text('Abgleich: Baustellenbegehung, Protokoll erzeugen …');
    g.docxId = await Drive.upload(dateiname(g, 'docx'), DOCX, await protokoll(g, b, k2, fotos), dir, g.docxId || undefined);
    if (g.pdfId) try { g.pdfId = await Drive.upload(dateiname(g, 'pdf'), 'application/pdf', await Drive.pdfAusWord(g.docxId, appDir), dir, g.pdfId || undefined); g.pdfFehler = null; }
    catch (err) { console.warn('PDF', err); g.pdfFehler = err.message || String(err); }
    g.ablage = g.ablage || { pfad: `${await Dateien.kundenPfad(k2, istSvg(b))}/${ORDNER}/${bsOrdner}/${g.datum}_Nr${g.nr}`, ordnerId: dir };
    const kunde = { typ: k2.typ, ...(istSvg(b) ? { sigekoFuer: 'svg' } : { myasiId: k2.myasiId || null }), nr: k2.nr || null, name: k2.name };
    const daten = { format: 'mg-asi-baustellenbegehung/1', app: CONFIG.appVersion, kunde, baustelle: { id: b.id, ...Object.fromEntries(Object.entries(b.stamm).filter(([k]) => !/^(kalk|ang_)/.test(k))), pflichten: pflichten(b.stamm) }, firmen: da(b.firmen), nr: g.nr, datum: g.datum, beginn: g.beginn, ende: g.ende, wetter: g.wetter, teilnehmer: g.teilnehmer, arbeiten: g.arbeiten,
      angetroffen: g.anwesend, bemerkung: g.bemerkung, kundenlogo: !!g.logo, kopf: Kopf.art(g.kopf), punkte: PUNKTE.map(p => ({ id: p.id, frage: p.q, grundlage: p.gr, ...(g.punkte[p.id] || {}) })), maengel: g.maengel.map((m, i) => ({ ...m, nr: `${g.nr}.${i + 1}`, firma: firmaName(b, m.firmaId) })),
      kontrolle: altOffen(g, b).map(m => ({ nr: m.nr, text: m.text, ort: m.ort, firma: firmaName(b, m.firmaId), massnahme: m.massnahme, stufe: m.stufe, fristBisher: fristVor(m, g), ...(g.kontrolle[m.id] || {}) })), fotos: fotos.map(f => ({ nr: f.nr, datei: f.dateiname, driveId: f.driveId, zuordnung: refTxt(f), aufgenommen: f.aufgenommen })), protokoll: { docxId: g.docxId, pdfId: g.pdfId || null }, ablage: g.ablage, uebertragen: jetzt() };
    g.jsonId = await Drive.upload(dateiname(g, 'json'), 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, g.jsonId || undefined);
    if (!g.auftragAngelegt) {
      const am = jetzt(), auftrag = { format: 'mg-asi-auftrag/1', id: DB.id('a'), typ: 'baustellenprotokoll', erstellt: am, status: 'offen', kunde, baubegehung: { fileId: g.jsonId, baustelle: b.stamm.name, nr: g.nr, datum: g.datum, ordnerId: dir, protokollDocx: g.docxId },
        hinweis: 'Protokoll-Entwurf liegt vor. Vorgehen nach ANWEISUNG_baustellenbericht.md (_Module/09_SiGeKo): Fotos auswerten, Feststellungen und Maßnahmen ausformulieren, weitere auf den Fotos erkennbare Mängel nur als Vorschlag kennzeichnen. Bericht mit der Berichtsvorlage Baustelle zuerst als Entwurf ohne Unterschrift, Endfassung als Word (PDF nur auf Marcos Wunsch) erst nach Freigabe neben den Protokoll-Entwurf.', kopf: Kopf.art(g.kopf),
        regeln: REGEL(k2, b), ergebnis: null };
      await Drive.upload(`Auftrag_${am.slice(0, 10)}_baustellenprotokoll_${san(k2.nr || k2.name)}_${auftrag.id}.json`, 'application/json', new Blob([JSON.stringify(auftrag, null, 2)], { type: 'application/json' }), await Drive.ensureFolder('auftraege', appDir));
      g.auftragAngelegt = am;
    }
    await begehung(g.id, x => Object.assign(x, { docxId: g.docxId, pdfId: g.pdfId, pdfFehler: g.pdfFehler, jsonId: g.jsonId, ablage: g.ablage, auftragAngelegt: g.auftragAngelegt, status: 'synchronisiert', syncAm: jetzt() }));
    await baustelle(b.id, x => { x.begehungen = x.begehungen.filter(q => q.id !== g.id).concat({ id: g.id, nr: g.nr, datum: g.datum, docxId: g.docxId, pdfId: g.pdfId || null, ordnerId: dir, g: jetzt() }); });
    return n + 1;
  }

  // Offene Vorgänge fürs Infocenter: [stand, art, kundeId, datum, href, kundenname]
  async function lokal() {
    const out = [], alle = await DB.all('baustellen'), nach = Object.fromEntries(alle.map(b => [b.id, b]));
    for (const g of await DB.all('baubegehungen')) if (g.status !== 'synchronisiert') out.push([g.status === 'erfassung' ? 'entwurf' : 'wartet', `Baustellenbegehung ${nach[g.baustelleId] ? nach[g.baustelleId].stamm.name : ''}`.trim(), g.kundeId, g.datum, '#baub/' + g.id]);
    for (const b of alle) if (b.offen) { const name = (b.stamm.name || '').trim(); out.push([name ? 'wartet' : 'entwurf', `Baustelle ${name || 'ohne Bezeichnung'}`, b.kundeId, '', '#bau/' + b.id, b.kunde.name]); }
    return out;
  }

  function init(a) {
    api = a;
    Uf.quelle('baubeg', {
      async kopf(id) { const g = await DB.get('baubegehungen', id), b = await DB.get('baustellen', g.baustelleId); return [`<b>Baustellenbegehung</b> · ${e(b.stamm.name || '')} · ${api.datumDE(g.datum)}<br><span>Bestätigung: Protokoll erhalten. ${g.maengel.length} neue Feststellungen.</span>`, `Unterschrift${g.sigName ? ': ' + e(g.sigName) : ''}`]; },
      async setzen(id, sig) { const fotos = await fotosVon(id); await begehung(id, g => { g.sig = sig && { ...sig, ab: sigAbdruck(g, fotos) }; }); }
    });
    const FELDER = ['baus', 'bauanh', 'baufirma', 'bauda', 'baup', 'bauk', 'baukf', 'baum', 'baug'].map(x => `[data-${x}]`).join(',');
    const fehler = err => api.toast(err.message || String(err), 6000), warte = new WeakMap();
    document.addEventListener('change', ev => {
      const el = ev.target; if (!el.matches) return;
      if (el.matches('input[data-baufoto]') && el.files.length) { Busy.lauf('Foto wird gespeichert …', fotoAufnahme(el)).catch(fehler); return; }
      if (el.matches(FELDER)) { clearTimeout(warte.get(el)); eingabe(el).catch(fehler); }
    });
    // Texte schon während der Eingabe sichern, damit nichts verloren geht
    document.addEventListener('change', ev => { if (ev.target.id === 'bauFuer') { neuFuer = ev.target.value; neuKunde = ''; } else if (ev.target.id === 'bauKunde') neuKunde = ev.target.value; else return; api.render(); });
    document.addEventListener('input', ev => { if (ev.target.id !== 'bauKundeNeu') return; neuName = ev.target.value; const s = document.getElementById('bauKunde'); if (s) { if (neuName.trim()) s.dataset.pfleer = '0'; else delete s.dataset.pfleer; } });
    document.addEventListener('input', ev => {
      const el = ev.target; if (!el.matches || !el.matches(FELDER) || !el.matches('input:not([type=checkbox]):not([type=date]):not([type=time]),textarea')) return;
      clearTimeout(warte.get(el)); warte.set(el, setTimeout(() => { if (el.isConnected) eingabe(el, true).catch(() => {}); }, 600));
    });
  }
  return { views, init, aktion, kundenBlock, abgleich, laden, lokal, protokoll, teile: { kopfOpt, fotosVon, altOffen, hhmm, naechsteNr, kundeFormular, kundeAusFormular, luecken, nameSetzen, kundeGewaehlt: () => Wf.fest() || neuKunde, auftragFuer: () => neuFuer, neueBaustelle, nachAuftrag, fuerBadge, fuer, istSvg, REGEL, ruhigZeichnen, offeneMaengel, baustelle, kundeVon, pflichten, pflichtHtml, wahlHtml, firmaName, adresse, san, ANHANG2, ORDNER, PERSON }, _test: { pflichten, mischen, C } };
})();
