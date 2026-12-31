// Modul Brandschutz (Marco 30.12.2026). Für ASD- und Individual-Kunden.
// Brandschutzbegehung: Prüfpunkte mit Fundstelle, Mängel mit Fotos, Löscherbedarf nach ASR A2.2, Brandschutzhelfer, Fristen.
// Eigenständig: Prüfliste (Word) und Auftrag „brandschutzbericht“, Claude erstellt daraus den Bericht im Layout V5.
// Als Zusatz zur normalen Begehung: Die Mängel werden vor Ort erfasste Feststellungen des Besuchs (js/vof.js) und stehen dann im normalen Bericht.
// Brandschutzordnung Teil A, B, C: Vorlagen in js/kd.js (Gruppe Brandschutz), hier nur verlinkt.
// Ablage: 080_Brandschutz/<Datum>_Brandschutzbegehung (Word, JSON mg-asi-brandschutzbegehung/1, Fotos). Nichts geht nach myASI.
// Vorgänge im Gerät: Speicher „brand“ (status entwurf | bereit | synchronisiert), Fotos in „dateien“ (art brfoto).
// Gemeinsamer Stand myASI/_app/brandschutz.json (mg-asi-brandschutz/1), eintraege { <id>: Begehung }, je Eintrag gilt der neueste Zeitstempel g.
const Bra = (() => {
  let api;
  const LISTE = 'brandschutz.json', FORMAT = 'mg-asi-brandschutz/1', ORDNER = '080_Brandschutz', WAS = 'Brandschutzbegehung';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const ROLLE = 'SiFa, Brandschutzbeauftragter';
  const e = s => api.e(s), jetzt = () => new Date().toISOString(), heute = () => new Date().toLocaleDateString('sv-SE'), str = s => String(s ?? '').trim();
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();

  // ---------- Prüfpunkte (Entwurf von Marco am 30.12.2026 freigegeben, danach mit ASR A2.3, DGUV Information 205-001 und 205-003 im Original abgeglichen) ----------
  // [Nr., Prüfpunkt, Grundlage, Titel des Mangels, mögliche Folge, dauerhafte Maßnahme, STOP]. Titel, Folge und Maßnahme sind Vorschläge.
  const A2 = 'ASR A2.2', A3 = 'ASR A2.3', AV = 'ArbStättV';
  const LISTE_P = [
    ['Organisation', [
      ['1.1', 'Brandgefährdung je Bereich beurteilt und als normal oder erhöht eingestuft', `${A2} 5.2 (1), 6.1`, 'Brandgefährdung nicht beurteilt', 'Ausstattung und Maßnahmen lassen sich nicht begründet festlegen.', 'Brandgefährdung je Bereich in der Gefährdungsbeurteilung beurteilen und einstufen.', 'O'],
      ['1.2', 'Auflagen aus Baugenehmigung, Brandschutzkonzept und Versicherung bekannt, Nutzung passt dazu', 'Landesbaurecht, Vertrag, im Einzelfall', 'Auflagen zum Brandschutz nicht bekannt oder nicht eingehalten', 'Vorgeschriebene Schutzmaßnahmen können fehlen.', 'Baugenehmigung, Brandschutzkonzept und Versicherungsbedingungen beschaffen und mit der Nutzung vergleichen.', 'O'],
      ['1.3', 'Geklärt, ob ein Brandschutzbeauftragter nötig ist', `${A2} 7.1 (1) Hinweis 2, DGUV Information 205-003 1.1`, 'Bedarf eines Brandschutzbeauftragten nicht geklärt', 'Eine mögliche Verpflichtung bleibt unerkannt.', 'Bedarf anhand von Auflagen, Versicherung und Brandgefährdung klären und festhalten.', 'O'],
      ['1.4', 'Verhalten im Brandfall festgelegt, ausgehängt und zugänglich (z. B. Brandschutzordnung, alle 2 Jahre überprüft)', `${A2} 7.1 (1) bis (3), DGUV Information 205-001 9.4.2`, 'Verhaltensregeln für den Brandfall fehlen', 'Zuständigkeiten und Abläufe im Brandfall sind nicht festgelegt.', 'Brandschutzordnung erstellen, in Kraft setzen und unterweisen.', 'O'],
      ['1.5', 'Alle Beschäftigten vor Aufnahme und mindestens jährlich unterwiesen, ebenso Beschäftigte mit Aufgaben bei der Evakuierung', `${A2} 7.2, ${A3} 11 (1), (3), ${AV} § 6`, 'Unterweisung zum Brandschutz nicht nachgewiesen', 'Beschäftigte kennen Fluchtwege und Verhalten im Brandfall nicht sicher.', 'Unterweisung durchführen, dokumentieren und jährlich wiederholen.', 'O'],
      ['1.6', 'Genug Brandschutzhelfer, auch bei Schicht und Abwesenheit', `${A2} 7.3 (1) bis (3)`, 'Zu wenige Brandschutzhelfer', 'Entstehungsbrände werden eventuell nicht wirksam bekämpft.', 'Weitere Brandschutzhelfer benennen und ausbilden lassen.', 'O'],
      ['1.7', 'Brandschutzhelfer fachkundig unterwiesen, mit Löschübung, Wiederholung festgelegt', `${A2} 7.3 (4), (5)`, 'Ausbildung der Brandschutzhelfer nicht aktuell', 'Der sichere Umgang mit Löscheinrichtungen ist nicht gewährleistet.', 'Fachkundige Unterweisung mit Löschübung durchführen, Wiederholung festlegen.', 'O'],
      ['1.8', 'Fremdfirmen in Brandgefahren und Regeln eingewiesen', 'ArbSchG § 8', 'Fremdfirmen nicht eingewiesen', 'Fremdfirmen können Brände verursachen oder im Brandfall falsch handeln.', 'Einweisung vor Beginn der Arbeiten einführen und dokumentieren.', 'O']]],
    ['Flucht- und Rettungswege', [
      ['2.1', 'Fluchtwege und Notausgänge in voller Breite frei, von außen gegen Verstellen gesichert und mit Zeichen P023 gekennzeichnet', `${AV} § 4 (4), ${A3} 4 (3), 8.1 (6)`, 'Fluchtweg oder Notausgang verstellt', 'Im Brandfall ist der Fluchtweg versperrt. Lebensgefahr.', 'Bereich kennzeichnen oder gegen Verstellen sichern, regelmäßig kontrollieren.', 'T, O'],
      ['2.2', 'Fluchtweglänge: normal bis 35 m, erhöht ohne Löschanlage bis 25 m, explosionsgefährliche Stoffe bis 10 m; Laufweg höchstens das 1,5-Fache. Baurecht kann längere Wege zulassen', `${A3} 5 (2), (4), (5)`, 'Fluchtweg zu lang', 'Beschäftigte erreichen eventuell nicht rechtzeitig einen sicheren Bereich.', 'Fluchtwege neu planen, zum Beispiel weiteren Ausgang schaffen.', 'T'],
      ['2.3', 'Breite passt zur Personenzahl', `${A3} 5 (6) Tabelle 1`, 'Fluchtweg oder Tür zu schmal', 'Es kann zu Stau und Verzögerung bei der Räumung kommen.', 'Breite herstellen oder Personenzahl begrenzen.', 'T, O'],
      ['2.4', 'Nebenfluchtweg vorhanden, wo erforderlich, z. B. Produktion, Lager, Werkstatt über 200 m², sonstige Arbeitsräume über 400 m²', `${A3} 6 (1), (2)`, 'Nebenfluchtweg fehlt', 'Bei versperrtem Hauptfluchtweg fehlt eine zweite Möglichkeit.', 'Nebenfluchtweg schaffen und kennzeichnen.', 'T'],
      ['2.5', 'Türen von innen leicht und ohne Hilfsmittel zu öffnen', `${AV} Anhang 2.3 (2), ${A3} 7 (1)`, 'Tür im Fluchtweg nicht ohne Hilfsmittel zu öffnen', 'Personen können im Gefahrfall eingeschlossen werden.', 'Geeigneten Notausgangs- oder Panikverschluss einbauen.', 'T'],
      ['2.6', 'Handbetätigte Notausgangstüren schlagen in Fluchtrichtung auf', `${AV} Anhang 2.3 (2), ${A3} 7 (5)`, 'Notausgangstür schlägt gegen die Fluchtrichtung auf', 'Bei Gedränge lässt sich die Tür nicht öffnen.', 'Anschlag der Tür ändern.', 'T'],
      ['2.7', 'Fluchtwege und Notausgänge dauerhaft gekennzeichnet und erkennbar, Zeichen nicht auf Türflügeln', `${AV} Anhang 2.3, ${A3} 8.1, 8.2`, 'Kennzeichnung der Fluchtwege fehlt oder ist nicht erkennbar', 'Ortsunkundige finden den Fluchtweg nicht sicher.', 'Rettungszeichen anbringen, ersetzen oder freihalten.', 'T'],
      ['2.8', 'Sicherheitsbeleuchtung vorhanden, wo erforderlich, und geprüft', `${A3} 9 (1), (10)`, 'Sicherheitsbeleuchtung fehlt oder ist nicht geprüft', 'Bei Stromausfall ist der Fluchtweg nicht sicher begehbar.', 'Sicherheitsbeleuchtung herstellen oder Prüfung beauftragen.', 'T, O'],
      ['2.9', 'Flucht- und Rettungsplan vorhanden, wo erforderlich, aktuell und lagerichtig', `${AV} § 4 (4), ${A3} 10 (1) bis (3)`, 'Flucht- und Rettungsplan fehlt oder ist nicht aktuell', 'Beschäftigte und Besucher sind nicht richtig informiert.', 'Flucht- und Rettungsplan erstellen oder aktualisieren und lagerichtig aushängen.', 'O'],
      ['2.10', 'Evakuierungsübung durchgeführt und ausgewertet, wo ein Plan erforderlich ist', `${A3} 11 (2)`, 'Evakuierungsübung nicht nachgewiesen', 'Ob der Alarm alle erreicht und die Wege genügen, ist nicht erprobt.', 'Übung durchführen, auswerten und Protokoll erstellen.', 'O'],
      ['2.11', 'Sammelstelle festgelegt, sicher erreichbar, Feuerwehr nicht behindert (entbehrlich bei wenigen Beschäftigten und gutem Überblick)', `${A3} 4 (9), (10)`, 'Sammelstelle nicht festgelegt oder ungeeignet', 'Die Vollzähligkeit lässt sich im Brandfall nicht feststellen.', 'Geeignete Sammelstelle festlegen, kennzeichnen und unterweisen.', 'O']]],
    ['Brände erkennen und melden', [
      ['3.1', 'Alarm erreicht alle Personen in allen Bereichen', `${A2} 5.1 (1), (4)`, 'Alarm erreicht nicht alle Personen', 'Gefährdete Personen werden nicht rechtzeitig gewarnt.', 'Alarmierung ergänzen und erproben.', 'T'],
      ['3.2', 'Notruf jederzeit möglich', `${A2} 5.1 (1)`, 'Notruf nicht jederzeit möglich', 'Die Feuerwehr wird verspätet alarmiert.', 'Jederzeit nutzbare Meldemöglichkeit schaffen.', 'T, O'],
      ['3.3', 'Brandmelde- und Alarmanlagen instand gehalten und geprüft', `${A2} 7.4.1, ${AV} § 4 (3)`, 'Prüfung der Brandmelde- oder Alarmanlage nicht nachgewiesen', 'Die Funktion im Brandfall ist nicht sichergestellt.', 'Prüfung beauftragen und Frist festlegen.', 'O']]],
    ['Löscheinrichtungen', [
      ['4.1', 'Löschmitteleinheiten je Bereich ausreichend, je Geschoss mindestens 6', `${A2} 5.2 (2), Tabellen 2 und 3`, 'Zu wenige Löschmitteleinheiten', 'Ein Entstehungsbrand lässt sich eventuell nicht wirksam bekämpfen.', 'Weitere geeignete Feuerlöscher beschaffen, anbringen und kennzeichnen.', 'T'],
      ['4.2', 'Löschmittel passt zu den vorhandenen Brandklassen', `${A2} 4.2 (3), 6.2 (2)`, 'Löschmittel nicht für alle Brandklassen geeignet', 'Löschversuche können wirkungslos oder gefährlich sein.', 'Feuerlöscher für die vorhandenen Brandklassen bereitstellen.', 'T'],
      ['4.3', 'Laufweg zum nächsten Löscher höchstens 20 m', `${A2} 5.3`, 'Laufweg zum Feuerlöscher zu lang', 'Entstehungsbrände werden verspätet bekämpft.', 'Weitere Standorte einrichten.', 'T'],
      ['4.4', 'Bei erhöhter Gefährdung in der Regel 5 m, höchstens 10 m zum Löscher', `${A2} 6.2 (2)`, 'Feuerlöscher am Gefährdungsschwerpunkt fehlt', 'Entstehungsbrände breiten sich dort schnell aus.', 'Feuerlöscher nahe am Gefährdungsschwerpunkt anbringen.', 'T'],
      ['4.5', 'Löscher sichtbar, frei erreichbar, geschützt, Griffhöhe etwa 0,80 bis 1,20 m', `${A2} 5.3`, 'Feuerlöscher verstellt oder ungünstig angebracht', 'Der Feuerlöscher ist im Brandfall nicht schnell greifbar.', 'Standort frei halten, Löscher gut sichtbar in Griffhöhe anbringen.', 'T, O'],
      ['4.6', 'Standorte mit Zeichen F001 gekennzeichnet', `${A2} 5.3`, 'Standort des Feuerlöschers nicht gekennzeichnet', 'Der Feuerlöscher wird im Brandfall nicht schnell gefunden.', 'Brandschutzzeichen F001 anbringen.', 'T'],
      ['4.7', 'Löscher alle zwei Jahre durch Fachkundige gewartet (Herstellerfrist beachten)', `${A2} 7.4.2 (1)`, 'Wartung von Feuerlöschern überfällig', 'Die Funktion im Brandfall ist nicht sichergestellt.', 'Wartung beauftragen und Frist überwachen.', 'O'],
      ['4.8', 'Wandhydranten (mindestens jährlich) und Löschanlagen instand gehalten und geprüft', `${A2} 7.4.1, DGUV Information 205-001 8.9.2`, 'Prüfung von Wandhydranten oder Löschanlagen nicht nachgewiesen', 'Die Funktion im Brandfall ist nicht sichergestellt.', 'Prüfung beauftragen und Frist festlegen.', 'O']]],
    ['Feuer- und Rauchausbreitung', [
      ['5.1', 'Feuer- und Rauchschutztüren schließen selbsttätig und sind nicht verkeilt', 'Landesbaurecht, Zulassung der Tür', 'Feuer- oder Rauchschutztür ohne Schutzfunktion', 'Feuer und Rauch breiten sich in den Nachbarbereich aus.', 'Tür instand setzen oder zugelassene Feststellanlage nachrüsten.', 'T, O'],
      ['5.2', 'Feststellanlagen und Rauchabzüge gewartet, Bedienstellen und Öffnungen frei', `${AV} § 4 (3), Zulassung, Hersteller, DGUV Information 205-001 6.5`, 'Feststellanlage oder Rauchabzug nicht gewartet oder nicht zugänglich', 'Die Funktion im Brandfall ist nicht sichergestellt.', 'Wartung beauftragen, Bedienstellen frei halten.', 'O'],
      ['5.3', 'Durchführungen in Brandwänden und Brandschutzdecken verschlossen', 'Landesbaurecht', 'Offene Durchführung in Brandwand oder Decke', 'Feuer und Rauch breiten sich in andere Brandabschnitte aus.', 'Durchführungen mit zugelassenem System fachgerecht verschließen lassen.', 'T'],
      ['5.4', 'Zufahrt, Aufstellflächen und Hydranten für die Feuerwehr frei', 'Landesbaurecht', 'Zufahrt oder Hydrant für die Feuerwehr verstellt', 'Rettung und Löscharbeiten verzögern sich.', 'Flächen kennzeichnen und dauerhaft frei halten.', 'T, O']]],
    ['Brandlasten und Zündquellen', [
      ['6.1', 'Brennbares Material begrenzt, geordnet und getrennt von Zündquellen', `${AV} Anhang 2.2, ${A2} 6`, 'Brennbares Material nahe an Zündquellen', 'Ein Brand kann leicht entstehen und sich schnell ausbreiten.', 'Mengen begrenzen, feste Lagerflächen mit Abstand festlegen.', 'T, O'],
      ['6.2', 'Abfälle regelmäßig entfernt, Container nicht direkt an der Fassade', 'Empfehlung, Vorgaben des Versicherers', 'Brennbare Abfälle oder Container am Gebäude', 'Ein Brand kann auf das Gebäude übergreifen.', 'Abstand zum Gebäude herstellen, Abfälle regelmäßig entsorgen.', 'O'],
      ['6.3', 'Gefahrstoffe nicht in Verkehrs- und Fluchtwegen, entzündbare Stoffe ohne Zündquellen gelagert', 'TRGS 510 4.2 (5), (7)', 'Entzündbare Gefahrstoffe unzulässig gelagert', 'Bei einem Brand können Fluchtwege ausfallen oder sich das Feuer schnell ausbreiten.', 'Gefahrstoffe in geeigneten Lagerbereich oder Sicherheitsschrank bringen.', 'T, O'],
      ['6.4', 'Druckgasflaschen gesichert, zulässig gelagert und gekennzeichnet', 'TRGS 510 10', 'Druckgasflaschen nicht sicher gelagert', 'Bei Umsturz oder Brand besteht Gefahr durch Gasaustritt und Bersten.', 'Flaschen sichern und an zulässigem, gekennzeichnetem Ort lagern.', 'T, O'],
      ['6.5', 'Elektrische Anlagen und Geräte geprüft, keine sichtbaren Schäden', 'DGUV Vorschrift 3 § 5, BetrSichV § 14', 'Elektrische Anlage oder Gerät schadhaft oder nicht geprüft', 'Defekte können einen Brand oder elektrischen Schlag auslösen.', 'Schadhafte Teile ersetzen, Prüfung durch Elektrofachkraft veranlassen.', 'T, O'],
      ['6.6', 'Lithium-Akkus nach Herstellerangabe geladen, 2,5 m Abstand zu Brennbarem oder bauliche Trennung, defekte Akkus ausgesondert', 'Hersteller, VdS 3103 5.1 (unverbindlich, für Lagerung)', 'Akkus werden neben brennbarem Material geladen', 'Ein Akkubrand greift auf brennbares Material über.', 'Festen Ladeplatz mit Abstand oder baulicher Trennung einrichten.', 'T, O'],
      ['6.7', 'Rauchverbot gekennzeichnet und eingehalten, sichere Aschenbecher', `${A2} 7.1, Betriebsregel`, 'Rauchverbot nicht gekennzeichnet oder nicht eingehalten', 'Glimmende Reste können einen Brand auslösen.', 'Raucherbereich festlegen, Verbot kennzeichnen, sichere Aschenbecher aufstellen.', 'O'],
      ['6.8', 'Feuerarbeiten: Brennbares entfernt, sonst schriftliche Schweißerlaubnis, Brandposten und Brandwache', 'DGUV Regel 100-500 Kap. 2.26, 3.8, DGUV Information 205-001 7.4.7', 'Feuerarbeiten ohne ausreichende Schutzmaßnahmen', 'Funken können auch Stunden später einen Brand auslösen.', 'Schriftliches Erlaubnisverfahren mit Brandposten und Brandwache einführen.', 'O']]]];
  const nr = n => n.replace('.', '_'), PUNKTE = LISTE_P.flatMap(([g, l]) => l.map(([n, q, gr, titel, folge, mass, stop]) => ({ n, k: nr(n), q, gr, titel, folge, mass, stop, g }))), VON = Object.fromEntries(PUNKTE.map(p => [p.k, p]));
  const WERTE = [['io', 'i. O.'], ['nio', 'n. i. O.'], ['offen', 'offen'], ['entf', 'entfällt']];
  const CODES = [['P1', 'P1 Sofortmaßnahme'], ['P2', 'P2 hohe Priorität'], ['P3', 'P3 mittlere Priorität'], ['P4', 'P4 Verbesserung']];
  const STOP = ['S', 'T', 'O', 'P', 'T, O', 'S, T, O'].map(x => [x, x]);

  // ---------- Löscherbedarf: ASR A2.2 (Mai 2018, zuletzt geändert GMBl 2025 S. 365), Tabellen 2 und 3 ----------
  const LE_A = { '5A': 1, '8A': 2, '13A': 4, '21A': 6, '27A': 9, '34A': 10, '43A': 12, '55A': 15 }, LE_B = { '21B': 1, '34B': 2, '55B': 3, '70B': 4, '89B': 5, '113B': 6, '144B': 9, '183B': 12, '233B': 15 };
  const FLAECHE = [[50, 6], [100, 9], [200, 12], [300, 15], [400, 18], [500, 21], [600, 24], [700, 27], [800, 30], [900, 33], [1000, 36]];
  const zahlVon = s => { const t = str(s).replace(/\s|m²/g, ''), n = parseFloat(/,/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, '')); return n > 0 ? n : 0; };
  const leSoll = qm => (FLAECHE.find(([g]) => qm <= g) || [0, 36 + 6 * Math.ceil((qm - 1000) / 250)])[1];
  // Es zählt die Brandklasse mit dem kleineren Löschvermögen. Geräte unter 6 LE werden nicht angerechnet (ASR A2.2 5.2, Ausnahme dort nur unter Bedingungen).
  const leGeraet = l => { const w = [LE_A[l.a], LE_B[l.b]].filter(Boolean); return w.length ? Math.min(...w) : 0; };
  function bedarf(f) {
    const qm = zahlVon(f.qm), gesch = Math.max(1, Math.round(zahlVon(f.gesch)) || 1), soll = qm ? Math.max(leSoll(qm), 6 * gesch) : 0;
    const ist = f.l.reduce((s, l) => s + (leGeraet(l) >= 6 ? leGeraet(l) * Math.round(zahlVon(l.n)) : 0), 0), klein = f.l.some(l => leGeraet(l) && leGeraet(l) < 6 && zahlVon(l.n));
    return { qm, gesch, soll, ist, klein, fehlt: Math.max(0, soll - ist) };
  }
  const helferMin = v => { const n = zahlVon(v.besch); return n ? Math.max(1, Math.ceil(n * 0.05)) : 0; };
  // [Schlüssel, Text, Startwert in js/fri.js, Quelle]
  const FRISTEN = [['loescher', 'Wartung Feuerlöscher (ältester Nachweis)', 'brLoescher', `${A2} 7.4.2`], ['unterw', 'Unterweisung aller Beschäftigten', 'brUnterw', `${A2} 7.2`], ['helfer', 'Brandschutzhelfer mit Löschübung (ältester Nachweis)', 'brHelfer', `${A2} 7.3: 2 bis 5 Jahre bewährt`],
    ['uebung', 'Evakuierungsübung', 'brUebung', `${A3} 11 (2): 2 bis 5 Jahre bewährt`], ['bso', 'Brandschutzordnung überprüfen', 'brBso', 'DGUV Information 205-001 9.4.2: mindestens alle 2 Jahre'], ['beg', 'Nächste Brandschutzbegehung', 'brBeg', 'keine feste gesetzliche Frist, Vorschlag']];
  const monate = (ym, n) => { const [j, m] = ym.split('-').map(Number), d = new Date(j, m - 1 + n, 1, 12); return d.toLocaleDateString('sv-SE').slice(0, 7); };
  const monatsEnde = ym => { const [j, m] = ym.split('-').map(Number); return new Date(j, m, 0, 12).toLocaleDateString('sv-SE'); };
  const mj = ym => ym ? ym.slice(5, 7) + '/' + ym.slice(0, 4) : '';
  // stand: '' in Ordnung, 'ueber' überfällig, 'offen' ohne Nachweis, 'entf'
  function fristen(v, tag = heute()) {
    return FRISTEN.map(([k, t, , quelle]) => {
      const f = v.fr[k] || {}, m = Math.round(zahlVon(f.m)), letzt = k === 'beg' ? v.datum.slice(0, 7) : f.z || '', next = letzt && m ? monate(letzt, m) : '';
      return { k, t, quelle, m, letzt, next, bis: next ? monatsEnde(next) : '', stand: f.entf ? 'entf' : !next ? 'offen' : monatsEnde(next) < tag ? 'ueber' : '' };
    });
  }
  const abstand = m => !m ? '' : m % 12 ? `${m} ${m === 1 ? 'Monat' : 'Monate'}` : `${m / 12} ${m === 12 ? 'Jahr' : 'Jahre'}`;

  // ---------- Gemeinsamer Stand ----------
  async function eintraege() {
    const l = await DB.setting('braListe'), out = { ...((l && l.eintraege) || {}) };
    for (const [k, x] of Object.entries((await DB.setting('braNeu')) || {})) if (!out[k] || out[k].g < x.g) out[k] = x;
    return out;
  }
  const alle = async () => Object.entries(await eintraege()).filter(([, x]) => x.weg !== 'weg').map(([id, x]) => ({ id, ...x })).sort((a, b) => (b.datum + b.zeit).localeCompare(a.datum + a.zeit));
  const gehoert = (x, k) => x.kundeId ? x.kundeId === k.id : x.kunde === api.kSchl(k);
  let reiheL = Promise.resolve();
  const reihe = fn => { const l = reiheL.then(fn); reiheL = l.catch(() => {}); return l; };
  const merken = (id, wert) => reihe(async () => { const { id: _, ...rest } = wert; await DB.setting('braNeu', { ...((await DB.setting('braNeu')) || {}), [id]: { ...rest, g: jetzt() } }); });
  async function uebertragbar() {   // Individual-Kunde ohne Drive-Ordner: Eintrag wartet
    const kunden = new Map((await DB.all('kunden')).map(k => [k.id, k])), out = [];
    for (const [key, x] of Object.entries((await DB.setting('braNeu')) || {})) {
      const k = kunden.get(x.kundeId); if (k && k.typ === 'ind' && !k.driveFolderId) continue;
      const { kundeId, ...rest } = x; out.push({ key, g: x.g, wert: { ...rest, kunde: k ? api.kSchl(k) : x.kunde } });
    }
    return out;
  }
  const offenAnzahl = async () => (await uebertragbar()).length;
  const laden = appDir => reihe(async () => {
    const neu = await uebertragbar();
    const { l, n } = await Schutz.eintraege({ datei: LISTE, format: FORMAT, appDir, neu, basis: await DB.setting('braListe'), was: () => 'Brandschutz, Liste', href: '#bra' });
    await DB.setting('braListe', l);
    const rest = (await DB.setting('braNeu')) || {}; for (const x of neu) if (rest[x.key] && rest[x.key].g === x.g) delete rest[x.key];
    await DB.setting('braNeu', rest); return n;
  });

  // ---------- Vorgänge ----------
  let kette = Promise.resolve();
  function aendern(id, fn) {
    const lauf = kette.then(async () => { const v = await DB.get('brand', id); if (!v) throw new Error('Vorgang nicht gefunden.'); if ((await fn(v)) === false) return v; v.geaendert = jetzt(); await DB.put('brand', v); return v; });
    kette = lauf.catch(() => {}); return lauf;
  }
  // Für Inhalte: eine schon eingeholte Kundenunterschrift gilt dann nicht mehr
  async function inhaltAendern(id, fn) {
    let weg = false; const v = await aendern(id, x => { if (x.status !== 'entwurf') return false; if (x.sig) { x.sig = null; weg = true; } return fn(x); });
    if (weg) { api.toast('Inhalt geändert: Die Unterschrift des Kunden wurde verworfen und ist neu einzuholen.', 6000); await api.render(); }
    return v;
  }
  const flaecheNeu = (name = '') => ({ id: DB.id('b'), name, qm: '', gesch: '1', gef: '', l: [loescherNeu()] }), loescherNeu = () => ({ id: DB.id('l'), n: '', a: '', b: '' });
  // Flächen, Löscher, Fristen und Betriebsdaten kommen aus der letzten Begehung des Kunden, die Prüfpunkte werden immer neu beurteilt
  async function neu(kundeId, besuchId = '') {
    const k = await DB.get('kunden', kundeId); if (!k) throw new Error('Kunde nicht gefunden.');
    if (besuchId) { const da = (await DB.byIndex('brand', 'kunde', kundeId)).find(x => x.besuchId === besuchId); if (da) return da; }
    const b = besuchId ? await DB.get('besuche', besuchId) : null, l = (await alle()).filter(x => gehoert(x, k) && x.basis)[0], w = await Fri.werte();
    const v = { id: DB.id('br'), kundeId, status: 'entwurf', datum: b ? b.datum : heute(), zeit: new Date().toTimeString().slice(0, 5), besuchId: b ? b.id : '', bereiche: '', teilnehmer: b ? b.teilnehmer || '' : '', besch: str(k.mitarbeiter || k.beschaeftigte), schichten: '1', helfer: '', helferOk: '', helferSoll: '', p: {}, x: [], fl: [], fr: Object.fromEntries(FRISTEN.map(([f, , s]) => [f, { m: String(w[s]), z: '', entf: false }])), positiv: '', gesamt: '', kundeName: '', fotoNr: 0, erstellt: jetzt() };
    if (l) Object.assign(v, JSON.parse(JSON.stringify(l.basis))), v.vorher = l.datum;
    if (!v.fl.length) v.fl.push(flaecheNeu());
    await DB.put('brand', v); return v;
  }
  const fotosVon = async id => (await DB.byIndex('dateien', 'besuch', id)).filter(d => d.art === 'brfoto').sort((a, b) => a.nr - b.nr);
  // Fotos ohne Mangel (Marco 30.12.2026): an jedem Prüfpunkt oder unter „Weitere Fotos“ (ref 'frei'). Alle ausgewählten gehen in die Fotoauswertung.
  const istFrei = (f, v) => f.ref === 'frei' || (String(f.ref).startsWith('x.') && !v.x.some(x => 'x.' + x.id === f.ref)), mitDrive = f => f.auswahl !== false;
  const fotoArt = (f, v) => istFrei(f, v) ? 'weitere' : f.ref.startsWith('x.') || (v.p[f.ref] || {}).w === 'nio' ? 'mangel' : 'pruefpunkt';
  // Mängel und offene Punkte in Reihenfolge, nummeriert F01, F02 …
  function befunde(v) {
    const out = [];
    for (const p of PUNKTE) { const x = v.p[p.k] || {}; if (x.w === 'nio') out.push({ ...x, ref: p.k, punkt: p.n, titel: str(x.titel) || p.titel, gr: p.gr, g: p.g }); }
    for (const x of v.x) out.push({ ...x, w: 'nio', ref: 'x.' + x.id, punkt: '', gr: str(x.gr), g: 'Weitere Feststellungen' });
    for (const p of PUNKTE) { const x = v.p[p.k] || {}; if (x.w === 'offen' || (!x.w && v.status !== 'entwurf')) out.push({ n: str(x.n) || (x.w ? '' : 'nicht geprüft'), w: 'offen', code: 'NV', ref: p.k, punkt: p.n, titel: p.q, gr: p.gr, g: p.g, ort: '', wer: '', frist: '' }); }
    return out.map((x, i) => ({ ...x, f: 'F' + String(i + 1).padStart(2, '0') }));
  }

  // ---------- Ansichten ----------
  const domId = p => 'bp_' + p.replace(/\./g, '-');
  const pf = x => x.pf ? Pflicht.attr(x.pf) : '';
  const feld = (t, pfad, w, dis, x = {}) => `<label class="f ${x.kl || ''}"><span>${t}</span>${x.opt ? `<select data-braf="${e(pfad)}"${pf(x)} ${dis}>${Psa.opt(x.opt, w || '', x.leer)}</select>` : x.rows ? `<textarea rows="${x.rows}" data-braf="${e(pfad)}"${pf(x)} ${x.ph ? `placeholder="${e(x.ph)}"` : ''} ${dis}>${e(w || '')}</textarea>` : `<input type="${x.typ || 'text'}" ${x.zahl ? 'inputmode="decimal"' : ''} data-braf="${e(pfad)}"${pf(x)} value="${e(w || '')}" ${x.ph ? `placeholder="${e(x.ph)}"` : ''} ${dis}>`}</label>${x.dik ? Dik.knopf(`[data-braf="${pfad}"]`, dis) : ''}`;
  const kamera = (ref, dis) => dis ? '' : `<label class="btn prcam">Foto<input type="file" accept="image/*" capture="environment" hidden data-brafoto="${e(ref)}" data-kamera="1"></label><label class="btn prcam">Galerie<input type="file" accept="image/*" multiple hidden data-brafoto="${e(ref)}"></label>`;
  const daumen = (fotos, ref, dis) => { const l = fotos.filter(x => x.ref === ref); return l.length ? `<div class="prthumbs">${l.map(x => `<img data-fthumb="${e(x.id)}" data-foto="${e(x.id)}" data-fototitel="Foto ${x.nr}" ${dis ? 'data-fotoweg="0"' : ''} alt="Foto ${x.nr}">`).join('')}</div>` : ''; };
  const mangelHtml = (pfad, x, dis) => `${feld('Titel (höchstens 80 Zeichen)', pfad + '.titel', x.titel, dis, { pf: 'P' })}<div class="row">${feld('Priorität', pfad + '.code', x.code, dis, { opt: CODES, leer: 'bitte wählen', kl: 'grow', pf: 'P' })}${feld('Ort', pfad + '.ort', x.ort, dis, { kl: 'grow', ph: 'z. B. Lager, Tor 3' })}</div>
      ${feld('Mögliche Folge', pfad + '.folge', x.folge, dis, { rows: 2 })}${feld('Sofortmaßnahme (bei P1)', pfad + '.sofort', x.sofort, dis, { pf: x.code === 'P1' ? 'P' : '' })}${feld('Dauerhafte Maßnahme', pfad + '.mass', x.mass, dis, { rows: 2, dik: 1, pf: str(x.sofort) ? '' : 'P' })}
      <div class="row">${feld('Art (STOP)', pfad + '.stop', x.stop, dis, { opt: STOP, leer: '–', kl: 'grow' })}${feld('Verantwortlich', pfad + '.wer', x.wer, dis, { kl: 'grow', pf: 'F', ph: 'Funktion, z. B. Lagerleitung' })}</div>${feld('Frist, leer = sofort', pfad + '.frist', x.frist, dis, { typ: 'date' })}`.replace('>–<', '>keine<');
  function punktHtml(p, v, fotos, dis) {
    const x = v.p[p.k] || {}, pn = 'p.' + p.k;
    return `<div class="ck pp" id="${domId(p.k)}"><div class="q"><b>${p.n}</b> ${e(p.q)}<br><span class="mut">${e(p.gr)}</span></div>
      <div class="seg prw" role="group" data-pf="P" data-pfo>${WERTE.map(([a, t]) => `<button type="button" data-act="braWert" data-id="${p.k}" data-v="${a}" aria-pressed="${x.w === a}" ${dis}>${t}</button>`).join('')}</div>
      ${x.w === 'nio' ? `${feld('Was ist festgestellt?', pn + '.n', x.n, dis, { rows: 2, dik: 1, pf: 'P' })}<div class="row prnote">${kamera(p.k, dis)}</div>` : `<div class="row prnote brnote"><input type="text" class="grow" placeholder="${x.w === 'offen' ? 'Was fehlt zur Beurteilung?' : 'Bemerkung'}" data-braf="${pn}.n" value="${e(x.n || '')}" ${dis}>${kamera(p.k, dis)}</div>`}${daumen(fotos, p.k, dis)}
      ${x.w === 'nio' ? `<p class="mut">Titel, Folge und Maßnahme sind Vorschläge, bitte anpassen.</p>${mangelHtml(pn, x, dis)}` : ''}</div>`;
  }
  const grZahl = (g, v) => { const l = PUNKTE.filter(p => p.g === g), w = p => (v.p[p.k] || {}).w, m = l.filter(p => w(p) === 'nio').length, o = l.filter(p => !w(p)).length; return `<b>${e(g)}</b> <span class="mut">${l.length - o}/${l.length} beurteilt</span>${m ? ` <span class="badge fr-d">${m} n. i. O.</span>` : ''} ${Pflicht.sum('PF')}`; };
  function flaecheHtml(f, dis, eins) {
    const p = 'f.' + f.id;
    return `<div class="ck">${feld('Bereich', p + '.name', f.name, dis, { ph: 'z. B. Lager' })}<div class="row">${feld('Grundfläche in m²', p + '.qm', f.qm, dis, { zahl: 1, kl: 'grow', pf: 'F' })}${feld('Geschosse', p + '.gesch', f.gesch, dis, { zahl: 1, kl: 'grow' })}${feld('Brandgefährdung', p + '.gef', f.gef, dis, { opt: [['normal', 'normal'], ['erhöht', 'erhöht']], leer: 'bitte wählen', kl: 'grow', pf: 'F' })}</div>
      ${f.l.map(l => `<div class="row">${feld('Anzahl Löscher', `${p}.l.${l.id}.n`, l.n, dis, { zahl: 1, kl: 'grow' })}${feld('Brandklasse A', `${p}.l.${l.id}.a`, l.a, dis, { opt: Object.entries(LE_A).map(([t, n]) => [t, `${t} (${n} LE)`]), leer: 'keine', kl: 'grow' })}${feld('Brandklasse B', `${p}.l.${l.id}.b`, l.b, dis, { opt: Object.entries(LE_B).map(([t, n]) => [t, `${t} (${n} LE)`]), leer: 'keine', kl: 'grow' })}</div>${dis || f.l.length < 2 ? '' : `<p><button type="button" class="btn del" data-act="braWeg" data-id="${p}.l.${l.id}">Löschertyp entfernen</button></p>`}`).join('')}
      <div id="${domId(p)}-erg">${bedarfHtml(f)}</div>${dis ? '' : `<p class="row wrap"><button type="button" class="btn" data-act="braLoeNeu" data-id="${f.id}">+ weiterer Löschertyp</button>${eins ? '' : ` <button type="button" class="btn del" data-act="braWeg" data-id="${p}">Bereich entfernen</button>`}</p>`}</div>`;
  }
  function bedarfHtml(f) {
    const b = bedarf(f); if (!b.qm) return '<p class="mut">Grundfläche eintragen, dann rechnet die App.</p>';
    return `<p>Nötig ${b.soll} LE, angerechnet ${b.ist} LE. ${b.fehlt ? `<span class="badge fr-d">fehlt: ${b.fehlt} LE</span>` : '<span class="badge ok">reicht</span>'}</p>${b.klein ? '<p class="mut">Löscher unter 6 LE sind nicht angerechnet. Bei normaler Brandgefährdung ist das nach ASR A2.2 5.2 nur unter Bedingungen möglich.</p>' : ''}${b.gesch > 1 ? '<p class="mut">Je Geschoss müssen mindestens 6 LE vorhanden sein, die Verteilung bitte vor Ort prüfen.</p>' : ''}`;
  }
  function freiHtml(v, fotos, dis) {
    const l = fotos.filter(f => istFrei(f, v));
    return `<h3 id="braFrei">Weitere Fotos (${l.length}, ausgewählt ${l.filter(mitDrive).length})</h3><div class="card">
      ${dis ? '' : `${feld('Bereich der nächsten Fotos', 'fotoBereich', v.fotoBereich, dis, { ph: 'z. B. Lager, Werkstatt' })}<div class="row"><label class="btn ye grow">Foto aufnehmen<input type="file" accept="image/*" capture="environment" hidden data-brafoto="frei" data-kamera="1"></label><label class="btn">aus Galerie<input type="file" accept="image/*" multiple hidden data-brafoto="frei"></label></div>`}
      <p class="mut">Übersichtsfotos ohne festgestellten Mangel. Claude sieht alle Fotos dieser Begehung an und nennt Auffälliges als Vorschlag, du entscheidest. Foto antippen: markieren, Ausschnitt, einem Mangel zuordnen. Kreis oben rechts: für Drive auswählen (gelb umrandet = wird übertragen).</p>
      <div class="photos">${l.map(f => `<div class="ph ${mitDrive(f) ? 'sel' : ''}"><img data-fthumb="${e(f.id)}" data-foto="${e(f.id)}" data-fototitel="${e(f.bereich || 'Allgemein')} · Foto ${f.nr}" ${dis ? 'data-fotoweg="0"' : ''} alt="${e(f.bereich || 'Allgemein')} ${f.nr}"><button type="button" class="chk" data-act="braFotoWahl" data-id="${e(f.id)}" ${dis || f.driveId ? 'disabled' : ''} aria-label="für Drive auswählen">${f.driveId ? '☁' : mitDrive(f) ? '✓' : ''}</button><span class="cap">${e(f.bereich || 'Allgemein')} ${f.nr}</span></div>`).join('')}</div></div>`;
  }
  const helferHtml = v => { const m = helferMin(v); return `<p>${m ? `5 % von ${e(v.besch)} Beschäftigten: mindestens <b>${m}</b>.` : 'Beschäftigtenzahl eintragen, dann rechnet die App.'} <span class="mut">Bei Schicht, Abwesenheit oder erhöhter Brandgefährdung mehr. Die Zahl legt der Betrieb fest.</span></p>`; };
  const STAND = { '': '', ueber: '<span class="badge fr-d">überfällig</span>', offen: '<span class="badge warn">kein Nachweis</span>', entf: '<span class="badge">entfällt</span>' };
  const fristHtml = (v, dis) => fristen(v).map(f => `<div class="ck"><div class="q"><b>${e(f.t)}</b> <span id="${domId('fr.' + f.k)}">${fristStand(f)}</span><br><span class="mut">${e(f.quelle)}</span></div>
      <div class="row">${f.k === 'beg' ? '' : feld('Zuletzt', `fr.${f.k}.z`, (v.fr[f.k] || {}).z, dis, { typ: 'month', kl: 'grow' })}${feld('Abstand in Monaten', `fr.${f.k}.m`, (v.fr[f.k] || {}).m, dis, { zahl: 1, kl: 'grow' })}</div>${f.k === 'beg' ? '' : `<label class="fst-ck"><input type="checkbox" data-braf="fr.${f.k}.entf" ${(v.fr[f.k] || {}).entf ? 'checked' : ''} ${dis}> entfällt</label>`}</div>`).join('');
  const fristStand = f => `${STAND[f.stand]}${f.next && f.stand !== 'entf' ? ` <span class="mut">nächster Termin ${mj(f.next)}</span>` : ''}`;

  async function html(v) {
    const k = await DB.get('kunden', v.kundeId) || {}, zu = v.status !== 'entwurf', dis = zu ? 'disabled' : '', fotos = await fotosVon(v.id), b = v.besuchId && await DB.get('besuche', v.besuchId);
    return `${Psa.kopfTitel(WAS, k)}${Psa.kopfKarte(v)}
        <p>${v.besuchId ? `Zusatz zur Begehung${b ? ` vom <a href="#besuch/${e(b.id)}">${api.datumDE(b.datum)}</a>` : ''}. Beim Speichern kommen die Mängel als Feststellungen und alle Fotos in diese Begehung.` : 'Eigenständige Begehung mit eigenem Bericht.'}</p>
        ${v.vorher ? `<p class="mut">Bereiche, Löscher und Fristen sind aus der Begehung vom ${api.datumDE(v.vorher)} übernommen, bitte prüfen.</p>` : ''}
        ${feld('Datum', 'datum', v.datum, dis, { typ: 'date', pf: 'P' })}${feld('Begangene Bereiche', 'bereiche', v.bereiche, dis, { ph: 'z. B. Lager, Werkstatt, Büro', pf: 'F' })}${feld('Teilgenommen (Funktion)', 'teilnehmer', v.teilnehmer, dis, { ph: 'z. B. Lagerleitung' })}
        <div class="row">${feld('Beschäftigte', 'besch', v.besch, dis, { zahl: 1, kl: 'grow', pf: 'F' })}${feld('Schichten', 'schichten', v.schichten, dis, { zahl: 1, kl: 'grow' })}</div></div>
      <h3>Prüfpunkte</h3>${LISTE_P.map(([g], i) => `<details class="card" id="bg_${i}"><summary id="bgs_${i}">${grZahl(g, v)}</summary>${PUNKTE.filter(p => p.g === g).map(p => punktHtml(p, v, fotos, dis)).join('')}
        ${dis ? '' : `<p><button type="button" class="btn" data-act="braRest" data-id="${i}">Übrige Punkte sind i. O.</button></p>`}</details>`).join('')}
      <h3>Weitere Feststellungen (${v.x.length})</h3>${v.x.map(x => `<div class="card" id="${domId('x.' + x.id)}">${feld('Was ist festgestellt?', `x.${x.id}.n`, x.n, dis, { rows: 2, dik: 1, pf: 'P' })}${feld('Grundlage (freiwillig)', `x.${x.id}.gr`, x.gr, dis)}<div class="row prnote">${kamera('x.' + x.id, dis)}</div>${daumen(fotos, 'x.' + x.id, dis)}${mangelHtml('x.' + x.id, x, dis)}${dis ? '' : Vorgang.wegKnopf('braWeg', 'x.' + x.id)}</div>`).join('')}
      ${dis ? '' : '<p><button type="button" class="btn" data-act="braXNeu">+ Weitere Feststellung</button></p>'}
      ${dis && !v.notizen ? '' : `<h3>Allgemeine Notizen</h3><div class="card">${feld('Eindrücke, Absprachen, Merkpunkte ohne einzelnen Mangel', 'notizen', v.notizen, dis, { rows: 4, dik: 1 })}<p class="mut">Nur für die Bearbeitung, steht nicht in der Prüfliste für den Kunden.</p></div>`}
      ${freiHtml(v, fotos, dis)}
      <details class="card" id="bg_fl"><summary><b>Löscherbedarf</b> <span class="mut">Grundausstattung nach ASR A2.2</span> ${Pflicht.sum('F')}</summary>${v.fl.map(f => flaecheHtml(f, dis, v.fl.length < 2)).join('')}${dis ? '' : '<p><button type="button" class="btn" data-act="braFlNeu">+ Bereich</button></p>'}
        <p class="mut">LE = Löschmitteleinheiten. Es zählt die Brandklasse mit dem kleineren Wert, nicht vorhandene Brandklassen auf „keine“ lassen. Zusätzliche Löscher bei erhöhter Brandgefährdung gehören nicht zur Grundausstattung.</p></details>
      <details class="card" id="bg_bsh"><summary><b>Brandschutzhelfer</b></summary><div id="braHelfer">${helferHtml(v)}</div><div class="row">${feld('Vorhanden', 'helfer', v.helfer, dis, { zahl: 1, kl: 'grow' })}${feld('davon Ausbildung aktuell', 'helferOk', v.helferOk, dis, { zahl: 1, kl: 'grow' })}${feld('Vorgeschlagene Zahl', 'helferSoll', v.helferSoll, dis, { zahl: 1, kl: 'grow' })}</div></details>
      <details class="card" id="bg_fr"><summary><b>Fristen</b></summary>${fristHtml(v, dis)}<p class="mut">Die Startwerte stehen unter Fristen und Mängel. Änderungen hier gelten für diesen Kunden.</p></details>
      ${v.besuchId ? '' : `<div class="card"><h3>Für den Bericht</h3>${feld('Gesamteindruck (freiwillig, sonst schlägt Claude einen Text vor)', 'gesamt', v.gesamt, dis, { rows: 3 })}${feld('Positiv aufgefallen (freiwillig, je Zeile ein Punkt)', 'positiv', v.positiv, dis, { rows: 3 })}</div>`}
      ${await Kb.block('bra', v.id, v.besuchId)}
      <div class="card"><h3>Abschluss</h3>${Kopf.wahl(v.kopf, 'data-braf="kopf"', dis)}${await Logo.wahl(k, v.logo, 'data-braf="logo"', dis)}${await Uf.sifaZeile()}
        ${feld('Name des Unterzeichners beim Kunden (Druckschrift)', 'kundeName', v.kundeName, dis)}${Uf.feld('brand', v.id, v.sig, { wer: 'Kunde', dis: zu, nr: '1' })}
        <p>${zu ? `<button type="button" class="btn" data-act="braOeffnen" data-id="${e(v.id)}">Wieder öffnen und bearbeiten</button>` : `<button type="button" class="btn ${v.sig ? 'ye' : ''}" data-act="braAbschluss" data-id="${e(v.id)}">2. Speichern &amp; abgleichen</button>`}</p>
        <p class="mut">Ablage nach ${ORDNER} als Word mit den Fotos. ${v.besuchId ? '' : 'Danach liegt der Auftrag für den Begehungsbericht Brandschutz bereit, Claude bearbeitet ihn auf Zuruf „Aufträge abarbeiten“. '}Mit „Speichern &amp; abgleichen“ gibst du die Prüfliste frei, erst dann wird deine Unterschrift eingesetzt.</p>
        ${v.ablage ? `<p style="overflow-wrap:anywhere">Ablage: ${e(v.ablage.pfad)} <a href="https://drive.google.com/drive/folders/${e(v.ablage.ordnerId)}" target="_blank" rel="noopener">öffnen ↗</a></p>` : ''}${v.docxId ? `<p><a class="btn" href="https://drive.google.com/file/d/${e(v.docxId)}/view" target="_blank" rel="noopener">Word</a> ${Pdf.knopf(v.docxId, v.pdfId)}${v.pdfId ? ` <a class="btn" href="https://drive.google.com/file/d/${e(v.pdfId)}/view" target="_blank" rel="noopener">PDF</a>` : ''}</p>` : ''}${v.pdfFehler ? `<p><span class="badge warn">PDF nicht erzeugt</span> ${e(v.pdfFehler)}</p>` : ''}
        <p class="row wrap"><button type="button" class="btn" data-act="braWord" data-id="${e(v.id)}">Vorschau (Word) herunterladen</button> ${Vorgang.wegKnopf('braLoeschen', v.id, 'Aus der App entfernen')}</p></div>`;
  }
  async function vorgaenge(k) {   // im Gerät und aus Drive, neueste zuerst; k: nur dieser Kunde
    const lokal = (await DB.all('brand')).filter(v => !k || v.kundeId === k.id), ids = new Set(lokal.map(v => v.id)), nach = Object.fromEntries((await DB.all('kunden')).map(x => [x.id, x]));
    const t = (name, d, z) => `${k ? '' : e(name) + '<br>'}<span class="${k ? '' : 'mut'}">${WAS} · ${api.datumDE(d)}${z ? ' · Zusatz' : ''}</span>`;
    return [...lokal.map(v => ({ d: v.datum + v.zeit, h: `<div class="lrow"><a href="#bra/${e(v.id)}"><span class="grow">${t((nach[v.kundeId] || {}).name || '?', v.datum, v.besuchId)}</span><span class="badge ${v.status === 'synchronisiert' ? 'ok' : ''}">${Psa.STATUS[v.status]}</span>${Pflicht.badge(v)}</a>${Vorgang.wegKnopf('braLoeschen', v.id)}</div>` })),
      ...(await alle()).filter(x => !ids.has(x.id) && (!k || gehoert(x, k))).map(x => ({ d: x.datum + x.zeit, h: `<div class="lrow"><a href="https://drive.google.com/file/d/${e(x.pdfId || x.docxId)}/view" target="_blank" rel="noopener"><span class="grow">${t(x.kundeName, x.datum, x.zusatz)}</span><span class="badge ok">in Drive ↗</span></a>${Vorgang.wegKnopf('braLoeschen', x.id)}</div>` }))].sort((a, b) => b.d.localeCompare(a.d)).map(x => x.h);
  }
  // Vorlagen der Gruppe Brandschutz (Brandschutzordnung, Aushänge) als Kacheln
  async function ordnung(kundeId) {
    const c = await DB.setting('kdVorlagen'), l = ((c && c.vorlagen) || []).filter(x => /brand/i.test(x.gruppe) && !x.fehler);
    if (!l.length) return '<div class="hint">Die Vorlagen sind noch nicht im Gerät. Mit Netz einmal laden.<br><button type="button" class="btn" data-act="kdVorlagen" data-busy="Vorlagen werden aus Drive geladen" style="margin-top:6px">Vorlagen laden</button></div>';
    return `<div class="mkacheln klein">${l.map(x => Menue.kachel(`href="#${kundeId ? 'kd' : 'bra'}/${kundeId ? 'neu~' + encodeURIComponent(kundeId) : '-o~'}${kundeId ? '~' : ''}${encodeURIComponent(x.key)}"`, 'blatt', e(x.name.normalize('NFC')), 'ausfüllen')).join('')}</div><p class="mut">Teil A gibt es mit und ohne Hausalarm, je Gebäude nur einen der Aushänge verwenden. Teil B und C sind Mustertexte: nach dem Erstellen in Word an den Betrieb anpassen, Unzutreffendes streichen.</p>`;
  }
  const views = {
    async bra(arg) {
      if (arg.startsWith('neu~')) { const [, kid, bid] = arg.split('~'), v = await neu(kid, bid); location.replace('#bra/' + v.id); return '<p class="mut">Wird angelegt …</p>'; }
      if (arg.startsWith('-o~')) { const key = arg.slice(3); return `<h2>${e(key.split('/').pop())}</h2><p class="mut">Kunde wählen</p>${await Menue.kundeWaehlen('bra', k => `#kd/neu~${encodeURIComponent(k.id)}~${encodeURIComponent(key)}`)}`; }
      if (arg && !arg.startsWith('-')) { const v = await DB.get('brand', arg); return v ? html(v) : '<p>Vorgang nicht im Gerät. In Drive liegende Vorgänge stehen beim Kunden.</p>'; }
      const l = await vorgaenge();
      return Menue.seite('bra', arg, 'Brandschutz', [
        { id: 'neu', symbol: 'feuer', titel: 'Neue Brandschutz&shy;begehung', klein: 'Kunde wählen', haupt: 1, html: () => Menue.kundeWaehlen('bra', k => '#bra/neu~' + encodeURIComponent(k.id)) },
        { id: 'liste', symbol: 'liste', titel: 'Begehungen', klein: 'öffnen und fortsetzen', marke: l.length, html: () => `<div class="list card">${l.slice(0, 60).join('') || '<span class="mut">keine</span>'}</div>` },
        { id: 'bso', symbol: 'blatt', titel: 'Brandschutz&shy;ordnung', klein: 'Teil A, B, C und Aushänge', html: () => ordnung() },
        { href: '#kd/-neu', symbol: 'person', titel: 'Brandschutz&shy;helfer', klein: 'Bestellung' },
        { href: '#fri', symbol: 'uhr', titel: 'Fristen und Mängel', klein: 'was ist fällig' }]);
    }
  };
  async function kundenBlock(k) {
    if (!k) return '';
    const l = await vorgaenge(k), id = encodeURIComponent(k.id);
    return `<details class="card" id="kBra"><summary class="btn"><b>Brandschutz (${l.length})</b></summary><div class="list card">${l.join('') || '<span class="mut">keine</span>'}</div>
      <p><a class="btn pri" href="#bra/neu~${id}">Neue Brandschutzbegehung</a></p><h3>Brandschutzordnung und Aushänge</h3>${await ordnung(k.id)}</details>`;
  }
  // Im Besuch: Brandschutz als Zusatz zur normalen Begehung
  async function besuchBlock(b, zu) {
    const v = (await DB.byIndex('brand', 'kunde', b.kundeId)).find(x => x.besuchId === b.id); if (!v && zu) return '';
    return `<h3>Brandschutz</h3><div class="card"><p><a class="btn" href="#bra/${v ? e(v.id) : `neu~${encodeURIComponent(b.kundeId)}~${encodeURIComponent(b.id)}`}">${v ? 'Brandschutzbegehung öffnen' : 'Brandschutz zusätzlich prüfen'}</a>${v ? ` <span class="badge">${Psa.STATUS[v.status]}</span>` : ''}</p>
      <p class="mut">Die Mängel daraus kommen als Feststellungen in diese Begehung, die übrigen Fotos unter „Weitere Fotos“. Dafür die Brandschutzbegehung speichern, bevor diese Begehung abgeschlossen wird.</p></div>`;
  }

  async function hinweis(b) {
    const v = (await DB.byIndex('brand', 'kunde', b.kundeId)).find(x => x.besuchId === b.id);
    return v && v.status === 'entwurf' ? 'Die Brandschutzbegehung zu dieser Begehung ist noch nicht gespeichert. Ihre Mängel und Fotos fehlen dann im Bericht.' : '';
  }

  // ---------- Eingaben ----------
  const hier = () => api.aktuell().arg;
  function ziel(v, t) {
    if (!t.length) return v;
    if (t[0] === 'p') return v.p[t[1]] = v.p[t[1]] || {};
    if (t[0] === 'fr') return v.fr[t[1]] = v.fr[t[1]] || {};
    if (t[0] === 'x') return v.x.find(y => y.id === t[1]);
    const f = v.fl.find(y => y.id === t[1]); return f && t[2] === 'l' ? f.l.find(y => y.id === t[3]) : f;
  }
  const NEUTRAL = new Set(['kundeName', 'logo', 'kopf', 'fotoBereich', 'notizen']);
  async function eingabe(el) {
    const pfad = el.dataset.braf, t = pfad.split('.'), f = t.pop(), w = el.type === 'checkbox' ? el.checked : f === 'titel' ? el.value.slice(0, 80) : el.value;
    if (pfad === 'datum' && !w) { api.toast('Ohne Datum geht es nicht, das bisherige bleibt.', 4000); await api.render(); return; }
    if ((el.type === 'date' || el.type === 'month') && ((!w && el.validity.badInput) || (w && w < '1980'))) return;   // Jahr wird noch getippt
    const id = hier(), v = await (NEUTRAL.has(pfad) ? aendern : inhaltAendern)(id, x => { const z = ziel(x, t); if (!z || (z[f] ?? '') === w) return false; z[f] = w; });
    // Nur Berechnetes neu schreiben, die Seite bleibt ruhig
    const setze = (i, h) => { const d = document.getElementById(i); if (d) d.innerHTML = h; };
    if (t[0] === 'f') { const x = v.fl.find(y => y.id === t[1]); if (x) setze(domId('f.' + x.id) + '-erg', bedarfHtml(x)); }
    if (t[0] === 'fr' || f === 'datum') for (const x of fristen(v)) setze(domId('fr.' + x.k), fristStand(x));
    if (f === 'besch') setze('braHelfer', helferHtml(v));
    if (t[0] === 'p' || t[0] === 'x') {   // Sofortmaßnahme und Maßnahme: was Pflicht ist, hängt von Priorität und Sofortmaßnahme ab
      const x = ziel(v, t), m = (n, an) => { const d = document.querySelector(`[data-braf="${t.join('.')}.${n}"]`); if (d) d.dataset.pf = an ? 'P' : ''; };
      if (x) { m('sofort', x.code === 'P1'); m('mass', !str(x.sofort)); }
    }
  }
  async function neuZeichnen(id, p) {
    const v = await DB.get('brand', id), d = document.getElementById(domId(p.k)); if (d) d.outerHTML = punktHtml(p, v, await fotosVon(id), '');
    const i = LISTE_P.findIndex(([g]) => g === p.g), s = document.getElementById('bgs_' + i); if (s) s.innerHTML = grZahl(p.g, v);
    Foto.nachRender && Foto.nachRender();
  }
  function pruefen(v) {
    const L = [], hin = [], l = befunde(v), m = l.filter(x => x.w === 'nio'), name = x => x.punkt || str(x.titel) || 'weitere Feststellung', sel = (x, f) => `[data-braf="${x.ref.startsWith('x.') ? x.ref : 'p.' + x.ref}.${f}"]`;
    const nz = (s, x, t, f) => { if (x.length) L.push({ s, t: `${t}: ${x.map(name).join(', ')}`, z: sel(x[0], f) }); }, hz = (x, t) => { if (x.length) hin.push(`${t}: ${x.map(name).join(', ')}`); };
    const ohne = PUNKTE.filter(p => !(v.p[p.k] || {}).w);
    if (ohne.length) L.push({ s: 'P', t: `${ohne.length} ${ohne.length === 1 ? 'Prüfpunkt' : 'Prüfpunkte'} nicht beurteilt: ${ohne.slice(0, 12).map(p => p.n).join(', ')}${ohne.length > 12 ? ' und weitere' : ''}`, z: '#' + domId(ohne[0].k) });
    nz('P', m.filter(x => !str(x.n)), 'Mangel ohne Beschreibung', 'n'); nz('P', m.filter(x => !str((x.ref.startsWith('x.') ? x : v.p[x.ref]).titel)), 'Mangel ohne Titel', 'titel'); nz('P', m.filter(x => !x.code), 'Mangel ohne Priorität', 'code');
    nz('P', m.filter(x => !str(x.mass) && !str(x.sofort)), 'Mangel ohne Maßnahme', 'mass'); nz('P', m.filter(x => x.code === 'P1' && !str(x.sofort)), 'P1 ohne Sofortmaßnahme', 'sofort');
    nz('F', m.filter(x => !str(x.wer)), 'Mangel ohne Verantwortliche', 'wer'); hz(m.filter(x => !x.frist && x.code !== 'P1'), 'Ohne Frist, gilt als sofort'); hz(l.filter(x => x.w === 'offen' && !str(x.n)), 'Offen ohne Angabe, was fehlt');
    if (!str(v.bereiche)) L.push({ s: 'F', t: 'Begangene Bereiche', z: '[data-braf="bereiche"]' });
    if (!zahlVon(v.besch)) L.push({ s: 'F', t: 'Zahl der Beschäftigten (für die Brandschutzhelfer)', z: '[data-braf="besch"]' });
    const qm = v.fl.find(f => !bedarf(f).qm), gef = v.fl.find(f => !f.gef);
    if (qm) L.push({ s: 'F', t: 'Grundfläche je Bereich (für den Löscherbedarf)', z: `[data-braf="f.${qm.id}.qm"]` });
    if (gef) L.push({ s: 'F', t: 'Brandgefährdung je Bereich', z: `[data-braf="f.${gef.id}.gef"]` });
    // Widersprüche zwischen Rechnung und Beurteilung
    const w = k => (v.p[k] || {}).w, fl = v.fl.filter(f => bedarf(f).qm), helfer = str(v.helfer) === '' ? null : Math.round(zahlVon(v.helfer));
    if (fl.some(f => bedarf(f).fehlt) && w('4_1') === 'io') hin.push('Nach der Berechnung fehlen Löschmitteleinheiten, Punkt 4.1 steht auf i. O.');
    if (helfer !== null && helfer < helferMin(v) && w('1_6') === 'io') hin.push('Weniger Brandschutzhelfer als 5 % der Beschäftigten, Punkt 1.6 steht auf i. O.');
    for (const [k, p] of [['loescher', '4_7'], ['unterw', '1_5'], ['helfer', '1_7'], ['uebung', '2_10']]) if (fristen(v).find(f => f.k === k).stand === 'ueber' && w(p) === 'io') hin.push(`Frist überfällig (${FRISTEN.find(f => f[0] === k)[1]}), Punkt ${VON[p].n} steht auf i. O.`);
    return { luecken: L, hin };
  }
  // Zusatz: Mängel als vor Ort erfasste Feststellungen in den Besuch schreiben, Fotos als Kopie. Erneutes Speichern ersetzt sie.
  async function inBesuch(id) {
    const v = await DB.get('brand', id), b = v.besuchId && await DB.get('besuche', v.besuchId); if (!v.besuchId) return false;
    if (!b || b.status !== 'erfassung') return !!v.inBegehung;
    const l = befunde(v).filter(x => x.w === 'nio'), vor = `br_${v.id}_`, fid = x => vor + x.ref, fotos = await fotosVon(id);
    const bereich = 'Brandschutz', neu = l.map(x => ({ id: fid(x), bereich, notiz: `${str(x.titel) || 'Brandschutzmangel'}. ${str(x.n) || 'Beschreibung offen.'}${str(x.ort) ? ` Ort: ${str(x.ort)}.` : ''}${x.gr ? `\nGrundlage: ${x.gr}` : ''}`, massnahme: [x.sofort, x.mass].map(str).filter(Boolean).join('. ').replace(/([.!?])\. /, '$1 '), wer: str(x.wer), frist: x.code === 'P1' ? '' : x.frist || '', sofort: x.code === 'P1' }));
    // Kopien heißen brk_<Foto>. Ausschnitte, die in der Begehung entstanden sind, gehören nicht dazu und bleiben.
    const alt = (await DB.byIndex('dateien', 'besuch', b.id)).filter(f => f.id.startsWith('brk_') && (f.br === v.id || String(f.fst || '').startsWith(vor))), soll = fotos.filter(f => mitDrive(f) || l.some(x => x.ref === f.ref));
    for (const f of alt) if (!soll.some(x => 'brk_' + x.id === f.id)) await DB.del('dateien', f.id);
    await api.besuchAendern(x => { x.feststellungen = (x.feststellungen || []).filter(y => !String(y.id).startsWith(vor)).concat(neu); x.bereiche = x.bereiche || []; if (neu.length && !x.bereiche.includes(bereich)) x.bereiche.push(bereich); }, b.id);
    for (const f of soll) {
      const da = alt.find(y => y.id === 'brk_' + f.id), mangel = l.some(x => x.ref === f.ref), art = fotoArt(f, v), n = (da && da.nr) || (await api.besuchAendern(x => { x.fotoNr = (x.fotoNr || 0) + 1; }, b.id)).fotoNr;
      const ort = mangel ? bereich : art === 'weitere' ? `${bereich} ${f.bereich || ''}`.trim() : `${bereich} Punkt ${VON[f.ref].n}`;
      const eigen = !mangel && da && da.fst && !da.fst.startsWith(vor);   // in der Begehung selbst zugeordnet: bleibt
      const g = da && da.marken && !f.marken ? da : f;   // Markierung aus der Begehung behalten
      await DB.put('dateien', { id: 'brk_' + f.id, br: v.id, besuchId: b.id, art: 'foto', nr: n, bereich: eigen ? da.bereich : ort, ...(mangel ? { fst: vor + f.ref } : eigen ? { fst: da.fst } : {}), auswahl: mangel || !da || da.auswahl !== false, aufgenommen: f.aufgenommen, blob: g.blob, thumb: g.thumb, mime: f.mime, driveId: null, ...(g.marken ? { marken: g.marken } : {}), ...(g.original ? { original: g.original } : {}) });
    }
    return true;
  }
  async function abschluss(id) {
    await kette; const v = await DB.get('brand', id), k = await DB.get('kunden', v.kundeId);
    if (!k) { api.toast('Kunde ist nicht im Gerät.'); return; }
    if (await Logo.fehlt(v.logo, k)) return;
    const { luecken, hin } = pruefen(v), b = v.besuchId && await DB.get('besuche', v.besuchId); Busy.aus();
    if (v.besuchId && (!b || b.status !== 'erfassung')) hin.push('Die zugehörige Begehung ist schon abgeschlossen oder nicht im Gerät. Neue oder geänderte Mängel und Fotos kommen nicht mehr hinein, die Mängel stehen nur in der Prüfliste und unter Fristen und Mängel');
    if (!(await fotosVon(id)).some(mitDrive)) hin.push('Keine Fotos aufgenommen oder ausgewählt, eine Fotoauswertung ist dann nicht möglich');
    if (!(await Uf.sifa(true))) hin.push(`${Uf.FEHLT}, das Feld bleibt leer`);
    if (!v.sig) hin.push('Keine Unterschrift des Kunden, das Feld bleibt für die Unterschrift auf Papier frei');
    if (!(await Pflicht.fragen(WAS, luecken, { hin, kunde: k, folge: 'Nicht beurteilte Prüfpunkte stehen in der Prüfliste als „nicht geprüft“, fehlende Texte als „offen“. Die Begehung bleibt als unvollständig markiert und lässt sich ergänzen.' }))) return;
    await Vorgang.abschliessen({ was: WAS, sync: () => api.sync({ art: 'brand', id }), render: api.render, toast: api.toast, angekommen: async () => ((await DB.get('brand', id)) || {}).status === 'synchronisiert',
      setzen: async () => { const in_ = b && b.status === 'erfassung' ? await inBesuch(id) : false; await aendern(id, x => { x.pfOffen = Pflicht.vermerk(luecken); x.status = 'bereit'; x.inBegehung = in_; }); } });
  }
  async function aktion(t) {
    const act = t.dataset.act, x = t.dataset.id || ''; if (!act || !act.startsWith('bra')) return false;
    const id = hier(), zeigen = async el => { await api.render(); const d = document.getElementById(el); if (d) d.scrollIntoView({ block: 'start' }); };
    switch (act) {
      case 'braWert': {
        const p = VON[x]; await inhaltAendern(id, v => { const z = v.p[x] = v.p[x] || {}; z.w = z.w === t.dataset.v ? '' : t.dataset.v; if (z.w === 'nio') for (const f of ['titel', 'folge', 'mass', 'stop']) if (!str(z[f])) z[f] = p[f]; });
        await neuZeichnen(id, p); return true;
      }
      case 'braRest': {
        const g = LISTE_P[+x][0]; Busy.aus(); const v0 = await DB.get('brand', id), n = PUNKTE.filter(p => p.g === g && !(v0.p[p.k] || {}).w).length; if (!n) { api.toast('Alle Punkte sind beurteilt.'); return true; }
        if (!confirm(`${n} noch nicht beurteilte ${n === 1 ? 'Punkt' : 'Punkte'} in „${g}“ auf i. O. setzen?\n\nNur bestätigen, wenn du sie geprüft hast.`)) return true;
        await inhaltAendern(id, v => { for (const p of PUNKTE) if (p.g === g && !(v.p[p.k] || {}).w) v.p[p.k] = { ...(v.p[p.k] || {}), w: 'io' }; }); await api.render(); return true;
      }
      case 'braFotoWahl': { const f = await DB.get('dateien', x); f.auswahl = !mitDrive(f); await DB.put('dateien', f); await api.render(); return true; }
      case 'braXNeu': { const n = NEUX(); await inhaltAendern(id, v => { v.x.push(n); }); await zeigen(domId('x.' + n.id)); return true; }
      case 'braFlNeu': await inhaltAendern(id, v => { v.fl.push(flaecheNeu()); }); await api.render(); return true;
      case 'braLoeNeu': await inhaltAendern(id, v => { v.fl.find(f => f.id === x).l.push(loescherNeu()); }); await api.render(); return true;
      case 'braWeg': {
        Busy.aus(); if (!confirm(x[0] === 'x' ? 'Diese Feststellung entfernen?\n\nIhre Fotos bleiben unter „Weitere Fotos“ erhalten.' : 'Eintrag entfernen?')) return true;
        const p = x.split('.'); await inhaltAendern(id, v => { if (p[0] === 'x') v.x = v.x.filter(y => y.id !== p[1]); else if (p[2] === 'l') { const f = v.fl.find(y => y.id === p[1]); f.l = f.l.filter(y => y.id !== p[3]); } else v.fl = v.fl.filter(y => y.id !== p[1]); });
        if (p[0] === 'x') for (const f of await fotosVon(id)) if (f.ref === x) { f.ref = 'frei'; f.bereich = f.bereich || 'Allgemein'; await DB.put('dateien', f); }
        await api.render(); return true;
      }
      case 'braAbschluss': await abschluss(x); return true;
      case 'braOeffnen': {
        const v = await DB.get('brand', x); Busy.aus();
        if (!confirm(`Wieder öffnen?\n\n${v.sig ? 'Die Unterschrift des Kunden wird verworfen, sie gilt nur für den bisherigen Inhalt. ' : ''}${v.docxId ? 'Beim nächsten „Speichern & abgleichen“ ersetzt die neue Fassung die Dateien in Drive.' : ''}`)) return true;
        await aendern(x, y => { y.status = 'entwurf'; y.sig = null; }); await api.render(); return true;
      }
      case 'braWord': { await kette; const v = await DB.get('brand', x), k = await DB.get('kunden', v.kundeId); api.speichern(await word(v, k, true), 'VORSCHAU_' + dateiname(v, 'docx')); api.toast('Vorschau wird heruntergeladen, ohne Unterschriften.'); return true; }
      case 'braLoeschen': {
        await kette; const v = await DB.get('brand', x), ein = (await eintraege())[x], da = ein && ein.weg !== 'weg', q = v || (da && ein); if (!q) { await api.render(); return true; }
        const k = v && await DB.get('kunden', v.kundeId);
        if (!Vorgang.entfernenOk({ was: `${WAS} vom ${api.datumDE(q.datum)} (${k ? k.name : q.kundeName || '?'})`, imDrive: !!da, ueberall: true, zusatz: v && v.inBegehung ? 'Schon übernommene Feststellungen in der normalen Begehung bleiben.' : '' })) return true;
        if (da) await merken(x, { ...ein, weg: 'weg' });
        if (v) { for (const f of await fotosVon(x)) await DB.del('dateien', f.id); await DB.del('brand', x); }
        api.toast('Aus der App entfernt.'); if (hier() === x) location.hash = 'kunde/' + encodeURIComponent(q.kundeId || (k && k.id) || ''); else await api.render(); return true;
      }
    }
    return false;
  }
  // Fotoansicht: Zuordnung zu Mangel oder „Weitere Fotos“ und Ausschnitt als Detailbild
  const NEUX = () => ({ id: DB.id('x'), n: '', titel: '', gr: '', code: '', ort: '', folge: '', sofort: '', mass: '', stop: '', wer: '', frist: '' });
  async function werkzeuge(f) {
    if (f.art !== 'brfoto') return [];
    const v = await DB.get('brand', f.besuchId); if (!v || v.status !== 'entwurf') return [];
    const l = befunde(v).filter(x => x.w === 'nio'), frei = istFrei(f, v), hierP = !frei && !l.some(x => x.ref === f.ref) && VON[f.ref], istM = ref => l.some(x => x.ref === ref);
    return [
      { id: 'ausschnitt', text: 'Ausschnitt', tun: async () => {
        const blob = await Foto.bearbeiten(f, 'ausschnitt'); if (!blob) return false;
        const thumb = await api.verkleinern(blob, 320, 0.7), n = await (istM(f.ref) ? inhaltAendern : aendern)(v.id, x => { x.fotoNr = (x.fotoNr || 0) + 1; }), { original, marken, driveId, dateiname, ...basis } = f;
        await DB.put('dateien', { ...basis, id: DB.id('pf'), nr: n.fotoNr, blob, thumb, mime: 'image/jpeg', driveId: null, ausschnittVon: f.id, auswahl: true });
        api.toast('Ausschnitt als eigenes Detailfoto gespeichert.'); return true;
      } },
      { id: 'zuordnen', wahl: [['frei', frei ? 'Zu Mangel …' : 'keinem Mangel, zu „Weitere Fotos“'], ...(hierP ? [[f.ref, `bei Prüfpunkt ${hierP.n}`]] : []), ['neu', '+ neue Feststellung'], ...l.map(x => [x.ref, `${x.f} ${x.punkt ? x.punkt + ' ' : ''}${(str(x.titel) || 'ohne Titel').slice(0, 34)}`])], wert: frei ? 'frei' : f.ref, tun: async w => {
        let ref = w; if (w === f.ref) return false;
        if (w === 'neu') { const x = NEUX(); x.ort = frei && f.bereich !== 'Allgemein' ? f.bereich || '' : ''; ref = 'x.' + x.id; await inhaltAendern(v.id, y => { y.x.push(x); }); } else if (istM(f.ref) || istM(ref)) await inhaltAendern(v.id, () => {});
        const g = await DB.get('dateien', f.id); if (!g) return true; g.ref = ref; g.auswahl = true; if (ref === 'frei') g.bereich = g.bereich || 'Allgemein'; await DB.put('dateien', g);
        api.toast(ref === 'frei' ? 'Foto steht unter „Weitere Fotos“.' : 'Foto zugeordnet.'); return true;
      } }
    ];
  }
  async function fotoAufnahme(el) {
    const files = [...el.files], ref = el.dataset.brafoto, id = hier(); el.value = ''; await kette;
    const v0 = await DB.get('brand', id), mangel = befunde(v0).some(x => x.w === 'nio' && x.ref === ref);   // nur Mangelfotos stehen in der unterschriebenen Prüfliste
    if (v0.status !== 'entwurf') return;
    for (const file of files) {
      const zeit = await api.aufnahmezeit(file), blob = await api.verkleinern(file, CONFIG.foto.maxKante, CONFIG.foto.qualitaet), thumb = await api.verkleinern(blob, 320, 0.7), v = await (mangel ? inhaltAendern : aendern)(id, x => { x.fotoNr = (x.fotoNr || 0) + 1; });
      await DB.put('dateien', { id: DB.id('pf'), besuchId: id, art: 'brfoto', nr: v.fotoNr, ref, auswahl: true, ...(ref === 'frei' ? { bereich: str(v.fotoBereich) || 'Allgemein' } : {}), aufgenommen: zeit, blob, thumb, mime: 'image/jpeg', driveId: null });
      if (el.dataset.kamera && (await DB.setting('fotoKopie')) !== false) { const k = await DB.get('kunden', v.kundeId); api.speichern(file, `MG-ASI_${v.datum}_Brandschutz_${san(k ? k.name : 'Kunde').replace(/\s+/g, '_')}_${String(v.fotoNr).padStart(3, '0')}.jpg`); }
    }
    api.toast(files.length > 1 ? `${files.length} Fotos gespeichert.` : 'Foto gespeichert.'); await api.render();
  }

  // ---------- Word ----------
  const stamp = v => `${v.datum}_${v.zeit.replace(':', '')}`, dateiname = (v, ext) => `Brandschutzbegehung_${stamp(v)}.${ext}`;
  async function word(v, k, vorschau) {
    const W = Word.Formular, d = Word.dokument(), O = [], DE = api.datumDE, bef = befunde(v), fNr = Object.fromEntries(bef.map(x => [x.ref, x.f])), fotos = await fotosVon(v.id);
    const farbe = (t, f) => ({ t, b: 1, jc: 'center', fill: f ? W.F[f] : '' }), wert = { io: farbe('i. O.', 'gruen'), nio: farbe('n. i. O.', 'rot'), offen: farbe('offen', 'gelb'), entf: { t: 'entfällt', jc: 'center' } };
    await Psa.anfang(d, O, v, k, 'Prüfliste Brandschutzbegehung', '§§ 5 und 10 Arbeitsschutzgesetz, § 4 und Anhang 2.2, 2.3 Arbeitsstättenverordnung, ASR A2.2, ASR A2.3', vorschau);
    O.push(W.daten([['Unternehmen', k.name], ['Anschrift', Psa.adresse(k)], ['Datum, Anlass', `${DE(v.datum)}, ${v.besuchId ? 'Zusatz zur Begehung Arbeitssicherheit' : 'eigenständige Brandschutzbegehung'}`], ['Begangene Bereiche', str(v.bereiche) || 'offen'], ['Begehung durch', `${Psa.PERSON}, ${ROLLE}`], ['Teilgenommen', v.teilnehmer], ['Beschäftigte / Schichten', [v.besch || 'nicht angegeben', v.schichten].filter(Boolean).join(' / ')]]));
    O.push(W.titel('Prüfpunkte'), W.raster([1.1, 6.2, 3.9, 1.7, 4.1], ['Nr.', 'Prüfpunkt', 'Grundlage', 'Ergebnis', 'Bemerkung'], LISTE_P.flatMap(([g]) => [g, ...PUNKTE.filter(p => p.g === g).map(p => { const x = v.p[p.k] || {}; return [p.n, p.q, p.gr, wert[x.w] || farbe('nicht geprüft', 'gelb'), [x.w === 'nio' ? `siehe ${fNr[p.k]}` : str(x.n)].filter(Boolean).join('')]; })])));
    O.push(W.klein(`Ergebnis: i. O. / n. i. O. / offen / entfällt. ${v.besuchId ? 'Die Mängel stehen auch im Bericht der Begehung Arbeitssicherheit.' : 'F-Nummern: Feststellungen unten.'} Die ASR geben Lösungen mit Vermutungswirkung vor. Andere Lösungen mit gleicher Sicherheit sind möglich, der Betrieb muss sie begründen.`));
    const m = bef.filter(x => x.w === 'nio'), z = [];
    for (const x of m) {
      let bild = ''; for (const f of fotos.filter(y => y.ref === x.ref)) { const s = await d.masse(f.blob); bild += Word.par(d.bild(f.blob, s.w, s.h, 3 * 360000, 3.6 * 360000, `Foto ${f.nr}`), { after: 0, jc: 'center' }) + Word.txt(`Foto ${f.nr}`, { sz: 14, after: 0, jc: 'center' }); }
      z.push([{ t: x.f, b: 1 }, `${str(x.titel) || 'ohne Titel'}\n${str(x.n) || 'Beschreibung offen'}${str(x.ort) ? `\nOrt: ${x.ort}` : ''}${str(x.folge) ? `\nFolge: ${x.folge}` : ''}`, [str(x.sofort) ? `Sofort: ${x.sofort}` : x.code === 'P1' ? 'Sofort: offen' : '', str(x.mass)].filter(Boolean).join('\n') || 'offen', `${x.code || 'Priorität offen'}\n${str(x.wer) || 'verantwortlich: offen'}\n${x.frist ? 'bis ' + DE(x.frist) : 'sofort'}`, bild ? { xml: bild } : '']);
    }
    O.push(W.titel('Feststellungen und Maßnahmen'), z.length ? W.raster([1.1, 5.4, 4.6, 2.7, 3.2], ['Nr.', 'Festgestellt', 'Maßnahme', 'Priorität, verantwortlich, Frist', 'Foto'], z) : Word.txt('Keine Mängel festgestellt.'));
    if (z.length) O.push(W.klein('P1 Sofortmaßnahme, P2 hohe Priorität, P3 mittlere Priorität, P4 Verbesserung.'));
    const fl = v.fl.filter(f => bedarf(f).qm);
    if (fl.length) {
      O.push(W.titel('Löscherbedarf (Grundausstattung nach ASR A2.2)'), W.raster([3.3, 2.1, 2.1, 1.5, 2.9, 2.5, 2.6], ['Bereich', 'Grundfläche', 'Brand-gefährdung', 'LE nötig', 'Vorhanden', 'LE angerechnet', 'Ergebnis'], fl.map(f => { const b = bedarf(f);
        return [`${f.name || 'ohne Bezeichnung'}${b.gesch > 1 ? `, ${b.gesch} Geschosse` : ''}`, { t: `${b.qm.toLocaleString('de-DE')} m²`, jc: 'center' }, f.gef || 'nicht beurteilt', { t: String(b.soll), jc: 'center' }, f.l.filter(l => zahlVon(l.n)).map(l => `${l.n} x ${[l.a, l.b].filter(Boolean).join(' ') || 'ohne Angabe'}`).join('\n') || 'keine', { t: String(b.ist), jc: 'center' }, b.fehlt ? farbe(`fehlt: ${b.fehlt} LE`, 'rot') : farbe('reicht', 'gruen')]; })));
      O.push(W.klein(`LE = Löschmitteleinheiten. Es zählt die Brandklasse mit dem kleineren Löschvermögen, Löscher unter 6 LE sind nicht angerechnet, je Geschoss sind mindestens 6 LE nötig.${fl.some(f => f.gef === 'erhöht') ? ' Bei erhöhter Brandgefährdung kommen zusätzliche Maßnahmen nach ASR A2.2 Abschnitt 6.2 hinzu, zum Beispiel ein Löscher nahe am Gefährdungsschwerpunkt. Diese zählen nicht zur Grundausstattung.' : ''}`));
    }
    const min = helferMin(v);
    if (min || str(v.helfer)) O.push(W.titel('Brandschutzhelfer'), Word.txt([min ? `${v.besch} Beschäftigte x 5 % = ${(zahlVon(v.besch) * 0.05).toLocaleString('de-DE', { maximumFractionDigits: 2 })}, mindestens ${min}.` : '', str(v.helferSoll) ? `Vorgeschlagen: ${v.helferSoll}.` : '', str(v.helfer) ? `Vorhanden: ${v.helfer}${str(v.helferOk) ? `, davon mit aktueller Ausbildung: ${v.helferOk}` : ''}.` : '', 'Schichtbetrieb, Abwesenheit und erhöhte Brandgefährdung sind zusätzlich zu berücksichtigen. Die Zahl legt der Betrieb in der Gefährdungsbeurteilung fest.'].filter(Boolean).join(' ')));
    const fr = fristen(v, v.datum).filter(f => f.stand !== 'entf');
    O.push(W.titel('Fristen'), W.raster([4.9, 2.2, 4.6, 2.3, 3.0], ['Was', 'Abstand', 'Quelle', 'Zuletzt', 'Nächster Termin'], fr.map(f => [{ t: f.t, b: 1 }, abstand(f.m), f.quelle, mj(f.letzt) || 'kein Nachweis', f.stand === 'ueber' ? farbe(`überfällig (${mj(f.next)})`, 'rot') : f.stand === 'offen' ? farbe('offen', 'gelb') : mj(f.next)])));
    O.push(Word.txt('Die Begehung gibt den sichtbaren Zustand am Tag der Begehung wieder. Sie ersetzt weder die behördliche Brandverhütungsschau noch ein Brandschutzkonzept. Die Verantwortung für den Brandschutz bleibt beim Unternehmen.', { before: 140, after: 60 }));
    O.push(await Psa.unterschriften(d, v, 'Unternehmen (Prüfliste erhalten)', `Begehung durch (${ROLLE})`, vorschau, false));
    return d.fertig(O, `Prüfliste Brandschutz, ${k.name}, ${DE(v.datum)}`, { formular: 1, sz: 22, kopf: [Kopf.art(v.kopf), 'Brandschutz | Prüfliste Begehung'] });
  }

  // ---------- Abgleich ----------
  // Feststellungen im Datenmodell des Berichts V5; Fotos mit Dateinamen
  const modell = (v, fotos) => befunde(v).map((x, i) => ({ nr: String(i + 1).padStart(2, '0'), punkt: x.punkt, fotos: fotos.filter(f => f.ref === x.ref).map(f => f.dateiname), ort: str(x.ort), titel: str(x.titel).slice(0, 80), feststellung: str(x.n), bewertung: str(x.folge), grundlage: x.gr, code: x.code, sofort: str(x.sofort), dauerhaft: str(x.mass), stop: x.stop || '', verantwortlich: str(x.wer), frist: x.frist || '', status: 'offen' }));
  const eintrag = v => ({ zeit: v.zeit, zusatz: !!v.besuchId, inBegehung: !!v.inBegehung, p: Object.fromEntries(PUNKTE.map(p => [p.k, (v.p[p.k] || {}).w || ''])), maengel: befunde(v).filter(x => x.w === 'nio').map(x => ({ ref: x.ref, titel: str(x.titel) || 'ohne Titel', text: str(x.n) || 'Beschreibung offen', mass: [x.sofort, x.mass].map(str).filter(Boolean).join('; '), code: x.code, wer: str(x.wer), frist: x.frist || '' })),
    fristen: fristen(v).filter(f => f.stand !== 'entf').map(f => ({ k: f.k, t: f.t, bis: f.bis })), basis: { fl: v.fl, fr: v.fr, bereiche: v.bereiche, besch: v.besch, schichten: v.schichten, helfer: v.helfer, helferOk: v.helferOk, helferSoll: v.helferSoll } });
  async function abgleich(kundenOrdner, appDir, nurId) {
    const offen = (await DB.all('brand')).filter(v => v.status === 'bereit' && (!nurId || v.id === nurId)), fehler = []; let n = 0, i = 0;
    for (const v of offen) {
      Busy.text(`Abgleich: ${WAS} ${++i} von ${offen.length} …`);
      try {
        const k0 = await DB.get('kunden', v.kundeId); if (!k0) throw new Error('Kunde nicht im Gerät');
        await Uf.sifa(true);
        const kid = await kundenOrdner(k0), k = await DB.get('kunden', k0.id) || k0, o2 = `${v.datum}_${WAS}`, dir = v.ablage ? v.ablage.ordnerId : await Drive.ensureFolder(o2, await Drive.ensureFolder(ORDNER, kid));
        const ablage = v.ablage || { pfad: `${await Dateien.kundenPfad(k)}/${ORDNER}/${o2}`, ordnerId: dir }, kunde = { typ: k.typ, nr: k.nr || null, myasiId: k.typ === 'asd' ? k.myasiId || null : null, name: k.name }, fotos = (await fotosVon(v.id)).filter(f => mitDrive(f) || fotoArt(f, v) === 'mangel'), fN = Object.fromEntries(befunde(v).map(x => [x.ref, x.f]));
        let fDir = null, j = 0;
        for (const f of fotos) {
          const name = `Foto_${String(f.nr).padStart(3, '0')}_${stamp(v)}${fN[f.ref] ? '_' + fN[f.ref] : fotoArt(f, v) === 'pruefpunkt' ? '_Punkt_' + f.ref.replace('_', '-') : ''}.jpg`; j++; if (f.driveId && f.dateiname === name) continue;
          Busy.text(`Abgleich: ${WAS}, Foto ${j} von ${fotos.length} …`); fDir = fDir || await Drive.ensureFolder('Fotos', dir);
          f.driveId = await Drive.upload(name, 'image/jpeg', f.blob, fDir, f.driveId || undefined); f.dateiname = name; await DB.put('dateien', f); n++;
        }
        const docxId = await Drive.upload(dateiname(v, 'docx'), DOCX, await word(v, k), dir, v.docxId || undefined); await aendern(v.id, x => { x.docxId = docxId; x.ablage = ablage; });
        let pdfId = v.pdfId || null, pdfFehler = null;
        if (pdfId) try { Busy.text(`Abgleich: ${WAS}, PDF erneuern …`); pdfId = await Drive.upload(dateiname(v, 'pdf'), 'application/pdf', await Drive.pdfAusWord(docxId, appDir), dir, v.pdfId || undefined); } catch (err) { console.warn('PDF', err); pdfFehler = err.message || String(err); }
        const { sig, ...inhalt } = v, daten = { format: 'mg-asi-brandschutzbegehung/1', app: CONFIG.appVersion, kopf: Kopf.art(v.kopf), kunde: { ...kunde, anschrift: Psa.adresse(k) }, datum: v.datum, unterschriebenAm: sig ? sig.am : null, dokument: { docxId, pdfId }, ablage: { ...ablage, kundenordnerId: kid }, begehung: inhalt,
          bericht: { kopf: { teilnehmer: v.teilnehmer, bereiche: v.bereiche, notizen: v.notizen || '', gesamt: v.gesamt, positiv: String(v.positiv || '').split('\n').map(str).filter(Boolean) }, feststellungen: modell(v, fotos) }, loescherbedarf: v.fl.filter(f => bedarf(f).qm).map(f => ({ name: f.name, gefaehrdung: f.gef, ...bedarf(f) })), fristen: fristen(v), fotos: fotos.map(f => ({ nr: f.nr, ref: f.ref, art: fotoArt(f, v), punkt: (VON[f.ref] || {}).n || '', bereich: f.bereich || '', datei: f.dateiname, aufgenommen: f.aufgenommen, driveId: f.driveId, ...(f.marken ? { markiert: true } : {}) })), uebertragen: jetzt() };
        const jsonId = await Drive.upload(dateiname(v, 'json'), 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, v.jsonId || undefined);
        await aendern(v.id, x => { x.jsonId = jsonId; });
        let auftrag = v.auftragAngelegt || '';
        if (!v.besuchId && !auftrag) {
          const am = jetzt(), a = { format: 'mg-asi-auftrag/1', id: DB.id('a'), typ: 'brandschutzbericht', erstellt: am, status: 'offen', kunde, brandschutz: { id: v.id, fileId: jsonId, datum: v.datum, ordnerId: dir, prueflisteDocx: docxId },
            hinweis: 'Vorgehen nach ANWEISUNG_brandschutzbericht.md (_Module/11_Brandschutz/00_Anweisung): Bericht im Layout V5 mit brandschutz_bericht.py aus der JSON-Datei erzeugen. JEDES Foto der JSON-Datei ansehen und auswerten, auch Fotos ohne Mangel (art „pruefpunkt“ und „weitere“). Prioritäten und Feststellungen von Marco nicht ändern, weitere auf Fotos erkennbare Mängel nur als Vorschlag kennzeichnen. Zuerst Entwurf ohne Unterschrift, Endfassung erst nach Freigabe.', kopf: Kopf.art(v.kopf),
            regeln: ['Nichts nach myASI übertragen.', 'Nichts erfinden, Unsicheres als nicht verifiziert kennzeichnen.'], ergebnis: null };
          await Drive.upload(`Auftrag_${am.slice(0, 10)}_brandschutzbericht_${san(k.nr || k.name)}_${a.id}.json`, 'application/json', new Blob([JSON.stringify(a, null, 2)], { type: 'application/json' }), await Drive.ensureFolder('auftraege', appDir)); auftrag = am;
          await aendern(v.id, x => { x.auftragAngelegt = auftrag; });
        }
        await merken(v.id, { kundeId: k.id, kunde: api.kSchl(k), kundeName: k.name, datum: v.datum, docxId, pdfId, jsonId, ordnerId: dir, ...eintrag(v) });
        await aendern(v.id, x => { Object.assign(x, { docxId, pdfId, pdfFehler, jsonId, ablage }); if (x.status === 'bereit') { x.status = 'synchronisiert'; x.syncAm = jetzt(); } }); n++;
      } catch (err) { console.error(WAS, err); fehler.push(`${WAS} vom ${api.datumDE(v.datum)}: ${err.message || err}`); }
    }
    n += await laden(appDir);
    if (fehler.length) throw new Error(fehler.join('; '));
    return n;
  }
  // Für Fristen und Mängel (js/fri.js): Begehungen je Kunde, neueste zuerst
  async function stand() { const l = await alle(); return k => l.filter(x => gehoert(x, k)); }

  function init(a) {
    api = a; Foto.werkzeuge.push(werkzeuge);
    Uf.quelle('brand', {
      async kopf(id) { await kette; const v = await DB.get('brand', id), k = await DB.get('kunden', v.kundeId) || {}, l = befunde(v).filter(x => x.w === 'nio'); return [`<b>${WAS}</b> · ${e(k.name)} · ${api.datumDE(v.datum)}<br><span>${l.length} ${l.length === 1 ? 'Mangel' : 'Mängel'}. Bestätigt wird, dass die Prüfliste erhalten wurde.</span>`, `Unterschrift (Kunde)${v.kundeName ? ': ' + e(v.kundeName) : ''}`]; },
      setzen: (id, sig) => aendern(id, v => { v.sig = sig; })
    });
    const fehler = err => { console.error(err); api.toast(err.message || String(err), 6000); }, warte = new WeakMap();
    document.addEventListener('change', ev => {
      const el = ev.target; if (!el.matches) return;
      if (el.matches('input[data-brafoto]') && el.files.length) Busy.lauf('Foto wird gespeichert …', fotoAufnahme(el)).catch(fehler);
      else if (el.matches('[data-braf]')) { clearTimeout(warte.get(el)); eingabe(el).catch(fehler); }
    });
    document.addEventListener('input', ev => {   // Texte schon während der Eingabe sichern
      const el = ev.target; if (!el.matches || !el.matches('input[type=text][data-braf],textarea[data-braf]')) return;
      clearTimeout(warte.get(el)); warte.set(el, setTimeout(() => { if (el.isConnected) eingabe(el).catch(() => {}); }, 600));
    });
  }
  return { teile: { befunde, fotosVon, ROLLE, warten: () => kette }, views, aktion, init, kundenBlock, besuchBlock, hinweis, abgleich, uebersicht: laden, offenAnzahl, stand, _test: { leSoll, bedarf, helferMin, fristen, pruefen, befunde, word, PUNKTE } };
})();
