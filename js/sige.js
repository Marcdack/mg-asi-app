// SiGeKo, Unterpunkt „SiGe-Plan“ (Marco 23.12.2026): Sicherheits- und Gesundheitsschutzplan je Baustelle nach § 2 Abs. 3 BaustellV.
// Gliederung nach den Mindestinhalten der RAB 31 (Volltext geprüft 23.12.2026): Arbeitsabläufe nach Gewerken, Gefährdungen,
// zeitliche und örtliche Überschneidungen, Maßnahmen und gemeinsam genutzte Einrichtungen, Arbeitsschutzbestimmungen.
// Der Plan ist Teil der Baustelle (js/bau.js): b.plan (Angaben), b.vorgaenge, b.einrichtungen, b.ueber (Überschneidungen), b.staende.
// Jeder Eintrag trägt seinen Zeitstempel, zwei Geräte überschreiben sich nicht. Ein Stand wird als Word (ENTWURF) abgelegt:
//   <Kundenordner>/040_Begehungen/Baustelle_<Name>/SiGe-Plan/SiGe-Plan_<Datum>_Stand<n>_ENTWURF
const Sige = (() => {
  let api;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const V38 = 'DGUV Vorschrift 38';

  // Angaben zum ganzen Plan
  const ANGABEN = [
    ['umfeld', 'Einflüsse aus dem Umfeld', 'Leitungen, Nachbarbaustellen, öffentlicher Verkehr, Schadstoffe, Kampfmittel, Baugrund'],
    ['betrieb', 'Betriebliche Tätigkeiten auf dem Gelände', 'laufender Betrieb, Verkehr, Zutrittsregeln'],
    ['einrichtung', 'Baustelleneinrichtung und Verkehrswege', 'Zufahrt, Lagerflächen, Kranstandort, Flucht- und Rettungswege'],
    ['dritte', 'Gefährdungen Dritter', 'Nachbarn, Passanten, Nutzer des Gebäudes'],
    ['unterlagen', 'Mitgeltende Unterlagen', 'Baustellenordnung, Pläne, Montage- und Abbruchanweisungen'],
    ['notfall', 'Notfall und Rettung', 'Notruf, Ersthelfer, Sammelplatz, Zufahrt Rettungsdienst, Rettung aus Höhen und Tiefen'],
    ['ordnung', 'Regeln für alle Firmen', 'Baustellenordnung, Meldewege, Koordinationsbesprechungen'],
    ['spaeter', 'Hinweise zur Unterlage für spätere Arbeiten', 'z. B. Anschlagpunkte, Zugänge zu Dach und Technik']
  ];

  // Vorschläge je Gewerk, ENTWURF 23.12.2026, von Marco zu prüfen: [Gefährdung, Maßnahme, Grundlage, 1 = betrifft auch andere Gewerke]
  const LEITER = ['Absturz von Leitern', 'Fahrgerüst oder Hubarbeitsbühne bevorzugen, Leitern nur für kurze Arbeiten und innerhalb der zulässigen Standhöhe', `${V38} § 8 Abs. 7; TRBS 2121 Teil 2`, 0];
  const STAUB = ['Einatmen von mineralischem Staub', 'Staubarme Verfahren und Geräte mit Absaugung, Bereich abtrennen, nicht trocken kehren', 'GefStoffV; TRGS 559', 1];
  const BRAND = ['Brand durch feuergefährliche Arbeiten', 'Freigabeschein, brennbare Stoffe entfernen oder abdecken, Feuerlöscher bereitstellen, Brandwache', 'ASR A2.2', 1];
  const RAND = ['Absturz an Decken- und Gebäudekanten', 'Seitenschutz oder Gerüst vor Arbeitsbeginn, Ausbau erst nach Abstimmung mit dem Koordinator', `${V38} § 9`, 1];
  const OEFFNUNG = ['Absturz durch Öffnungen', 'Öffnungen umwehren oder unverschieblich und tragfähig abdecken', `${V38} § 10`, 1];
  const HERAB = ['Herabfallende Gegenstände', 'Nicht übereinander arbeiten, sonst Schutzdach oder Absperrung des Gefahrenbereichs, Material sichern', `${V38} § 11`, 1];
  const KRAN = ['Schwebende Lasten, Kranbetrieb', 'Kranstandort und Schwenkbereich festlegen, kein Aufenthalt unter Lasten, Einweiser, geprüfte Anschlagmittel', 'BetrSichV Anhang 1 Nr. 2', 1];
  const VERKEHR = ['Anfahren oder Überfahren durch Baumaschinen und Fahrzeuge', 'Fahr- und Gehwege trennen, Einweiser beim Rückwärtsfahren, Warnkleidung', `${V38} § 7`, 1];
  const LAST = ['Heben und Tragen schwerer Lasten', 'Hebe- und Transporthilfen einsetzen, Lagerung nah am Einbauort', 'LasthandhabV', 0];
  const GEWERKE = [
    ['einr', 'Baustelleneinrichtung', [['Zutritt Unbefugter', 'Baustelle umzäunen und kennzeichnen, Zugänge verschließen', 'DGUV Vorschrift 1 § 9; Landesbauordnung', 1], VERKEHR,
      ['Elektrische Gefährdung durch Baustrom', 'Baustromverteiler mit Fehlerstrom-Schutzeinrichtung, regelmäßige Prüfung, Leitungen geschützt verlegen', 'DGUV Vorschrift 3; DGUV Information 203-006', 1]]],
    ['erd', 'Erdarbeiten, Tiefbau', [['Verschütten in Baugruben und Gräben', 'Böschen oder verbauen, Lasten und Fahrzeuge von der Kante fernhalten, sicherer Zugang', `${V38} § 5; DIN 4124`, 1],
      ['Beschädigung von Leitungen', 'Leitungspläne einholen, Lage vor Ort feststellen, in Leitungsnähe von Hand arbeiten', `${V38} § 6`, 1], VERKEHR, ['Absturz in die Baugrube', 'Kanten absperren oder umwehren, Übergänge mit Geländer', `${V38} § 9`, 1]]],
    ['abbr', 'Abbruch, Rückbau', [['Unkontrollierter Einsturz von Bauteilen', 'Zustand vorher untersuchen, schriftliche Abbruchanweisung, Gefahrenbereich absperren', `${V38} §§ 4, 5`, 1],
      ['Asbest, alte Mineralwolle und andere Schadstoffe', 'Bestand vor Beginn erkunden, Arbeiten nur nach Schadstoffbefund und mit befähigter Firma', 'GefStoffV; TRGS 519; TRGS 521; TRGS 524', 1], STAUB, HERAB,
      ['Lärm und Vibration', 'Lärmarme Verfahren, Zeiten abstimmen, Gehörschutz', 'LärmVibrationsArbSchV', 1]]],
    ['ger', 'Gerüstbau', [['Absturz beim Auf-, Um- und Abbau', 'Montageanweisung, Montagesicherungsgeländer oder PSA gegen Absturz, fachkundige Aufsicht', 'BetrSichV; TRBS 2121 Teil 1', 0],
      ['Benutzung unfertiger oder veränderter Gerüste', 'Sperren bis zur Freigabe, Prüfung und Kennzeichnung, Änderungen nur durch den Gerüstersteller', 'BetrSichV § 14; TRBS 2121 Teil 1; DGUV Information 201-011', 1], HERAB]],
    ['roh', 'Rohbau, Beton, Mauerwerk', [RAND, OEFFNUNG, KRAN, ['Umstürzen von Schalung und Bauteilen', 'Bauzustände standsicher halten, Abstützung nach Vorgabe, Ausschalen erst nach Freigabe', `${V38} § 5`, 1], ['Hautkontakt mit Zement und Beton', 'Geeignete Schutzhandschuhe, Hautschutz, chromatarmer Zement', 'GefStoffV; REACH Anhang XVII Nr. 47', 0]]],
    ['mont', 'Fertigteil- und Stahlmontage', [['Absturz bei der Montage', 'Montageanweisung, Hubarbeitsbühne oder Schutznetze, Anschlagpunkte festlegen, Rettung planen', `${V38} §§ 4, 9`, 0], KRAN, ['Umstürzen nicht gesicherter Bauteile', 'Bauteile vor dem Lösen vom Kran sichern, Montagefolge einhalten', `${V38} § 5`, 1], HERAB]],
    ['holz', 'Zimmerer- und Holzbauarbeiten', [RAND, ['Schnittverletzungen an Handmaschinen', 'Schutzeinrichtungen benutzen, geprüfte Maschinen, fester Arbeitsplatz', 'BetrSichV', 0], KRAN, HERAB]],
    ['dach', 'Dacharbeiten', [['Absturz vom Dach', 'Dachfang- oder Fassadengerüst, Seitenschutz; PSA gegen Absturz nur nachrangig', `${V38} § 9`, 0], ['Durchsturz durch nicht begehbare Bauteile', 'Lichtplatten und Lichtkuppeln umwehren oder abdecken, Laufstege, Schutznetze', `${V38} §§ 8, 10`, 1], HERAB, BRAND]],
    ['fass', 'Fassade, Fenster', [['Absturz vom Gerüst nach Umbau', 'Gerüst vor Benutzung prüfen, Beläge und Seitenschutz nicht selbst ausbauen', 'BetrSichV § 14; TRBS 2121 Teil 1', 1], HERAB, LAST]],
    ['elt', 'Elektroinstallation', [['Elektrischer Schlag', 'Fünf Sicherheitsregeln, Arbeiten nur durch Elektrofachkräfte, Bereiche vor Inbetriebnahme freigeben', 'DGUV Vorschrift 3', 1], LEITER, STAUB]],
    ['shk', 'Heizung, Lüftung, Sanitär', [BRAND, OEFFNUNG, LEITER, LAST]],
    ['aus', 'Trockenbau, Innenausbau', [LEITER, STAUB, LAST, ['Stolpern und Ausrutschen', 'Verkehrswege frei halten, Material geordnet lagern, ausreichend beleuchten', `${V38} § 8`, 1]]],
    ['est', 'Estrich, Boden, Abdichtung', [['Dämpfe und Hautkontakt durch Epoxidharze, Kleber, Voranstriche', 'Emissionsarme Produkte, Lüftung, Schutzhandschuhe, Bereich für andere Firmen sperren', 'GefStoffV', 1], ['Brand oder Explosion durch Lösemitteldämpfe', 'Lösemittelfreie Produkte bevorzugen, Zündquellen fernhalten, lüften', 'GefStoffV', 1], LAST]],
    ['mal', 'Maler, Putz', [LEITER, ['Dämpfe und Hautkontakt durch Beschichtungsstoffe', 'Emissionsarme Produkte, Lüftung, Hautschutz', 'GefStoffV', 1]]],
    ['aussen', 'Außenanlagen', [VERKEHR, ['Beschädigung von Leitungen', 'Leitungspläne einholen, Lage vor Ort feststellen', `${V38} § 6`, 1], LAST]],
    ['', 'eigener Arbeitsablauf', []]
  ];
  const EINRICHTUNGEN = ['Bauzaun und Zugang', 'Baustrom', 'Bauwasser', 'Sanitäreinrichtungen', 'Pausenraum', 'Fassadengerüst', 'Seitenschutz und Abdeckungen', 'Kran', 'Bauaufzug', 'Beleuchtung der Verkehrswege', 'Erste-Hilfe-Material', 'Feuerlöscher', 'Abfallentsorgung'];

  // Zusatzfelder aus dem Mutterplan (js/mpl.js), nur angezeigt, wenn belegt oder aus einem Baustein
  const MEHR = [['urs', 'Ursache'], ['betr', 'Betroffene Personen'], ['koord', 'Koordination mit anderen Gewerken'], ['zust', 'Zuständig'], ['kontr', 'Kontrolle'], ['unterl', 'Mitgeltende Unterlagen']];
  let mpWahl = { bid: '', phase: '', nr: new Set() };   // Auswahl im Baukasten, nur bis zum Übernehmen
  const e = s => api.e(s);
  const jetzt = () => new Date().toISOString(), heute = () => new Date().toLocaleDateString('sv-SE');
  const da = l => (l || []).filter(x => !x.weg);
  const B = () => Bau.teile;
  const zeitraum = v => v.von || v.bis ? `${v.von ? api.datumDE(v.von) : 'offen'} bis ${v.bis ? api.datumDE(v.bis) : 'offen'}` : 'Zeitraum fehlt';
  const vorgaenge = b => da(b.vorgaenge).sort((x, y) => (x.von || '9999').localeCompare(y.von || '9999') || String(x.erstellt).localeCompare(String(y.erstellt)));
  const staende = b => da(b.staende).sort((x, y) => y.nr - x.nr);
  const vName = (b, v) => [v.titel || 'ohne Bezeichnung', B().firmaName(b, v.firmaId)].filter(Boolean).join(', ');
  // Fotos bei den allgemeinen Angaben (js/bfoto.js)
  const FOTOS = [['einr', 'Baustelleneinrichtung'], ['zufahrt', 'Zufahrten'], ['nachbar', 'Nachbarbereiche'], ['leitung', 'Vorhandene Leitungen']];
  const geaendertSeit = b => { const s = staende(b)[0]; if (!s) return false; return [b.planG, b.stammG, ...BFoto.geaendert(b, 'plan'), ...['vorgaenge', 'einrichtungen', 'ueber', 'firmen'].flatMap(k => (b[k] || []).map(x => x.g))].some(g => g && g > s.g0); };

  // Arbeitsabläufe verschiedener Firmen, die sich zeitlich und örtlich überschneiden. Leerer Bereich oder „gesamt“ = ganze Baustelle.
  // Ohne Beginn und Ende ist keine Aussage möglich, solche Abläufe meldet pruefen().
  function ueberschneidungen(b) {
    const l = vorgaenge(b).filter(v => v.von && v.bis), norm = s => String(s || '').toLowerCase().replace(/[\s.,;-]+/g, ' ').trim(), out = [];
    const ort = (x, y) => { const p = norm(x.bereich), q = norm(y.bereich); return !p || !q || p.includes('gesamt') || q.includes('gesamt') || p === q; };
    l.forEach((x, i) => l.slice(i + 1).forEach(y => {
      if ((x.firmaId && x.firmaId === y.firmaId) || x.von > y.bis || y.von > x.bis || !ort(x, y)) return;
      const id = 'u_' + [x.id, y.id].sort().join('_');
      out.push({ id, x, y, von: x.von > y.von ? x.von : y.von, bis: x.bis < y.bis ? x.bis : y.bis, ...(({ text, ohne }) => ({ text: text || '', ohne: !!ohne }))((b.ueber || []).find(u => u.id === id) || {}) });
    }));
    return out;
  }
  function pruefen(b) {
    const l = B().luecken(b, true), w = [], zahl = (n, t) => { if (n) w.push(`${n} ${t}`); }, vs = vorgaenge(b), s = b.stamm, gef = vs.flatMap(v => v.gef.map(g => ({ g, v })));
    const fehlt = (st, x, t, z) => { if (x.length) l.push({ s: st, t: `${t}${x.length > 1 ? ` (${x.length} Mal)` : ''}`, z: z(x[0]) }); }, vz = f => v => `[data-plv="${v.id}.${f}"]`, gz = f => x => `[data-plg="${x.v.id}.${x.g.id}.${f}"]`;
    if (!vs.length) l.push({ s: 'P', t: 'Mindestens ein Arbeitsablauf', z: '#plGewerk' });
    fehlt('G', vs.filter(v => !v.gef.length), 'Gefährdung und Maßnahme zu einem Arbeitsablauf', v => `[data-act="plGefNeu"][data-id="${v.id}"]`);
    fehlt('G', gef.filter(x => Pflicht.fehlt(x.g.t)), 'Beschreibung der Gefährdung', gz('t')); fehlt('G', gef.filter(x => Pflicht.fehlt(x.g.m)), 'Maßnahme zur Gefährdung', gz('m')); fehlt('G', gef.filter(x => Pflicht.fehlt(x.g.gr)), 'Arbeitsschutzbestimmung zur Maßnahme', gz('gr'));
    fehlt('F', vs.filter(v => Pflicht.fehlt(v.bereich)), 'Bereich eines Arbeitsablaufs', vz('bereich')); { const x = vs.filter(v => !v.von || !v.bis); fehlt('F', x, 'Zeitraum eines Arbeitsablaufs, ohne ihn sind Überschneidungen nicht prüfbar', v => vz(v.von ? 'bis' : 'von')(v)); }
    fehlt('F', ueberschneidungen(b).filter(u => !u.ohne && Pflicht.fehlt(u.text)), 'Abstimmung zu einer Überschneidung', u => `[data-plu="${u.id}.text"]`);
    zahl(vs.filter(v => v.von && v.bis && v.von > v.bis).length, 'Arbeitsabläufe mit Ende vor dem Beginn');
    const ohne = (s.anhang2 || []).filter(n => !vs.some(v => v.anhang2 === n)); if (ohne.length) w.push(`besonders gefährliche Arbeiten Nr. ${ohne.join(', ')} keinem Arbeitsablauf zugeordnet`);
    if (!(s.anhang2 || []).length && !s.keinAnhang2) w.push('besonders gefährliche Arbeiten (Anhang II) nicht beurteilt');
    // Prüfhinweise des Mutterplans zu Anhang II, solange weder zugeordnet noch insgesamt verneint
    if (!s.keinAnhang2) for (const v of vs.filter(q => !q.anhang2)) { const a2 = [...new Set(v.gef.flatMap(g => g.a2 || []))]; if (a2.length) w.push(`„${v.titel || 'ohne Bezeichnung'}“: Anhang II Nr. ${a2.join(', ')} prüfen (Hinweis aus dem Mutterplan)`); }
    zahl(da(b.einrichtungen).filter(x => !x.firmaId).length, 'gemeinsame Einrichtungen ohne verantwortliche Firma'); if (!((b.plan || {}).notfall || '').trim()) w.push('Angaben zu Notfall und Rettung fehlen');
    return { luecken: l, hin: w };
  }

  // Zeitachse: Wochen, bei längeren Baustellen Monate, Quartale oder Jahre
  function achse(vs) {
    const l = vs.filter(v => v.von && v.bis && v.von <= v.bis); if (!l.length) return null;
    const min = l.map(v => v.von).sort()[0], max = l.map(v => v.bis).sort().pop(), d = s => new Date(s + 'T12:00:00'), iso = x => x.toLocaleDateString('sv-SE');
    const kw = x => { const t = new Date(x); t.setDate(t.getDate() + 3 - (t.getDay() + 6) % 7); const j = new Date(t.getFullYear(), 0, 4, 12); return 1 + Math.round(((t - j) / 864e5 - 3 + (j.getDay() + 6) % 7) / 7); };
    const jj = x => String(x.getFullYear()).slice(2), mon = n => x => new Date(x.getFullYear(), Math.floor(x.getMonth() / n) * n, 1, 12), plus = n => x => new Date(x.getFullYear(), x.getMonth() + n, 1, 12);
    const arten = [['Kalenderwochen', 26, x => { const t = new Date(x); t.setDate(t.getDate() - (t.getDay() + 6) % 7); return t; }, x => { const t = new Date(x); t.setDate(t.getDate() + 7); return t; }, x => String(kw(x))],
      ['Monate', 18, mon(1), plus(1), x => `${x.getMonth() + 1}/${jj(x)}`], ['Quartale', 20, mon(3), plus(3), x => `${Math.floor(x.getMonth() / 3) + 1}/${jj(x)}`], ['Jahre', Infinity, mon(12), plus(12), x => String(x.getFullYear())]];
    for (const [name, hoechstens, anfang, weiter, text] of arten) {
      const sp = []; for (let x = anfang(d(min)); iso(x) <= max && sp.length <= Math.min(hoechstens, 200); x = weiter(x)) { const n = weiter(x); n.setDate(n.getDate() - 1); sp.push({ von: iso(x), bis: iso(n), t: text(x) }); }
      if (sp.length <= hoechstens) return { name, min, max, sp };
    }
  }

  // ---------- Ansichten ----------
  const views = {
    async sige(arg) {
      if (!arg || arg.startsWith('-')) return liste(arg);
      const b = await DB.get('baustellen', arg);
      return b ? planHtml(b) : '<p>Baustelle nicht im Gerät. „Alles abgleichen“ holt sie aus Drive.</p>';
    }
  };
  async function liste(arg) {
    const aus = await Desktop.entfernt('baustellen'), l = (await DB.all('baustellen')).filter(b => !aus.has(b.id) && b.status !== 'beendet').sort((x, y) => (x.stamm.name || '').localeCompare(y.stamm.name || '', 'de'));
    return Menue.seite('sige', arg, 'SiGe-Plan', [...B().nachAuftrag(l, t => t.map(b => { const s = staende(b)[0], n = da(b.vorgaenge).length, p = B().pflichten(b.stamm).sigeplan;
        return `<div class="lrow"><a href="#sige/${e(b.id)}"><span class="grow">${e(b.stamm.name || 'ohne Bezeichnung')}<br><span class="mut">${B().fuerBadge(b)} ${e(b.kunde.name)} · ${n} Arbeitsabläufe${s ? ` · Stand ${s.nr} vom ${api.datumDE(s.datum)}` : ''}</span></span>
          <span class="badge ${p === true && !s ? 'warn' : ''}">${p === true ? 'erforderlich' : p === false ? 'nicht erforderlich' : 'Pflicht offen'}</span></a></div>`; }).join(''), undefined, 'Plan öffnen oder beginnen'),
      { href: '#bau/-neu', symbol: 'plus', titel: 'Baustelle anlegen', klein: 'Kunde wählen oder anlegen', haupt: 1 }].sort((x, y) => (y.haupt || 0) - (x.haupt || 0)), '<p class="mut">Der SiGe-Plan gehört zu einer Baustelle. Baustelle wählen oder neu anlegen.</p>');
  }
  const txt = (attr, w, ph = '', rows = 2) => `<textarea rows="${rows}" ${attr} placeholder="${e(ph)}">${e(w || '')}</textarea>`;
  // Baukasten: Bausteine einer Bauphase ankreuzen und in einen neuen oder vorhandenen Arbeitsablauf übernehmen
  async function baukastenHtml(b, vs) {
    const d = await Mpl.daten(); if (mpWahl.bid !== b.id) mpWahl = { bid: b.id, phase: '', nr: new Set() };
    if (!d) return `<div class="card"><b>Bausteine aus dem Mutterplan</b><p class="mut">Noch nicht in diesem Gerät. Die App liest die Excel-Datei aus ${e(Mpl.ordner)}.</p><p><button type="button" class="btn" data-act="plMpLaden" data-busy="Mutterplan wird aus Drive geladen">Mutterplan laden</button></p></div>`;
    const l = d.l.filter(x => x.phase === mpWahl.phase), drin = new Set(vs.flatMap(v => v.gef.map(g => g.nr)).filter(Boolean));
    return `<details class="card" id="plMp" ${mpWahl.phase ? 'open' : ''}><summary><b>Bausteine aus dem Mutterplan (${d.l.length})</b></summary>
      <label class="f"><span>Bauphase</span>${B().wahlHtml(Mpl.phasen(d).map(p => [p, `${p} (${d.l.filter(x => x.phase === p).length})`]), mpWahl.phase, 'id="plMpPhase"', '', 'bitte wählen')}</label>
      ${l.length ? `<p><button type="button" class="btn" data-act="plMpAlle">${l.every(x => mpWahl.nr.has(x.nr)) ? 'Keine ankreuzen' : 'Alle ankreuzen'}</button></p>
        ${l.map(x => `<label class="chk"><input type="checkbox" data-plmp="${x.nr}" ${mpWahl.nr.has(x.nr) ? 'checked' : ''}> <span>${Mpl.kennung(x.nr)} ${e(x.t)}${drin.has(x.nr) ? ' <span class="badge">schon im Plan</span>' : ''}${Mpl.anhang2(x).length ? ` <span class="badge warn">Anhang II Nr. ${Mpl.anhang2(x).join(', ')} prüfen</span>` : ''}</span></label>`).join('')}
        <label class="f"><span>Übernehmen in</span>${B().wahlHtml(vs.map(v => [v.id, vName(b, v)]), '', 'id="plMpZiel"', '', 'neuen Arbeitsablauf')}</label>
        <p><button type="button" class="btn ye" data-act="plMpNehmen">Ausgewählte Bausteine übernehmen</button></p>` : ''}
      <p class="mut">Quelle: ${e(d.name)}. Der Mutterplan ist nicht projektbezogen, die Texte bitte an die Baustelle anpassen.</p></details>`;
  }
  function vorgangHtml(b, v) {
    const { wahlHtml, ANHANG2 } = B(), fi = da(b.firmen);
    return `<details class="card" id="sv_${e(v.id)}"><summary><b>${e(v.titel || 'ohne Bezeichnung')}</b> <span class="mut">${e([B().firmaName(b, v.firmaId) || 'ohne Firma', v.bereich, zeitraum(v)].filter(Boolean).join(' · '))}</span>${Pflicht.sum('GF')}</summary>
      <label class="f"><span>Arbeitsablauf</span><input type="text" data-plv="${e(v.id)}.titel" value="${e(v.titel)}"></label>${Unt.herkunft(b, 'v.' + v.id, v.titel)}
      <div class="row"><label class="f grow"><span>Firma</span>${wahlHtml(fi.map(f => [f.id, [f.name || 'Firma ohne Name', f.gewerk].filter(Boolean).join(', ')]), v.firmaId, `data-plv="${e(v.id)}.firmaId"`, '', fi.length ? 'bitte wählen' : 'noch keine Firma angelegt')}</label>
        <label class="f grow"><span>Bereich</span><input type="text" data-pf="F" placeholder="z. B. Halle 2 oder ganze Baustelle" list="plBereiche" data-plv="${e(v.id)}.bereich" value="${e(v.bereich)}"></label></div>
      <div class="row"><label class="f grow"><span>Beginn</span><input type="date" data-pf="F" data-plv="${e(v.id)}.von" value="${e(v.von)}"></label><label class="f grow"><span>Ende</span><input type="date" data-pf="F" data-plv="${e(v.id)}.bis" value="${e(v.bis)}"></label></div>
      <label class="f"><span>Besonders gefährliche Arbeit nach Anhang II</span>${wahlHtml(ANHANG2.map(([n, t]) => [n, `${n}. ${t}`]), v.anhang2, `data-plv="${e(v.id)}.anhang2"`, '', 'nein')}</label>
      ${v.gef.map(g => `<div class="prbef">${g.nr ? `<span class="badge">Baustein ${Mpl.kennung(g.nr)}</span>${(g.a2 || []).length ? ` <span class="badge warn">Anhang II Nr. ${e(g.a2.join(', '))} prüfen</span>` : ''}` : ''}<label class="f"><span>Gefährdung</span>${txt(`data-pf="G" data-plg="${e(v.id)}.${e(g.id)}.t"`, g.t)}</label><label class="f"><span>Maßnahme</span>${txt(`data-pf="G" data-plg="${e(v.id)}.${e(g.id)}.m"`, g.m)}</label>
        <label class="f"><span>Arbeitsschutzbestimmung</span><input type="text" data-pf="G" data-plg="${e(v.id)}.${e(g.id)}.gr" value="${e(g.gr)}"></label>
        <label class="chk"><input type="checkbox" data-plg="${e(v.id)}.${e(g.id)}.ueber" ${g.ueber ? 'checked' : ''}> <span>betrifft auch andere Gewerke</span></label>
        <details id="pm_${e(g.id)}"><summary>Koordination, Zuständigkeit, Kontrolle</summary>${MEHR.map(([kk, t]) => `<label class="f"><span>${t}</span>${txt(`data-plg="${e(v.id)}.${e(g.id)}.${kk}"`, g[kk])}</label>`).join('')}</details>
        <p><button type="button" class="btn del" data-act="plGefWeg" data-id="${e(v.id)}.${e(g.id)}">Gefährdung entfernen</button></p></div>`).join('') || '<div class="f" data-pf="G" data-pfleer="1"><span class="mut">Noch keine Gefährdung eingetragen</span></div>'}
      <p><button type="button" class="btn" data-act="plGefNeu" data-id="${e(v.id)}">+ Gefährdung</button> <button type="button" class="btn del" data-act="plVorgangWeg" data-id="${e(v.id)}">Arbeitsablauf entfernen</button></p></details>`;
  }
  function balkenHtml(b, vs) {
    const a = achse(vs); if (!a) return '';
    const t = s => new Date(s + 'T12:00:00').getTime(), von = t(a.min), ges = t(a.max) - von + 864e5;
    return `<details class="card" id="plBalken" open><summary><b>Bauablauf</b> <span class="mut">${api.datumDE(a.min)} bis ${api.datumDE(a.max)}</span></summary>${vs.filter(v => v.von && v.bis && v.von <= v.bis).map(v =>
      `<div class="plz"><span>${e(vName(b, v))}</span><div class="plb"><i style="left:${((t(v.von) - von) / ges * 100).toFixed(2)}%;width:${((t(v.bis) - t(v.von) + 864e5) / ges * 100).toFixed(2)}%"></i></div></div>`).join('')}</details>`;
  }
  async function planHtml(b) {
    const { wahlHtml, kundeVon, pflichtHtml } = B(), p = b.plan || {}, vs = vorgaenge(b), ein = da(b.einrichtungen), ueb = ueberschneidungen(b), offenU = ueb.filter(u => !u.ohne && !u.text.trim()).length, st = staende(b), fi = da(b.firmen), k = await kundeVon(b);
    const hin = Pflicht.zeilen(pruefen(b)), bereiche = [...new Set(vs.map(v => v.bereich).filter(Boolean))];
    return `<h2>SiGe-Plan</h2><p><a href="#bau/${e(b.id)}">${e(b.stamm.name || 'Baustelle ohne Bezeichnung')}</a></p><p class="mut">${e(b.kunde.name)} · ${e(kundeArt(b.kunde))} ${B().fuerBadge(b)}</p>
      <datalist id="plBereiche">${bereiche.map(x => `<option value="${e(x)}">`).join('')}</datalist>
      <div class="card"><span class="badge ${b.offen ? '' : 'ok'}">${b.offen ? 'wartet auf Abgleich' : 'in Drive'}</span> ${st.length ? `<span class="badge">Stand ${st[0].nr} vom ${api.datumDE(st[0].datum)}</span>` : '<span class="badge">noch kein Stand ausgegeben</span>'} ${geaendertSeit(b) ? '<span class="badge warn">seitdem geändert</span>' : ''}
        <details id="plPflicht"><summary>Pflicht zum SiGe-Plan prüfen</summary>${pflichtHtml(b.stamm)}<p><a class="btn" href="#bau/${e(b.id)}">Angaben auf der Baustelle ändern</a></p></details></div>
      ${fi.length ? '' : `<div class="hint">Noch keine Firmen angelegt. Das geht auf der Seite der <a href="#bau/${e(b.id)}">Baustelle</a>.</div>`}
      <h3>Arbeitsabläufe (${vs.length})</h3>
      ${await baukastenHtml(b, vs)}
      <div class="card"><label class="f"><span>Gewerk mit Vorschlägen zu Gefährdungen und Maßnahmen</span>${wahlHtml(GEWERKE.map(([id, t]) => [id || 'eigen', t]), '', `id="plGewerk"${vs.length ? '' : ' data-pf="P" data-pfleer="1"'}`, '', 'bitte wählen')}</label>
        <p><button type="button" class="btn ye" data-act="plVorgangNeu">+ Arbeitsablauf</button></p><p class="mut">Die Vorschläge sind allgemein gehalten und müssen an die Baustelle angepasst werden.</p></div>
      ${balkenHtml(b, vs)}${vs.map(v => vorgangHtml(b, v)).join('')}
      <details class="card" id="plUeber" ${offenU ? 'open' : ''}><summary><b>Überschneidungen (${ueb.length})</b>${offenU ? ` <span class="badge warn">${offenU} ohne Abstimmung</span>` : ''}</summary>
        <p class="mut">Verschiedene Firmen zur gleichen Zeit im gleichen Bereich, aus Zeitraum und Bereich ermittelt.</p>
        ${ueb.map(u => `<div class="ck"><div class="q"><b>${e(vName(b, u.x))}</b> und <b>${e(vName(b, u.y))}</b></div><div class="mut">${api.datumDE(u.von)} bis ${api.datumDE(u.bis)}${u.x.bereich || u.y.bereich ? ' · ' + e(u.x.bereich || u.y.bereich) : ''}</div>
          <label class="f"><span>Abstimmung und Maßnahme</span>${txt(`${u.ohne ? '' : 'data-pf="F" '}data-plu="${e(u.id)}.text"`, u.text, 'z. B. zeitlich trennen, Bereich sperren, Schutzdach')}</label>
          <label class="chk"><input type="checkbox" data-plu="${e(u.id)}.ohne" ${u.ohne ? 'checked' : ''}> <span>geprüft, keine gegenseitige Gefährdung</span></label></div>`).join('') || '<p class="mut">keine</p>'}</details>
      <details class="card" id="plEin"><summary><b>Gemeinsam genutzte Einrichtungen (${ein.length})</b></summary>
        ${ein.map(x => `<div class="ck"><label class="f"><span>Einrichtung</span><input type="text" data-ple="${e(x.id)}.t" value="${e(x.t)}"></label>${Unt.herkunft(b, 'e.' + x.id, x.t)}
          <div class="row"><label class="f grow"><span>Verantwortlich (stellt, prüft, hält instand)</span>${wahlHtml(fi.map(f => [f.id, f.name || 'Firma ohne Name']), x.firmaId, `data-ple="${e(x.id)}.firmaId"`, '', 'bitte wählen')}</label>
          <label class="f grow"><span>Nutzer</span><input type="text" data-ple="${e(x.id)}.nutzer" value="${e(x.nutzer)}" placeholder="alle Firmen"></label></div>
          <label class="f"><span>Dauer, Anforderungen, Hinweise</span>${txt(`data-ple="${e(x.id)}.hinweis"`, x.hinweis)}</label><p><button type="button" class="btn del" data-act="plEinWeg" data-id="${e(x.id)}">Einrichtung entfernen</button></p></div>`).join('')}
        <label class="f"><span>Einrichtung hinzufügen</span>${wahlHtml([...EINRICHTUNGEN.filter(t => !ein.some(x => x.t === t)), 'eigene Einrichtung'].map(t => [t, t]), '', 'id="plEinrichtung"', '', 'bitte wählen')}</label><p><button type="button" class="btn" data-act="plEinNeu">+ Einrichtung</button></p></details>
      <details class="card" id="plAngaben"><summary><b>Allgemeine Angaben zum Plan</b></summary><label class="f"><span>Plan-Nr. oder Projekt-Nr.</span><input type="text" data-plk="nummer" value="${e(p.nummer || '')}"></label>${ANGABEN.map(([kk, t, ph]) => `<label class="f"><span>${t}</span>${txt(`data-plk="${kk}"`, p[kk], ph, 3)}</label>${Unt.herkunft(b, 'p.' + kk, p[kk])}`).join('')}${(await BFoto.ansicht(b))('plan', FOTOS)}</details>
      <div class="card"><h3>Stand ausgeben</h3>${Kopf.wahl(p.kopf, 'data-plk="kopf"', '', B().kopfOpt(b))}${k ? await Logo.wahl(k, p.logo, 'data-plk="logo"', '') : '<div class="hint">Der Kunde ist nicht in diesem Gerät. Bitte „Alles abgleichen“.</div>'}
        ${hin.length ? `<details id="plHin"><summary>${hin.length} Hinweise vor der Ausgabe</summary><ul>${hin.map(x => `<li>${e(x)}</li>`).join('')}</ul></details>` : ''}
        <label class="f"><span>Anlass (steht im Änderungsverzeichnis)</span><input type="text" data-plk="anlass" value="${e(p.anlass || '')}" placeholder="${st.length ? 'z. B. geänderter Bauablauf' : 'Erstfassung'}"></label>
        ${await Uf.sifaZeile()}${Uf.feldFrei('sige', b.id, p.sig, abdruck(b), p.sigName, 'data-plk="sigName"')}
        <p><button type="button" class="btn ye" data-act="plStand">Neuen Stand speichern &amp; abgleichen</button> <button type="button" class="btn" data-act="plWord">Vorschau (Word) herunterladen</button></p>
        <p class="mut">Hochgeladen wird nur diese Baustelle mit dem SiGe-Plan als Word (ENTWURF). Frühere Stände bleiben erhalten.</p>
        ${st.length ? `<div class="list">${st.map(s => `<div class="lrow fremd"><span class="grow">Stand ${s.nr} · ${api.datumDE(s.datum)} ${Pflicht.badge(s)}<br><span class="mut">${e(s.anlass)}</span>${s.pdfFehler ? `<br><span class="badge warn">PDF nicht erzeugt</span> ${e(s.pdfFehler)}` : ''}</span>${s.docxId ? `<a class="btn" href="https://drive.google.com/file/d/${e(s.docxId)}/view" target="_blank" rel="noopener">Word</a> ${Pdf.knopf(s.docxId, s.pdfId)}${s.pdfId ? ` <a class="btn" href="https://drive.google.com/file/d/${e(s.pdfId)}/view" target="_blank" rel="noopener">PDF</a>` : ''}` : '<span class="badge">wartet auf Abgleich</span>'}</div>`).join('')}</div>` : ''}
        <p><button type="button" class="btn" data-act="plSpeichern">Nur Zwischenstand abgleichen</button></p></div>`;
  }

  // ---------- Eingaben ----------
  async function eingabe(el) {
    const id = api.aktuell().arg, d = el.dataset, w = el.type === 'checkbox' ? el.checked : el.value, g = jetzt();
    if (api.aktuell().name !== 'sige') return;
    if (d.plk !== undefined) { await B().baustelle(id, b => { b.plan = { ...b.plan, [d.plk]: w }; b.planG = g; }); return; }
    if (d.plv !== undefined) { const [vid, f] = d.plv.split('.'); await B().baustelle(id, b => { const v = b.vorgaenge.find(q => q.id === vid); if (v) { v[f] = w; v.g = g; } }); return; }
    if (d.plg !== undefined) { const [vid, gid, f] = d.plg.split('.'); return B().baustelle(id, b => { const v = b.vorgaenge.find(q => q.id === vid), x = v && v.gef.find(q => q.id === gid); if (x) { x[f] = w; v.g = g; } }); }
    if (d.ple !== undefined) { const [eid, f] = d.ple.split('.'); return B().baustelle(id, b => { const x = b.einrichtungen.find(q => q.id === eid); if (x) { x[f] = w; x.g = g; } }); }
    if (d.plu !== undefined) { const [uid, f] = d.plu.split('.'); await B().baustelle(id, b => { b.ueber = b.ueber || []; let x = b.ueber.find(q => q.id === uid); if (!x) b.ueber.push(x = { id: uid, text: '', ohne: false }); x[f] = w; x.g = g; }); }
  }
  const vorgangNeu = (gw, d = {}) => { const [key, name, gef] = GEWERKE.find(q => q[0] === gw); return { id: DB.id('v'), gewerk: key, titel: key ? name : '', firmaId: '', bereich: '', von: '', bis: '', anhang2: '', gef: gef.map(neueGef), ...d, erstellt: jetzt(), g: jetzt() }; };
  const neueGef = ([t, m, gr, ueber] = ['', '', '', 0]) => ({ id: DB.id('g'), t, m, gr, ueber: !!ueber });
  const oeffnen = async (dom, feld) => { await api.render(); const el = document.getElementById(dom); if (!el) return; el.open = true; const f = feld && [...el.querySelectorAll(feld)].pop(); if (f) f.focus(); };

  async function aktion(t) {
    const id = api.aktuell().arg, x = t.dataset.id;
    switch (t.dataset.act) {
      case 'plVorgangNeu': {
        const gw = document.getElementById('plGewerk').value; if (!gw) { api.toast('Bitte zuerst ein Gewerk wählen.'); return true; }
        const v = vorgangNeu(gw === 'eigen' ? '' : gw), key = v.gewerk;
        await B().baustelle(id, b => { (b.vorgaenge = b.vorgaenge || []).push(v); }); await oeffnen('sv_' + v.id, key ? '' : 'input'); const el = document.getElementById('sv_' + v.id); if (el) el.scrollIntoView({ block: 'start' }); return true;
      }
      case 'plMpLaden': { const d = await Mpl.laden(); api.toast(d ? `${d.l.length} Bausteine geladen.` : `Kein Mutterplan gefunden in ${Mpl.ordner}.`, 6000); await api.render(); return true; }
      case 'plMpAlle': { const l = (await Mpl.daten()).l.filter(q => q.phase === mpWahl.phase), alle = l.every(q => mpWahl.nr.has(q.nr)); l.forEach(q => alle ? mpWahl.nr.delete(q.nr) : mpWahl.nr.add(q.nr)); await B().ruhigZeichnen(); return true; }
      case 'plMpNehmen': {
        const l = (await Mpl.daten()).l.filter(q => q.phase === mpWahl.phase && mpWahl.nr.has(q.nr)), ziel = document.getElementById('plMpZiel').value; if (!l.length) { api.toast('Bitte zuerst Bausteine ankreuzen.'); return true; }
        const vid = ziel || DB.id('v'); let n = 0;
        await B().baustelle(id, b => { b.vorgaenge = b.vorgaenge || []; let v = b.vorgaenge.find(q => q.id === vid);
          if (!v) b.vorgaenge.push(v = { id: vid, gewerk: '', titel: mpWahl.phase, firmaId: '', bereich: '', von: '', bis: '', anhang2: '', gef: [], erstellt: jetzt() });
          for (const q of l) if (!v.gef.some(g => g.nr === q.nr)) { v.gef.push(Mpl.alsGef(q)); n++; } v.g = jetzt(); });
        mpWahl = { bid: id, phase: '', nr: new Set() }; api.toast(`${n} Bausteine übernommen${n < l.length ? `, ${l.length - n} waren dort schon enthalten` : ''}.`);
        await oeffnen('sv_' + vid); const el = document.getElementById('sv_' + vid); if (el) el.scrollIntoView({ block: 'start' }); return true;
      }
      case 'plVorgangWeg': if (!confirm('Arbeitsablauf mit seinen Gefährdungen entfernen?')) return true;
        await B().baustelle(id, b => { const v = b.vorgaenge.find(q => q.id === x); v.weg = true; v.g = jetzt(); }); await api.render(); return true;
      case 'plGefNeu': await B().baustelle(id, b => { const v = b.vorgaenge.find(q => q.id === x); v.gef.push(neueGef()); v.g = jetzt(); }); await oeffnen('sv_' + x, 'textarea[data-plg$=".t"]'); return true;
      case 'plGefWeg': { const [vid, gid] = x.split('.'); if (!confirm('Gefährdung mit Maßnahme entfernen?')) return true;
        await B().baustelle(id, b => { const v = b.vorgaenge.find(q => q.id === vid); v.gef = v.gef.filter(q => q.id !== gid); v.g = jetzt(); }); await api.render(); return true; }
      case 'plEinNeu': { const w = document.getElementById('plEinrichtung').value; if (!w) { api.toast('Bitte zuerst eine Einrichtung wählen.'); return true; }
        await B().baustelle(id, b => { (b.einrichtungen = b.einrichtungen || []).push({ id: DB.id('e'), t: w === 'eigene Einrichtung' ? '' : w, firmaId: '', nutzer: '', hinweis: '', g: jetzt() }); }); await oeffnen('plEin'); return true; }
      case 'plEinWeg': if (!confirm('Einrichtung entfernen?')) return true;
        await B().baustelle(id, b => { const q = b.einrichtungen.find(y => y.id === x); q.weg = true; q.g = jetzt(); }); await api.render(); return true;
      case 'plWord': { const b = await DB.get('baustellen', id); api.speichern(await dokument(b, await B().kundeVon(b) || b.kunde, null), 'VORSCHAU_' + dateiname({ datum: heute(), nr: naechsterStand(b) }, 'docx')); return true; }
      case 'plSpeichern': case 'plStand': return speichern(id, t.dataset.act === 'plStand');
    }
    return false;
  }
  const naechsterStand = (b, id) => 1 + Math.max(0, ...da(b.staende).filter(s => s.id !== id).map(s => s.nr));
  async function speichern(id, mitStand) {
    const b = await DB.get('baustellen', id), k = await B().kundeVon(b), { luecken, hin } = pruefen(b); let ok = 'ok';
    if (mitStand) {
      if (!k) { api.toast('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.', 6000); return true; }
      if (await Logo.fehlt((b.plan || {}).logo, k)) return true;
      ok = await Pflicht.fragen('SiGe-Plan', luecken, { hin, kunde: k, folge: 'Fehlendes steht im Plan als „offen“ oder „noch nicht ermittelt“. Der Stand ist als unvollständig markiert, mit dem nächsten Stand ergänzt du ihn.' }); if (!ok) return true;
    } else if (k && k.offen) { api.toast('Im Gerät gespeichert. Nach Drive geht es, sobald der Kunde feststeht.', 5000); return true; }
    await Vorgang.abschliessen({ was: mitStand ? 'SiGe-Plan' : 'Zwischenstand des SiGe-Plans', okSchonGefragt: ok === 'weiter', sync: () => api.sync({ art: 'baustelle', id }), render: api.render, toast: api.toast, angekommen: async () => !((await DB.get('baustellen', id)) || { offen: 1 }).offen,
      setzen: async () => { await B().nameSetzen(id); if (!mitStand) return; const pfOffen = Pflicht.vermerk(luecken); await B().baustelle(id, q => { const pend = da(q.staende).find(s => !s.docxId), g = jetzt(), anlass = ((q.plan || {}).anlass || '').trim() || (naechsterStand(q, pend && pend.id) > 1 ? 'Fortschreibung' : 'Erstfassung');
        const sig = Uf.gilt((q.plan || {}).sig, abdruck(q)), unter = { sig, sigName: sig ? q.plan.sigName || '' : '' };
        if (pend) Object.assign(pend, { datum: heute(), anlass, g, g0: g, pfOffen, ...unter }); else (q.staende = q.staende || []).push({ id: DB.id('s'), nr: naechsterStand(q), datum: heute(), anlass, g, g0: g, pfOffen, ...unter });
        q.plan = { ...q.plan, anlass: '', sig: null }; q.planG = g; }); } });
    return true;
  }

  // Unterschrift des Auftraggebers am Handy, gilt nur für den unterschriebenen Inhalt
  const abdruck = b => Uf.abdruck([Uf.ohneMeta(b.stamm), Uf.ohneMeta(b.plan), vorgaenge(b), da(b.firmen), da(b.einrichtungen), da(b.ueber), BFoto.von(b, 'plan').map(x => x.id)]);
  // ---------- Dokument (Word, A4 quer) ----------
  const dateiname = (s, ext) => `SiGe-Plan_${s.datum}_Stand${s.nr}_ENTWURF.${ext}`;
  async function dokument(b, k, stand) {
    const { run, par, txt: T, titel, tabelle } = Word, DD = Word.dokument(), { bild, masse, fertig } = DD, CM = 360000, O = [], s = b.stamm, p = b.plan || {}, { adresse, firmaName, pflichten, PERSON, ANHANG2 } = B(), BR = 14570;
    const nr = stand ? stand.nr : naechsterStand(b), datum = stand ? stand.datum : heute(), vs = vorgaenge(b), firmen = da(b.firmen), ein = da(b.einrichtungen), ueb = ueberschneidungen(b), pf = pflichten(s);
    const zeilen = (...l) => l.filter(Boolean).join('\n'), stop = m => String(m || '').replace(/;\s*(?=[STOP]: )/g, '\n');   // S, T, O, P je Zeile
    const klein = (t, o = {}) => ({ ...o, xml: par(run(t, { sz: 14, b: o.b }), { after: 0, jc: 'center' }) }), kv = z => tabelle([4200, BR - 4200], null, z.filter(q => q[1]).map(([a, c]) => [{ t: a, b: 1, fill: 'EEF3F3' }, c]));
    if (p.logo && k.id) { const l = await Logo.bild(k); if (l) O.push(par(bild(l.blob, l.w, l.h, 4.5 * CM, 1.6 * CM, 'Kundenlogo'), { after: 40, jc: 'right' })); }
    O.push(par(run('Sicherheits- und Gesundheitsschutzplan (SiGe-Plan)', { b: 1, sz: 32 }), { after: 40 }), T(s.name, { b: 1, sz: 24 }), T(`Stand ${nr} vom ${api.datumDE(datum)}`, { sz: 22 }));
    O.push(T(`ENTWURF, Stand ${new Date().toLocaleString('de-DE')}. Endfassung nach Prüfung durch den Verfasser.`, { c: 'C62F22', sz: 18, after: 160 }));
    O.push(titel('1 Bauvorhaben und Beteiligte'), kv([['Baustelle', [s.name, adresse(b)].filter(Boolean).join('\n')], ['Plan-Nr.', p.nummer], ['Art des Bauvorhabens', s.art], ['Bauherr', s.bauherr], ['Beauftragter Dritter (§ 4 BaustellV)', s.dritter], ['Bauleitung', [s.bauleitung, s.bauleitungTel].filter(Boolean).join(', ')],
      ['Aufgestellt durch', `${PERSON}, ${s.rolle}`], ['Bauzeit', s.beginn || s.ende ? `${s.beginn ? api.datumDE(s.beginn) : 'offen'} bis ${s.ende ? api.datumDE(s.ende) : 'offen'}` : ''],
      ['Vorankündigung (§ 2 Abs. 2 BaustellV)', pf.vorankuendigung === null ? 'noch nicht beurteilt, Angaben fehlen' : pf.vorankuendigung ? 'erforderlich' : 'nach den eingetragenen Werten nicht erforderlich'],
      ['Besonders gefährliche Arbeiten (Anhang II)', (s.anhang2 || []).length ? ANHANG2.filter(a => s.anhang2.includes(a[0])).map(a => `${a[0]}. ${a[1]}`).join('\n') : s.keinAnhang2 ? 'keine' : 'noch nicht beurteilt']]));
    if (firmen.length) O.push(titel('Firmen und Gewerke'), tabelle([4600, 3600, 4000, 2370], ['Firma', 'Gewerk', 'Aufsichtführender / Ansprechpartner', 'Telefon'], firmen.map(f => [f.name, f.gewerk, f.ansprech, f.telefon])));
    const rahmen = ANGABEN.filter(([kk]) => ['umfeld', 'betrieb', 'einrichtung', 'dritte'].includes(kk) && (p[kk] || '').trim());
    const fotos = await BFoto.dokument(b, 'plan', FOTOS, BR, { bild, masse, pflicht: !!stand });
    if (rahmen.length || fotos.length) O.push(titel('Randbedingungen'), ...(rahmen.length ? [kv(rahmen.map(([kk, t]) => [t, p[kk]]))] : []), ...fotos);
    const a = achse(vs);
    O.push(titel('2 Bauablauf', { brk: !!a }));
    if (a) {
      const w1 = 4200, w = Math.floor((BR - w1) / a.sp.length);
      O.push(tabelle([w1, ...a.sp.map(() => w)], [a.name, ...a.sp.map(q => klein(q.t, { b: 1 }))], vs.filter(v => v.von && v.bis && v.von <= v.bis).map(v => [`${vName(b, v)}${v.bereich ? `\n${v.bereich}` : ''}`, ...a.sp.map(q => v.von <= q.bis && v.bis >= q.von ? { t: '', fill: v.anhang2 ? '595959' : 'A6A6A6' } : '')])));
      O.push(T(`Zeitraum ${api.datumDE(a.min)} bis ${api.datumDE(a.max)}, dargestellt in ganzen Abschnitten (${a.name}). Dunkel: besonders gefährliche Arbeiten nach Anhang II BaustellV.`, { sz: 18, before: 60 }));
    }
    const ohneZeit = vs.filter(v => !(v.von && v.bis && v.von <= v.bis)); if (ohneZeit.length) O.push(T(`Zeitraum noch festzulegen: ${ohneZeit.map(v => vName(b, v)).join('; ')}.`));
    O.push(titel('3 Arbeitsabläufe, Gefährdungen und Maßnahmen'));
    O.push(!vs.length ? T('Arbeitsabläufe offen, noch nicht ermittelt.', { b: 1 }) : tabelle([600, 2850, 3620, 2600, 2900, 2000], ['Nr.', 'Gefährdung', 'Maßnahme', 'Koordination mit anderen Gewerken', 'Zuständig, Kontrolle, Unterlagen', 'Arbeitsschutz-bestimmung'], vs.flatMap((v, i) => [
      [{ t: `${i + 1} ${v.titel || 'ohne Bezeichnung'}\n${[firmaName(b, v.firmaId) || 'Firma offen', v.bereich || 'Bereich offen', zeitraum(v)].join(' · ')}${v.anhang2 ? `\nBesonders gefährliche Arbeit: Anhang II Nr. ${v.anhang2}` : ''}`, b: 1, fill: 'E3E7E7', span: 6, keep: 1 }],
      ...(v.gef.length ? v.gef.map((g, j) => [`${i + 1}.${j + 1}`, zeilen(g.t || 'Gefährdung offen', g.urs && `Ursache: ${g.urs}`, g.betr && `Betroffene: ${g.betr}`), stop(g.m) || 'Maßnahme offen', g.ueber ? g.koord || 'Betrifft auch andere Gewerke.' : 'Betrifft das eigene Gewerk.',
        zeilen(g.zust || firmaName(b, v.firmaId) || 'offen', g.kontr && `Kontrolle: ${g.kontr}`, g.unterl && `Unterlagen: ${g.unterl}`), g.gr || 'offen']) : [['', { t: 'noch nicht ermittelt', span: 5 }]])])));
    O.push(titel('4 Zeitliche und örtliche Überschneidungen'));
    O.push(!vs.length ? T('Offen, es sind noch keine Arbeitsabläufe eingetragen.') : ueb.length ? tabelle([5000, 2700, 6870], ['Arbeitsabläufe', 'Zeitraum, Bereich', 'Abstimmung und Maßnahme'], ueb.map(u => [`${vName(b, u.x)}\n${vName(b, u.y)}`, `${api.datumDE(u.von)} bis ${api.datumDE(u.bis)}\n${u.x.bereich || u.y.bereich || 'Bereich offen'}`,
      [u.ohne ? 'Geprüft, keine gegenseitige Gefährdung.' : '', u.text].filter(Boolean).join('\n') || { t: 'Abstimmung offen', b: 1 }])) : T(ohneZeit.length ? 'Aus den vorliegenden Zeiträumen ergeben sich keine Überschneidungen. Die Zeitangaben sind noch nicht vollständig.' : 'Aus den eingetragenen Zeiträumen und Bereichen ergeben sich keine Überschneidungen verschiedener Firmen.'));
    O.push(titel('5 Gemeinsam genutzte Einrichtungen'));
    O.push(ein.length ? tabelle([3600, 3600, 2700, 4670], ['Einrichtung', 'Verantwortlich (stellt, prüft, hält instand)', 'Nutzer', 'Dauer, Anforderungen, Hinweise'], ein.map(x => [x.t, firmaName(b, x.firmaId) || 'offen', x.nutzer || 'alle Firmen', x.hinweis])) : T('Noch nicht festgelegt.'));
    const org = ANGABEN.filter(([kk]) => ['notfall', 'ordnung', 'unterlagen', 'spaeter'].includes(kk) && (p[kk] || '').trim());
    if (org.length) O.push(titel('6 Organisation'), kv(org.map(([kk, t]) => [t, p[kk]])));
    const fach = Fach.gefahrstoff(b);   // Arbeits- und Sicherheitsplan ist besonderer Bestandteil des SiGe-Plans (TRGS 524 Nr. 3.2.1 Abs. 8)
    if (fach.length) O.push(titel('Besondere Unterlagen zu Gefahrstoffen'), tabelle([4200, 6370, 4000], ['Unterlage', 'Bezeichnung, Bereich', 'Stand'], fach.map(f => { const q = Fach.staende(b, f)[0]; return [Fach.name(f), [f.d.titel || 'ohne Bezeichnung', f.d.bereich].filter(Boolean).join(', '), q ? `Stand ${q.nr} vom ${api.datumDE(q.datum)}` : 'noch nicht ausgegeben']; })));
    O.push(titel('Hinweise'), T('Der Plan ist bei erheblichen Änderungen in der Ausführung anzupassen (§ 3 Abs. 3 BaustellV). Er ersetzt nicht die Gefährdungsbeurteilungen der Firmen. Die Verantwortung der Arbeitgeber für ihre Arbeitsschutzpflichten bleibt unberührt (§ 5 Abs. 3 BaustellV).'),
      ...(vs.some(v => v.gef.some(g => /(^|\n|; ?)[STOP]: /.test(g.m || ''))) ? [T('Maßnahmen: S = Substitution, T = technisch, O = organisatorisch, P = persönlich.')] : []), T('Rechtsstand: BaustellV zuletzt geändert am 17.12.2025, RAB 31 vom 12.11.2003 (geprüft am 23.12.2026).'));
    const alle = [...staende(b).filter(q => q.nr < nr).reverse(), { nr, datum, anlass: stand ? stand.anlass : 'Vorschau' }];
    O.push(titel('Änderungsverzeichnis'), Word.verzeichnis([1200, 2200, BR - 3400], ['Stand', 'Datum', 'Anlass'], alle.map(q => [String(q.nr), api.datumDE(q.datum), q.anlass])));
    const v = await DB.setting('bnVorlage'), sig = v && v.sifa ? await masse(v.sifa) : null;
    const sigK = stand && stand.sig;
    if (sigK) O.push(titel('Unterschriften'), await Uf.block(DD, [{ titel: 'Koordinator', sig: v.sifa, unter: `${api.datumDE(datum)}, ${PERSON}${s.rolle ? ', ' + s.rolle : ''}` }, { titel: 'Auftraggeber (Exemplar erhalten)', sig: sigK, unter: Uf.unter(sigK, stand.sigName, api.datumDE) }]));
    else O.push(titel('Unterschrift'), par(sig ? bild(v.sifa, sig.w, sig.h, 5 * CM, 1.3 * CM, 'Unterschrift') : run(' '), { after: 0, keep: 1 }), T(`${api.datumDE(datum)}, ${PERSON}${s.rolle ? ', ' + s.rolle : ''}`));
    return fertig(O, `SiGe-Plan ${s.name}, Stand ${nr} vom ${api.datumDE(datum)}`, { quer: true, kopf: [Kopf.art(p.kopf), 'Baustellenkoordination (SiGeKo) | SiGe-Plan'] });
  }

  // Ausstehende Stände einer Baustelle ablegen. Aufruf aus Bau.abgleich vor dem Hochladen der Baustelle.
  async function hochladen(b, kundenOrdner, appDir) {
    let n = 0;
    for (const { id: sid } of da(b.staende).filter(s => !s.docxId)) {
      const k = await B().kundeVon(b); if (!k) throw new Error('Kunde nicht im Gerät');
      const kid = await kundenOrdner(k, B().istSvg(b)), k2 = await DB.get('kunden', k.id);
      // Nummer inzwischen auf einem anderen Gerät vergeben: neu vergeben
      b = await B().baustelle(b.id, q => { const s = q.staende.find(y => y.id === sid); if (da(q.staende).some(y => y.id !== sid && y.nr === s.nr)) s.nr = naechsterStand(q, sid); });
      const s = b.staende.find(y => y.id === sid), { ORDNER, san } = B(), bsOrdner = san(`Baustelle_${b.stamm.name}`);
      const dir = await Drive.ensureFolder('SiGe-Plan', await Drive.ensureFolder(bsOrdner, await Drive.ensureFolder(ORDNER, kid)));
      Busy.text('Abgleich: SiGe-Plan erzeugen …');
      const docxId = await Drive.upload(dateiname(s, 'docx'), DOCX, await dokument(b, k2, s), dir);
      b = await B().baustelle(b.id, q => { Object.assign(q.staende.find(y => y.id === sid), { docxId, ordnerId: dir, sigAm: s.sig ? s.sig.am : null, sig: null, g: jetzt() }); }); n++;
    }
    return n;
  }

  function init(a) {
    api = a;
    Uf.quelle('sige', {
      async kopf(id) { const b = await DB.get('baustellen', id), p = b.plan || {}; return [`<b>SiGe-Plan</b> · ${e(b.stamm.name || '')}<br><span>Bestätigung: Exemplar erhalten</span>`, `Unterschrift${p.sigName ? ': ' + e(p.sigName) : ''}`]; },
      setzen: (id, sig) => B().baustelle(id, q => { q.plan = { ...q.plan, sig: sig && { ...sig, ab: abdruck(q) } }; q.planG = jetzt(); })
    });
    const FELDER = ['plk', 'plv', 'plg', 'ple', 'plu'].map(x => `[data-${x}]`).join(','), warte = new WeakMap();
    // Zeitraum, Bereich, Firma und Abstimmung ändern Bauablauf und Überschneidungen: neu zeichnen, Textfelder und Daten erst beim Verlassen
    let lauf = Promise.resolve(), neu = false;
    const zeichnen = () => { neu = false; lauf.then(() => B().ruhigZeichnen()); };
    document.addEventListener('change', ev => {
      if (ev.target.id === 'plMpPhase') { mpWahl.phase = ev.target.value; mpWahl.nr.clear(); lauf.then(() => B().ruhigZeichnen()); return; }
      if (ev.target.dataset && ev.target.dataset.plmp) { const n = +ev.target.dataset.plmp; ev.target.checked ? mpWahl.nr.add(n) : mpWahl.nr.delete(n); return; }
      const el = ev.target; if (!el.matches || !el.matches(FELDER)) return;
      clearTimeout(warte.get(el)); lauf = eingabe(el).catch(err => api.toast(err.message || String(err), 6000));
      if (!el.matches('[data-plv],[data-plu]')) return;
      neu = true; if (el.matches('select,[type=checkbox]') || document.activeElement !== el) zeichnen();
    });
    document.addEventListener('focusout', ev => { if (neu && ev.target.matches && ev.target.matches('[data-plv],[data-plu]')) zeichnen(); });
    // Texte schon während der Eingabe sichern, damit nichts verloren geht
    document.addEventListener('input', ev => {
      const el = ev.target; if (!el.matches || !el.matches(FELDER) || !el.matches('input[type=text],textarea')) return;
      clearTimeout(warte.get(el)); warte.set(el, setTimeout(() => { if (el.isConnected) eingabe(el).catch(() => {}); }, 600));
    });
  }
  return { views, init, aktion, hochladen, dokument, staende, vorgangNeu, gewerke: GEWERKE.map(([k, n]) => [k, n]), angaben: ANGABEN, einrichtungen: EINRICHTUNGEN, _test: { ueberschneidungen, pruefen, achse, GEWERKE } };
})();
