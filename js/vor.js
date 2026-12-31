// SiGeKo, Unterpunkt „Vorankündigung“: § 2 Abs. 2 und Anhang I BaustellV (Fassung nach Änderung vom 17.12.2025, gesetze-im-internet.de, Abruf 22.12.2026).
// Aufbau nach Marcos Vorlage „Vorankündigung“ (_Module/09_SiGeKo/10_Vorlagen). Leere Felder nehmen die Angaben der Baustelle (auto).
// Die App sendet nichts an die Behörde. Unterzeichnet wird vom Bauherrn oder dem beauftragten Dritten.
const Vor = (() => {
  const da = l => (l || []).filter(x => !x.weg), de = iso => iso ? iso.split('-').reverse().join('.') : '';
  const TAG = 864e5, tage = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / TAG);
  const sigeko = b => /SiGeKo/.test(b.stamm.rolle || '') ? Bau.teile.PERSON : '';
  const dauer = b => { const s = b.stamm; return [s.beginn && s.ende && s.ende >= s.beginn ? `${tage(s.beginn, s.ende) + 1} Kalendertage (bis ${de(s.ende)})` : '', s.arbeitstage ? `${s.arbeitstage} Arbeitstage` : ''].filter(Boolean).join(', '); };
  const koord = (d, b) => b && Bau.teile.pflichten(b.stamm).koordinator ? 'G' : '';   // nur bei mehreren Arbeitgebern
  const abschnitte = [
    { t: 'Empfänger', felder: [{ k: 'titel', t: 'Bezeichnung', art: 'z', pflicht: 'P', ph: 'z. B. Neubau Halle 3' }, { k: 'behoerde', t: 'Zuständige Behörde mit Anschrift', pflicht: 'F' }, { k: 'az', t: 'Aktenzeichen (falls bekannt)', art: 'z' }] },
    { t: 'Angaben nach Anhang I BaustellV', hin: 'Graue Werte stammen aus der Baustelle und werden so ausgegeben. Eine eigene Eingabe geht vor.', felder: [
      { k: 'ort', t: '1. Ort der Baustelle', pflicht: 'G', auto: b => [b.stamm.name, Bau.teile.adresse(b)].filter(Boolean).join('\n') },
      { k: 'bauherr', t: '2. Name und Anschrift des Bauherrn', pflicht: 'G', auto: b => b.stamm.bauherr },
      { k: 'art', t: '3. Art des Bauvorhabens', pflicht: 'G', auto: b => b.stamm.art },
      { k: 'dritter', t: '4. Anstelle des Bauherrn verantwortlicher Dritter, Name und Anschrift', auto: b => b.stamm.dritter, sonst: 'keiner eingetragen' },
      { k: 'koordP', t: '5. Koordinator für die Planung der Ausführung, Name und Anschrift', auto: sigeko, pflicht: koord }, { k: 'koordA', t: '5. Koordinator für die Ausführung, Name und Anschrift', auto: sigeko, pflicht: koord },
      { k: 'beginn', t: '6. Voraussichtlicher Beginn', art: 'z', pflicht: 'G', auto: b => de(b.stamm.beginn) }, { k: 'dauer', t: '6. Voraussichtliche Dauer', art: 'z', pflicht: 'G', auto: dauer },
      { k: 'hoechst', t: '7. Höchstzahl der gleichzeitig Beschäftigten', art: 'z', pflicht: 'G', auto: b => b.stamm.gleichzeitig }, { k: 'arbeitgeber', t: '8. Voraussichtliche Zahl der Arbeitgeber', art: 'z', pflicht: 'G' },
      { k: 'ohneBesch', t: '8. Voraussichtliche Zahl der Unternehmer ohne Beschäftigte', art: 'z', pflicht: 'G' },
      { k: 'firmen', t: '9. Bereits ausgewählte Arbeitgeber und Unternehmer ohne Beschäftigte', auto: b => da(b.firmen).map(f => [f.name, f.gewerk].filter(Boolean).join(', ')).filter(Boolean).join('\n') }] },
    { t: 'Übermittlung und Aushang', hin: 'Der Aushang muss lesbar bleiben. Zu aktualisieren ist er bei erheblichen Änderungen, zum Beispiel: Wechsel von Bauherr, Drittem oder Koordinator, erstmals mehrere Arbeitgeber, deutlich mehr Beschäftigte oder Firmen, verkürzte Bauzeit mit mehr Parallel- oder Schichtarbeit. Eine erneute Mitteilung an die Behörde ist nach RAB 10 Nr. 10 nicht erforderlich.', felder: [{ k: 'gesendet', t: 'An die Behörde übermittelt am', art: 'd' }, { k: 'aushang', t: 'Auf der Baustelle ausgehängt am', art: 'd' }] }
  ];
  function pruefen(b, f) {
    const w = [], p = Bau.teile.pflichten(b.stamm), d = f.d, beginn = b.stamm.beginn;
    if (p.vorankuendigung === false) w.push('Nach den eingetragenen Werten ist keine Vorankündigung erforderlich.');
    if (p.vorankuendigung === null) w.push('Pflicht zur Vorankündigung noch nicht beurteilt, Angaben auf der Baustelle fehlen.');
    const ohne = [['Bauherr', d.bauherr || b.stamm.bauherr], ['beauftragter Dritter', d.dritter || b.stamm.dritter], ['Koordinator für die Planung', d.koordP || sigeko(b)], ['Koordinator für die Ausführung', d.koordA || sigeko(b)]].filter(([, t]) => String(t || '').trim() && !/\b\d{5}\b/.test(t)).map(x => x[0]);
    if (ohne.length) w.push(`Anschrift mit Postleitzahl fehlt: ${ohne.join(', ')}. Anhang I BaustellV verlangt Name und Anschrift.`);
    if (beginn) { const frist = new Date(Date.parse(beginn) - 14 * TAG).toISOString().slice(0, 10), heute = new Date().toLocaleDateString('sv-SE');
      if (d.gesendet > frist) w.push(`Übermittelt weniger als zwei Wochen vor dem eingetragenen Baubeginn (Frist war ${de(frist)}).`);
      else if (!d.gesendet && p.vorankuendigung) w.push(heute > frist ? `Frist für die Übermittlung (${de(frist)}, zwei Wochen vor Baubeginn) ist verstrichen.` : `Spätestens am ${de(frist)} übermitteln (zwei Wochen vor Einrichtung der Baustelle, gerechnet ab Baubeginn).`); }
    if (d.gesendet && !d.aushang) w.push('Aushang auf der Baustelle noch nicht eingetragen.');
    return w;
  }
  const { views } = Fach.typ({ typ: 'vor', kurz: 'Voran&shy;kündigung', name: 'Vorankündigung', datei: 'Vorankuendigung', ordner: 'Vorankündigung', docTitel: 'Vorankündigung nach § 2 Abs. 2 Baustellenverordnung', abschnitte, pruefen, ohneKopf: true,
    unterschrift: ['Unterschrift des Bauherrn oder des beauftragten Dritten', 'Ort, Datum, Name, Unterschrift'],
    vorgabe: b => ({ titel: b.stamm.name || '' }),
    einleitung: 'Meldung einer größeren Baustelle an die Arbeitsschutzbehörde, spätestens zwei Wochen vor Einrichtung.',
    rolle: 'Verantwortlich ist der Bauherr oder der von ihm beauftragte Dritte. Die App bereitet nur vor und sendet nichts.',
    rolleDoc: 'Die Vorankündigung ist spätestens zwei Wochen vor Einrichtung der Baustelle an die zuständige Behörde zu übermitteln, sichtbar auf der Baustelle auszuhängen und bei erheblichen Änderungen anzupassen. Verteiler: Behörde, Aushang Baustelle, Bauherr.',
    quellen: '§ 2 Abs. 2, § 4 und Anhang I BaustellV, zuletzt geändert durch Verordnung vom 17.12.2025 (gesetze-im-internet.de, Abruf 22.12.2026); RAB 10 Nr. 10 und 11, Stand 12.11.2003.',
    marke: (b, f) => f.d.gesendet ? ['übermittelt', 'ok'] : ['noch nicht übermittelt', 'warn'] });
  return { views, _test: { pruefen } };
})();
