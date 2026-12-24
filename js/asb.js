// SiGeKo, Unterpunkt „Asbest“ (Marco 23.12.2026): Prüfung und Arbeitsplan je Tätigkeit mit Asbest auf einer Baustelle.
// Quellen (Wissensdatenbank, gelesen 23.12.2026): GefStoffV §§ 5a, 11, 11a, 25, Anhang I Nr. 3; TRGS 519 (Fassung 28.2.2025);
// Überleitungshilfe TRGS 519 (Dezember 2024); BMAS-Musterformulare zur Anzeige (Mai 2026).
// Die App ersetzt weder die Anzeige noch die Musterformulare und sendet nichts an Behörden.
const Asb = (() => {
  const RISIKO = [['niedrig', 'niedriges Risiko (unter 10.000 F/m³)'], ['mittel', 'mittleres Risiko (10.000 bis 100.000 F/m³)'], ['hoch', 'hohes Risiko (über 100.000 F/m³)']];
  // Zuordnung nach der Überleitungshilfe: [Schlüssel, Tätigkeit, Risikobereich, Qualifikationsstufe, Fundstelle]
  const ZUORDNUNG = [
    ['em', 'anerkanntes emissionsarmes Verfahren', 'niedrig', 'Q1 (Aufsicht Q1 oder Q1E)', 'GefStoffV § 2 Abs. 4c; TRGS 519 Nr. 15'],
    ['ge', 'Tätigkeit mit geringer Exposition', 'niedrig', 'Q1 (Aufsicht Q1 oder Q1E)', 'TRGS 519 Nr. 15'],
    ['sg', 'schwach gebundene Asbestprodukte entfernen oder sanieren', 'hoch', 'Q3', 'TRGS 519 Nr. 14'],
    ['gu', 'schwach gebundene Asbestprodukte, Arbeiten geringen Umfangs', 'mittel', 'Q2', 'TRGS 519 Nr. 14.4'],
    ['azf', 'Asbestzement im Freien', 'mittel', 'Q2', 'TRGS 519 Nr. 16.2'],
    ['azg', 'Asbestzement im Freien, geringer Umfang (unter 100 m²)', 'mittel', 'Q2', 'TRGS 519 Nr. 16.2'],
    ['azi', 'Asbestzement in Innenräumen, zerstörungsfreier Ausbau', 'niedrig', 'Q1', 'TRGS 519 Nr. 16.3'],
    ['rohr', 'einzelnes Asbestzementrohr durch Brechen trennen', 'mittel', 'Q2', 'TRGS 519 Nr. 16.3'],
    ['saeg', 'Asbestzement in Innenräumen sägen, bohren, schneiden', 'hoch', 'Q3', 'TRGS 519 Nr. 16.3 und 14'],
    ['iaz', 'Instandhaltung an Asbestzement', 'niedrig', 'Q1', 'TRGS 519 Nr. 17.2'],
    ['idi', 'Instandhaltung an Dichtungen und Packungen', 'mittel', 'Q2', 'TRGS 519 Nr. 17.3'],
    ['ibr', 'Instandhaltung an Bremsen und Kupplungen', 'mittel', 'Q2', 'TRGS 519 Nr. 17.4'],
    ['x', 'keine Zuordnung, eigene Ermittlung', '', '', '']
  ];
  const ART = [['abbruch', 'Abbruch (vollständiges Entfernen, auch von Teilflächen)'], ['trennung', 'Sanierung: räumliche Trennung'], ['sofort', 'Sanierung: Sofortmaßnahme zur vorläufigen Sicherung'], ['wartung', 'Instandhaltung: Wartung und Inspektion'],
    ['funktional', 'Instandhaltung: funktionale Instandhaltung'], ['erkundung', 'technische Erkundung, Probenahme'], ['sonst', 'sonstige Tätigkeit']];
  const JN = [['ja', 'ja'], ['nein', 'nein']];
  const plus = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const de = s => s.split('-').reverse().join('.');
  const zuo = d => ZUORDNUNG.find(z => z[0] === d.zuordnung) || [];
  const inst = d => ['wartung', 'funktional'].includes(d.art);
  const messRisiko = n => n < 10000 ? 'niedrig' : n <= 100000 ? 'mittel' : 'hoch';

  // Pflichten aus Risikobereich, Art und Zeitraum: [Pflicht, Ergebnis, Grundlage, Stufe ''|ok|warn]
  function pflichten(d) {
    const out = [], r = d.risiko, mess = String(d.mess ?? '').trim() === '' ? null : Number(d.mess);
    if (mess !== null && mess < 1000) return [['Anforderungen nach § 11a Abs. 1 bis 5', 'nicht anzuwenden, Exposition unter 1.000 F/m³ angegeben. Staubmindernde Maßnahmen nach Anhang I Nr. 2.3 sind zu ergreifen, die Ermittlung ist zu belegen.', 'GefStoffV § 11a Abs. 6', 'ok']];
    if (!r) return [['Pflichten', 'erst nach Festlegung des Risikobereichs ableitbar', 'GefStoffV § 11a Abs. 1 Nr. 5', 'warn']];
    if (r === 'hoch') out.push(['Zulassung des Betriebs', 'erforderlich, befristet auf höchstens 6 Jahre. Sie schließt die Genehmigung für Abbrucharbeiten ein. Ältere Zulassungen gelten längstens bis 05.12.2028 fort.', 'GefStoffV § 11a Abs. 3, 4a, § 25 Abs. 8', 'warn']);
    else if (d.art === 'abbruch') out.push(['Genehmigung für Abbrucharbeiten', 'erforderlich und seit Ablauf des 19.12.2026 nachzuweisen. Sie wird mit der unternehmensbezogenen Anzeige angefordert und gilt 4 Wochen nach Eingang als erteilt, wenn die Behörde keine Einwände erhebt.', 'GefStoffV § 11a Abs. 4a, § 25 Abs. 9, Anhang I Nr. 3.5 Abs. 2a', 'warn']);
    else out.push(['Zulassung oder Genehmigung', d.art ? 'nach den Angaben nicht erforderlich' : 'Art der Tätigkeit fehlt', 'GefStoffV § 11a Abs. 3, 4a', d.art ? 'ok' : 'warn']);
    out.push(['Anzeige', { niedrig: 'unternehmensbezogen (BMAS-Musterformular 1.1), Wiederholung spätestens nach 6 Jahren. Für anerkannte emissionsarme Verfahren können bekannt gegebene Regeln zusätzlich Ort und Zeit verlangen.',
      mittel: 'unternehmensbezogen (Musterformular 1.1), bei wechselnden Arbeitsstätten zusätzlich Ort, Beginn und Dauer (Musterformular 1.2)', hoch: 'bei wechselnden Arbeitsstätten objektbezogen mit Ort, Beginn und Dauer sowie Kopie der Zulassung (Musterformular 1.3)' }[r], 'GefStoffV § 11a Abs. 4, Anhang I Nr. 3.5', 'warn']);
    const bis = d.von ? plus(d.von, -7) : '';
    out.push(['Frist der Anzeige', !bis ? 'spätestens eine Woche vor Beginn, Beginn fehlt noch' : `spätestens am ${de(bis)} (eine Woche vor Beginn)${d.anzeigeAm ? d.anzeigeAm > bis ? `, eingetragen: ${de(d.anzeigeAm)}, verspätet` : `, eingetragen: ${de(d.anzeigeAm)}` : ''}`, 'GefStoffV § 11a Abs. 4', bis && d.anzeigeAm && d.anzeigeAm <= bis ? 'ok' : 'warn']);
    out.push(['Arbeitsplan', d.zuordnung === 'em' ? 'die Beschreibung des anerkannten emissionsarmen Verfahrens kann den Arbeitsplan ersetzen' : 'erforderlich, Bestandteil der Gefährdungsbeurteilung', 'GefStoffV § 11a Abs. 1 Nr. 6, Anhang I Nr. 3.2', '']);
    out.push(['Verantwortliche Person', 'mit Sachkunde nach Anhang I Nr. 3.7, Geltung 6 Jahre. Sachkunde und Fachkunde der Beschäftigten sind bis 05.12.2027 nachzuweisen.', 'GefStoffV § 11a Abs. 5 Nr. 1 und 3, § 25 Abs. 5', '']);
    out.push(['Aufsichtführende Person', `weisungsbefugt, mit Sachkunde, während der Arbeiten ständig vor Ort${zuo(d)[3] ? `. Qualifikation nach Überleitungshilfe: ${zuo(d)[3]}` : ''}. Übergangsregelung bis 05.12.2027, wenn die Tätigkeit vorher ohne sachkundige Aufsicht zulässig war.`, 'GefStoffV § 11a Abs. 5 Nr. 2, § 25 Abs. 6', '']);
    if (d.art === 'trennung') out.push(['Räumliche Trennung', 'nur, wenn vollständiges Entfernen technisch nicht möglich ist. Kennzeichnen und dokumentieren, wo asbesthaltiges Material verbleibt.', 'GefStoffV § 11 Abs. 2 Nr. 2, Abs. 4', 'warn']);
    if (d.art === 'sofort') out.push(['Sofortmaßnahme', 'nur, wenn das vollständige Entfernen nicht sofort möglich ist und unverzüglich eingeleitet wird', 'GefStoffV § 11 Abs. 2 Nr. 2', 'warn']);
    if (inst(d)) out.push(['Zulässigkeit der Instandhaltung', r === 'hoch' ? 'nicht zulässig im Bereich hohen Risikos' : 'nur, wenn das Material seine Funktion noch erfüllt, erkennbar bleibt und ein späteres Entfernen nicht erheblich erschwert wird', 'GefStoffV § 11 Abs. 5', 'warn']);
    return out;
  }
  // Baujahr und Baubeginn (§ 5a Abs. 2, § 11a Abs. 1 GefStoffV)
  function baujahr(d) {
    const j = Number(d.baujahr);
    if (d.baubeginn) return d.baubeginn > '1993-10-31' ? 'Baubeginn nach dem 31.10.1993: In der Regel kann vermutet werden, dass kein Asbest vorhanden ist. Für bestimmte Erzeugnisse galten längere Übergangsfristen (Anhang I Nr. 3.8 GefStoffV).' : 'Baubeginn bis 31.10.1993: Mit Asbest ist zu rechnen, solange kein Befund vorliegt.';
    if (!j) return 'Baujahr fehlt. Der Veranlasser muss es der ausführenden Firma schriftlich oder elektronisch mitteilen (§ 5a Abs. 2 GefStoffV).';
    if (j >= 1993 && j <= 1996) return 'Baujahr 1993 bis 1996: Der Veranlasser muss das Datum des Baubeginns mitteilen, sofern bekannt (§ 5a Abs. 2 GefStoffV).';
    return j < 1993 ? 'Baujahr vor 1993: Mit Asbest ist zu rechnen, solange kein Befund vorliegt.' : 'Baujahr nach 1996: In der Regel kann vermutet werden, dass kein Asbest vorhanden ist (§ 11a Abs. 1 GefStoffV).';
  }
  function pruefen(b, f) {
    const d = f.d, w = [], z = zuo(d), mess = String(d.mess ?? '').trim();
    if (z[2] && d.risiko && z[2] !== d.risiko) w.push(`Risikobereich „${d.risiko}“ weicht von der Überleitungshilfe ab (${z[2]}). Begründung unter „Grundlage“ eintragen.`);
    if (mess && d.risiko && messRisiko(Number(mess)) !== d.risiko) w.push(`Faserkonzentration ${mess} F/m³ passt nicht zum gewählten Risikobereich (rechnerisch ${messRisiko(Number(mess))}).`);
    if (inst(d) && d.risiko === 'hoch') w.push('Instandhaltungsarbeiten im Bereich hohen Risikos sind nicht zulässig (§ 11 Abs. 5 GefStoffV).');
    if (d.ueberdecken === 'ja') w.push('Überdecken, Überbauen oder Aufständern an Asbestzementdächern, Wand- und Deckenverkleidungen oder asbesthaltigen Bodenbelägen ist verboten (§ 11 Abs. 3 GefStoffV).');
    if (d.von && d.bis && d.von > d.bis) w.push('Ende liegt vor dem Beginn.');
    if (d.von) { const bis = plus(d.von, -7); if (d.anzeigeAm && d.anzeigeAm > bis) w.push(`Anzeige am ${de(d.anzeigeAm)} liegt nach der Frist ${de(bis)}.`); else if (!d.anzeigeAm && bis < new Date().toLocaleDateString('sv-SE')) w.push(`Frist für die Anzeige (${de(bis)}) ist abgelaufen, keine Anzeige eingetragen.`); }
    if (d.risiko === 'hoch' && d.u_zul !== 'ja') w.push('Zulassung der Firma ist nicht als vorliegend eingetragen.');
    if (d.art === 'abbruch' && ['niedrig', 'mittel'].includes(d.risiko) && d.u_gen !== 'ja' && d.u_zul !== 'ja') w.push('Genehmigung (oder Zulassung) der Firma ist nicht als vorliegend eingetragen.');
    if (d.risiko === 'hoch' && (d.psaAtem || []).some(x => x.startsWith('FFP2'))) w.push('FFP2 ist nach dem Musterformular nur bei niedrigem oder mittlerem Risiko vorgesehen.');
    const fehlt = NACHWEISE.filter(([k]) => d['u_' + k] === 'fehlt').map(x => x[1]); if (fehlt.length) w.push(`Unterlagen fehlen: ${fehlt.join(', ')}`);
    return w;
  }

  const NACHWEISE = [['zul', 'Zulassung der Firma (hohes Risiko)'], ['gen', 'Genehmigung für Abbrucharbeiten (niedriges oder mittleres Risiko)'], ['anz', 'Kopie der Anzeige mit Eingangsnachweis'], ['gb', 'Gefährdungsbeurteilung mit Arbeitsplan'], ['sk', 'Sachkundenachweis verantwortliche Person'],
    ['ska', 'Qualifikationsnachweis aufsichtführende Person'], ['fk', 'Nachweis der Fachkunde der Beschäftigten'], ['vor', 'Nachweis der arbeitsmedizinischen Vorsorge'], ['ba', 'Betriebsanweisung und Unterweisungsnachweis'], ['ent', 'Entsorgungsweg und Entsorgungsnachweis'], ['fre', 'Freigabeprotokoll nach Abschluss']];
  const flach = l => l.map(([k, t]) => ({ k: 'u_' + k, t, art: 's' }));
  const tab = d => pflichten(d).map(([a, t, g, s]) => `<tr><td>${a}<br><span class="mut">${g}</span></td><td>${s === 'warn' ? '<span class="badge warn">beachten</span> ' : s === 'ok' ? '<span class="badge ok">in Ordnung</span> ' : ''}${t}</td></tr>`).join('');

  const abschnitte = [
    { t: '1 Tätigkeit und Beteiligte', felder: [{ k: 'titel', t: 'Bezeichnung der Tätigkeit', art: 'z', pflicht: 1, ph: 'z. B. Ausbau Rohrisolierung Heizungskeller' }, { k: 'bereich', t: 'Bereich auf der Baustelle', art: 'z', pflicht: 1 },
      { k: 'art', t: 'Art der Tätigkeit (§ 11 Abs. 2 GefStoffV)', art: 'w', opt: ART, pflicht: 1 }, { k: 'beschreibung', t: 'Beschreibung der Tätigkeit', pflicht: 1 },
      { k: 'firmaId', t: 'Ausführende Firma', art: 'f', pflicht: 1 }, { k: 'verantwortlich', t: 'Verantwortliche Person (Sachkunde)', art: 'z', pflicht: 1 }, { k: 'aufsicht', t: 'Aufsichtführende Person vor Ort', art: 'z', pflicht: 1 },
      { k: 'anzahl', t: 'Anzahl der Beschäftigten', art: 'n' }, { k: 'von', t: 'Beginn', art: 'd', pflicht: 1 }, { k: 'bis', t: 'Ende', art: 'd', pflicht: 1 }, { k: 'behoerde', t: 'Zuständige Behörde', art: 'z', pflicht: 1 }] },
    { t: '2 Informationen des Veranlassers und Befund', fotos: [['fundstelle', 'Fundstelle'], ['material', 'Material und Zustand'], ['probe', 'Probenahmestelle']], html: (b, f) => `<div class="hint">${baujahr(f.d)}</div>`, doc: ({ f, txt }) => [txt(baujahr(f.d))], felder: [{ k: 'baujahr', t: 'Baujahr des Objekts', art: 'n', pflicht: 1 }, { k: 'baubeginn', t: 'Baubeginn (nötig bei Baujahr 1993 bis 1996)', art: 'd' },
      { k: 'info', t: 'Übergebene Unterlagen zur Bau- und Nutzungsgeschichte', ph: 'Schadstoffkataster, Pläne, Gutachten, Datum der Übergabe' }, { k: 'material', t: 'Asbesthaltiges Material', pflicht: 1, ph: 'z. B. Spritzasbest, Asbestzement, Fliesenkleber, Bodenbelag' }, { k: 'menge', t: 'Menge oder Fläche', art: 'z' },
      { k: 'bindung', t: 'Bindung', art: 'w', opt: [['schwach', 'schwach gebunden'], ['fest', 'fest gebunden'], ['unklar', 'nicht geklärt']] }, { k: 'zustand', t: 'Zustand, Beschädigungen' }, { k: 'befund', t: 'Analyse', pflicht: 1, ph: 'Probe, Labor, Datum, Ergebnis; sonst „nicht untersucht“' },
      { k: 'ueberdecken', t: 'Wird Asbestmaterial überdeckt, überbaut oder aufgeständert?', art: 'w', opt: JN }] },
    { t: '3 Risikobereich', hin: 'Die Zuordnung folgt der Überleitungshilfe zur TRGS 519 vom Dezember 2024. Sie gilt nur, wenn genau das beschriebene Verfahren eingehalten wird, und nicht für Tätigkeiten aus der Exposition-Risiko-Matrix. Den Risikobereich legt der Arbeitgeber fest.',
      html: (b, f) => { const z = zuo(f.d); return z[2] ? `<p>Vorschlag: <b>${z[2]}es Risiko</b> <span class="mut">(${z[4]})</span></p>` : ''; },
      felder: [{ k: 'zuordnung', t: 'Tätigkeit nach TRGS 519', art: 'w', opt: ZUORDNUNG.map(z => [z[0], z[1]]) }, { k: 'mess', t: 'Ermittelte Faserkonzentration in F/m³ (falls bekannt)', art: 'n' }, { k: 'risiko', t: 'Festgelegter Risikobereich', art: 'w', opt: RISIKO, pflicht: 1 },
        { k: 'grundlage', t: 'Grundlage der Festlegung', pflicht: 1, ph: 'Überleitungshilfe, Exposition-Risiko-Matrix Nr., Messbericht vom' }] },
    { t: '4 Pflichten und Fristen', html: (b, f) => `<table class="kv"><tbody>${tab(f.d)}</tbody></table>`, doc: ({ f, tabelle }) => [tabelle([2300, 4900, 2438], ['Pflicht', 'Ergebnis nach den Angaben', 'Grundlage'], pflichten(f.d).map(([a, t, g]) => [{ t: a, b: 1 }, t, g]))],
      felder: [{ k: 'anzeigeAm', t: 'Anzeige bei der Behörde eingegangen am', art: 'd' }] },
    { t: '5 Nachweise der ausführenden Firma', felder: flach(NACHWEISE) },
    { t: '6 Arbeitsplan', fotos: [['abschottung', 'Abschottung']], hin: 'Inhalte nach Anhang I Nr. 3.2 GefStoffV und dem BMAS-Musterformular 1.4. Der Arbeitsplan ist Aufgabe der ausführenden Firma.', felder: [
      { k: 'verfahren', t: 'Arbeitsverfahren', art: 'w', pflicht: 1, opt: [['201-012', 'emissionsarmes Verfahren nach DGUV Information 201-012'], ['behoerde', 'behördlich anerkanntes emissionsarmes Verfahren'], ['sonst', 'sonstiges Verfahren']] }, { k: 'verfahrenText', t: 'Beschreibung oder Kurzbezeichnung des Verfahrens (z. B. BT-Nummer), Arbeitsmittel', pflicht: 1 },
      { k: 'tech', t: 'Technische Maßnahmen', art: 'm', pflicht: 1, opt: ['Anfeuchten', 'faserbindende Mittel', 'staubarme Bearbeitungssysteme', 'Industriestaubsauger oder Entstauber für Asbest', 'Luftreiniger', 'raumlufttechnische Anlage mit Abluftfilterung', 'Unterdruckhaltung', 'Sicherung gegen Ab- und Durchsturz'] },
      { k: 'abschottung', t: 'Abgrenzung, Abschottung, Schleusen', art: 'm', pflicht: 1, opt: ['Arbeitsbereich abgegrenzt und gekennzeichnet', 'staubdichte Abschottung', 'Personenschleuse 1 Kammer', 'Personenschleuse 2 Kammern', 'Personenschleuse 3 Kammern', 'Personenschleuse 4 Kammern', 'Materialschleuse 1 Kammer', 'Materialschleuse 2 Kammern'] },
      { k: 'hygiene', t: 'Hygiene', art: 'm', pflicht: 1, opt: ['Waschgelegenheit', 'Dusche', 'getrennte Aufbewahrung von Arbeits- und Straßenkleidung', 'Sozialbereich', 'geregelte Reinigung der Arbeitskleidung'] },
      { k: 'orga', t: 'Organisatorische Maßnahmen', art: 'm', pflicht: 1, opt: ['Betriebsanweisung', 'Unterweisung vor Beginn', 'arbeitsmedizinische Vorsorge veranlasst', 'Notfallregelung', 'andere Firmen informiert, Zutritt geregelt', 'keine Arbeiten anderer Firmen im Bereich'] },
      { k: 'psaAtem', t: 'Atemschutz', art: 'm', pflicht: 1, opt: ['FFP2', 'FFP3, höchstens 2 Stunden je Schicht', 'Halbmaske mit P2', 'Halbmaske mit P3', 'Vollmaske mit P3', 'Vollmaske mit Gebläse und P3'] }, { k: 'psa', t: 'Weitere Schutzausrüstung', art: 'm', opt: ['Schutzanzug Kategorie III Typ 5/6', 'Mehrweg-Schutzanzug', 'Schutzhandschuhe', 'abwaschbare Schutzschuhe oder Überschuhe'] },
      { k: 'abfall', t: 'Abfall', art: 'm', pflicht: 1, opt: ['staubdicht verpackt und gekennzeichnet', 'mit Bindemittel behandelt', 'verfestigt', 'Übergabe an zugelassenen Entsorger'] }, { k: 'freigabe', t: 'Freigabe nach Abschluss', art: 'w', pflicht: 1, opt: [['v', 'visuelle Kontrolle'], ['vl', 'visuelle Kontrolle und mehrfacher Raumluftwechsel'], ['fm', 'Freimessung']] },
      { k: 'freigabeText', t: 'Freigabe durch, Hinweise zur Reinigung' }] },
    { t: '7 Koordination auf der Baustelle', felder: [{ k: 'koord', t: 'Abstimmung mit anderen Firmen, Sperrzeiten, Zutritt', pflicht: 1 }, { k: 'dritte', t: 'Schutz Dritter (Nutzer, Nachbarn, Öffentlichkeit)' }, { k: 'fund', t: 'Verhalten bei unerwartetem Fund', ph: 'Arbeiten einstellen, Bereich sperren, Bauleitung und Koordinator informieren, untersuchen lassen' }] }
  ];
  const { views } = Fach.typ({ typ: 'asb', name: 'Asbest', neu: '+ Tätigkeit mit Asbest', datei: 'Asbest', ordner: 'Asbest', docTitel: 'Tätigkeit mit Asbest: Prüfung und Arbeitsplan', abschnitte, teile: {}, pruefen, anhang2: () => '2',
    einleitung: 'Je Tätigkeit mit Asbest: Befund, Risikobereich, Pflichten und Fristen, Nachweise der Firma und Arbeitsplan.',
    rolle: 'Anzeige, Zulassung, Gefährdungsbeurteilung und Arbeitsplan sind Pflichten der ausführenden Firma. Diese Unterlage dient der Prüfung und Koordination.',
    rolleDoc: 'Diese Unterlage dient der Prüfung und Koordination. Anzeige, Zulassung oder Genehmigung, Gefährdungsbeurteilung und Arbeitsplan bleiben Pflichten der ausführenden Firma (§ 11a GefStoffV). Für die Anzeige sind die Musterformulare oder das Verfahren der zuständigen Behörde zu verwenden.',
    quellen: 'GefStoffV §§ 5a, 11, 11a, 25 und Anhang I Nr. 3; TRGS 519 (Fassung 28.02.2025, noch nicht an das Risikokonzept angepasst); Überleitungshilfe zur TRGS 519 (Dezember 2024); BMAS-Musterformulare zur Anzeige (Mai 2026). Stand der Auswertung: 23.12.2026.',
    marke: (b, f) => f.d.risiko ? [`Risiko ${f.d.risiko}`, f.d.risiko === 'hoch' ? 'warn' : ''] : ['Risiko offen', 'warn'],
    sigeGef: { t: 'Freisetzung von Asbestfasern', m: 'Arbeiten nur nach Arbeitsplan der Fachfirma, Bereich abgrenzen und kennzeichnen, kein Zutritt für andere Firmen, Freigabe nach Abschluss', gr: 'GefStoffV § 11a; TRGS 519' } });
  return { views, _test: { pflichten, pruefen, baujahr, ZUORDNUNG } };
})();
