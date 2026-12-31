// SiGeKo, Unterpunkt „Asbest“ (Marco 23.12.2026): Prüfung und Arbeitsplan je Tätigkeit mit Asbest auf einer Baustelle.
// Quellen (Wissensdatenbank, gelesen 23.12.2026): GefStoffV §§ 5a, 11, 11a, 25, Anhang I Nr. 3; TRGS 519 (Fassung 28.2.2025);
// Überleitungshilfe TRGS 519 (Dezember 2024); BMAS-Musterformulare zur Anzeige (Mai 2026).
// Natürlich vorkommender Asbest in Gestein (Straßenaufbruch, Gleisschotter, Naturstein): TRGS 517 (Fassung 06.11.2026, gelesen 25.12.2026).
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
  // Asbest von Natur aus im Gestein: TRGS 517 statt TRGS 519. Die ausfüllbaren Muster liegen in Drive (_Module/09_SiGeKo/10_Vorlagen).
  const ist517 = d => d.regel === '517';
  const GESTEIN = /stra(ß|ss)enaufbruch|asphalt|fräs(gut|asphalt)|kaltfräs|schotter|splitt|natur(werk)?stein|speckstein|serpentin|talk(um|schiefer)|gabbro|diabas|basalt|grünschiefer|amphibolit/i;
  const nachGestein = d => !d.regel && GESTEIN.test([d.titel, d.beschreibung, d.material].join(' '));
  // [Anhang, Muster, wofür, Risikobereiche, Datei in Drive]
  const MUSTER517 = [['5.1', 'Unternehmensbezogene Anzeige', 'niedriges oder mittleres Risiko, an die Behörde am Betriebssitz', ['niedrig', 'mittel'], '1f3XqkUxTM6MaFLidcQgKiuSfxbWioQas'],
    ['5.2', 'Ergänzende Anzeige von Ort und Zeit', 'mittleres Risiko auf wechselnden Baustellen, zusätzlich zu 5.1, an die Behörde am Ort der Tätigkeit', ['mittel'], '1nyopCYoF1nMOs20ktjxnI7obHkhsrsP0'],
    ['5.3', 'Objektbezogene Anzeige', 'hohes Risiko auf wechselnden Baustellen, mit Kopie der Zulassung, an die Behörde am Ort der Tätigkeit', ['hoch'], '14VlZDxaw4KAJIhvPGPuVLmAOX2BdVFf3'],
    ['5.4', 'Gefährdungsbeurteilung mit Arbeitsplan', 'Anlage zu 5.1 und 5.3', ['niedrig', 'mittel', 'hoch'], '1A4llSHpSXDcOuDmXOsHL8K5EynXpgCTI']];
  const HINWEISE517 = ['Die TRGS 517 gilt für Asbest, der von Natur aus im Gestein vorkommt, zum Beispiel in Straßenaufbruch, Gleisschotter und Naturstein. Wurde Asbest absichtlich zugesetzt, gilt die TRGS 519 (TRGS 517 Nr. 3.1 Abs. 2).',
    'Nicht jedes Gestein ist betroffen. Anhang 1 nennt unter anderem Gabbro, Diabas, Metabasalt, Serpentinit, Grünschiefer, Amphibolit und Talkschiefer (Speckstein), nicht dagegen Granit, Kalkstein, Sandstein, Quarzit und Marmor. Entscheidend ist die Ermittlung zum Material (Nr. 3.2).',
    'Ohne Asbestnachweis im Material ist die TRGS 517 nicht anzuwenden (Nr. 3.1 Abs. 7). Sie gilt auch nicht bei einer Exposition unter 1.000 F/m³, staubmindernde Maßnahmen sind dann trotzdem zu ergreifen (Nr. 1 Abs. 5).',
    'Straßenbau: Der Veranlasser ermittelt vorab, ob Asbest enthalten sein kann. Bei Vorerkundung mit Materialproben eine Probe je 6.000 m² (Nr. 4.2.1, 4.2.2). Gleisbau: Die Kapitel werden noch überarbeitet, Einzelheiten mit der Behörde abstimmen (Nr. 4.3, 8.8).'];
  const muster517 = d => `<ul>${MUSTER517.map(([nr, t, w, r, id]) => `<li><a href="https://drive.google.com/file/d/${id}/view" target="_blank" rel="noopener">Anhang ${nr} ${t}</a> ${r.includes(d.risiko) && !(String(d.mess ?? '').trim() && Number(d.mess) < 1000) ? '<span class="badge warn">nötig</span> ' : ''}<br><span class="mut">${w}</span></li>`).join('')}</ul>`;
  const hinweis517 = d => ist517(d) ? `<div class="hint" id="asb517"><b>TRGS 517 (Fassung 06.11.2026)</b>${HINWEISE517.map(t => `<p>${t}</p>`).join('')}<p>Muster zum Ausfüllen (PDF in Drive):</p>${muster517(d)}</div>`
    : nachGestein(d) ? `<div class="hint" id="asb517"><b>TRGS 517 prüfen.</b> <p>${HINWEISE517[0]}</p><p>Bitte unten „Woher stammt der Asbest?“ auswählen. Muster zum Ausfüllen nach TRGS 517 (PDF in Drive):</p>${muster517({})}</div>` : '';
  const zuo = d => (!ist517(d) && ZUORDNUNG.find(z => z[0] === d.zuordnung)) || [];
  const inst = d => ['wartung', 'funktional'].includes(d.art);
  const messRisiko = n => n < 10000 ? 'niedrig' : n <= 100000 ? 'mittel' : 'hoch';

  // Pflichten aus Risikobereich, Art und Zeitraum: [Pflicht, Ergebnis, Grundlage, Stufe ''|ok|warn]
  function pflichten(d) {
    const out = [], r = d.risiko, mess = String(d.mess ?? '').trim() === '' ? null : Number(d.mess);
    if (mess !== null && mess < 1000) return [['Anforderungen nach § 11a Abs. 1 bis 5', 'nicht anzuwenden, Exposition unter 1.000 F/m³ angegeben. Staubmindernde Maßnahmen nach Anhang I Nr. 2.3 sind zu ergreifen, die Ermittlung ist zu belegen.', 'GefStoffV § 11a Abs. 6', 'ok']];
    if (!r) return [['Pflichten', 'erst nach Festlegung des Risikobereichs ableitbar', 'GefStoffV § 11a Abs. 1 Nr. 5', 'warn']];
    if (r === 'hoch') out.push(['Zulassung des Betriebs', 'erforderlich, befristet auf höchstens 6 Jahre. Sie schließt die Genehmigung für Abbrucharbeiten ein. Ältere Zulassungen gelten längstens bis 05.12.2028 fort.', 'GefStoffV § 11a Abs. 3, 4a, § 25 Abs. 8', 'warn']);
    else if (d.art === 'abbruch' && ist517(d)) out.push(['Genehmigung für Abbrucharbeiten', 'mit der zuständigen Behörde klären. Die GefStoffV verlangt sie für Abbrucharbeiten, die TRGS 517 äußert sich dazu nicht.', 'GefStoffV § 11a Abs. 4a', 'warn']);
    else if (d.art === 'abbruch') out.push(['Genehmigung für Abbrucharbeiten', 'erforderlich und seit Ablauf des 19.12.2026 nachzuweisen. Sie wird mit der unternehmensbezogenen Anzeige angefordert und gilt 4 Wochen nach Eingang als erteilt, wenn die Behörde keine Einwände erhebt.', 'GefStoffV § 11a Abs. 4a, § 25 Abs. 9, Anhang I Nr. 3.5 Abs. 2a', 'warn']);
    else out.push(['Zulassung oder Genehmigung', d.art ? 'nach den Angaben nicht erforderlich' : 'Art der Tätigkeit fehlt', 'GefStoffV § 11a Abs. 3, 4a', d.art ? 'ok' : 'warn']);
    if (ist517(d)) out.push(['Anzeige', { niedrig: 'unternehmensbezogen (Muster Anhang 5.1) mit Gefährdungsbeurteilung und Arbeitsplan (Muster Anhang 5.4), Wiederholung vor Ablauf von 6 Jahren',
      mittel: 'unternehmensbezogen (Muster Anhang 5.1) mit Gefährdungsbeurteilung und Arbeitsplan (Muster Anhang 5.4), auf wechselnden Baustellen zusätzlich Ort, Beginn und Dauer (Muster Anhang 5.2)', hoch: 'auf wechselnden Baustellen objektbezogen (Muster Anhang 5.3) mit Gefährdungsbeurteilung und Arbeitsplan (Muster Anhang 5.4) sowie Kopie der Zulassung' }[r] + '. Durchschrift an den Unfallversicherungsträger.', 'TRGS 517 Nr. 5.2', 'warn']);
    else out.push(['Anzeige', { niedrig: 'unternehmensbezogen (BMAS-Musterformular 1.1), Wiederholung spätestens nach 6 Jahren. Für anerkannte emissionsarme Verfahren können bekannt gegebene Regeln zusätzlich Ort und Zeit verlangen.',
      mittel: 'unternehmensbezogen (Musterformular 1.1), bei wechselnden Arbeitsstätten zusätzlich Ort, Beginn und Dauer (Musterformular 1.2)', hoch: 'bei wechselnden Arbeitsstätten objektbezogen mit Ort, Beginn und Dauer sowie Kopie der Zulassung (Musterformular 1.3)' }[r], 'GefStoffV § 11a Abs. 4, Anhang I Nr. 3.5', 'warn']);
    const bis = d.von ? plus(d.von, -7) : '';
    out.push(['Frist der Anzeige', !bis ? 'spätestens eine Woche vor Beginn, Beginn fehlt noch' : `spätestens am ${de(bis)} (eine Woche vor Beginn)${d.anzeigeAm ? d.anzeigeAm > bis ? `, eingetragen: ${de(d.anzeigeAm)}, verspätet` : `, eingetragen: ${de(d.anzeigeAm)}` : ''}`, 'GefStoffV § 11a Abs. 4', bis && d.anzeigeAm && d.anzeigeAm <= bis ? 'ok' : 'warn']);
    out.push(['Arbeitsplan', !ist517(d) && d.zuordnung === 'em' ? 'die Beschreibung des anerkannten emissionsarmen Verfahrens kann den Arbeitsplan ersetzen' : 'erforderlich, Bestandteil der Gefährdungsbeurteilung', 'GefStoffV § 11a Abs. 1 Nr. 6, Anhang I Nr. 3.2' + (ist517(d) ? '; TRGS 517 Nr. 3.6' : ''), '']);
    out.push(['Verantwortliche Person', 'mit Sachkunde nach Anhang I Nr. 3.7, Geltung 6 Jahre. Sachkunde und Fachkunde der Beschäftigten sind bis 05.12.2027 nachzuweisen.', 'GefStoffV § 11a Abs. 5 Nr. 1 und 3, § 25 Abs. 5', '']);
    out.push(['Aufsichtführende Person', `weisungsbefugt, mit Sachkunde${ist517(d) ? ' nach TRGS 517 Anhang 7' : ''}, während der Arbeiten ständig vor Ort${zuo(d)[3] ? `. Qualifikation nach Überleitungshilfe: ${zuo(d)[3]}` : ''}. Übergangsregelung bis 05.12.2027, wenn die Tätigkeit vorher ohne sachkundige Aufsicht zulässig war.`, 'GefStoffV § 11a Abs. 5 Nr. 2, § 25 Abs. 6', '']);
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
    if (nachGestein(d)) w.push('Angaben deuten auf Gestein mit natürlichem Asbest hin (Straßenaufbruch, Gleisschotter, Naturstein). Bitte „Woher stammt der Asbest?“ auswählen, es kann die TRGS 517 gelten.');
    if (z[2] && d.risiko && z[2] !== d.risiko) w.push(`Risikobereich „${d.risiko}“ weicht von der Überleitungshilfe ab (${z[2]}). Begründung unter „Grundlage“ eintragen.`);
    if (mess && d.risiko && messRisiko(Number(mess)) !== d.risiko) w.push(`Faserkonzentration ${mess} F/m³ passt nicht zum gewählten Risikobereich (rechnerisch ${messRisiko(Number(mess))}).`);
    if (inst(d) && d.risiko === 'hoch') w.push('Instandhaltungsarbeiten im Bereich hohen Risikos sind nicht zulässig (§ 11 Abs. 5 GefStoffV).');
    if (d.ueberdecken === 'ja') w.push('Überdecken, Überbauen oder Aufständern an Asbestzementdächern, Wand- und Deckenverkleidungen oder asbesthaltigen Bodenbelägen ist verboten (§ 11 Abs. 3 GefStoffV).');
    if (d.von && d.bis && d.von > d.bis) w.push('Ende liegt vor dem Beginn.');
    if (d.von) { const bis = plus(d.von, -7); if (d.anzeigeAm && d.anzeigeAm > bis) w.push(`Anzeige am ${de(d.anzeigeAm)} liegt nach der Frist ${de(bis)}.`); else if (!d.anzeigeAm && bis < new Date().toLocaleDateString('sv-SE')) w.push(`Frist für die Anzeige (${de(bis)}) ist abgelaufen, keine Anzeige eingetragen.`); }
    if (d.risiko === 'hoch' && d.u_zul !== 'ja') w.push('Zulassung der Firma ist nicht als vorliegend eingetragen.');
    if (d.art === 'abbruch' && ['niedrig', 'mittel'].includes(d.risiko) && !ist517(d) && d.u_gen !== 'ja' && d.u_zul !== 'ja') w.push('Genehmigung (oder Zulassung) der Firma ist nicht als vorliegend eingetragen.');
    if (d.risiko === 'hoch' && (d.psaAtem || []).some(x => x.startsWith('FFP2'))) w.push(`FFP2 ist nach ${ist517(d) ? 'der TRGS 517 (Nr. 7.11.1)' : 'dem Musterformular'} nur bei niedrigem oder mittlerem Risiko vorgesehen.`);
    const fehlt = NACHWEISE.filter(([k]) => d['u_' + k] === 'fehlt').map(x => x[1]); if (fehlt.length) w.push(`Unterlagen fehlen: ${fehlt.join(', ')}`);
    return w;
  }

  const NACHWEISE = [['zul', 'Zulassung der Firma (hohes Risiko)'], ['gen', 'Genehmigung für Abbrucharbeiten (niedriges oder mittleres Risiko)'], ['anz', 'Kopie der Anzeige mit Eingangsnachweis'], ['gb', 'Gefährdungsbeurteilung mit Arbeitsplan'], ['sk', 'Sachkundenachweis verantwortliche Person'],
    ['ska', 'Qualifikationsnachweis aufsichtführende Person'], ['fk', 'Nachweis der Fachkunde der Beschäftigten'], ['vor', 'Nachweis der arbeitsmedizinischen Vorsorge'], ['ba', 'Betriebsanweisung und Unterweisungsnachweis'], ['ent', 'Entsorgungsweg und Entsorgungsnachweis'], ['fre', 'Freigabeprotokoll nach Abschluss']];
  const flach = l => l.map(([k, t]) => ({ k: 'u_' + k, t, art: 's' }));
  const tab = d => pflichten(d).map(([a, t, g, s]) => `<tr><td>${a}<br><span class="mut">${g}</span></td><td>${s === 'warn' ? '<span class="badge warn">beachten</span> ' : s === 'ok' ? '<span class="badge ok">in Ordnung</span> ' : ''}${t}</td></tr>`).join('');

  const G11 = d => String(d.mess ?? '').trim() && Number(d.mess) < 1000 ? '' : 'G';   // unter 1.000 F/m³ gilt § 11a Abs. 1 bis 5 GefStoffV nicht (Abs. 6)
  const abschnitte = [
    { t: '1 Tätigkeit und Beteiligte', felder: [{ k: 'titel', t: 'Bezeichnung der Tätigkeit', art: 'z', pflicht: 'P', ph: 'z. B. Ausbau Rohrisolierung Heizungskeller' }, { k: 'bereich', t: 'Bereich auf der Baustelle', art: 'z', pflicht: 'F' },
      { k: 'art', t: 'Art der Tätigkeit (§ 11 Abs. 2 GefStoffV)', art: 'w', opt: ART, pflicht: 'G' }, { k: 'beschreibung', t: 'Beschreibung der Tätigkeit' },
      { k: 'firmaId', t: 'Ausführende Firma', art: 'f', pflicht: 'F' }, { k: 'verantwortlich', t: 'Verantwortliche Person (Sachkunde)', art: 'z', pflicht: G11 }, { k: 'aufsicht', t: 'Aufsichtführende Person vor Ort', art: 'z', pflicht: G11 },
      { k: 'anzahl', t: 'Anzahl der Beschäftigten', art: 'n' }, { k: 'von', t: 'Beginn', art: 'd', pflicht: 'G' }, { k: 'bis', t: 'Ende', art: 'd', pflicht: 'F' }, { k: 'behoerde', t: 'Zuständige Behörde', art: 'z', pflicht: 'F' }] },
    { t: '2 Informationen des Veranlassers und Befund', fotos: [['fundstelle', 'Fundstelle'], ['material', 'Material und Zustand'], ['probe', 'Probenahmestelle']], html: (b, f) => (ist517(f.d) ? '' : `<div class="hint">${baujahr(f.d)}</div>`) + hinweis517(f.d), doc: ({ f, txt }) => ist517(f.d) ? HINWEISE517.map(t => txt(t)) : [txt(baujahr(f.d))], felder: [{ k: 'regel', t: 'Woher stammt der Asbest?', art: 'w', opt: [['519', 'Baustoff oder Produkt mit zugesetztem Asbest (TRGS 519)'], ['517', 'von Natur aus im Gestein, z. B. Straßenaufbruch, Gleisschotter, Naturstein (TRGS 517)']] }, { k: 'baujahr', t: 'Baujahr des Objekts', art: 'n', wenn: d => !ist517(d) }, { k: 'baubeginn', t: 'Baubeginn (nötig bei Baujahr 1993 bis 1996)', art: 'd', wenn: d => !ist517(d) },
      { k: 'info', t: 'Übergebene Unterlagen zur Bau- und Nutzungsgeschichte', ph: 'Schadstoffkataster, Pläne, Gutachten, Datum der Übergabe' }, { k: 'material', t: 'Asbesthaltiges Material', pflicht: 'G', ph: 'z. B. Spritzasbest, Asbestzement, Fliesenkleber, Bodenbelag, Straßenaufbruch' }, { k: 'menge', t: 'Menge oder Fläche', art: 'z' },
      { k: 'bindung', t: 'Bindung', art: 'w', opt: [['schwach', 'schwach gebunden'], ['fest', 'fest gebunden'], ['unklar', 'nicht geklärt']] }, { k: 'zustand', t: 'Zustand, Beschädigungen' }, { k: 'befund', t: 'Analyse', pflicht: 'G', ph: 'Probe, Labor, Datum, Ergebnis; sonst „nicht untersucht“' },
      { k: 'ueberdecken', t: 'Wird Asbestmaterial überdeckt, überbaut oder aufgeständert?', art: 'w', opt: JN }] },
    { t: '3 Risikobereich', hin: d => ist517(d) ? 'Grundlage sind Messungen, die Exposition-Risiko-Matrix in Anhang 10 der TRGS 517 oder eine eigene Ermittlung. Die Matrix gilt nur, wenn ihre Rahmenbedingungen und die Schutzmaßnahmen der TRGS 517 Nr. 7 und 8 eingehalten werden. Den Risikobereich legt der Arbeitgeber fest.' : 'Die Zuordnung folgt der Überleitungshilfe zur TRGS 519 vom Dezember 2024. Sie gilt nur, wenn genau das beschriebene Verfahren eingehalten wird, und nicht für Tätigkeiten aus der Exposition-Risiko-Matrix. Den Risikobereich legt der Arbeitgeber fest.',
      html: (b, f) => { const z = zuo(f.d); return z[2] ? `<p>Vorschlag: <b>${z[2]}es Risiko</b> <span class="mut">(${z[4]})</span></p>` : ''; },
      felder: [{ k: 'zuordnung', t: 'Tätigkeit nach TRGS 519', art: 'w', wenn: d => !ist517(d), opt: ZUORDNUNG.map(z => [z[0], z[1]]) }, { k: 'mess', t: 'Ermittelte Faserkonzentration in F/m³ (falls bekannt)', art: 'n' }, { k: 'risiko', t: 'Festgelegter Risikobereich', art: 'w', opt: RISIKO, pflicht: G11 },
        { k: 'grundlage', t: 'Grundlage der Festlegung', pflicht: 'G', ph: 'Überleitungshilfe, Exposition-Risiko-Matrix Nr., Messbericht vom' }] },
    { t: '4 Pflichten und Fristen', html: (b, f) => `<table class="kv"><tbody>${tab(f.d)}</tbody></table>`, doc: ({ f, tabelle }) => [tabelle([2300, 4900, 2438], ['Pflicht', 'Ergebnis nach den Angaben', 'Grundlage'], pflichten(f.d).map(([a, t, g]) => [{ t: a, b: 1 }, t, g]))],
      felder: [{ k: 'anzeigeAm', t: 'Anzeige bei der Behörde eingegangen am', art: 'd', pflicht: G11 }] },
    { t: '5 Nachweise der ausführenden Firma', felder: flach(NACHWEISE) },
    { t: '6 Arbeitsplan', fotos: [['abschottung', 'Abschottung']], hin: d => `Inhalte nach Anhang I Nr. 3.2 GefStoffV und ${ist517(d) ? 'dem Muster in Anhang 5.4 der TRGS 517' : 'dem BMAS-Musterformular 1.4'}. Der Arbeitsplan ist Aufgabe der ausführenden Firma.`, felder: [
      { k: 'verfahren', t: 'Arbeitsverfahren', art: 'w', pflicht: G11, opt: [['201-012', 'emissionsarmes Verfahren nach DGUV Information 201-012'], ['behoerde', 'behördlich anerkanntes emissionsarmes Verfahren'], ['sonst', 'sonstiges Verfahren']] }, { k: 'verfahrenText', t: 'Beschreibung oder Kurzbezeichnung des Verfahrens (z. B. BT-Nummer), Arbeitsmittel' },
      { k: 'tech', t: 'Technische Maßnahmen', art: 'm', pflicht: G11, opt: ['Anfeuchten', 'faserbindende Mittel', 'staubarme Bearbeitungssysteme', 'Industriestaubsauger oder Entstauber für Asbest', 'Luftreiniger', 'raumlufttechnische Anlage mit Abluftfilterung', 'Unterdruckhaltung', 'Sicherung gegen Ab- und Durchsturz'] },
      { k: 'abschottung', t: 'Abgrenzung, Abschottung, Schleusen', art: 'm', pflicht: G11, opt: ['Arbeitsbereich abgegrenzt und gekennzeichnet', 'staubdichte Abschottung', 'Personenschleuse 1 Kammer', 'Personenschleuse 2 Kammern', 'Personenschleuse 3 Kammern', 'Personenschleuse 4 Kammern', 'Materialschleuse 1 Kammer', 'Materialschleuse 2 Kammern'] },
      { k: 'hygiene', t: 'Hygiene', art: 'm', pflicht: G11, opt: ['Waschgelegenheit', 'Dusche', 'getrennte Aufbewahrung von Arbeits- und Straßenkleidung', 'Sozialbereich', 'geregelte Reinigung der Arbeitskleidung'] },
      { k: 'orga', t: 'Organisatorische Maßnahmen', art: 'm', pflicht: G11, opt: ['Betriebsanweisung', 'Unterweisung vor Beginn', 'arbeitsmedizinische Vorsorge veranlasst', 'Notfallregelung', 'andere Firmen informiert, Zutritt geregelt', 'keine Arbeiten anderer Firmen im Bereich'] },
      { k: 'psaAtem', t: 'Atemschutz', art: 'm', pflicht: G11, opt: ['FFP2', 'FFP3, höchstens 2 Stunden je Schicht', 'Halbmaske mit P2', 'Halbmaske mit P3', 'Vollmaske mit P3', 'Vollmaske mit Gebläse und P3'] }, { k: 'psa', t: 'Weitere Schutzausrüstung', art: 'm', opt: ['Schutzanzug Kategorie III Typ 5/6', 'Mehrweg-Schutzanzug', 'Schutzhandschuhe', 'abwaschbare Schutzschuhe oder Überschuhe'] },
      { k: 'abfall', t: 'Abfall', art: 'm', pflicht: 'F', opt: ['staubdicht verpackt und gekennzeichnet', 'mit Bindemittel behandelt', 'verfestigt', 'Übergabe an zugelassenen Entsorger'] }, { k: 'freigabe', t: 'Freigabe nach Abschluss', art: 'w', pflicht: G11, opt: [['v', 'visuelle Kontrolle'], ['vl', 'visuelle Kontrolle und mehrfacher Raumluftwechsel'], ['fm', 'Freimessung']] },
      { k: 'freigabeText', t: 'Freigabe durch, Hinweise zur Reinigung' }] },
    { t: '7 Koordination auf der Baustelle', felder: [{ k: 'koord', t: 'Abstimmung mit anderen Firmen, Sperrzeiten, Zutritt', pflicht: 'F' }, { k: 'dritte', t: 'Schutz Dritter (Nutzer, Nachbarn, Öffentlichkeit)' }, { k: 'fund', t: 'Verhalten bei unerwartetem Fund', ph: 'Arbeiten einstellen, Bereich sperren, Bauleitung und Koordinator informieren, untersuchen lassen' }] }
  ];
  const { views } = Fach.typ({ typ: 'asb', name: 'Asbest', datei: 'Asbest', ordner: 'Asbest', docTitel: 'Tätigkeit mit Asbest: Prüfung und Arbeitsplan', abschnitte, teile: {}, pruefen, anhang2: () => '2',
    einleitung: 'Je Tätigkeit mit Asbest: Befund, Risikobereich, Pflichten und Fristen, Nachweise der Firma und Arbeitsplan.',
    rolle: 'Anzeige, Zulassung, Gefährdungsbeurteilung und Arbeitsplan sind Pflichten der ausführenden Firma. Diese Unterlage dient der Prüfung und Koordination.',
    rolleDoc: 'Diese Unterlage dient der Prüfung und Koordination. Anzeige, Zulassung oder Genehmigung, Gefährdungsbeurteilung und Arbeitsplan bleiben Pflichten der ausführenden Firma (§ 11a GefStoffV). Für die Anzeige sind die Musterformulare oder das Verfahren der zuständigen Behörde zu verwenden.',
    quellen: d => ist517(d) ? 'GefStoffV §§ 5a, 11, 11a, 25 und Anhang I Nr. 3; TRGS 517 (Ausgabe November 2026, Fassung 06.11.2026) mit den Mustern in Anhang 5.1 bis 5.4. Rechtsstand: 25.12.2026.' : 'GefStoffV §§ 5a, 11, 11a, 25 und Anhang I Nr. 3; TRGS 519 (Fassung 28.02.2025, noch nicht an das Risikokonzept angepasst); Überleitungshilfe zur TRGS 519 (Dezember 2024); BMAS-Musterformulare zur Anzeige (Mai 2026). Rechtsstand: 23.12.2026.',
    marke: (b, f) => f.d.risiko ? [`Risiko ${f.d.risiko}`, f.d.risiko === 'hoch' ? 'warn' : ''] : ['Risiko offen', 'warn'],
    sigeGef: { t: 'Freisetzung von Asbestfasern', m: 'Arbeiten nur nach Arbeitsplan der Fachfirma, Bereich abgrenzen und kennzeichnen, kein Zutritt für andere Firmen, Freigabe nach Abschluss', gr: d => `GefStoffV § 11a; TRGS ${ist517(d) ? '517' : '519'}` } });
  return { views, _test: { pflichten, pruefen, baujahr, ZUORDNUNG } };
})();
