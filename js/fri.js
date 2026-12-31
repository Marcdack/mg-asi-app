// Fristen und offene Mängel (Marco 24.12.2026): je Kunde eine gemeinsame Liste offener Mängel und Maßnahmen aus allen Modulen und
// darauf aufbauend, was fällig ist: GfB, Begehung, ASA-Sitzung, Regal- und Leiterprüfung, Mängel, Wiedervorlagen, Stundenkonto.
// ASD-Kunden, Individual-Kunden und SiGeKo-Baustellen (SVG und privat) werden getrennt angezeigt.
// Grundsatz: Es wird nur gerechnet, was belegt ist. Fehlt eine Angabe, steht „Angabe fehlt“, nie ein geschätzter Termin.
// Quellen: Begehungen und Feststellungen, Regal-/Leiterprüfungen (Dateien in Drive, alle Geräte), ASA-Sitzungen, Baustellen, Kundenliste
// aus myASI. Erledigt, Frist, Zuständige, Wiedervorlagen und Startwerte liegen in myASI/_app/fristen.json (mg-asi-fristen/1):
//   eintraege { e: Startwerte, m|<Mangel>: Stand, w|<Kunde>|<Thema>: Wiedervorlage, t|<id>: eigene Wiedervorlage }
//   Jeder Eintrag trägt einen Zeitstempel g, je Eintrag gilt der neueste. Noch nicht Übertragenes steht im Gerät in friNeu.
// ASA-Maßnahmen und Baustellenmängel werden nur in ihrem Modul geführt und hier angezeigt. Nach myASI wird nichts geschrieben.
const Fri = (() => {
  let api;
  const LISTE = 'fristen.json', FORMAT = 'mg-asi-fristen/1';
  const START = { gfbJahre: 3, begehungAsd: 24, begehungInd: 12, vorlaufTage: 60, brLoescher: 24, brUnterw: 12, brHelfer: 36, brUebung: 24, brBso: 24, brBeg: 12 };
  const WERTE = [['gfbJahre', 'GfB prüfen nach (Jahre)', 1, 10], ['begehungAsd', 'Nächste Begehung bei ASD-Kunden nach (Monate)', 1, 60], ['begehungInd', 'Nächste Begehung bei Individual-Kunden nach (Monate)', 1, 60], ['vorlaufTage', 'Als „bald fällig“ anzeigen (Tage vorher)', 7, 180],
    ['brLoescher', 'Brandschutz: Feuerlöscher warten nach (Monate)', 1, 60], ['brUnterw', 'Brandschutz: Unterweisung nach (Monate)', 1, 12], ['brHelfer', 'Brandschutz: Brandschutzhelfer wiederholen nach (Monate)', 1, 60],
    ['brUebung', 'Brandschutz: Evakuierungsübung nach (Monate)', 1, 60], ['brBso', 'Brandschutz: Brandschutzordnung überprüfen nach (Monate)', 1, 60], ['brBeg', 'Brandschutz: nächste Brandschutzbegehung nach (Monate)', 1, 60]];
  // Dringlichkeit: d dringend, b bald fällig oder zu klären, f Angabe fehlt, o in Ordnung, n nichts erfasst
  const RANG = { d: 0, b: 1, f: 2, o: 3, n: 4 };
  const THEMEN = [['gfb', 'GfB'], ['beg', 'Begehung'], ['asa', 'ASA-Sitzung'], ['regal', 'Regalprüfung'], ['leiter', 'Leiterprüfung'], ['psa', 'PSA-Plan'], ['psaga', 'Prüfung PSAgA'], ['brand', 'Brandschutz'], ['mangel', 'Mängel'], ['wv', 'Wiedervorlagen'], ['wf', 'Workflow'], ['std', 'Stundenkonto']];
  const TNAME = Object.fromEntries(THEMEN);
  const BEGEHUNG_NR = new Set([1501, 1502]), VOR_ORT = new Set([1201, 1401, 1501, 1502, 1601, 1602]);   // Leistungsnummern der ASD

  const e = s => api.e(s), de = d => api.datumDE(d);
  const tagVon = d => d.toLocaleDateString('sv-SE'), heute = () => tagVon(new Date());
  const jetzt = () => new Date().toISOString();
  const plusTage = (datum, n) => { const d = new Date(datum + 'T12:00:00'); d.setDate(d.getDate() + n); return tagVon(d); };
  // Monate dazu, am Monatsende ohne Überlauf (31.01. plus 1 Monat = 28.02.)
  const plusMonate = (datum, n) => { const d = new Date(datum + 'T12:00:00'), t = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(t, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return tagVon(d); };
  const monatsEnde = ym => { const [j, m] = ym.split('-').map(Number); return tagVon(new Date(j, m, 0, 12)); };
  const folgeQuartalEnde = datum => { const [j, m] = datum.split('-').map(Number); return tagVon(new Date(j, (Math.ceil(m / 3) + 1) * 3, 0, 12)); };
  const istDatum = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const zahl = n => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 2 });
  const mz = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

  // ---------- Gemeinsamer Stand ----------
  async function eintraege() {
    const l = await DB.setting('friListe'), neu = (await DB.setting('friNeu')) || {}, out = { ...((l && l.eintraege) || {}) };
    for (const [k, x] of Object.entries(neu)) if (!out[k] || out[k].g < x.g) out[k] = x;
    return out;
  }
  let kette = Promise.resolve();   // Änderungen und Hochladen nacheinander
  const reihe = fn => { const l = kette.then(fn); kette = l.catch(() => {}); return l; };
  const setzen = (key, wert) => reihe(async () => { await DB.setting('friNeu', { ...((await DB.setting('friNeu')) || {}), [key]: { ...wert, g: jetzt() } }); });
  // Ein nur in diesem Gerät angelegter Individual-Kunde hat noch keinen geräteübergreifenden Schlüssel: Eintrag wartet, bis er in Drive ist
  async function uebertragbar() {
    const neu = (await DB.setting('friNeu')) || {}, kunden = new Map((await DB.all('kunden')).map(k => [k.id, k])), out = [];
    for (const [key, x] of Object.entries(neu)) {
      const k = x.kundeId && kunden.get(x.kundeId);
      if (k && k.typ === 'ind' && !k.driveFolderId) continue;
      const { kundeId, ...rest } = x, schl = k ? api.kSchl(k) : x.kunde;
      out.push({ alt: key, g: x.g, key: key.startsWith('w|') ? `w|${schl}|${key.split('|').pop()}` : key, wert: x.kunde ? { ...rest, kunde: schl } : rest });
    }
    return out;
  }
  const stand = appDir => reihe(async () => {
    const neu = await uebertragbar();
    const { l, n } = await Schutz.eintraege({ datei: LISTE, format: FORMAT, appDir, neu, basis: await DB.setting('friListe'), was: () => 'Fristen und Mängel', href: '#fri' });
    await DB.setting('friListe', l);
    const rest = (await DB.setting('friNeu')) || {};
    for (const x of neu) if (rest[x.alt] && rest[x.alt].g === x.g) delete rest[x.alt];
    await DB.setting('friNeu', rest);
    return n;
  });
  const offenAnzahl = async () => (await uebertragbar()).length;
  // Gleich nach Drive, wenn Netz und Anmeldung da sind; sonst beim nächsten Abgleich. Öffnet nie ein Anmeldefenster.
  async function gleichHoch() {
    if (navigator.onLine && await Drive.bereit()) {
      try { await stand(await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId)); return !(await offenAnzahl()); } catch (err) { console.warn('Fristen', err); }
    }
    return false;
  }
  // Neu zeichnen, ohne Eingaben zu verlieren: Wird gerade in ein anderes Feld geschrieben, übernimmt dessen eigenes Speichern das Zeichnen.
  async function zeichnen() {
    const a = document.activeElement;
    if (a && a.matches('#view input') && a.value !== a.defaultValue) return;
    const vor = location.hash, neu = ['friNeuDatum', 'friNeuText'].map(i => [i, (document.getElementById(i) || {}).value]);
    const d = a && a.closest('#view') && a.matches('input') ? { ...a.dataset } : null, y = window.scrollY;
    await api.render();
    if (location.hash !== vor) return;
    for (const [i, v] of neu) if (v && document.getElementById(i)) document.getElementById(i).value = v;
    const f = d && Object.keys(d).length && [...document.querySelectorAll('#view input')].find(x => Object.entries(d).every(([k, v]) => x.dataset[k] === v));
    if (f) f.focus({ preventScroll: true });
    window.scrollTo(0, y);
  }
  async function merken(key, wert, text) {
    await setzen(key, wert);
    await zeichnen();
    const da = await gleichHoch();
    api.toast(text + (da ? '' : ' Für die anderen Geräte wird es beim nächsten Abgleich übertragen.'), 4000);
    await zeichnen();
  }

  // ---------- Dateien aus Drive ----------
  // Je Prüfung nur das Nötige: Fälligkeit der Anlagen/Leitern und offene Befunde. Nicht aufgeführt: grün (bis zur nächsten Prüfung beobachten).
  function ausPruefung(f, j) {
    const regal = j.teil === 'regal', m = [], frist = [], txt = (...t) => t.filter(Boolean).join('; ');
    const jahr = plusMonate(j.datum, 12), bis = ym => /^\d{4}-\d{2}$/.test(ym || '') ? monatsEnde(ym) : jahr;
    const dazu = (stelle, wo, p, stufe) => m.push({ key: `p|${f.id}|${stelle}|${p.id}`, titel: p.frage, text: txt(wo, p.ort, p.bauteil, p.n), stufe, fristText: p.frist || '' });
    (j.anlagen || []).forEach((a, i) => {
      frist.push((a.punkte || []).length && !a.punkte.some(p => p.w && p.w !== 'ng') ? j.datum : a.plakette && a.plakette.an ? bis(a.plakette.bis) : jahr);
      for (const p of a.punkte || []) if (p.w === 'orange' || p.w === 'rot') dazu('a' + i, txt(`Anlage ${a.nr || i + 1}`, (a.stamm || {}).bereich), p, p.w);
    });
    for (const p of j.organisation || []) if (p.w === 'mangel') dazu('o', 'Organisation', p, 'mangel');
    (j.leitern || []).forEach((l, i) => {
      if (/ausgesondert/i.test(l.ergebnis || '')) return;   // nicht mehr in Benutzung
      frist.push(l.ergebnis && l.ergebnis !== 'nicht geprüft' ? bis(l.plaketteBis) : j.datum);   // ohne Ergebnis ist nichts geprüft
      for (const p of l.punkte || []) if (p.w === 'mangel') dazu('l' + i, txt(`Leiter ${l.nr || i + 1}`, l.standort), p, 'mangel');
    });
    return { id: f.id, g: f.modifiedTime, teil: regal ? 'regal' : 'leiter', datum: j.datum, beginn: j.beginn || null, ende: j.ende || null, leistungNr: +((j.leistung || {}).nr) || 0, kunde: kundeAus(j), faellig: frist.sort()[0] || null, maengel: m };
  }
  const kundeAus = j => ({ typ: j.kunde.typ, nr: j.kunde.nr || null, name: j.kunde.name, ordner: (j.ablage && j.ablage.kundenordnerId) || null });
  async function lesen(name, vorher, umsetzen, fehler) {
    const alt = new Map((vorher || []).map(x => [x.id, x])), out = [];
    for (const f of await Drive.list(`name contains '${name}' and mimeType='application/json' and trashed=false`, 'files(id,name,modifiedTime)')) {
      const v = alt.get(f.id);
      if (v && v.g === f.modifiedTime) { out.push(v); continue; }
      try { const x = umsetzen(f, await Drive.readJson(f.id)); if (x) out.push(x); }
      catch (err) { console.warn('Nicht lesbar', f.name, err); if (v) out.push(v); else fehler.push(f.name); }
    }
    return out;
  }
  async function laden(appDir) {
    Busy.text('Abgleich: Fristen und Mängel …');
    const n = await stand(appDir), c = (await DB.setting('friQuellen')) || {}, fehler = [];
    const b = await DB.setting('driveBegehungen');
    if (!b || b.liste.some(x => !x.maengel)) await Desktop.begehungenLaden(true);   // Stand von vor 0.6.69 kennt die Mängel noch nicht
    const pr = (f, j) => j.format === 'mg-asi-pruefung/1' ? ausPruefung(f, j) : null;
    const pruefungen = [...await lesen('Regalpruefung_', (c.pruefungen || []).filter(x => x.teil === 'regal' && 'beginn' in x), pr, fehler), ...await lesen('Leiterpruefung_', (c.pruefungen || []).filter(x => x.teil === 'leiter' && 'beginn' in x), pr, fehler)];
    const feststellungen = await lesen('Feststellungen_', c.feststellungen, (f, j) => j.format === 'mg-asi-feststellungen/1' && j.begehung ? { id: f.id, g: f.modifiedTime, begehung: j.begehung.fileId, liste: j.liste || [] } : null, fehler);
    await DB.setting('friQuellen', { geladen: jetzt(), pruefungen, feststellungen, fehler });
    return n;
  }
  const fehlt = async () => !(await DB.setting('friQuellen'));

  // ---------- Auswertung ----------
  // Alles einmal laden, danach je Kunde rechnen
  const werte = async () => ({ ...START, ...((await eintraege()).e || {}) });
  async function basis() {
    const H = heute(), ein = await eintraege(), w = { ...START, ...(ein.e || {}) };
    const ans = (await DB.setting('ansicht')) || { ausgeblendet: {} }, aus = ans.ausgeblendet || {};
    const kWeg = new Set([...(aus.kunden || []), ...(aus.geloescht || []).map(x => x.key)]);
    const alleK = await DB.all('kunden'), kunden = alleK.filter(k => !kWeg.has(api.kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const q = (await DB.setting('friQuellen')) || { pruefungen: [], feststellungen: [], fehler: [] }, beg = await DB.setting('driveBegehungen');
    // Kunde zu einer Datei: ASD über die Nummer, Individual über den Drive-Ordner, ohne Ordnerangabe über den eindeutigen Namen
    const nachSchl = new Map(alleK.map(k => [api.kSchl(k), k.id]));
    const zuordnen = k => {
      if (k.typ === 'asd') return nachSchl.get('asd-' + k.nr) || null;
      if (k.ordner && nachSchl.has('ind-ordner:' + k.ordner)) return nachSchl.get('ind-ordner:' + k.ordner);
      const l = k.ordner ? [] : alleK.filter(x => x.typ === 'ind' && x.name === k.name);
      return l.length === 1 ? l[0].id : null;
    };
    const jeKunde = new Map(), fuer = id => { if (!jeKunde.has(id)) jeKunde.set(id, { begehungen: [], pruefungen: [], weg: 0 }); return jeKunde.get(id); };
    let ohneKunde = 0;
    const begWeg = new Set(aus.begehungen || []), prWeg = new Set(aus.pruefungen || []), fst = new Map(q.feststellungen.map(x => [x.begehung, x]));
    for (const b of (beg && beg.liste) || []) {
      const id = zuordnen(b.kunde); if (!id) { ohneKunde++; continue; }
      if (begWeg.has(b.id)) { fuer(id).weg++; continue; }
      const f = fst.get(b.id);
      fuer(id).begehungen.push({ ...b, maengel: f ? Fst.zusammen(f.liste, b.maengel || []).liste.filter(Fst.istMangel) : b.maengel || [] });
    }
    for (const p of q.pruefungen) {
      const id = zuordnen(p.kunde); if (!id) { ohneKunde++; continue; }
      fuer(id).pruefungen.push({ ...p, weg: prWeg.has(p.id) });
    }
    const eigene = Object.entries(ein).filter(([k, x]) => k.startsWith('t|') && !x.weg).map(([key, x]) => ({ key, ...x }));
    const [bestand, psa, brand, asa, gfb, gfbAlle, historie, vorgemerkt, wf, baust] = await Promise.all([Bst.alle(), Psa.stand(), Bra.stand(), Asa.stand(), GfBM.stand(), GfB.alle(), DB.setting('leiHistorie'), Lei.vorgemerkt(), Wf.stand(), DB.all('baustellen')]);
    return { H, bald: plusTage(H, w.vorlaufTage), w, ein, kunden, fuer, ohneKunde, eigene, fehler: q.fehler || [], geladen: q.geladen,
      bestand, psa, brand, asa, gfb, gfbListen: Object.values(gfbAlle), historie, vorgemerkt, wf,
      baustellen: baust.filter(b => !(aus.baustellen || []).includes(b.id) && !kWeg.has(b.kunde.key)) };
  }
  const rangVon = (faellig, B) => !faellig ? 'o' : faellig < B.H ? 'd' : faellig <= B.bald ? 'b' : 'o';
  const seit = (faellig, B, was = 'fällig') => faellig < B.H ? `überfällig seit ${de(faellig)}` : `${was} ${de(faellig)}`;

  function fGfb(k, B) {
    const t = { art: 'gfb', href: `#gfbm/${k.id}` }, J = B.w.gfbJahre, jahre = `${J} ${J === 1 ? 'Jahr' : 'Jahre'}`;
    if (k.typ !== 'asd') {
      const l = B.gfbListen.filter(p => p.kundeId === k.id && p.kopf && istDatum(p.kopf.datum)).map(p => p.kopf.datum).sort().pop();
      return { ...t, href: `#kunde/${k.id}`, r: 'f', text: 'Stand der GfB nicht bekannt', mehr: `Für Individual-Kunden führt die App keinen GfB-Bestand.${l ? ` Letzte GfB-Checkliste in diesem Gerät: ${de(l)}.` : ''} Termin bei Bedarf als Wiedervorlage setzen.`, fakt: l || '' };
    }
    if (!k.gfb) return { ...t, r: 'f', text: 'keine Angabe aus myASI', mehr: 'Die Kundenliste enthält für diesen Kunden keine GfB-Daten.', fakt: '' };
    if (!+k.gfb.anzahl) return { ...t, r: 'd', text: 'keine GfB in myASI', mehr: '§ 5 ArbSchG verlangt eine Beurteilung der Arbeitsbedingungen.', fakt: '0' };
    // Einzelne GfB nur verwenden, wenn dieser Stand nicht älter ist als die Kundenliste
    const x = GfBM.kundeVon(B.gfb, k), tag = s => String(s || '').slice(0, 10), einzeln = x && tag(x.stand || B.gfb.abgerufen) >= tag(k.stand) ? x.gfb : null;
    const daten = einzeln ? einzeln.map(g => tag(g.datum)).filter(istDatum).sort() : istDatum(tag(k.gfb.letzteBewertung)) ? [tag(k.gfb.letzteBewertung)] : [];
    const n = einzeln ? einzeln.length : +k.gfb.anzahl, unfertig = einzeln ? einzeln.filter(g => g.status !== 'PROCESSED').length : (k.gfb.status || []).some(s => s !== 'PROCESSED') ? 1 : 0;
    const uf = !unfertig ? '' : einzeln ? `${mz(unfertig, 'GfB ist', 'GfB sind')} in myASI nicht abgeschlossen.` : 'Mindestens eine GfB ist in myASI nicht abgeschlossen.', fakt = [daten[0], daten.length, n, unfertig].join('/');
    if (!daten.length) return { ...t, r: 'd', text: `${mz(n, 'GfB', 'GfB')} ohne Bewertungsdatum`, mehr: uf, fakt };
    const faellig = plusMonate(daten[0], J * 12), alt = daten.filter(d => plusMonate(d, J * 12) < B.H).length, r = rangVon(faellig, B);
    return { ...t, r: r === 'o' && unfertig ? 'b' : r, faellig, fakt,
      text: alt ? `${einzeln && n > 1 ? `${alt} von ${n} GfB` : n > 1 ? 'alle GfB' : 'GfB'} älter als ${jahre}, ${n > 1 && einzeln ? 'älteste' : 'letzte'} Bewertung ${de(daten[0])}` : `prüfen ab ${de(faellig)}, ${n > 1 && einzeln ? 'älteste' : 'letzte'} Bewertung ${de(daten[0])}${unfertig ? ', nicht alle abgeschlossen' : ''}`,
      mehr: [uf, !einzeln && n > 1 && !alt ? `Bekannt ist nur die jüngste Bewertung von ${n} GfB, einzelne können älter sein. Genauer mit dem Lesezeichen „myASI-GfB“.` : ''].filter(Boolean).join(' ') };
  }
  function fBegehung(k, B) {
    const M = k.typ === 'asd' ? B.w.begehungAsd : B.w.begehungInd, h = k.typ === 'asd' && B.historie && B.historie.kunden && B.historie.kunden[k.nr], l = ((h && h.leistungen) || []).filter(x => istDatum(x.datum)).sort((a, b) => b.datum.localeCompare(a.datum));
    const app = B.fuer(k.id).begehungen.map(b => b.datum).sort().pop() || '', my = (l.find(x => BEGEHUNG_NR.has(+x.nr)) || {}).datum || '', letzte = app > my ? app : my, vo = l.find(x => VOR_ORT.has(+x.nr));
    const t = { art: 'beg', href: `#kunde/${k.id}`, fakt: letzte };
    if (!letzte) return { ...t, r: 'f', text: 'keine Begehung bekannt', mehr: vo ? `Letzte bekannte Leistung vor Ort laut myASI: ${vo.nr} am ${de(vo.datum)} (Auszug, nicht vollständig).` : '' };
    const faellig = plusMonate(letzte, M);
    return { ...t, r: rangVon(faellig, B), faellig, text: `${seit(faellig, B)}, letzte Begehung ${de(letzte)}`, mehr: `Gerechnet mit ${mz(M, 'Monat', 'Monaten')} Abstand (Startwert der App, keine gesetzliche Frist).${letzte === my && my !== app ? ' Datum aus den Leistungen in myASI.' : ''}` };
  }
  function fAsa(k, B) {
    const { protokolle, einladung } = B.asa(k), p = protokolle[0], t = { art: 'asa', href: `#kunde/${k.id}` };
    const z = parseFloat(String(k.mitarbeiter || k.beschaeftigte || '').replace(',', '.'));
    t.fakt = p ? p.datum : 'z' + (z || '');
    if (einladung && einladung.datum >= B.H && (!p || einladung.datum > p.datum)) return { ...t, r: 'o', faellig: einladung.datum, text: `Termin ${de(einladung.datum)}`, mehr: 'Einladung ist angelegt.' };
    if (p) {
      const termin = p.naechste && p.naechste > p.datum ? p.naechste : '', faellig = termin || folgeQuartalEnde(p.datum);
      return { ...t, r: rangVon(faellig, B), faellig, text: `${seit(faellig, B, termin ? 'geplant' : 'fällig bis')}, letztes Protokoll ${de(p.datum)}`, mehr: termin ? 'Termin aus dem letzten Protokoll.' : 'Mindestens einmal vierteljährlich (§ 11 ASiG).' };
    }
    if (!z) return { ...t, r: 'f', text: 'Beschäftigtenzahl fehlt', mehr: 'Ohne sie lässt sich nicht sagen, ob ein Arbeitsschutzausschuss Pflicht ist (§ 11 ASiG, mehr als 20 Beschäftigte). In der App ist kein Protokoll erfasst.' };
    return z > 20 ? { ...t, r: 'b', text: 'kein Protokoll in der App', mehr: `${zahl(z)} Beschäftigte: Ausschuss in der Regel Pflicht (§ 11 ASiG). Bitte klären, wann die letzte Sitzung war.` }
      : { ...t, r: 'o', text: 'in der Regel nicht vorgeschrieben', mehr: `${zahl(z)} Beschäftigte laut Stammdaten (§ 11 ASiG, mehr als 20).` };
  }
  function fPruefung(k, B, teil) {
    const l = B.fuer(k.id).pruefungen.filter(p => p.teil === teil && !p.weg).sort((a, b) => b.datum.localeCompare(a.datum)), t = { art: teil, href: `#kunde/${k.id}`, fakt: l.map(p => p.id).join() };
    const best = Bst.von(B.bestand, k, teil), bBis = best.map(x => x.bis).filter(Boolean).sort()[0] || '', nie = best.filter(x => !x.bis).length;
    if (best.length) t.fakt += `|${bBis}|${nie}`;
    const nieText = nie ? ` ${nie} Stück im Bestand ohne Prüftermin.` : '', bestand = bBis ? monatsEnde(bBis) : '';
    if (!l.length) return bestand ? { ...t, r: rangVon(bestand, B), faellig: bestand, text: `${seit(bestand, B)}, laut Bestand`, mehr: `${best.length} Stück im Bestand.${nieText}` }
      : nie ? { ...t, r: 'b', text: `${nie} Stück im Bestand, keine Prüfung erfasst`, mehr: '' } : { ...t, r: 'n', text: 'keine Prüfung erfasst', mehr: '' };
    // Mehrere Termine können verschiedene Anlagen betreffen: Es zählen alle Prüfungen der letzten 11 Monate vor der jüngsten, früheste Fälligkeit zuerst
    const ab = plusMonate(l[0].datum, -11), faellig = [...l.filter(p => p.datum >= ab).map(p => p.faellig), bestand].filter(Boolean).sort()[0];
    if (!faellig) return { ...t, r: 'n', text: `letzte Prüfung ${de(l[0].datum)}, nichts mehr in Benutzung`, mehr: nieText.trim() };
    return { ...t, r: rangVon(faellig, B), faellig, text: `${seit(faellig, B)}, letzte Prüfung ${de(l[0].datum)}`, mehr: `Nach Prüfplakette, ohne Plakette 12 Monate nach der Prüfung${teil === 'regal' ? ' (DIN EN 15635: höchstens 12 Monate)' : ' (Empfehlung DGUV Information 208-016)'}.${nieText}` };
  }
  function fPsaPlan(k, B) {
    const l = B.psa(k).plaene, t = { art: 'psa', href: `#kunde/${k.id}`, fakt: l.map(p => p.id + p.naechste).join() };
    if (!l.length) return { ...t, r: 'n', text: 'kein PSA-Plan erfasst', mehr: '' };
    const faellig = l.map(p => p.naechste).filter(Boolean).sort()[0] || '', datum = l.map(p => p.datum).sort()[0];
    return { ...t, r: rangVon(faellig, B), faellig, text: faellig ? `überprüfen, ${seit(faellig, B)}` : `Stand ${de(datum)}`, mehr: faellig ? '' : 'Überprüfung bei Änderungen, spätestens mit der Gefährdungsbeurteilung.' };
  }
  function fPsaga(k, B) {
    const { stuecke: s, pruefungen: p } = B.psa(k), nutz = s.filter(x => !x.gesperrt), bis = nutz.map(x => x.bis).filter(Boolean).sort()[0] || '', nie = nutz.filter(x => !x.bis).length;
    const t = { art: 'psaga', href: `#kunde/${k.id}`, fakt: `${p.map(x => x.id).join()}|${bis}|${nie}` };
    if (!nutz.length) return { ...t, r: 'n', text: s.length || p.length ? 'keine benutzbare Ausrüstung im Bestand' : 'keine Prüfung erfasst', mehr: '' };
    const mehr = `${nutz.length} Stück im Bestand${nie ? `, ${nie} ohne gültigen Prüfnachweis` : ''}. Mindestens alle 12 Monate (DGUV Regel 112-198).`, faellig = bis ? monatsEnde(bis) : '';
    if (!faellig) return { ...t, r: 'd', text: `${nie} Stück ohne gültigen Prüfnachweis`, mehr };
    const r = rangVon(faellig, B); return { ...t, r: nie ? 'd' : r, faellig, text: `${seit(faellig, B)}${nie ? `, ${nie} Stück ohne gültigen Prüfnachweis` : ''}`, mehr };
  }
  // Brandschutz: Termine aus der jüngsten Brandschutzbegehung, der früheste zählt
  function fBrand(k, B) {
    const x = B.brand(k)[0], t = { art: 'brand', href: `#kunde/${k.id}`, fakt: x ? x.id + x.g : '' };
    if (!x) return { ...t, r: 'n', text: 'keine Brandschutzbegehung erfasst', mehr: '' };
    const l = x.fristen || [], mit = l.filter(f => f.bis).sort((a, b) => a.bis.localeCompare(b.bis)), ohne = l.filter(f => !f.bis), erste = mit[0], r = erste ? rangVon(erste.bis, B) : 'b';
    const mehr = [`Aus der Brandschutzbegehung vom ${de(x.datum)}.`, ...mit.slice(1).filter(f => f.bis <= B.bald).map(f => `${f.t}: ${seit(f.bis, B)}.`), ohne.length ? `Kein Nachweis bekannt: ${ohne.map(f => f.t).join(', ')}.` : ''].filter(Boolean).join(' ');
    return { ...t, r: r === 'o' && ohne.length ? 'b' : r, faellig: erste ? erste.bis : '', text: `${erste ? `${erste.t}, ${seit(erste.bis, B)}` : ''}${ohne.length ? `${erste ? '; ' : ''}${ohne.length} ohne Nachweis` : ''}`, mehr };
  }
  // Wiedervorlage ersetzt die berechnete Fälligkeit, solange sich der zugrunde liegende Sachverhalt (fakt) nicht geändert hat
  function mitWv(f, k, B) {
    const w = [api.kSchl(k), k.id].map(s => B.ein[`w|${s}|${f.art}`]).filter(Boolean).sort((a, b) => b.g.localeCompare(a.g))[0];
    if (!w || !w.datum || w.fakt !== f.fakt) return f;
    return { ...f, wv: w, r: rangVon(w.datum, B), faellig: w.datum, text: `Wiedervorlage ${de(w.datum)}${w.notiz ? ', ' + w.notiz : ''}`, mehr: `Berechnet: ${f.text}. ${f.mehr || ''}`.trim() };
  }

  // Gemeinsame Mängelliste eines Kunden (ohne Baustellen)
  const STUFE = { P1: 'Sofortmaßnahme', P2: 'hohe Priorität', P3: 'mittlere Priorität', P4: 'Verbesserung', NV: 'nicht verifiziert', rot: 'rot, sofort', orange: 'orange', mangel: 'Mangel' };
  function maengel(k, B) {
    const out = [], dazu = (m, extra) => { const s = B.ein['m|' + m.key] || {}; out.push({ ...m, ...extra, erledigt: s.erledigt || '', notiz: s.notiz || '', frist: s.frist !== undefined ? s.frist : m.frist || '', wer: s.wer !== undefined ? s.wer : m.wer || '', eigen: true }); };
    for (const b of B.fuer(k.id).begehungen) for (const x of b.maengel) dazu({ key: `b|${b.id}|${x.key}`, titel: x.titel || x.frage || 'ohne Titel', text: [x.titel !== x.feststellung ? x.feststellung : '', ...(x.massnahmen || []).map(m => m.text)].filter(Boolean).join('; '), stufe: x.code, frist: x.frist, wer: x.wer },
      { quelle: 'Begehung', datum: b.datum, href: '#dbeg/' + b.id, sofort: x.code === 'P1' });
    for (const p of B.fuer(k.id).pruefungen) if (!p.weg) for (const x of p.maengel) dazu(x, { quelle: p.teil === 'regal' ? 'Regalprüfung' : 'Leiterprüfung', datum: p.datum, sofort: x.stufe === 'rot' });
    const psa = B.psa(k), da = new Set();
    for (const p of psa.plaene) for (const o of p.offen || []) if (o.fest || o.mass) dazu({ key: `psa|${o.id}`, titel: o.fest || o.mass, text: [o.taet, o.fest ? o.mass : ''].filter(Boolean).join('; '), stufe: '', frist: o.frist, wer: o.wer }, { quelle: 'PSA-Plan', datum: p.datum, sofort: !o.frist });
    // Je Ausrüstung und Organisationspunkt zählt die jüngste Prüfung, in der sie vorkommt
    for (const p of psa.pruefungen) {
      const q = { quelle: 'Prüfung PSAgA', datum: p.datum };
      for (const g of p.geraete || []) if (!da.has(g.bid)) { da.add(g.bid); if (g.mangel) dazu({ key: `psag|${p.id}|${g.bid}`, titel: `${g.name}: ${g.mangel.text}`, text: g.mangel.mass, stufe: '', frist: g.mangel.frist, wer: g.mangel.wer }, { ...q, sofort: !g.mangel.frist }); }
      for (const o of p.org || []) if (!da.has('o' + o.nr)) { da.add('o' + o.nr); if (o.w === 'mangel') dazu({ key: `psag|${p.id}|o${o.nr}`, titel: o.text || `offen: ${o.q}`, text: o.mass, stufe: '', frist: o.frist, wer: o.wer }, { ...q, sofort: !o.frist }); }
    }
    for (const m of B.asa(k).offen) out.push({ key: m.id, titel: m.text, text: '', stufe: '', quelle: 'ASA-Sitzung', datum: m.seit, frist: m.bis || '', wer: m.wer || '', erledigt: '', asa: true });
    // Brandschutz: Je Prüfpunkt zählt die jüngste Begehung, die ihn beurteilt hat. Als Zusatz zur normalen Begehung erfasste Mängel stehen schon dort.
    const bp = new Set();
    for (const x of B.brand(k)) {
      for (const m of x.maengel || []) if (!bp.has(m.ref) && !x.inBegehung) dazu({ key: `br|${x.id}|${m.ref}`, titel: m.titel, text: [m.text, m.mass].filter(Boolean).join('; '), stufe: m.code, frist: m.frist, wer: m.wer }, { quelle: 'Brandschutzbegehung', datum: x.datum, sofort: m.code === 'P1' || !m.frist });
      for (const [p, w] of Object.entries(x.p || {})) if (w && w !== 'offen') bp.add(p);
    }
    for (const m of out) m.r = m.erledigt ? 'o' : m.frist ? (m.frist < B.H ? 'd' : m.frist <= B.bald ? 'b' : 'o') : m.sofort ? 'd' : 'b';
    return out.sort((a, b) => !!a.erledigt - !!b.erledigt || RANG[a.r] - RANG[b.r] || (a.frist || '9').localeCompare(b.frist || '9') || b.datum.localeCompare(a.datum));
  }
  function kundeRechnen(k, B) {
    const ml = maengel(k, B), offen = ml.filter(m => !m.erledigt), ueber = offen.filter(m => m.r === 'd'), schl = [api.kSchl(k), k.id];
    const fr = [fGfb(k, B), fBegehung(k, B), fAsa(k, B), fPruefung(k, B, 'regal'), fPruefung(k, B, 'leiter'), fPsaPlan(k, B), fPsaga(k, B), fBrand(k, B)].map(f => mitWv(f, k, B));
    const ohne = offen.filter(m => !m.frist && !m.sofort).length;
    if (offen.length) fr.push({ art: 'mangel', r: offen.reduce((r, m) => RANG[m.r] < RANG[r] ? m.r : r, 'o'), faellig: offen.map(m => m.frist).filter(Boolean).sort()[0], text: `${mz(offen.length, 'offener Mangel', 'offene Mängel')}${ueber.length ? `, ${ueber.length} überfällig oder sofort` : ''}${ohne ? `, ${ohne} ohne Frist` : ''}`, mehr: '' });
    const eigene = B.eigene.filter(x => schl.includes(x.kunde)).sort((a, b) => !!a.erledigt - !!b.erledigt || a.datum.localeCompare(b.datum));
    for (const x of eigene) if (!x.erledigt) fr.push({ art: 'wv', r: rangVon(x.datum, B), faellig: x.datum, text: `${x.text}, ${seit(x.datum, B, 'am')}`, mehr: '' });
    // Termine, angeforderte Unterlagen und fehlende Nachweise aus dem Workflow (js/wf.js). Ohne Datum: zu klären
    for (const x of B.wf(k)) fr.push({ art: 'wf', href: x.href, r: x.r || (x.datum ? rangVon(x.datum, B) : 'b'), faellig: x.datum, text: x.text, mehr: x.mehr || '' });
    let std = null;
    if (k.typ === 'asd') {
      const s = k.kontingent && k.kontingent.stdAS, vor = B.vorgemerkt(k);
      std = s == null || s === '' || !isFinite(+s) ? { r: 'f', text: 'keine Angabe aus myASI' } : { wert: Math.round((+s - vor) * 100) / 100, vor };
      if (std.wert != null) Object.assign(std, { r: std.wert < 0 ? 'd' : std.wert === 0 ? 'b' : 'o', text: `${zahl(std.wert)} Std.${std.wert < 0 ? ' (überzogen)' : ''}${vor ? `, in myASI ${zahl(s)} Std., noch abzuziehen ${zahl(vor)} Std.` : ''}` });
      if (k.kontingent && k.kontingent.sperre) { std.r = 'd'; std.text += ', Sperre in myASI'; }
    }
    // Das Stundenkonto ist kein Termin und zählt deshalb nicht zur Dringlichkeit
    const d = fr.filter(f => f.r === 'd').length, b = fr.filter(f => f.r === 'b').length;
    return { k, fr, ml, offen, std, eigene, d, b, r: d ? 'd' : b ? 'b' : fr.some(f => f.r === 'f') ? 'f' : 'o', erste: fr.filter(f => f.r === 'd' || f.r === 'b').map(f => f.faellig || '0').sort()[0] || '9' };
  }
  const gruppe = (B, typ) => B.kunden.filter(k => k.typ === typ && !k.svg && !k.nichtInListe).map(k => kundeRechnen(k, B)).sort((x, y) => RANG[x.r] - RANG[y.r] || y.d - x.d || y.b - x.b || x.erste.localeCompare(y.erste) || x.k.name.localeCompare(y.k.name, 'de'));
  function baustellen(B) {
    return B.baustellen.map(b => {
      const ml = Bau.teile.offeneMaengel(b), ue = ml.filter(m => (m.frist && m.frist < B.H) || (m.stufe === 'gefahr' && !m.frist)).length;
      const bald = ml.filter(m => m.frist && m.frist >= B.H && m.frist <= B.bald).length;
      return { b, ml, ue, r: ue ? 'd' : bald ? 'b' : 'o', fuer: Bau.teile.fuer(b) };
    }).filter(x => x.ml.length).sort((x, y) => RANG[x.r] - RANG[y.r] || y.ue - x.ue || (x.b.stamm.name || '').localeCompare(y.b.stamm.name || '', 'de'));
  }
  // Für das Infocenter: Zahl der Kunden bzw. Baustellen mit dringendem Punkt
  const dringend = () => DB.gemerkt('fri.dringend', dringendRechnen);   // Start, Infocenter und Kopf fragen kurz nacheinander
  async function dringendRechnen() { const B = await basis(); return [...gruppe(B, 'asd'), ...gruppe(B, 'ind')].filter(x => x.d).length + baustellen(B).filter(x => x.ue).length; }

  // ---------- Anzeige ----------
  const RTEXT = { d: 'dringend', b: 'bald / klären', f: 'Angabe fehlt', o: 'in Ordnung', n: 'nicht erfasst' };
  const marke = (r, text) => `<span class="badge fr-${r}">${e(text || RTEXT[r])}</span>`;
  const wahl = async () => ({ tab: 'asd', thema: '', zeige: 'handeln', ...((await DB.setting('friWahl')) || {}) });
  async function hinweis(B) {
    const w = await offenAnzahl();
    return `${B.geladen ? '' : '<div class="hint">Begehungen und Prüfungen aus Drive sind noch nicht ausgewertet. Bitte einmal „Alles abgleichen“.</div>'}
      ${B.fehler.length ? `<div class="hint">Nicht lesbar und deshalb nicht berücksichtigt: ${e(B.fehler.join(', '))}</div>` : ''}
      ${B.ohneKunde ? `<p class="mut">${mz(B.ohneKunde, 'Vorgang', 'Vorgänge')} in Drive ohne passenden Kunden in der App, nicht berücksichtigt.</p>` : ''}
      ${w ? `<p class="mut">${mz(w, 'Änderung wartet', 'Änderungen warten')} auf den Abgleich.</p>` : ''}`;
  }
  const punkt = f => `<div class="frp"><span class="frt">${e(TNAME[f.art])}</span>${marke(f.r)}<span class="grow">${e(f.text)}</span></div>`;

  const views = { async fri(arg) { arg = arg || Wf.fest(); return arg && !arg.startsWith('-') ? kundeSeite(arg) : uebersicht(arg); } };

  async function uebersicht(arg) {
    const B = await basis(), kopf = await hinweis(B), rot = n => n ? [n + ' dringend', 'fr-d'] : '', d = t => gruppe(B, t).filter(x => x.d).length;
    return Menue.seite('fri', arg, 'Fristen und offene Mängel', [
      { id: 'asd', symbol: 'firma', titel: 'ASD-Kunden', klein: 'aus myASI', marke: rot(d('asd')), html: () => liste(B, 'asd', kopf) },
      { id: 'ind', symbol: 'person', titel: 'Individual-Kunden', klein: 'eigene und SVG-Kunden', marke: rot(d('ind')), html: () => liste(B, 'ind', kopf) },
      { id: 'sig', symbol: 'helm', titel: 'SiGeKo', klein: 'Mängel auf Baustellen', marke: baustellen(B).length, html: () => kopf + sigeko(B) },
      { id: 'werte', symbol: 'regler', titel: 'Startwerte', klein: 'Abstände ändern', html: () => startwerte(B) }], kopf);
  }
  async function liste(B, tab, kopf) {
    const g = await wahl(), w = { ...g, tab, thema: tab === 'ind' && g.thema === 'std' ? '' : g.thema };   // Stundenkonto gibt es nur bei ASD
    const alle = gruppe(B, w.tab), std = w.thema === 'std', passt = f => !w.thema || f.art === w.thema;
    const zeilen = alle.map(x => ({ ...x, z: std ? (x.std ? [{ art: 'std', ...x.std }] : []) : x.fr.filter(passt) }))
      .map(x => ({ ...x, z: x.z.filter(f => w.zeige === 'alle' || (w.zeige === 'handeln' ? f.r === 'd' || f.r === 'b' : f.r === w.zeige)) })).filter(x => x.z.length);
    if (std) zeilen.sort((a, b) => (a.std.wert ?? 1e9) - (b.std.wert ?? 1e9));
    const zahlD = alle.filter(x => x.d).length, zahlB = alle.filter(x => !x.d && x.b).length, zahlS = alle.filter(x => x.std && x.std.wert < 0).length;
    return `${kopf}
      <p class="frsum">${mz(alle.length, 'Kunde', 'Kunden')}: <b class="neg">${zahlD} dringend</b>, ${zahlB} bald fällig oder zu klären${w.tab === 'asd' ? `, ${zahlS} mit überzogenem Stundenkonto` : ''}.</p>
      <div class="row wrap frfilter"><label class="f grow"><span>Thema</span><select id="friThema"><option value="">alle Themen</option>${THEMEN.filter(([v]) => v !== 'std' || w.tab === 'asd').map(([v, t]) => `<option value="${v}" ${v === w.thema ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="f grow"><span>Anzeigen</span><select id="friZeige">${[['handeln', 'dringend und bald fällig'], ['d', 'nur dringend'], ['f', 'Angabe fehlt'], ['alle', 'alles']].map(([v, t]) => `<option value="${v}" ${v === w.zeige ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="list card" id="friListe">${zeilen.map(x => `<a href="#fri/${e(x.k.id)}" class="frk"><span class="grow"><span class="row"><b class="grow">${e(x.k.name)}</b>${x.k.nr ? `<span class="mut">${e(x.k.nr)}</span>` : ''}${!std && x.std && (x.std.wert < 0 || x.std.r === 'd') ? `<span class="badge">Konto ${x.std.wert != null ? zahl(x.std.wert) + ' Std.' : 'gesperrt'}</span>` : ''}</span>
        ${x.z.sort((a, b) => RANG[a.r] - RANG[b.r]).map(punkt).join('')}</span></a>`).join('') || `<span class="mut">${alle.length ? 'Kein Eintrag für diese Auswahl.' : 'Keine Kunden im Gerät.'}</span>`}</div>
      <p class="mut">Reihenfolge: zuerst die Kunden mit den meisten dringenden Punkten, danach nach Fälligkeit. Das Stundenkonto zählt dabei nicht mit.${w.tab === 'asd' ? datenstand(B) : ''} Begehungen und Prüfungen zählen erst, wenn sie nach Drive abgeglichen sind.</p>`;
  }
  const datenstand = B => { const s = B.kunden.map(k => String(k.stand || '').slice(0, 10)).filter(istDatum).sort().pop(); return s ? ` GfB und Stunden: Kundenliste aus myASI vom ${de(s)}.` : ''; };
  const startwerte = B => `<div class="card" id="friWerte">
      ${WERTE.map(([k, t, min, max]) => `<label class="f"><span>${t}</span><input type="number" inputmode="numeric" min="${min}" max="${max}" data-friwert="${k}" value="${B.w[k]}"></label>`).join('')}
      <p class="mut">Gilt für alle Kunden und Geräte. Das Arbeitsschutzgesetz nennt für die GfB keine feste Frist, es verlangt die Anpassung bei Änderungen (§ 3 ArbSchG). Auch der Abstand der Begehungen ist ein eigener Planungswert. Abweichungen je Kunde über „Wiedervorlage“.</p></div>`;
  function sigeko(B) {
    const l = baustellen(B), block = (f, t, leer) => { const x = l.filter(y => f(y.fuer)); return x.length || leer ? `<h3>${t} (${x.length})</h3><div class="list card">${x.map(y => `<a href="#bau/${e(y.b.id)}" class="frk"><span class="grow"><b>${e(y.b.stamm.name || 'ohne Bezeichnung')}</b><br><span class="mut">${e(y.b.kunde.name)}</span>
        <div class="frp">${marke(y.r)}<span class="grow">${mz(y.ml.length, 'offener Mangel', 'offene Mängel')}${y.ue ? `, ${y.ue} überfällig oder sofort` : ''}${y.ml[0].frist ? `, nächste Frist ${de(y.ml.map(m => m.frist).filter(Boolean).sort()[0])}` : ''}</span></div></span></a>`).join('') || '<span class="mut">keine offenen Mängel</span>'}</div>` : ''; };
    return `${block(f => f === 'svg', 'Baustellen für die SVG', true)}${block(f => f === 'privat', 'Private Baustellen', true)}${block(f => f !== 'svg' && f !== 'privat', 'Ohne Zuordnung')}
      <p class="mut">Mängel auf Baustellen werden in der jeweiligen Baustelle bearbeitet und nicht mit den Mängeln der ASD- und Individual-Kunden vermischt.</p>`;
  }

  const mangelHtml = m => {
    const kopf = `<span class="grow"><b>${e(m.titel)}</b>${m.text ? `<br>${e(m.text)}` : ''}<br><span class="mut">${e(m.quelle)} ${de(m.datum)}${m.stufe ? ' · ' + e(STUFE[m.stufe] || m.stufe) : ''}${m.wer ? ' · ' + e(m.wer) : ''}${m.fristText && !m.frist ? ' · laut Protokoll: ' + e(m.fristText) : ''}</span>
      ${m.erledigt ? `<br><span class="badge ok">erledigt ${de(m.erledigt)}</span>${m.notiz ? ` <span class="mut">${e(m.notiz)}</span>` : ''}` : `<br>${m.frist ? marke(m.r, m.frist < heute() ? `überfällig seit ${de(m.frist)}` : `Frist ${de(m.frist)}`) : m.sofort ? marke('d', 'sofort, ohne Frist') : marke('b', 'ohne Frist')}`}</span>`;
    if (m.asa) return `<div class="lrow fremd frm">${kopf}<button type="button" class="btn" data-act="asaErledigt" data-id="${e(m.key)}" data-text="${e(m.titel)}">Erledigt</button></div>`;
    return `<div class="frm lrow fremd">${kopf}<span class="frkn">${m.href && Desktop.istDesk() ? `<a class="btn" href="${e(m.href)}">Öffnen</a>` : ''}<button type="button" class="btn" data-act="friMangel" data-id="${e(m.key)}" data-text="${e(m.titel)}" data-an="${m.erledigt ? 0 : 1}">${m.erledigt ? 'Wieder offen' : 'Erledigt'}</button></span>
      ${m.erledigt ? '' : `<span class="frf"><label class="f"><span>Frist</span><input type="date" data-frim="frist" data-key="${e(m.key)}" value="${e(m.frist)}"></label><label class="f grow"><span>Zuständig</span><input type="text" data-frim="wer" data-key="${e(m.key)}" value="${e(m.wer)}"></label></span>`}</div>`;
  };
  const fristZeile = (f, k) => `<div class="lrow fremd frm"><span class="grow"><b>${e(TNAME[f.art])}</b> ${marke(f.r)}<br>${e(f.text)}${f.mehr ? `<br><span class="mut">${e(f.mehr)}</span>` : ''}</span>
      <span class="frf"><label class="f"><span>Wiedervorlage</span><input type="date" data-friwv="${f.art}" data-k="${e(k.id)}" data-fakt="${e(f.fakt)}" value="${f.wv ? e(f.wv.datum) : ''}"></label><label class="f grow"><span>Notiz dazu</span><input type="text" data-friwvn="${f.art}" data-k="${e(k.id)}" value="${f.wv ? e(f.wv.notiz || '') : ''}" ${f.wv ? '' : 'disabled'}></label></span></div>`;

  async function kundeSeite(id) {
    const k = await DB.get('kunden', id); if (!k) return '<p>Kunde nicht gefunden.</p>';
    const B = await basis(), x = kundeRechnen(k, B), erl = x.ml.filter(m => m.erledigt), c = B.fuer(k.id), haupt = k.hauptId && await DB.get('kunden', k.hauptId);
    const wfZ = x.fr.filter(f => f.art === 'wf').sort((a, b) => RANG[a.r] - RANG[b.r]), schl = [api.kSchl(k), k.id], bau = baustellen(B).filter(y => schl.includes(y.b.kunde.key) || y.b.kundeId === k.id), prs = c.pruefungen.sort((a, b) => b.datum.localeCompare(a.datum));
    return `<h2>${e(k.name)}</h2><p><span class="badge ${k.typ === 'ind' ? 'ind' : ''}">${e(kundeArt(k))}</span>${haupt ? ` <span class="mut">Standort von ${e(haupt.name)}</span>` : ''} <a href="#kunde/${e(k.id)}">Kundendaten öffnen</a></p>
      ${await hinweis(B)}
      <h3>Fristen</h3><div class="list card">${x.fr.filter(f => !['mangel', 'wv', 'wf'].includes(f.art)).map(f => fristZeile(f, k)).join('')}
        ${x.std ? `<div class="lrow fremd"><span class="grow"><b>Stundenkonto</b> ${marke(x.std.r, x.std.wert < 0 ? 'überzogen' : '')}<br>${e(x.std.text)}${k.stand ? `<br><span class="mut">Datenstand myASI ${de(String(k.stand).slice(0, 10))}</span>` : ''}</span></div>` : ''}</div>
      ${wfZ.length ? `<h3>Aus dem Workflow (${wfZ.length})</h3><div class="card mliste" id="friWf">${wfZ.map(f => `<a class="mz" href="${e(f.href)}"><span class="grow">${e(f.text)}${f.mehr ? `<br><span class="mut">${e(f.mehr)}</span>` : ''}</span>${marke(f.r)}</a>`).join('')}</div>` : ''}
      <h3>Offene Mängel und Maßnahmen (${x.offen.length})</h3><div class="list card" id="friOffen">${x.offen.map(mangelHtml).join('') || '<span class="mut">keine bekannt</span>'}</div>
      <p class="mut">Aus Checklisten und Feststellungen der Begehungen, Regal- und Leiterprüfungen (orange, rot, Mangel) und ASA-Protokollen. Nicht enthalten sind Punkte, die nur im Word-Bericht stehen, und Gefährdungen aus der GfB in myASI.${c.weg ? ` ${mz(c.weg, 'aus der App entfernte Begehung ist', 'aus der App entfernte Begehungen sind')} nicht berücksichtigt.` : ''}</p>
      ${bau.length ? `<p>SiGeKo, getrennt geführt: ${bau.map(y => `<a href="#bau/${e(y.b.id)}">${e(y.b.stamm.name || 'Baustelle')}</a> (${y.ml.length} offen)`).join(', ')}</p>` : ''}
      ${erl.length ? `<details class="card" id="friErl"><summary class="btn"><b>Erledigt (${erl.length})</b></summary><div class="list">${erl.map(mangelHtml).join('')}</div></details>` : ''}
      <h3>Eigene Wiedervorlagen</h3><div class="card"><div class="list">${x.eigene.map(t => `<div class="lrow fremd frm"><span class="grow">${e(t.text)}<br>${t.erledigt ? `<span class="badge ok">erledigt ${de(t.erledigt)}</span>` : marke(rangVon(t.datum, B), seit(t.datum, B, 'am'))}</span><span class="frkn"><button type="button" class="btn" data-act="friWv" data-id="${e(t.key)}" data-an="${t.erledigt ? 0 : 1}">${t.erledigt ? 'Wieder offen' : 'Erledigt'}</button><button type="button" class="btn del" data-act="friWvWeg" data-id="${e(t.key)}">Löschen</button></span></div>`).join('')}</div>
        <div class="frf" style="margin-top:10px"><label class="f"><span>Datum</span><input type="date" id="friNeuDatum" data-pf="P"></label><label class="f grow"><span>Was ist zu tun?</span><input type="text" id="friNeuText" data-pf="P" autocomplete="off"></label></div>
        <button type="button" class="btn ye" data-act="friNeu" data-id="${e(k.id)}">Wiedervorlage anlegen</button></div>
      ${prs.length ? `<details class="card" id="friPr"><summary class="btn"><b>Ausgewertete Prüfungen (${prs.length})</b></summary><div class="list">${prs.map(p => `<div class="lrow fremd ${p.weg ? 'ausgebl' : ''}"><span class="grow">${p.teil === 'regal' ? 'Regalprüfung' : 'Leiterprüfung'} ${de(p.datum)}${p.weg ? ' <span class="mut">nicht berücksichtigt</span>' : ''}</span>${Desktop.entfKnopf('pruefungen', p.id, p.weg, `${p.teil === 'regal' ? 'Regalprüfung' : 'Leiterprüfung'} vom ${de(p.datum)} aus der Fristenübersicht`)}</div>`).join('')}</div><p class="mut">Testprüfungen lassen sich hier aus der Übersicht nehmen. Dateien in Drive bleiben.</p></details>` : ''}`;
  }
  async function kundenBlock(k) {
    if (!k || k.svg) return '';
    const x = kundeRechnen(k, await basis()), l = x.fr.filter(f => f.r === 'd' || f.r === 'b').sort((a, b) => RANG[a.r] - RANG[b.r]);
    return `<details class="card" id="kFri"><summary class="btn"><b>Fristen und offene Mängel</b>${x.d ? ' ' + marke('d', `${x.d} dringend`) : ''}${x.b ? ' ' + marke('b', `${x.b} bald / klären`) : ''}</summary>
      <div class="list card">${l.map(punkt).join('') || '<span class="mut">Nichts fällig. Fehlende Angaben stehen in der Übersicht.</span>'}</div>
      <p><a class="btn pri" href="#fri/${e(k.id)}">Alle Fristen und Mängel</a></p></details>`;
  }

  // ---------- Eingaben ----------
  const mStand = async key => { const { g, ...x } = (await eintraege())['m|' + key] || {}; return x; };
  async function aktion(t) {
    const a = t.dataset.act, id = t.dataset.id;
    switch (a) {

      case 'friMangel': {
        const zu = t.dataset.an === '1'; let notiz = '';
        Busy.aus();
        if (zu) { notiz = prompt(`Als erledigt eintragen?\n\n${t.dataset.text}\n\nWodurch ist die Erledigung belegt? (z. B. Nachbegehung, Foto des Kunden vom …)`, ''); if (notiz === null) return true; }
        else if (!confirm(`Wieder als offen eintragen?\n\n${t.dataset.text}`)) return true;
        await merken('m|' + id, { ...(await mStand(id)), erledigt: zu ? heute() : '', notiz: notiz.trim() }, zu ? 'Als erledigt eingetragen.' : 'Wieder offen.'); return true;
      }
      case 'friNeu': {
        let datum = document.getElementById('friNeuDatum').value, text = document.getElementById('friNeuText').value.trim();
        if (!(await Pflicht.fragen('Wiedervorlage', [!datum && { s: 'P', t: 'Datum', z: '#friNeuDatum' }, !text && { s: 'P', t: 'Was ist zu tun?', z: '#friNeuText' }], { folge: 'Ohne Datum gilt der heutige Tag, ohne Text steht „ohne Bezeichnung“.' }))) return true;
        datum = datum || heute(); text = text || 'ohne Bezeichnung';
        const k = await DB.get('kunden', id); if (!k) return true;
        for (const i of ['friNeuDatum', 'friNeuText']) document.getElementById(i).value = '';
        await merken(`t|${DB.id('t')}`, { kunde: api.kSchl(k), kundeId: k.id, datum, text, erledigt: '' }, 'Wiedervorlage angelegt.'); return true;
      }
      case 'friWv': case 'friWvWeg': {
        const { g, ...x } = (await eintraege())[id] || {}; if (!g) return true;
        if (a === 'friWvWeg') { Busy.aus(); if (!confirm(`Wiedervorlage löschen?\n\n${x.text}\n\nGilt für alle Geräte.`)) return true; }
        await merken(id, a === 'friWvWeg' ? { ...x, weg: true } : { ...x, erledigt: t.dataset.an === '1' ? heute() : '' }, a === 'friWvWeg' ? 'Gelöscht.' : 'Gespeichert.'); return true;
      }
    }
    return false;
  }
  async function eingabe(t) {
    const d = t.dataset;
    if (t.type === 'date' && t.value && t.value < '2000') return;   // Jahr wird noch getippt
    if (t.type === 'date' && !t.value && t.validity.badInput) return;
    if (t.id === 'friThema' || t.id === 'friZeige') { await DB.setting('friWahl', { ...(await wahl()), [t.id === 'friThema' ? 'thema' : 'zeige']: t.value }); return api.render(); }
    if (d.friwert) {
      const [, name, min, max] = WERTE.find(x => x[0] === d.friwert), v = Math.round(+t.value);
      if (!t.value || v < min || v > max) { api.toast(`${name}: bitte ${min} bis ${max} eintragen.`, 5000); return api.render(); }
      const { g, ...alt } = (await eintraege()).e || {}; return merken('e', { ...alt, [d.friwert]: v }, 'Startwert gespeichert.');
    }
    if (d.frim) return merken('m|' + d.key, { ...(await mStand(d.key)), [d.frim]: t.value.trim() }, 'Gespeichert.');
    if (d.friwv || d.friwvn) {
      const k = await DB.get('kunden', d.k), art = d.friwv || d.friwvn, key = `w|${api.kSchl(k)}|${art}`, { g, ...alt } = (await eintraege())[key] || {};
      const neu = d.friwv ? { ...alt, datum: t.value, fakt: d.fakt, ...(t.value ? {} : { notiz: '' }) } : { ...alt, notiz: t.value.trim() };
      return merken(key, { ...neu, kunde: api.kSchl(k), kundeId: k.id }, d.friwv && !t.value ? 'Wiedervorlage entfernt, es gilt wieder die berechnete Frist.' : 'Wiedervorlage gespeichert.');
    }
  }
  function init(a) {
    api = a;
    document.addEventListener('change', ev => {
      if (!ev.target.matches || !ev.target.matches('#friThema,#friZeige,[data-friwert],[data-frim],[data-friwv],[data-friwvn]')) return;
      eingabe(ev.target).catch(err => { console.error(err); api.toast(err.message || String(err), 6000); });
    });
  }
  return { werte, views, init, aktion, kundenBlock, laden, fehlt, offenAnzahl, dringend, _test: { plusMonate, monatsEnde, folgeQuartalEnde, ausPruefung, basis, kundeRechnen } };
})();
