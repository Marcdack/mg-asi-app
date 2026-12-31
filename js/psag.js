// PSA gegen Absturz (PSAgA): Bestand je Kunde, Prüfung mit Fotos, Prüfprotokoll. Gehört zu js/psa.js (Vorgang art „pruefung“, gemeinsamer Stand, Abgleich).
// Grundlage: DGUV Regel 112-198 Abschnitt 10.3 (mindestens alle 12 Monate, sachkundige Person), DGUV Grundsatz 312-906, Gebrauchsanleitungen.
// Höhensicherungs- und Abseilgeräte: Marcos Sachkunde gilt dort nur, wenn der Hersteller es zulässt (Bescheinigung vom 11.10.2024).
// Ohne eingetragene Herstellerangabe lässt die App nur Bestand, Frist und fremden Nachweis zu, Ergebnis „nicht geprüft“.
// Ablage: 200_Regal und Leiterprüfungen/<Datum>_PSAgA (Word, JSON mg-asi-psaga-pruefung/1, Fotos).
const Psag = (() => {
  let api;
  const e = s => api.e(s), str = s => String(s ?? '').trim(), heute = () => new Date().toLocaleDateString('sv-SE');
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const monatDE = m => /^\d{4}-\d{2}/.test(m || '') ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : '';
  const plus12 = d => `${+d.slice(0, 4) + 1}-${d.slice(5, 7)}`;

  // ---------- Prüfpunkte ----------
  // [Nr., Text, K.O.: bei Mangel nur „gesperrt“ oder „aussondern“ möglich]
  const ALLG = ['Kennzeichnung und Alter', ['1.1', 'Hersteller, Typ, Norm, CE-Zeichen mit Kennnummer und Seriennummer lesbar', 1], ['1.2', 'Ablegereife nicht erreicht', 1], ['1.3', 'Keine Veränderungen, keine Anbauten, kein bekannter Sturz', 1]];
  const KARABINER = n => ['Verbindungselemente (DIN EN 362)', [n + '.1', 'Karabiner schließt und verriegelt selbsttätig oder von Hand vollständig', 1], [n + '.2', 'Keine Verformung, Risse, Rillen oder Korrosion', 1]];
  const TEXTIL = [['2.1', 'Keine Schnitte, Scheuerstellen, Knoten oder beschädigten Mantel', 1], ['2.2', 'Endverbindungen, Nähte und Schutzschläuche unbeschädigt', 1], ['2.3', 'Keine Schmelz- und Brandstellen, keine Spuren von Chemikalien oder UV-Alterung', 1]];
  const GURT = ['Textile Teile', ['2.1', 'Gurtband ohne Schnitte, Risse, Scheuerstellen und Faserbrüche', 1], ['2.2', 'Nähte vollständig, keine gelösten oder gerissenen Fäden', 1], ['2.3', 'Keine Schmelz- und Brandstellen, keine Spuren von Chemikalien oder UV-Alterung', 1],
    'Metall- und Kunststoffteile', ['3.1', 'Ösen ohne Verformung, Risse, Grate und Korrosion', 1], ['3.2', 'Schnallen und Einstellelemente unbeschädigt', 1],
    'Funktion', ['4.1', 'Verschlüsse rasten ein, Einstellung rutscht unter Handzug nicht', 1], ['4.2', 'Gurt vollständig und richtig zusammengesetzt', 0]];
  const GERAET = ['Gehäuse', ['2.1', 'Gehäuse unbeschädigt, vollständig verschraubt, keine Korrosion', 1],
    'Seil oder Band', ['3.1', 'Seil oder Band über die ganze Länge ohne Beschädigung', 1], ['3.2', 'Auszug und Einzug gleichmäßig über die ganze Länge', 1],
    'Funktion nach Herstellerangabe', ['4.1', 'Blockierfunktion spricht an', 1], ['4.2', 'Fallindikator nicht ausgelöst', 1], ['4.3', 'Wirbel frei beweglich', 1], ['4.4', 'Herstellerwartung innerhalb der Frist', 1]];
  // Schlüssel: { t: Bezeichnung, n: Norm, p: Prüfpunkte, fremd: eigene Prüfung nur mit Herstellerangabe }
  const ARTEN = {
    gurt: { t: 'Auffanggurt', n: 'DIN EN 361', p: GURT },
    halte: { t: 'Haltegurt', n: 'DIN EN 358', p: GURT },
    vm: { t: 'Verbindungsmittel mit Falldämpfer', n: 'DIN EN 354 und DIN EN 355', p: ['Seil oder Band', ...TEXTIL, 'Falldämpfer', ['3.1', 'Nicht ausgelöst, Aufreißnaht geschlossen, Hülle unbeschädigt', 1], ...KARABINER('4')] },
    vmo: { t: 'Verbindungsmittel ohne Falldämpfer', n: 'DIN EN 354', p: ['Seil oder Band', ...TEXTIL, ...KARABINER('3')] },
    karab: { t: 'Karabiner', n: 'DIN EN 362', p: ['Verbindungselement', ['2.1', 'Schließt selbsttätig, Verriegelung rastet vollständig ein', 1], ['2.2', 'Keine Verformung, Risse oder scharfen Grate', 1], ['2.3', 'Keine Korrosion, keine Verschleißrillen', 1], ['2.4', 'Passt zum angeschlossenen Teil, kann sich nicht selbst aushängen', 0]] },
    mitl: { t: 'Mitlaufendes Auffanggerät mit Führungsseil', n: 'DIN EN 353-2', p: ['Führungsseil', ...TEXTIL, 'Auffanggerät', ['3.1', 'Gehäuse und bewegliche Teile unbeschädigt, keine Korrosion', 1], ['3.2', 'Läuft frei mit und blockiert nach Herstellerangabe', 1], ['3.3', 'Seil passt laut Hersteller zum Gerät, Endsicherung vorhanden', 1], ...KARABINER('4')] },
    seil: { t: 'Seil', n: 'DIN EN 1891', p: ['Seil', ...TEXTIL] },
    schlinge: { t: 'Bandschlinge, Anschlagmittel', n: 'DIN EN 795 Typ B', p: ['Anschlagmittel', ['2.1', 'Keine Schnitte, Quetschungen oder Scheuerstellen', 1], ['2.2', 'Schutzschlauch, Endverbindungen und Nähte unbeschädigt', 1], ['2.3', 'Keine Schmelz- und Brandstellen, keine Spuren von Chemikalien oder UV-Alterung', 1], ['2.4', 'Metallteile ohne Verformung, Risse und Korrosion', 1], ['2.5', 'Für den vorgesehenen Anschlagpunkt geeignet', 0]] },
    hsg: { t: 'Höhensicherungsgerät', n: 'DIN EN 360', fremd: 1, p: [...GERAET, ...KARABINER('5')] },
    abseil: { t: 'Abseilgerät', n: 'DIN EN 341', fremd: 1, p: [...GERAET, ...KARABINER('5')] },
    andere: { t: 'Sonstige Ausrüstung', n: '', p: ['Zustand', ['2.1', 'Keine Beschädigungen, Verformungen, Risse oder Korrosion', 1], ['2.2', 'Vollständig und nach Gebrauchsanleitung zusammengesetzt', 0], ['2.3', 'Funktion nach Herstellerangabe gegeben', 1]] }
  };
  const ORG = [['0.1', 'Gebrauchsanleitungen der Hersteller vorhanden', 'Gebrauchsanleitungen beschaffen und zugänglich machen'], ['0.2', 'Schriftliches Rettungskonzept vorhanden und abgestimmt (DGUV Regel 112-199)', 'Rettungskonzept erstellen und die Rettung üben, vorher keine Benutzung der PSAgA'],
    ['0.3', 'Betriebsanweisung für die Benutzung vorhanden', 'Betriebsanweisung erstellen'], ['0.4', 'Unterweisung mit praktischer Übung in den letzten 12 Monaten', 'Unterweisung mit praktischer Übung vor der nächsten Benutzung durchführen'],
    ['0.5', 'Anschlageinrichtungen festgelegt, Montage- und Prüfnachweise vorhanden', 'Anschlageinrichtungen festlegen, Nachweise beschaffen'], ['0.6', 'Lagerung trocken, vor Licht, Hitze und Chemikalien geschützt', 'Geeigneten Lagerplatz einrichten']];
  const P_WERTE = [['io', 'i. O.'], ['mangel', 'n. i. O.'], ['entf', 'entfällt']], O_WERTE = [['io', 'i. O.'], ['mangel', 'offen'], ['entf', 'entfällt']];
  const ERG = [['ok', 'i. O.'], ['auflage', 'i. O. mit Auflage'], ['gesperrt', 'gesperrt'], ['aus', 'aussondern'], ['np', 'nicht geprüft']], ergText = w => (ERG.find(x => x[0] === w) || ['', 'offen'])[1];
  const ERGFARBE = { ok: 'gruen', auflage: 'gelb', gesperrt: 'rot', aus: 'rot', np: 'gelb' };
  const MASS = { auflage: '', gesperrt: 'Sofort der Benutzung entziehen und kennzeichnen, Freigabe nur nach Instandsetzung durch den Hersteller oder eine von ihm autorisierte Person', aus: 'Der Benutzung entzogen, aussondern und unbrauchbar machen, Ersatz beschaffen', np: 'Bis zur Prüfung nicht benutzen, vom Hersteller oder einer von ihm autorisierten Person prüfen lassen, Nachweis ablegen' };
  const nr = p => p.replace('.', '_');   // Punkt im Pfad ist Trennzeichen
  const punkte = g => [...ALLG, ...ARTEN[g.art].p];
  const PUNKT_NOETIG = g => !['gesperrt', 'aus', 'np'].includes(g.erg);   // Nur wer freigibt, braucht alle Prüfpunkte
  const nurPunkte = g => punkte(g).filter(Array.isArray);
  const wert = (g, n) => (g.p[nr(n)] || {}).w || '';
  // Eigene Prüfung zulässig?
  const gesperrtFremd = g => !!ARTEN[g.art].fremd && !str(g.herst);
  const abgelaufen = (g, datum) => !!g.ablege && g.ablege <= datum.slice(0, 7);
  const vorschlag = (g, datum) => {
    if (gesperrtFremd(g)) return 'np';
    if (abgelaufen(g, datum)) return 'aus';
    const p = nurPunkte(g), m = p.filter(x => wert(g, x[0]) === 'mangel');
    if (m.length) return m.some(x => x[2]) ? 'gesperrt' : 'auflage';
    return p.every(x => wert(g, x[0])) ? 'ok' : '';
  };
  // Nächste Prüfung: spätestens nach 12 Monaten, nie nach der Ablegereife; fremder Nachweis zählt ab dessen Datum
  function naechste(g, datum) {
    if (g.erg === 'gesperrt' || g.erg === 'aus') return '';
    const von = g.erg === 'np' ? g.nwDatum : datum; if (!von) return '';
    const m = [plus12(von), g.ablege, g.kuerzer].filter(Boolean).sort()[0]; return m;
  }
  const naechsteText = (g, datum) => monatDE(naechste(g, datum)) || (!g.erg || g.erg === 'np' ? (gesperrtFremd(g) ? 'sofort beim Hersteller' : 'sofort') : 'entfällt');
  // Braucht das Gerät eine Maßnahme? Nicht geprüfte mit gültigem fremden Nachweis nicht.
  const brauchtMass = (g, datum) => ['auflage', 'gesperrt', 'aus'].includes(g.erg) || (g.erg === 'np' && !(naechste(g, datum) >= datum.slice(0, 7)));
  const befund = g => { const l = nurPunkte(g).filter(x => wert(g, x[0]) === 'mangel').map(x => str(g.p[nr(x[0])].n) || `nicht in Ordnung: ${x[1]}`); return [...l, ...(g.erg === 'np' ? [g.nwDatum ? `Fremder Nachweis vom ${api.datumDE(g.nwDatum)} abgelaufen` : gesperrtFremd(g) ? 'Prüfung nur durch den Hersteller oder eine von ihm autorisierte Person' : 'nicht geprüft'] : [])].join('; ') || str(g.n); };

  // ---------- Bestand ----------
  const STAMM = ['art', 'name', 'hersteller', 'typ', 'norm', 'serie', 'hergestellt', 'erste', 'ablege', 'quelle', 'herst', 'etikett'];
  const stuecke = async k => (await Psa.alle('s')).filter(x => !x.weg && (!k || Psa.gehoert(x, k)));
  const bez = x => [x.name || (ARTEN[x.art] || ARTEN.andere).t, x.serie].filter(x => str(x)).join(', ');
  const belegt = async (etikett, ausser) => (await stuecke()).find(x => x.etikett === etikett && x.id !== ausser) || null;
  async function frei(etikett, ausser, nurHier) {   // nurHier: Regal- und Leiterbestand schon geprüft
    const x = await belegt(etikett, ausser); if (!x) return nurHier || Bst.frei(etikett, null, true);
    await Vorgang.meldung('Etikett schon vergeben', `${etikett} gehört zu ${bez(x)}. Dort zuerst lösen, wenn es umgeklebt wurde.`); return false;
  }
  const kundeZu = async x => (await DB.all('kunden')).find(k => Psa.gehoert(x, k)) || null;
  // Ergebnis der Prüfung in den Bestand übernehmen; ältere Prüfungen überschreiben neuere nicht
  async function inBestand(id) {
    const v = await DB.get('psa', id);
    await Psa.merken(async ein => {
      const out = {};
      for (const g of v.geraete) {
        const key = 's|' + g.bid, alt = ein[key]; if (alt && alt.letzte && alt.letzte.datum > v.datum) continue;
        const x = { ...(alt || {}), kundeId: v.kundeId, weg: g.erg === 'aus' ? 'aus' : '' }; for (const f of STAMM) x[f] = g[f] || '';
        if (g.erg === 'aus') x.etikett = '';
        x.letzte = g.erg === 'np' ? (g.nwDatum ? { datum: g.nwDatum, erg: 'fremd', wer: g.nwWer || '' } : (alt && alt.letzte) || null) : { datum: v.datum, erg: g.erg };
        x.bis = naechste(g, v.datum); x.gesperrt = g.erg === 'gesperrt'; out[key] = x;
      }
      return out;
    });
  }

  // ---------- Prüfung ----------
  const geraetNeu = (art = 'gurt', x = {}) => { const g = { id: DB.id('g'), bid: x.id || DB.id('ps'), p: {}, erg: '', mass: '', wer: '', frist: '', n: '', kennz: '' }; for (const f of STAMM) g[f] = x[f] || ''; g.art = ARTEN[x.art] ? x.art : art; if (!x.id) { g.name = ARTEN[g.art].t; g.norm = ARTEN[g.art].n; } return g; };
  async function neu(kundeId) {
    const k = await DB.get('kunden', kundeId); if (!k) throw new Error('Kunde nicht gefunden.');
    const v = { id: DB.id('psa'), art: 'pruefung', kundeId, status: 'entwurf', datum: heute(), zeit: new Date().toTimeString().slice(0, 5), ort: '', pruefart: 'Wiederkehrende Prüfung', pruefer: `${Psa.PERSON}, sachkundige Person nach DGUV Grundsatz 312-906`, geraete: (await stuecke(k)).sort((a, b) => bez(a).localeCompare(bez(b))).map(x => geraetNeu(x.art, x)), org: {}, kundeName: '', fotoNr: 0, erstellt: new Date().toISOString() };
    await DB.put('psa', v); return v;
  }
  const fotosVon = async id => (await DB.byIndex('dateien', 'besuch', id)).filter(d => d.art === 'psafoto').sort((a, b) => a.nr - b.nr);
  function ziel(v, t) {
    if (t[0] === 'org') return (v.org[t[1]] = v.org[t[1]] || {});
    if (t[0] !== 'g') return null;
    const g = v.geraete.find(x => x.id === t[1]); if (!g || !t[2]) return g;
    return (g.p[t[3]] = g.p[t[3]] || {});
  }
  // Folgen einer Eingabe: Art bestimmt Bezeichnung, Norm und Prüfpunkte; Ergebnis füllt den Maßnahmentext vor
  function nachEingabe(v, t, f) {
    if (t[0] !== 'g' || t[2]) return; const g = v.geraete.find(x => x.id === t[1]), texte = Object.values(MASS);
    if (f === 'art') { g.name = ARTEN[g.art].t; g.norm = ARTEN[g.art].n; g.p = {}; g.erg = ''; }
    if (f === 'erg' && (!g.mass || texte.includes(g.mass))) g.mass = MASS[g.erg] || '';
    if (['ablege', 'herst'].includes(f) && g.erg && g.erg !== 'gesperrt') { const s = vorschlag(g, v.datum); if (s === 'np' || s === 'aus') { g.erg = s; g.mass = MASS[s]; } }
  }

  // ---------- Ansichten ----------
  const domId = p => 'pg_' + p.replace(/\./g, '-');
  const seg = (pfad, liste, w, dis) => `<div class="seg prw" role="group">${liste.map(([a, t]) => `<button type="button" data-act="psagWert" data-id="${e(pfad)}" data-v="${a}" aria-pressed="${w === a}" ${dis}>${e(t)}</button>`).join('')}</div>`;
  const kamera = (ref, dis) => dis ? '' : `<label class="btn prcam">Foto<input type="file" accept="image/*" capture="environment" hidden data-psagfoto="${e(ref)}" data-kamera="1"></label><label class="btn prcam">Galerie<input type="file" accept="image/*" multiple hidden data-psagfoto="${e(ref)}"></label>`;
  const daumen = (fotos, ref, dis) => { const l = fotos.filter(x => x.ref === ref); return l.length ? `<div class="prthumbs">${l.map(x => `<img data-fthumb="${e(x.id)}" data-foto="${e(x.id)}" data-fototitel="Foto ${x.nr}" ${dis ? 'data-fotoweg="0"' : ''} alt="Foto ${x.nr}">`).join('')}</div>` : ''; };
  const punktHtml = (pfad, n, q, v, werte, fotos, dis, pflicht) => `<div class="ck pp" id="${domId(pfad)}"><div class="q"><b>${n}</b> ${e(q)}</div>${seg(pfad, werte, v.w, dis).replace('role="group"', `role="group"${fotos ? ` data-pfo data-pgp${pflicht ? ' data-pf="P"' : ''}` : ''}`)}
    <div class="row prnote"><input type="text" class="grow" placeholder="${v.w === 'mangel' ? 'Befund beschreiben' : 'Bemerkung'}" data-psaf="${pfad}.n" ${v.w === 'mangel' && fotos ? 'data-pf="F"' : ''} value="${e(v.n || '')}" ${dis}>${fotos ? kamera(pfad, dis) : ''}</div>${fotos ? daumen(fotos, pfad, dis) : ''}</div>`;
  const kopfzeile = (g, i, datum) => `<b>${i + 1}. ${e(bez(g))}</b> ${g.erg ? `<span class="badge ${g.erg === 'ok' ? 'ok' : 'warn'}">${ergText(g.erg)}</span>` : `<span class="badge">offen ${gesperrtFremd(g) ? '' : nurPunkte(g).filter(x => !wert(g, x[0])).length}</span>`} ${Pflicht.sum('PF')}`;
  function ergebnisHtml(v, g, dis) {
    const p = 'g.' + g.id, s = vorschlag(g, v.datum), f = Psa.feld, fremd = gesperrtFremd(g);
    return `<h3 class="prg">Ergebnis</h3>${abgelaufen(g, v.datum) ? '<div class="hint">Ablegereife erreicht. Die Ausrüstung darf nicht weiter benutzt werden.</div>' : ''}
      ${s && s !== g.erg && !dis ? `<p><button type="button" class="btn ye" data-act="psagErg" data-id="${p}" data-v="${s}">Vorschlag übernehmen: ${ergText(s)}</button></p>` : ''}
      ${f('Ergebnis', p + '.erg', g.erg, dis, { opt: fremd ? ERG.filter(x => x[0] !== 'ok' && x[0] !== 'auflage') : ERG, leer: 'bitte wählen', pf: 'P' })}
      ${g.erg && brauchtMass(g, v.datum) ? `${f('Maßnahme', p + '.mass', g.mass, dis, { rows: 3, pf: 'F' })}<div class="row">${f('Verantwortlich (Funktion)', p + '.wer', g.wer, dis, { kl: 'grow', pf: 'F', ph: 'z. B. Lagerleitung' })}${f('Frist, leer = sofort', p + '.frist', g.frist, dis, { typ: 'date', kl: 'grow' })}</div>` : ''}
      ${g.erg ? `<p>Nächste Prüfung: <b>${naechsteText(g, v.datum)}</b></p>` : ''}${['ok', 'auflage'].includes(g.erg) ? f('Früher prüfen (freiwillig, Monat)', p + '.kuerzer', g.kuerzer, dis, { typ: 'month' }) : ''}
      ${f('Prüfkennzeichnung am Gerät', p + '.kennz', g.kennz, dis, { opt: [['angebracht', 'angebracht'], ['nicht angebracht', 'nicht angebracht'], ['als gesperrt gekennzeichnet', 'als gesperrt gekennzeichnet']], leer: 'keine Angabe' })}`;
  }
  // Stammdaten, gleich in Prüfung (Pfad g.<id>.) und Bestand (Pfad leer)
  function stammHtml(x, p, dis) {
    const f = Psa.feld, a = (t, k, o) => f(t, p + k, x[k], dis, o);
    return `${a('Art', 'art', { opt: Object.entries(ARTEN).map(([k, y]) => [k, y.t]) })}${a('Bezeichnung', 'name')}
      <div class="row">${a('Hersteller', 'hersteller', { kl: 'grow' })}${a('Typ', 'typ', { kl: 'grow' })}</div><div class="row">${a('Seriennummer', 'serie', { kl: 'grow', pf: 'F' })}${a('Norm laut Kennzeichnung', 'norm', { kl: 'grow' })}</div>
      <div class="row">${a('Hergestellt', 'hergestellt', { typ: 'month', kl: 'grow' })}${a('Erste Benutzung', 'erste', { typ: 'month', kl: 'grow' })}</div>
      ${a('Ablegereife', 'ablege', { typ: 'month', pf: 'F' })}${a('Quelle der Ablegereife', 'quelle', { ph: 'z. B. Gebrauchsanleitung oder Kennzeichnung' })}<p class="mut">Ablegereife nur nach Herstellerangabe eintragen (DGUV Regel 112-198 Abschnitt 8.9).</p>
      ${ARTEN[x.art].fremd ? `<div class="hint">Prüfung nur durch den Hersteller oder eine von ihm autorisierte Person. Deine Sachkunde gilt hier nur, wenn der Hersteller es ausdrücklich zulässt.</div>${a('Fundstelle der Herstellerangabe, die deine Prüfung zulässt', 'herst', { ph: 'z. B. Gebrauchsanleitung, Ausgabe, Seite' })}` : ''}`;
  }
  function geraetHtml(v, g, i, fotos, dis) {
    const p = 'g.' + g.id, fremd = gesperrtFremd(g);
    return `<details class="card" id="${domId(p)}"><summary id="${domId(p)}-kopf">${kopfzeile(g, i)}</summary>
      <details class="sec"><summary>${e([g.hersteller, g.typ, g.ablege ? 'Ablegereife ' + monatDE(g.ablege) : ''].filter(Boolean).join(', ') || 'Stammdaten eintragen')} ${Pflicht.sum('F')}</summary><div class="body">${stammHtml(g, p + '.', dis)}
        <div class="row bstet">${g.etikett ? `<span class="badge">${e(g.etikett)}</span>${dis ? '' : `<button type="button" class="btn" data-act="psagEtikettWeg" data-id="${p}">Etikett lösen</button>`}` : dis ? '' : `<button type="button" class="btn" data-act="psagEtikett" data-id="${p}">Etikett zuordnen</button><span class="mut">freiwillig</span>`}</div></div></details>
      <div class="row prnote">${kamera(p, dis)}<span class="mut">Foto Gesamtansicht oder Kennzeichnung</span></div>${daumen(fotos, p, dis)}
      ${fremd ? `<h3 class="prg">Fremder Nachweis</h3><div class="row">${Psa.feld('Letzte Prüfung am', p + '.nwDatum', g.nwDatum, dis, { typ: 'date', kl: 'grow' })}${Psa.feld('Geprüft durch (Firma)', p + '.nwWer', g.nwWer, dis, { kl: 'grow' })}</div>`
        : `${punkte(g).map(x => Array.isArray(x) ? punktHtml(`${p}.p.${nr(x[0])}`, x[0], x[1], g.p[nr(x[0])] || {}, P_WERTE, fotos, dis, PUNKT_NOETIG(g)) : `<h3 class="prg">${x}</h3>`).join('')}${dis ? '' : `<p><button type="button" class="btn" data-act="psagRest" data-id="${p}">Übrige Punkte sind i. O.</button></p>`}`}
      <div id="${domId(p)}-erg">${ergebnisHtml(v, g, dis)}</div>
      ${dis ? '' : Vorgang.wegKnopf('psagWeg', p, 'Aus dieser Prüfung nehmen')}</details>`;
  }
  async function html(v) {
    const k = await DB.get('kunden', v.kundeId) || {}, zu = v.status !== 'entwurf', dis = zu ? 'disabled' : '', fotos = await fotosVon(v.id), f = Psa.feld;
    return `${Psa.kopfTitel('Prüfung PSA gegen Absturz', k)}${Psa.kopfKarte(v)}
        <div class="row" style="margin-top:8px">${f('Prüfdatum', 'datum', v.datum, dis, { typ: 'date', kl: 'grow', pf: 'P' })}${f('Ort', 'ort', v.ort, dis, { kl: 'grow', ph: 'z. B. Werkstatt' })}</div>
        ${f('Prüfart', 'pruefart', v.pruefart, dis, { opt: ['Wiederkehrende Prüfung', 'Prüfung vor der ersten Benutzung', 'Prüfung nach besonderem Anlass'].map(x => [x, x]) })}${f('Prüferin / Prüfer', 'pruefer', v.pruefer, dis)}</div>
      <h3>Ausrüstung (${v.geraete.length})</h3>${v.geraete.map((g, i) => geraetHtml(v, g, i, fotos, dis)).join('') || '<p class="mut">Noch keine Ausrüstung. Nach dem Abschluss merkt sich die App den Bestand für die nächste Prüfung.</p>'}
      ${zu ? '' : `<div class="card"><label class="f"><span>Ausrüstung hinzufügen</span><select id="psagNeu" ${v.geraete.length ? '' : 'data-pf="P" data-pfleer="1"'}><option value="">bitte wählen</option>${Object.entries(ARTEN).map(([a, x]) => `<option value="${a}">${e(x.t)}</option>`).join('')}</select></label>${v.geraete.some(g => g.etikett) ? '<p><button type="button" class="btn" data-act="psagScan">Etikett scannen</button></p>' : ''}</div>`}
      <h3>Organisation im Betrieb</h3><div class="card">${ORG.map(([n, q]) => { const o = v.org[nr(n)] || {}, p = 'org.' + nr(n); return punktHtml(p, n, q, o, O_WERTE, null, dis) + (o.w === 'mangel' ? `<div>${f('Maßnahme', p + '.mass', o.mass, dis, { rows: 2 })}<div class="row">${f('Verantwortlich (Funktion)', p + '.wer', o.wer, dis, { kl: 'grow' })}${f('Frist, leer = sofort', p + '.frist', o.frist, dis, { typ: 'date', kl: 'grow' })}</div></div>` : ''); }).join('')}</div>
      ${await Psa.abschlussHtml(v, k, 'Ablage nach 200_Regal und Leiterprüfungen als Word mit den Fotos. Der Bestand des Kunden wird übernommen.')}`;
  }
  const letzteText = x => x.gesperrt ? 'gesperrt' : x.letzte ? `${x.letzte.erg === 'fremd' ? 'fremder Nachweis' : 'geprüft'} ${api.datumDE(x.letzte.datum)}${x.letzte.erg === 'fremd' ? '' : ', ' + ergText(x.letzte.erg)}` : 'noch nicht geprüft';
  const views = {
    async psag(arg) {
      if (!arg) { location.replace('#psa'); return ''; }
      if (arg.startsWith('neu~')) { const v = await neu(arg.slice(4)); location.replace('#psag/' + v.id); return '<p class="mut">Wird angelegt …</p>'; }
      if (arg.startsWith('k~')) {
        const k = await DB.get('kunden', arg.slice(2)); if (!k) return '<p>Kunde nicht gefunden.</p>';
        const l = (await stuecke(k)).sort((a, b) => bez(a).localeCompare(bez(b))), aus = (await Psa.alle('s')).filter(x => x.weg === 'aus' && Psa.gehoert(x, k)), id = encodeURIComponent(k.id);
        const z = x => `<a href="#psag/e~${e(x.id)}"><span class="grow">${e(bez(x))}${x.etikett ? ` <span class="badge">${e(x.etikett)}</span>` : ''}<br><span class="mut">${[[x.hersteller, x.typ].filter(Boolean).join(' '), letzteText(x), x.bis && !x.weg ? 'nächste ' + monatDE(x.bis) : ''].filter(Boolean).map(e).join(' · ')}</span></span></a>`;
        return `${Psa.kopfTitel('Bestand PSAgA', k)}<p><a class="btn ye" href="#psag/neu~${id}">Neue Prüfung</a> <a class="btn" href="#psag/e~${DB.id('ps')}~${id}">+ Ausrüstung</a></p><div class="list card">${l.map(z).join('') || '<span class="mut">Noch keine Ausrüstung. Der Bestand füllt sich auch mit der ersten Prüfung.</span>'}</div>
          ${aus.length ? `<details class="card" id="psagAus"><summary><b>Ausgesondert (${aus.length})</b></summary><div class="list">${aus.map(z).join('')}</div></details>` : ''}`;
      }
      if (arg.startsWith('e~')) {
        const [, id, kid] = arg.split('~'), x = (await Psa.alle('s')).find(y => y.id === id) || (kid ? { id, art: 'gurt', name: ARTEN.gurt.t, norm: ARTEN.gurt.n, neu: 1 } : null); if (!x) return '<p>Eintrag nicht gefunden.</p>';
        const k = kid ? await DB.get('kunden', kid) : await kundeZu(x), dis = x.weg ? 'disabled' : '', bf = (t, f, o) => Psa.feld(t, f, x[f], dis, o);
        return `${Psa.kopfTitel(e(bez(x)), k || {})}<p><a href="#psag/k~${encodeURIComponent(k ? k.id : '')}">Zum Bestand</a></p><div class="card" data-psagst="1">${stammHtml(x, '', dis).replace(/data-psaf=/g, 'data-psags=')}
            <p>Stand: ${e(letzteText(x))}</p>${bf('Nächste Prüfung', 'bis', { typ: 'month' }).replace('data-psaf=', 'data-psags=')}</div>
          ${ARTEN[x.art].fremd && !x.weg ? `<div class="card"><h3>Fremden Nachweis eintragen</h3><div class="row"><label class="f grow"><span>Geprüft am</span><input type="date" id="psagNwD"></label><label class="f grow"><span>Geprüft durch (Firma)</span><input type="text" id="psagNwW"></label></div><p><button type="button" class="btn" data-act="psagNachweis">Übernehmen</button></p></div>` : ''}
          <div class="card"><b>Etikett</b> <span class="mut">freiwillig</span><p class="row">${x.etikett ? `<span class="badge">${e(x.etikett)}</span><button type="button" class="btn" data-act="psagEtikettWeg">Etikett lösen</button>` : '<button type="button" class="btn" data-act="psagEtikett">Etikett zuordnen</button>'}</p></div>
          <p><button type="button" class="btn ye" data-act="psagHoch">Speichern &amp; abgleichen</button> ${x.neu ? '' : `<button type="button" class="btn" data-act="psagAus" data-id="${x.weg ? '' : 'aus'}">${x.weg ? 'Wieder in Benutzung' : 'Als ausgesondert eintragen'}</button> ${Vorgang.wegKnopf('psagStWeg', x.id, 'Aus dem Bestand entfernen')}`}</p>`;
      }
      return Psa.views.psa(arg);
    }
  };
  async function bestandKunden() {
    const l = await stuecke(), kunden = (await DB.all('kunden')).filter(k => l.some(x => Psa.gehoert(x, k))).sort((a, b) => a.name.localeCompare(b.name));
    return `${kunden.length ? `<div class="list card">${kunden.map(k => `<a href="#psag/k~${encodeURIComponent(k.id)}"><span class="grow">${e(k.name)}<br><span class="mut">${e(kundeArt(k))}</span></span><span class="badge">${l.filter(x => Psa.gehoert(x, k)).length}</span></a>`).join('')}</div>` : '<p class="mut">Noch kein Bestand erfasst.</p>'}
      <h3>Anderer Kunde</h3>${await Menue.kundeWaehlen('psa', k => '#psag/k~' + encodeURIComponent(k.id))}`;
  }

  // ---------- Knöpfe ----------
  const hier = () => api.aktuell().arg;
  async function stueckAendern(fn) {
    const [, id, kid] = hier().split('~');
    await Psa.merken(async ein => { const alt = ein['s|' + id]; if (!alt && !kid) throw new Error('Eintrag nicht gefunden.'); const x = alt ? { ...alt } : { kundeId: kid, art: 'gurt', name: ARTEN.gurt.t, norm: ARTEN.gurt.n, weg: '', bis: '', letzte: null }; fn(x); return { ['s|' + id]: x }; });
  }
  async function stammEingabe(el, still) {
    const f = el.dataset.psags, w = el.value; if (el.type === 'month' && ((!w && el.validity.badInput) || (w && w < '1980'))) return;
    const alt = (await Psa.alle('s')).find(y => y.id === hier().split('~')[1]); if (alt && (alt[f] || '') === w) return;
    await stueckAendern(x => { x[f] = w; if (f === 'art') { x.name = ARTEN[w].t; x.norm = ARTEN[w].n; } });
    if (!still && el.matches('select')) await api.render();
  }
  // Nur den angetippten Punkt und das Ergebnis neu zeichnen, damit die Seite ruhig bleibt
  async function neuZeichnen(id, pfad) {
    const v = await DB.get('psa', id), t = pfad.split('.'), fotos = await fotosVon(id), tausche = (d, h) => { if (d) d.outerHTML = h; };
    if (t[0] === 'org') return api.render();
    const i = v.geraete.findIndex(g => g.id === t[1]), g = v.geraete[i], p = 'g.' + g.id, x = nurPunkte(g).find(y => nr(y[0]) === t[3]);
    if (x) tausche(document.getElementById(domId(pfad)), punktHtml(pfad, x[0], x[1], g.p[t[3]] || {}, P_WERTE, fotos, '', true));
    document.getElementById(domId(p) + '-kopf').innerHTML = kopfzeile(g, i); document.getElementById(domId(p) + '-erg').innerHTML = ergebnisHtml(v, g, '');
    for (const s of document.getElementById(domId(p)).querySelectorAll('[data-pgp]')) s.dataset.pf = PUNKT_NOETIG(g) ? 'P' : '';
  }
  async function aktion(t) {
    const act = t.dataset.act, x = t.dataset.id || ''; if (!act || !act.startsWith('psag')) return false;
    const id = hier(), g = v => v.geraete.find(y => y.id === x.split('.')[1]);
    switch (act) {
      case 'psagWert': {
        const w = t.dataset.v, p = x.split('.');
        await Psa.inhaltAendern(id, v => { const z = ziel(v, p); z.w = z.w === w ? '' : w; if (p[0] === 'org') { if (z.w === 'mangel' && !z.mass) z.mass = ORG.find(o => nr(o[0]) === p[1])[2]; } else { const y = v.geraete.find(q => q.id === p[1]); if (y.erg && y.erg !== vorschlag(y, v.datum)) y.erg = ''; } });
        await neuZeichnen(id, x); return true;
      }
      case 'psagErg': await Psa.inhaltAendern(id, v => { const y = g(v); y.erg = t.dataset.v; nachEingabe(v, x.split('.'), 'erg'); }); await neuZeichnen(id, x); return true;
      case 'psagRest': {
        await Psa.inhaltAendern(id, v => { const y = g(v); for (const p of nurPunkte(y)) if (!wert(y, p[0]) && !(p[0] === '1.2' && !y.ablege)) y.p[nr(p[0])] = { ...(y.p[nr(p[0])] || {}), w: 'io' }; });
        const y = g(await DB.get('psa', id)); if (!wert(y, '1.2')) api.toast('Punkt 1.2 bleibt offen: Die Ablegereife ist nicht eingetragen. Bitte selbst bewerten.', 6000);
        await api.render(); return true;
      }
      case 'psagWeg': {
        Busy.aus(); const y = g(await DB.get('psa', id)); if (!confirm(`${bez(y)} aus dieser Prüfung nehmen?\n\nFotos und Eingaben dazu werden aus der App entfernt. Im Bestand bleibt die Ausrüstung mit ihrem bisherigen Stand.`)) return true;
        await Psa.inhaltAendern(id, v => { v.geraete = v.geraete.filter(q => q.id !== y.id); }); for (const f of await fotosVon(id)) if (f.ref === 'g.' + y.id || f.ref.startsWith(`g.${y.id}.`)) await DB.del('dateien', f.id);
        await api.render(); return true;
      }
      case 'psagScan': { const n = await Bst.scannen(); if (!n) return true; const y = (await DB.get('psa', id)).geraete.find(q => q.etikett === n); if (!y) { await Vorgang.meldung('Nicht in dieser Prüfung', `${n} gehört zu keiner Ausrüstung in dieser Prüfung.`); return true; } const d = document.getElementById(domId('g.' + y.id)); d.open = true; d.scrollIntoView({ block: 'start' }); return true; }
      case 'psagEtikett': {
        const n = await Bst.scannen(); if (!n) return true;
        if (x) { const v = await DB.get('psa', id), y = g(v); if (v.geraete.some(q => q !== y && q.etikett === n)) { await Vorgang.meldung('Etikett schon vergeben', `${n} ist in dieser Prüfung schon zugeordnet.`); return true; } if (!(await frei(n, y.bid))) return true; await Psa.inhaltAendern(id, q => { g(q).etikett = n; }); }
        else { if (!(await frei(n, id.split('~')[1]))) return true; await stueckAendern(q => { q.etikett = n; }); }
        api.toast(`${n} zugeordnet.`); await api.render(); return true;
      }
      case 'psagEtikettWeg': if (x) await Psa.inhaltAendern(id, v => { g(v).etikett = ''; }); else await stueckAendern(q => { q.etikett = ''; }); await api.render(); return true;
      case 'psagNachweis': {
        const d = document.getElementById('psagNwD').value, w = document.getElementById('psagNwW').value; if (!d || d > heute()) { api.toast('Bitte das Datum der Prüfung eintragen, nicht in der Zukunft.'); return true; }
        await stueckAendern(q => { q.letzte = { datum: d, erg: 'fremd', wer: w }; q.gesperrt = false; q.bis = [plus12(d), q.ablege].filter(Boolean).sort()[0]; }); await api.render(); return true;
      }
      case 'psagAus': Busy.aus(); if (x && !confirm('Als ausgesondert eintragen?\n\nDie Ausrüstung erscheint nicht mehr in neuen Prüfungen und Fristen. Ein Etikett wird frei.')) return true; await stueckAendern(q => { q.weg = x; if (x) q.etikett = ''; }); await api.render(); return true;
      case 'psagStWeg': {
        const y = (await Psa.alle('s')).find(q => q.id === x), k = await kundeZu(y); Busy.aus(); if (!confirm(`${bez(y)} aus dem Bestand entfernen?\n\nGilt für alle Geräte. Prüfungen und Dateien in Drive bleiben erhalten.`)) return true;
        await Psa.merken(async ein => ({ ['s|' + x]: { ...ein['s|' + x], weg: 'weg', etikett: '' } })); location.hash = k ? 'psag/k~' + encodeURIComponent(k.id) : 'psa'; return true;
      }
      case 'psagHoch': { if (!(await Psa.alle('s')).some(y => y.id === id.split('~')[1])) await stueckAendern(() => {}); await api.sync({ art: 'psabestand' }, true); return true; }
    }
    return false;
  }
  async function fotoAufnahme(el) {
    const files = [...el.files], ref = el.dataset.psagfoto, id = hier(); el.value = '';
    for (const file of files) {
      const zeit = await api.aufnahmezeit(file), blob = await api.verkleinern(file, CONFIG.foto.maxKante, CONFIG.foto.qualitaet), thumb = await api.verkleinern(blob, 320, 0.7);
      const v = await Psa.inhaltAendern(id, x => { x.fotoNr = (x.fotoNr || 0) + 1; });
      await DB.put('dateien', { id: DB.id('pf'), besuchId: id, art: 'psafoto', nr: v.fotoNr, ref, aufgenommen: zeit, blob, thumb, mime: 'image/jpeg', driveId: null });
      if (el.dataset.kamera && (await DB.setting('fotoKopie')) !== false) { const k = await DB.get('kunden', v.kundeId); api.speichern(file, `MG-ASI_${v.datum}_PSAgA_${san(k ? k.name : 'Kunde').replace(/\s+/g, '_')}_${String(v.fotoNr).padStart(3, '0')}.jpg`); }
    }
    api.toast(files.length > 1 ? `${files.length} Fotos gespeichert.` : 'Foto gespeichert.'); await api.render();
  }
  const FOLGE = 'Ausrüstung ohne Ergebnis, mit offenen Prüfpunkten oder mit widersprüchlichem Ergebnis steht im Protokoll und im Bestand als „nicht geprüft“, nie als „i. O.“. Die Prüfung bleibt als unvollständig markiert und lässt sich ergänzen.';
  // Warum ein Ergebnis nicht als Freigabe gelten kann: [Text, Selektor] oder null
  function einwand(v, g) {
    const p = nurPunkte(g), q = 'g.' + g.id, off = p.filter(x => !wert(g, x[0])), m = p.filter(x => wert(g, x[0]) === 'mangel'), feld = `[data-psaf="${q}.erg"]`;
    if (!g.erg) return ['Ergebnis', feld];
    if (g.erg !== 'ok' && g.erg !== 'auflage') return null;
    if (gesperrtFremd(g)) return ['eigene Prüfung ist ohne Herstellerangabe nicht zulässig', `[data-psaf="${q}.herst"]`];
    if (abgelaufen(g, v.datum)) return [`Ablegereife erreicht, „${ergText(g.erg)}“ passt nicht dazu`, feld];
    if (off.length) return [`${off.length} ${off.length === 1 ? 'Prüfpunkt' : 'Prüfpunkte'} nicht bewertet`, '#' + domId(`${q}.p.${nr(off[0][0])}`)];
    if (g.erg === 'ok' && m.length) return [`Prüfpunkt ${m.map(x => x[0]).join(', ')} ist nicht in Ordnung, „i. O.“ passt nicht dazu`, feld];
    if (m.some(x => x[2])) return [`Mangel an Prüfpunkt ${m.filter(x => x[2]).map(x => x[0]).join(', ')} verlangt „gesperrt“ oder „aussondern“`, feld];
    return null;
  }
  // Nach „Trotzdem weiter“: Was nicht freigegeben werden kann, gilt als nicht geprüft
  function ungeprueft(v) {
    for (const g of v.geraete) if (einwand(v, g)) { g.erg = 'np'; if (!str(g.mass) || Object.values(MASS).includes(g.mass)) g.mass = gesperrtFremd(g) ? MASS.np : 'Bis zum Abschluss der Prüfung nicht benutzen, Prüfung nachholen'; }
  }
  async function pruefen(v, k) {
    const L = [], hin = [], n = g => `Nr. ${v.geraete.indexOf(g) + 1} ${bez(g)}`, viele = (l, was) => l.length > 8 ? [...l.slice(0, 8), { ...l[8], t: `und ${l.length - 8} weitere ${was}` }] : l;
    if (v.datum > heute()) L.push({ s: 'P', t: 'Prüfdatum (liegt in der Zukunft)', z: '[data-psaf="datum"]' });
    if (!v.geraete.length) L.push({ s: 'P', t: 'Mindestens eine Ausrüstung', z: '#psagNeu' });
    L.push(...viele(v.geraete.map(g => { const w = einwand(v, g); return w && { s: 'P', t: `${n(g)}: ${w[0]}`, z: w[1] }; }).filter(Boolean), 'Ausrüstungen'));
    const F = [];
    for (const g of v.geraete) {
      const q = 'g.' + g.id, f = x => `[data-psaf="${q}.${x}"]`, m = nurPunkte(g).filter(x => wert(g, x[0]) === 'mangel' && !str(g.p[nr(x[0])].n)), fehlt = [];
      if (!str(g.serie)) fehlt.push(['Seriennummer', f('serie')]);
      if (!g.ablege) fehlt.push(['Ablegereife', f('ablege')]);
      if (m.length) fehlt.push(['Befund', f(`p.${nr(m[0][0])}.n`)]);
      if (g.erg && brauchtMass(g, v.datum)) { if (!str(g.mass)) fehlt.push(['Maßnahme', f('mass')]); if (!str(g.wer)) fehlt.push(['Verantwortliche', f('wer')]); }
      if (fehlt.length) F.push({ s: 'F', t: `${n(g)}: ${fehlt.map(x => x[0]).join(', ')}`, z: fehlt[0][1] });
    }
    L.push(...viele(F, 'Ausrüstungen'));
    const o = ORG.filter(x => !(v.org[nr(x[0])] || {}).w); if (o.length) hin.push(`Organisation nicht bewertet: ${o.map(x => x[0]).join(', ')}`);
    const da = new Set(v.geraete.map(g => g.bid)), fehlt = (await stuecke(k)).filter(x => !da.has(x.id)); if (fehlt.length) hin.push(`Im Bestand, aber nicht in dieser Prüfung: ${fehlt.map(bez).join('; ')}`);
    return { luecken: L, hin };
  }

  // ---------- Word ----------
  const maengelVon = v => [...v.geraete.map((g, i) => brauchtMass(g, v.datum) ? { bez: `Nr. ${i + 1}${g.serie ? ', ' + g.serie : ''}`, text: befund(g), mass: g.mass, wer: g.wer, frist: g.frist } : null), ...ORG.map(([n, q]) => { const o = v.org[nr(n)] || {}; return o.w === 'mangel' ? { bez: 'Organisation ' + n, text: str(o.n) || `offen: ${q}`, mass: o.mass, wer: o.wer, frist: o.frist } : null; })].filter(Boolean);
  async function word(v, k, vorschau) {
    const W = Word.Formular, d = Word.dokument(), O = [], fotos = await fotosVon(v.id), farb = (t, f) => ({ t, b: 1, jc: 'center', fill: W.F[f] }), DE = api.datumDE, pw = { io: farb('i. O.', 'gruen'), mangel: farb('n. i. O.', 'rot'), entf: { t: 'entfällt', jc: 'center' } };
    const nichts = { t: 'nicht bewertet', jc: 'center' };
    await Psa.anfang(d, O, v, k, 'Prüfprotokoll PSA gegen Absturz', 'DGUV Regel 112-198 Abschnitt 10.3, DGUV Grundsatz 312-906, Gebrauchsanleitungen der Hersteller', vorschau);
    O.push(W.daten([['Unternehmen', k.name], ['Anschrift', Psa.adresse(k)], ['Prüfdatum und Ort', [DE(v.datum), v.ort].filter(Boolean).join(', ')], ['Prüfart', v.pruefart], ['Prüferin / Prüfer', v.pruefer]]));
    O.push(W.titel('Ergebnis der Prüfung'), W.raster([0.8, 3.4, 2.1, 2.2, 1.9, 2.1, 2.2, 2.3], ['Nr.', 'Ausrüstung', 'Hersteller, Typ', 'Serien-Nr.', 'Hergestellt', 'Ablegereife', 'Ergebnis', 'Nächste Prüfung'],
      v.geraete.map((g, i) => [String(i + 1), g.name, [g.hersteller, g.typ].filter(Boolean).join(' '), g.serie, monatDE(g.hergestellt), monatDE(g.ablege) || 'nicht bekannt', farb(g.erg ? ergText(g.erg) : 'nicht geprüft', ERGFARBE[g.erg] || 'gelb'), naechsteText(g, v.datum)]), 380));
    O.push(W.klein('Ergebnis: i. O. / i. O. mit Auflage / gesperrt / aussondern / nicht geprüft. Die nächste Prüfung ist spätestens nach 12 Monaten fällig, bei Bedarf oder Herstellervorgabe früher, und nie später als die Ablegereife.'));
    const m = maengelVon(v);
    O.push(W.titel('Mängel und Maßnahmen'), m.length ? W.raster([0.8, 2.6, 4.4, 4.7, 2.5, 2.0], ['Nr.', 'Ausrüstung', 'Befund', 'Maßnahme', 'Verantwortlich', 'Frist'], m.map((x, i) => [String(i + 1), x.bez, x.text, str(x.mass) || 'offen', str(x.wer) || 'offen', x.frist ? DE(x.frist) : 'sofort']), 440) : Word.txt('Keine.'));
    O.push(W.titel('Organisation im Betrieb'), W.raster([1.1, 8, 2.2, 5.7], ['Nr.', 'Prüfpunkt', 'Ergebnis', 'Bemerkung'], ORG.map(([n, q]) => { const o = v.org[nr(n)] || {}; return [n, q, o.w === 'mangel' ? farb('offen', 'gelb') : pw[o.w] || nichts, o.n || '']; })));
    O.push(Word.txt('Die Prüfung gibt den Zustand am Prüftag wieder. Sie ersetzt nicht die Sicht- und Funktionsprüfung vor jeder Benutzung. Nach einem Sturz oder bei Schäden ist die Ausrüstung sofort der Benutzung zu entziehen.', { before: 120, after: 40, keep: 1 }));
    O.push(await Psa.unterschriften(d, v, 'Unternehmen (Protokoll erhalten)', 'Prüferin / Prüfer (sachkundige Person)', vorschau, false));
    const bild = async (f, b = 3, h = 4) => { const x = await d.masse(f.blob); return Word.par(d.bild(f.blob, x.w, x.h, b * 360000, h * 360000, `Foto ${f.nr}`), { after: 0, jc: 'center' }) + Word.txt(`Foto ${f.nr}`, { sz: 14, after: 0, jc: 'center' }); };
    const bilder = async (ref, b, h) => { let x = ''; for (const f of fotos.filter(y => y.ref === ref)) x += await bild(f, b, h); return x; };
    for (const [i, g] of v.geraete.entries()) {
      const fremd = gesperrtFremd(g), p = 'g.' + g.id;
      O.push(Word.titel(`Prüfblatt ${i + 1}: ${g.name}`, { brk: 1, before: 0 }));
      O.push(W.daten([['Hersteller, Typ, Norm', [[g.hersteller, g.typ].filter(Boolean).join(' '), g.norm].filter(Boolean).join(', ')], ['Seriennummer / Etikett', `${g.serie || 'nicht lesbar oder nicht erfasst'} / ${g.etikett || 'ohne Etikett'}`], ['Hergestellt / erste Benutzung', `${monatDE(g.hergestellt) || 'nicht bekannt'} / ${monatDE(g.erste) || 'nicht bekannt'}`], ['Ablegereife (Quelle)', g.ablege ? `${monatDE(g.ablege)}${g.quelle ? ` (${g.quelle})` : ''}` : 'nicht bekannt'],
        ...(ARTEN[g.art].fremd && !fremd ? [['Herstellerangabe zur Prüfung', g.herst]] : []), ['Ergebnis', `${ergText(g.erg)}, nächste Prüfung ${naechsteText(g, v.datum)}`], ['Prüfkennzeichnung', g.kennz || 'keine Angabe']]), Word.txt('', { sz: 10, after: 0 }));
      if (fremd) O.push(Word.txt('Keine eigene Prüfung. Höhensicherungs- und Abseilgeräte prüft der Hersteller oder eine von ihm autorisierte Person.', { before: 60 }), W.daten([['Fremder Nachweis', g.nwDatum ? `${DE(g.nwDatum)}${g.nwWer ? ', ' + g.nwWer : ''}` : 'liegt nicht vor']]));
      else {
        const z = []; for (const x of punkte(g)) { if (!Array.isArray(x)) { z.push(x); continue; } const w = g.p[nr(x[0])] || {}, xml = await bilder(`${p}.p.${nr(x[0])}`); z.push([x[0], x[1], pw[w.w] || nichts, w.n || '', xml ? { xml } : '']); }
        O.push(W.raster([1, 5.7, 1.9, 4.7, 3.7], ['Nr.', 'Prüfpunkt', 'Ergebnis', 'Befund / Bemerkung', 'Foto'], z));
      }
      const ges = fotos.filter(f => f.ref === p); if (ges.length) { const zellen = []; for (const f of ges) zellen.push({ xml: await bild(f, 5.2, 5.2) }); O.push(Word.txt('', { sz: 10, after: 0 })); const r = []; for (let j = 0; j < zellen.length; j += 3) r.push([0, 1, 2].map(q => zellen[j + q] || '')); O.push(Word.tabelle([3212, 3213, 3213], null, r, { linie: 'none' })); }
    }
    return d.fertig(O, `Prüfprotokoll PSAgA, ${k.name}, ${DE(v.datum)}`, { formular: 1, sz: 22, kopf: [Kopf.art(v.kopf), 'Arbeitssicherheit | Prüfprotokoll PSAgA'] });
  }

  // ---------- Abgleich ----------
  const ordner = v => ['200_Regal und Leiterprüfungen', `${v.datum}_PSAgA`];
  async function fotosHochladen(v, dir) {
    let n = 0, fDir = null; const l = await fotosVon(v.id);
    for (const [i, f] of l.entries()) {
      const t = f.ref.split('.'), gi = v.geraete.findIndex(g => g.id === t[1]), g = v.geraete[gi], name = `Foto_${String(f.nr).padStart(3, '0')}_${v.datum}_${v.zeit.replace(':', '')}_${san(g ? `Nr${gi + 1}_${g.name}${t[3] ? '_' + t[3].replace('_', '-') : ''}` : 'PSAgA')}.jpg`; if (f.driveId && f.dateiname === name) continue;
      Busy.text(`Abgleich: Prüfung PSAgA, Foto ${i + 1} von ${l.length} …`); fDir = fDir || await Drive.ensureFolder('Fotos', dir);
      f.driveId = await Drive.upload(name, 'image/jpeg', f.blob, fDir, f.driveId || undefined); f.dateiname = name; await DB.put('dateien', f); n++;
    }
    return n;
  }
  const daten = async v => ({ ...v, geraete: v.geraete.map(g => ({ ...g, ergebnis: ergText(g.erg), naechste: naechste(g, v.datum) })), fotos: (await fotosVon(v.id)).map(f => ({ nr: f.nr, ref: f.ref, datei: f.dateiname, driveId: f.driveId })) });
  // Eintrag im gemeinsamen Stand, Grundlage für „Fristen und Mängel“
  const eintrag = v => ({ geraete: v.geraete.map(g => ({ bid: g.bid, name: bez(g), erg: g.erg, mangel: brauchtMass(g, v.datum) ? { text: befund(g), mass: g.mass, wer: g.wer, frist: g.frist } : null })), org: ORG.map(([n, q]) => { const o = v.org[nr(n)] || {}; return { nr: n, w: o.w || '', q, text: o.n || '', mass: o.mass || '', wer: o.wer || '', frist: o.frist || '' }; }).filter(o => o.w) });

  function init(a) {
    api = a;
    const fehler = err => { console.error(err); api.toast(err.message || String(err), 6000); }, warte = new WeakMap();
    document.addEventListener('change', ev => {
      const el = ev.target; if (!el.matches) return;
      if (el.matches('input[data-psagfoto]') && el.files.length) Busy.lauf('Foto wird gespeichert …', fotoAufnahme(el)).catch(fehler);
      else if (el.id === 'psagNeu' && el.value) { const g = geraetNeu(el.value); Psa.inhaltAendern(hier(), v => { v.geraete.push(g); }).then(() => api.render()).then(() => { const d = document.getElementById(domId('g.' + g.id)); if (d) { d.open = true; const s = d.querySelector('details.sec'); if (s) s.open = true; d.scrollIntoView({ block: 'start' }); } }).catch(fehler); }
      else if (el.matches('[data-psags]')) { clearTimeout(warte.get(el)); stammEingabe(el).catch(fehler); }
    });
    document.addEventListener('input', ev => { const el = ev.target; if (!el.matches || !el.matches('input[type=text][data-psags]')) return; clearTimeout(warte.get(el)); warte.set(el, setTimeout(() => { if (el.isConnected) stammEingabe(el, true).catch(() => {}); }, 600)); });
  }
  return { init, views, aktion, html, pruefen, ungeprueft, FOLGE, word, ordner, daten, eintrag, inBestand, fotosHochladen, ziel, nachEingabe, stuecke, bestandKunden, belegt, frei, bez, _test: { ARTEN, vorschlag, naechste, punkte, nr } };
})();
