// SiGeKo, Unterpunkt „Unterlage für spätere Arbeiten“: § 3 Abs. 2 Nr. 3 BaustellV (Stand 17.12.2025, Wissensdatenbank, gelesen 23.12.2026).
// Aufbau nach der Vorlage „Unterlage_spaetere_Arbeiten_RAB32“ in _Module/09_SiGeKo/10_Vorlagen, abgeglichen mit RAB 32 (Stand 27.03.2003, Volltext gelesen 23.12.2026).
// Pflichtangaben nach RAB 32 Nr. 4.2.1: Teil der Anlage, Art der Arbeit, Gefahren, Angaben zu Sicherheit und Gesundheitsschutz. Alles andere ist freiwillig (Nr. 4.2.2).
const Ufs = (() => {
  const LAGE = [['geplant', 'geplant'], ['vorhanden', 'vorhanden, Eignung nachgewiesen'], ['offen', 'nicht geklärt']];
  const text = (liste, w) => (liste.find(x => x[0] === w) || ['', 'nicht geklärt'])[1];
  const z = (...l) => l.filter(Boolean).join('\n');
  const teile = {
    blatt: { neu: '+ Spätere Arbeit', pflicht: 1, kopf: d => [d.teil, d.arbeit].filter(Boolean).join(': '), felder: [
      { k: 'teil', t: 'Teil der baulichen Anlage, genaue Lage', art: 'z', pflicht: 1, ph: 'z. B. Flachdach Halle 3, Achse A bis D' }, { k: 'arbeit', t: 'Art der späteren Arbeit', art: 'z', pflicht: 1, ph: 'z. B. Dachabläufe reinigen, Lüftungsgerät warten' },
      { k: 'wann', t: 'Häufigkeit oder Anlass', art: 'z', ph: 'z. B. zweimal jährlich, nach Bedarf' }, { k: 'gef', t: 'Erkennbare Gefährdungen', pflicht: 1, ph: 'Absturz, Elektrizität, Verkehr, Gefahrstoffe, enge Räume' },
      { k: 'technik', t: 'Bauliche und technische Schutzeinrichtungen mit Lage', ph: 'feste Zugänge, Geländer, Anschlageinrichtungen' }, { k: 'lage', t: 'Stand dieser Einrichtungen', art: 'w', opt: LAGE },
      { k: 'orga', t: 'Organisatorische Maßnahmen', ph: 'Abschaltung, Freigabe, Absperrung, Koordination' }, { k: 'weitere', t: 'Weitere Maßnahmen, Rettung', ph: 'Rettungsmöglichkeit, Hygiene, Schutzausrüstung nur soweit erforderlich' },
      { k: 'zugang', t: 'Zugang, Transport, Aufstellflächen' }, { k: 'nutzung', t: 'Prüf- und Nutzungsbedingungen', ph: 'zulässige Lasten, Prüfung von Anschlagpunkten, Lagerort loser Schutzeinrichtungen' },
      { k: 'nachweis', t: 'Pläne und Nachweise', ph: 'Plannummer, Stand, Prüfzeugnis, Wartungshandbuch' }, { k: 'lv', t: 'Position im Leistungsverzeichnis', art: 'z' }, { k: 'punkte', t: 'Offene Punkte, Verantwortlicher, Termin' }],
      doc: (l, { tabelle }) => tabelle([600, 2700, 2300, 3270, 3000, 2700], ['Nr.', 'Bauteil, Arbeit, Häufigkeit', 'Gefährdungen', 'Schutzeinrichtungen', 'Organisation, Zugang, Rettung', 'Nutzung, Nachweise, offene Punkte'], l.map(({ d }, i) => [String(i + 1),
        z(d.teil || 'Bauteil offen', d.arbeit || 'Arbeit offen', d.wann), d.gef || 'offen', z(d.technik || 'keine angegeben', d.technik && `Stand: ${text(LAGE, d.lage)}`, d.lv && `LV-Position: ${d.lv}`), z(d.orga, d.weitere, d.zugang && `Zugang: ${d.zugang}`),
        z(d.nutzung, d.nachweis && `Nachweise: ${d.nachweis}`, d.punkte && `Offen: ${d.punkte}`)])) },
    dok: { neu: '+ Unterlage', kopf: d => d.name, felder: [{ k: 'name', t: 'Dokument, Plan oder Nachweis', art: 'z', pflicht: 1 }, { k: 'stand', t: 'Stand', art: 'z', pflicht: 1 }, { k: 'ort', t: 'Aufbewahrungsort', art: 'z', pflicht: 1 }],
      doc: (l, { tabelle }) => tabelle([600, 6970, 2500, 4500], ['Nr.', 'Dokument, Plan, Nachweis', 'Stand', 'Aufbewahrungsort'], l.map(({ d }, i) => [String(i + 1), d.name || 'offen', d.stand || 'offen', d.ort || 'offen'])) }
  };
  const abschnitte = [
    { t: '1 Objekt und Rahmenbedingungen', hin: 'Graue Werte stammen aus der Baustelle und werden so ausgegeben. Eine eigene Eingabe geht vor.', felder: [{ k: 'titel', t: 'Bezeichnung', art: 'z', pflicht: 1 }, { k: 'nummer', t: 'Dokumentennummer', art: 'z' },
      { k: 'nutzung', t: 'Art und Nutzung der baulichen Anlage', pflicht: 1, auto: b => b.stamm.art }, { k: 'teileBau', t: 'Bauabschnitte, relevante Gebäudeteile' }, { k: 'rand', t: 'Besondere bauliche oder betriebliche Randbedingungen', ph: 'laufender Betrieb, Verkehr, Nachbaranlagen' },
      { k: 'zugang', t: 'Zugänge, Zufahrten, Rettungswege' },
      { k: 'grundlage', t: 'Verwendete Unterlagen und Angaben', ph: 'Pläne mit Nummer und Stand, Angaben von Planern und Versorgern' }, { k: 'beteiligte', t: 'Planer und ausführende Unternehmen für Rückfragen' }] },
    { t: '2 Spätere Arbeiten und Maßnahmen', teile: 'blatt', hin: 'Dach, Fassade, technische Anlagen und Außenanlagen auf Inspektion, Wartung, Reinigung, Instandsetzung und Austausch durchgehen. Arbeiten mit gleichartigen Gefahren und gleichen Schutzmaßnahmen dürfen zusammengefasst werden.' },
    { t: '3 Verzeichnis der Pläne und Nachweise', teile: 'dok' },
    { t: '4 Übergabe', hin: 'Die Unterlage soll schon vor der Ausschreibung vorliegen. Übergabe an den Bauherrn spätestens mit Abschluss der Baumaßnahme, der Bauherr gibt ein Exemplar an Betreiber oder Erwerber weiter (RAB 32 Nr. 4.1).', felder: [{ k: 'empf', t: 'Empfänger (Bauherr oder bevollmächtigte Person)', art: 'z', auto: b => b.stamm.bauherr }, { k: 'am', t: 'Übergeben am', art: 'd' }, { k: 'betreiber', t: 'Betreiber oder Erwerber (falls bekannt)', art: 'z' }, { k: 'medium', t: 'Form und Ablage', art: 'z', ph: 'digital, Papier, Ort' }, { k: 'nachreichen', t: 'Offene Punkte und Nachreichungen' }] }
  ];
  function pruefen(b, f, teil) {
    const w = [], l = teil('blatt');
    if (Bau.teile.pflichten(b.stamm).unterlage === false) w.push('Nur ein Arbeitgeber eingetragen: Die Unterlage ist nach § 3 Abs. 2 BaustellV dann nicht vorgeschrieben.');
    const leer = l.filter(x => !['technik', 'orga', 'weitere'].some(k => (x.d[k] || '').trim())).length; if (leer) w.push(`${leer} spätere Arbeiten ohne Schutzeinrichtung oder Maßnahme.`);
    if (!f.d.am && b.stamm.ende && b.stamm.ende < new Date().toLocaleDateString('sv-SE')) w.push('Das eingetragene Bauende ist vorbei, die Übergabe an den Bauherrn ist nicht eingetragen.');
    const ohne = l.filter(x => x.d.lage === 'vorhanden' && !(x.d.nachweis || '').trim()).length; if (ohne) w.push(`${ohne} Schutzeinrichtungen als vorhanden eingetragen, aber ohne Nachweis.`);
    if (f.d.am) { const n = l.filter(x => ((x.d.technik || '').trim() && x.d.lage !== 'vorhanden') || (x.d.punkte || '').trim()).length; if (n) w.push(`Übergabe eingetragen, aber ${n} spätere Arbeiten mit nicht nachgewiesenen Schutzeinrichtungen oder offenen Punkten.`); }
    return w;
  }
  const { views } = Fach.typ({ typ: 'ufs', kurz: 'Spätere Arbeiten', name: 'Unterlage für spätere Arbeiten', neu: '+ Unterlage für spätere Arbeiten', datei: 'Unterlage_spaetere_Arbeiten', ordner: 'Unterlage für spätere Arbeiten', docTitel: 'Unterlage für spätere Arbeiten an der baulichen Anlage', quer: true, abschnitte, teile, pruefen,
    vorgabe: b => ({ titel: b.stamm.name || '' }),
    einleitung: 'Angaben zu Sicherheit und Gesundheitsschutz für spätere Wartung, Reinigung und Instandsetzung des Bauwerks.',
    rolle: 'Der Koordinator stellt die Unterlage während der Planung zusammen. Sie ist bei Änderungen fortzuschreiben und dem Bauherrn zu übergeben.',
    rolleDoc: 'Diese Unterlage enthält die bei möglichen späteren Arbeiten zu berücksichtigenden Angaben zu Sicherheit und Gesundheitsschutz (§ 3 Abs. 2 Nr. 3 BaustellV). Sie ersetzt weder Bestandsunterlagen noch die Gefährdungsbeurteilung des ausführenden Arbeitgebers. Vor späteren Arbeiten sind Zugänge, Tragfähigkeit und Schutzeinrichtungen vor Ort zu prüfen. Die Unterlage ist den Unternehmen auszuhändigen, die solche Arbeiten ausführen. Sind mehrere Unternehmen gleichzeitig oder nacheinander tätig, stimmen sie sich ab.',
    quellen: '§ 3 Abs. 2 Nr. 3 BaustellV, zuletzt geändert am 17.12.2025; RAB 32 „Unterlage für spätere Arbeiten“, Stand 27.03.2003.',
    marke: (b, f) => { const n = (b.fachteile || []).filter(t => !t.weg && t.fid === f.id && t.art === 'blatt').length; return f.d.am ? ['übergeben', 'ok'] : [`${n} spätere Arbeiten`, n ? '' : 'warn']; } });
  return { views, _test: { pruefen } };
})();
