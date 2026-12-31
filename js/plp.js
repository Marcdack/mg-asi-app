// SiGeKo, Unterpunkt „Prüfliste Planungsphase“: allgemeine Grundsätze nach § 4 ArbSchG bei der Planung der Ausführung (§ 2 Abs. 1, § 3 Abs. 2 Nr. 1 BaustellV).
// Prüfpunkte aus RAB 33 Nr. 5.1 (Stand 12.11.2003, Volltext gelesen 23.12.2026), sprachlich gekürzt. ENTWURF, von Marco zu prüfen.
// Die Grundsätze Nr. 6 bis 8 gelten nach RAB 33 Nr. 5.1 im Regelfall nicht für den Bauherrn und fehlen deshalb.
const Plp = (() => {
  const da = l => (l || []).filter(x => !x.weg);
  const STAND = [['ja', 'berücksichtigt'], ['offen', 'offen'], ['nv', 'nicht zutreffend']], NOTIZ = 'Fundstelle, sonst was fehlt, wer, bis wann';
  const p = (k, t) => ({ k, t, art: 's', opt: STAND, ph: NOTIZ, pflicht: 'F', nurRahmen: 1, notizBei: 'offen' });
  const abschnitt = (t, felder) => ({ t, zaehlen: true, felder });
  const abschnitte = [
    { t: 'Angaben', hin: 'Graue Werte stammen aus der Baustelle. Eine eigene Eingabe geht vor.', felder: [{ k: 'titel', t: 'Bezeichnung', art: 'z', pflicht: 'P' }, { k: 'verantw', t: 'Bauherr oder beauftragter Dritter (§ 4 BaustellV)', pflicht: 'F', auto: b => b.stamm.dritter || b.stamm.bauherr },
      { k: 'phase', t: 'Stand der Planung', art: 'z', ph: 'z. B. vor der Ausschreibung, vor der Vergabe' }, { k: 'am', t: 'Geprüft am', art: 'd', pflicht: 'F' }, { k: 'mit', t: 'Besprochen mit', ph: 'Bauherr, Planer, Fachplaner' }, { k: 'basis', t: 'Geprüfte Unterlagen', ph: 'Leistungsverzeichnis, Terminplan, Pläne mit Stand' }] },
    abschnitt('Grundsatz 1: Gefährdungen vermeiden, verbleibende gering halten', [
      p('g1lv', 'Räumliche und technische Vorgaben mit Sicherheitseinrichtungen stehen in den Leistungsverzeichnissen'), p('g1ab', 'Arbeitsabläufe räumlich und zeitlich zugeordnet, Bauablauf geplant'),
      p('g1zeit', 'Ausführungsfristen ausreichend bemessen (Jahreszeit, Arbeitsbedingungen, besondere Schwierigkeiten)'), p('g1org', 'Baustellenorganisation vorgegeben, z. B. durch eine Baustellenordnung'),
      p('g1auf', 'Aufgaben, Verantwortung und Zuständigkeit der Planungsbeteiligten festgelegt'), p('g1unt', 'Auswahl fachkundiger, leistungsfähiger und zuverlässiger Unternehmen geregelt'),
      p('g1spr', 'Vorgegeben, dass die Firmen Hinweise von Bauherr und Koordinator verstehen können')]),
    abschnitt('Grundsatz 2: Gefahren an der Quelle bekämpfen', [p('g2mat', 'Schadstoff- und emissionsarme Materialien und Arbeitsverfahren vorgesehen'), p('g2ger', 'Gefährdungsarme Geräte und Maschinen vorgesehen')]),
    abschnitt('Grundsatz 3: Stand der Technik, Arbeitsmedizin und Hygiene', [p('g3', 'Bei Baumaterialien, Arbeitsverfahren, Baumaschinen, Geräten und Einrichtungen berücksichtigt')]),
    abschnitt('Grundsatz 4: Technik, Organisation und Umgebung verknüpfen', [p('g4', 'Rahmenbedingungen und Wechselwirkungen beschrieben (Platz, Umwelt, laufender Betrieb, Infrastruktur, Medien)')]),
    abschnitt('Grundsatz 5: Individuelle Schutzmaßnahmen nachrangig', [p('g5', 'Bauliche, technische und organisatorische Maßnahmen vorgesehen, möglichst mit Schutz für mehrere Gewerke')]),
    abschnitt('Ausschreibung und Angebote', [p('a1', 'Baubeschreibung und Ausschreibung enthalten Informationen, die Bieter nicht ohne Weiteres selbst ermitteln können'),
      p('a2', 'Gemeinsam genutzte Einrichtungen erfasst (Gerüste, Krane, Treppentürme, Seitenschutz, Verkehrswege, Unterkünfte, Sanitäranlagen, Sanitätsräume)'), p('a3', 'Untersuchung und Entsorgung belasteter Böden und Bauteile berücksichtigt'),
      p('a4', 'Sondervorschläge auf die Grundsätze geprüft, SiGe-Plan bei Bedarf angepasst')]),
    { t: 'Ergebnis', felder: [{ k: 'ergebnis', t: 'Hinweise an Bauherrn und Planer' }, { k: 'weiter', t: 'Nächste Prüfung, Anlass oder Termin', art: 'z' }] }
  ];
  const punkte = abschnitte.filter(a => a.zaehlen).flatMap(a => a.felder);
  const anzahl = (d, w) => punkte.filter(q => d[q.k] === w).length;
  function pruefen(b, f) {
    const w = [], pf = Bau.teile.pflichten(b.stamm), hat = typ => da(b.fach).some(x => x.typ === typ), ohne = punkte.filter(q => f.d[q.k] === 'offen' && !(f.d[q.k + '_n'] || '').trim());
    if (anzahl(f.d, 'offen')) w.push(`Offene Punkte: ${anzahl(f.d, 'offen')}`);
    if (ohne.length) w.push({ s: 'F', t: `Notiz zu ${ohne.length === 1 ? 'einem offenen Punkt' : ohne.length + ' offenen Punkten'}`, z: `[data-fa="${ohne[0].k}_n"]` });
    if (pf.koordinator && !/SiGeKo/.test(b.stamm.rolle || '')) w.push('Koordinator erforderlich. Seine Bestellung für die Planungsphase bitte prüfen, die App kennt sie nicht.');
    if (pf.sigeplan && !da(b.staende).length) w.push('SiGe-Plan erforderlich, in der App aber noch kein Stand ausgegeben.');
    if (pf.vorankuendigung && !hat('vor')) w.push('Vorankündigung erforderlich, in der App aber noch nicht angelegt.');
    if (pf.unterlage && !hat('ufs')) w.push('Unterlage für spätere Arbeiten erforderlich, in der App aber noch nicht angelegt.');
    if (pf.unterrichtung) w.push('Nur ein Arbeitgeber: Vor Einrichtung über die Umstände auf dem Gelände unterrichten (§ 2 Abs. 4 BaustellV).');
    return w;
  }
  const { views } = Fach.typ({ typ: 'plp', kurz: 'Prüfliste Planung', name: 'Prüfliste Planungsphase', datei: 'Pruefliste_Planungsphase', ordner: 'Prüfliste Planungsphase', docTitel: 'Prüfliste zur Planung der Ausführung', abschnitte, pruefen,
    vorgabe: b => ({ titel: b.stamm.name || '' }),
    einleitung: 'Sind die allgemeinen Grundsätze des Arbeitsschutzes schon in Planung und Ausschreibung berücksichtigt?',
    rolle: 'Verantwortlich ist der Bauherr oder der beauftragte Dritte. Der Koordinator koordiniert die Maßnahmen zwischen den Planungsbeteiligten.',
    rolleDoc: 'Bei der Planung der Ausführung sind die allgemeinen Grundsätze nach § 4 ArbSchG zu berücksichtigen (§ 2 Abs. 1 BaustellV). Verantwortlich ist der Bauherr oder der von ihm beauftragte Dritte. Ist ein Koordinator bestellt, koordiniert er diese Maßnahmen (§ 3 Abs. 2 Nr. 1 BaustellV). Geprüft werden die Grundsätze 1 bis 5. Die Grundsätze 6 bis 8 kann der Bauherr nach RAB 33 im Regelfall nicht beeinflussen.',
    quellen: '§ 4 ArbSchG; §§ 2 bis 4 BaustellV, zuletzt geändert am 17.12.2025; RAB 33 Nr. 5.1, Stand 12.11.2003.',
    marke: (b, f) => { const o = anzahl(f.d, 'offen'), n = punkte.filter(q => !f.d[q.k]).length; return n ? [`${n} nicht beurteilt`, 'warn'] : o ? [`${o} offen`, 'warn'] : ['geprüft', 'ok']; } });
  return { views, _test: { pruefen, punkte } };
})();
