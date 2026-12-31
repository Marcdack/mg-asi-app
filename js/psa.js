// Modul PSA und PSA gegen Absturz (Marco 30.12.2026). Für ASD- und Individual-Kunden.
// Hier: PSA-Plan (Kundendokument und Anlage zur Gefährdungsbeurteilung), gemeinsamer Stand und Abgleich. PSAgA (Bestand, Prüfung): js/psag.js.
// Tätigkeiten und PSA kommen als Vorschlag aus dem Katalog unten, dem Gefahrstoffverzeichnis und den Betriebsanweisungen, jeder Punkt wird bestätigt.
// Ablage: 050_Gefährdungsbeurteilungen/PSA-Plan (Word, JSON mg-asi-psa-plan/1). Keine Personendaten von Beschäftigten, nichts geht nach myASI.
// Vorgänge im Gerät: Speicher „psa“ (art plan | pruefung, status entwurf | bereit | synchronisiert).
// Gemeinsamer Stand myASI/_app/psa.json (mg-asi-psa/1), eintraege { p|<id>: Plan, r|<id>: Prüfung, s|<id>: Ausrüstung }, je Eintrag gilt der neueste Zeitstempel g.
const Psa = (() => {
  let api;
  const LISTE = 'psa.json', FORMAT = 'mg-asi-psa/1', ORDNER = '050_Gefährdungsbeurteilungen', PERSON = 'Marco Guddack';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const STATUS = { entwurf: 'Entwurf', bereit: 'gespeichert, wartet auf Abgleich', synchronisiert: 'in Drive' };
  const e = s => api.e(s), jetzt = () => new Date().toISOString(), heute = () => new Date().toLocaleDateString('sv-SE'), str = s => String(s ?? '').trim();
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const adresse = k => { const an = str(k.anschrift), rest = [k.plz, k.ort].filter(x => x && !an.includes(x)).join(' '); return [an, rest].filter(Boolean).join(', '); };

  // ---------- Katalog ----------
  const SPALTEN = [['kopf', 'Kopf'], ['augen', 'Augen'], ['gehoer', 'Gehör'], ['haende', 'Hände'], ['fuesse', 'Füße'], ['warn', 'Warn-kleidung'], ['koerper', 'Körper'], ['absturz', 'Absturz'], ['atem', 'Atemschutz']];
  const UEB = [['nein', 'nein'], ['ja', 'ja'], ['gfb', 'nach GfB']];
  const R = n => `DGUV Regel 112-${n}`;
  // Schlüssel: [Spalte, Bezeichnung, Mindestanforderung, Schutz gegen, Grundlage, Übung]
  const PSA = {
    schuhe: ['fuesse', 'Sicherheitsschuhe', 'DIN EN ISO 20345, Kategorie S3, S3L oder S3S', 'herabfallende Lasten, Überrollen, Nägel', R(191), 'nein'],
    schuheDach: ['fuesse', 'Sicherheitsschuhe', 'S3, S3L oder S3S, rutschhemmende Sohle', 'Ausrutschen, Durchtreten', R(191), 'nein'],
    handM: ['haende', 'Schutzhandschuhe', 'DIN EN 388, Leistungsstufen nach Gefährdungsbeurteilung', 'Schnitt, Abrieb, Quetschen', R(195), 'nein'],
    handEng: ['haende', 'Schutzhandschuhe', 'DIN EN 388, eng anliegend, nicht an drehenden Teilen', 'Schnitt, heiße Teile', R(195), 'nein'],
    handC: ['haende', 'Chemikalienschutzhandschuhe', 'DIN EN ISO 374-1, Material und Durchbruchzeit nach Sicherheitsdatenblatt Abschnitt 8', 'Hautkontakt mit Gefahrstoffen', `Sicherheitsdatenblatt, ${R(195)}`, 'gfb'],
    handH: ['haende', 'Schweißerschutzhandschuhe', 'DIN EN 12477', 'Hitze, Spritzer, Strahlung', R(195), 'nein'],
    brille: ['augen', 'Schutzbrille mit Seitenschutz', 'DIN EN 166 oder DIN EN ISO 16321-1', 'Splitter, Späne, Staub', R(192), 'nein'],
    korb: ['augen', 'Korbbrille', 'DIN EN 166 oder DIN EN ISO 16321-1, dicht gegen Spritzer', 'Spritzer von Gefahrstoffen', `Sicherheitsdatenblatt, ${R(192)}`, 'gfb'],
    schirm: ['augen', 'Gesichtsschutzschirm', 'DIN EN 166 oder DIN EN ISO 16321-1', 'Splitter, Spritzer im Gesicht', R(192), 'nein'],
    schweiss: ['augen', 'Schweißerschutzschirm oder Schweißerhelm', 'DIN EN 175 oder DIN EN ISO 16321-2, Schutzstufe nach Verfahren', 'Strahlung, Funken, Spritzer', R(192), 'nein'],
    gehoer: ['gehoer', 'Gehörschutz', 'DIN EN 352, Pegel am Ohr möglichst 70 bis 80 dB(A)', 'Lärm ab 85 dB(A)', `Lärmmessung, ${R(194)}`, 'ja'],
    helm: ['kopf', 'Schutzhelm', 'DIN EN 397', 'herabfallende oder pendelnde Teile, Anstoßen', R(193), 'nein'],
    helmK: ['kopf', 'Schutzhelm mit Kinnriemen', `nach ${R(193)}, Eignung für Arbeiten in der Höhe laut Hersteller`, 'Anstoßen, Kopfaufprall beim Sturz', R(193), 'nein'],
    kappe: ['kopf', 'Anstoßkappe', 'DIN EN 812', 'Anstoßen an feste Teile, nicht gegen herabfallende Teile', R(193), 'nein'],
    warn: ['warn', 'Warnweste oder Warnkleidung', 'DIN EN ISO 20471, Klasse nach Gefährdungsbeurteilung', 'Übersehenwerden durch Fahrzeuge', 'DGUV Information 212-016', 'nein'],
    schuerze: ['koerper', 'Chemikalienschutzschürze', 'beständig gegen den Stoff, nach Sicherheitsdatenblatt Abschnitt 8', 'Spritzer von Gefahrstoffen', `Sicherheitsdatenblatt, ${R(189)}`, 'nein'],
    schweissK: ['koerper', 'Schweißerschutzkleidung', 'DIN EN ISO 11611', 'Funken, Spritzer, Hitze, Strahlung', R(189), 'nein'],
    wetter: ['koerper', 'Wetterschutzkleidung', 'DIN EN 343', 'Nässe, Wind', R(189), 'nein'],
    knie: ['koerper', 'Knieschutz', 'DIN EN 14404', 'Druck beim Knien, spitze Teile', 'GfB', 'nein'],
    gurt: ['absturz', 'PSA gegen Absturz', 'System nach DIN EN 363, Teile und Kantenbeanspruchung nach Einsatzort festlegen', 'Absturz', R(198), 'ja'],
    ffp: ['atem', 'Partikelfiltrierende Halbmaske', 'DIN EN 149, FFP2 oder FFP3 nach Gefährdungsbeurteilung', 'Staub, Rauch, Nebel', R(190), 'ja'],
    filter: ['atem', 'Atemschutzmaske mit Filter', 'Filtertyp nach Sicherheitsdatenblatt Abschnitt 8, Einsatzgrenzen beachten', 'Gase, Dämpfe', R(190), 'ja'],
    frei: ['koerper', '', '', '', 'GfB', 'nein']
  };
  // [Tätigkeit, vorrangige Maßnahmen [Art, Text], PSA]. S = Substitution, T = technisch, O = organisatorisch
  const TAETIG = [
    ['Be- und Entladen, Kommissionieren', [['T', 'getrennte Verkehrswege'], ['T', 'Ladehilfen']], ['schuhe', 'handM', 'warn']],
    ['Transport von Möbeln und schweren Lasten', [['T', 'Tragehilfen, Hubwagen'], ['O', 'Tragen zu zweit']], ['schuhe', 'handM']],
    ['Ladungssicherung und Arbeiten am Fahrzeug', [['T', 'Aufstiegshilfen'], ['O', 'gesicherter Standplatz']], ['schuhe', 'handM', 'warn']],
    ['Batteriesäure nachfüllen', [['S', 'wartungsfreie Batterien'], ['T', 'Füllsystem'], ['T', 'Augendusche am Ladeplatz']], ['korb', 'handC', 'schuerze', 'schuhe']],
    ['Trennschleifen in der Werkstatt', [['S', 'anderes Trennverfahren'], ['T', 'Schutzhaube, Abschirmung'], ['T', 'Absaugung']], ['schirm', 'gehoer', 'handEng', 'schuhe']],
    ['Schweißen', [['S', 'emissionsärmeres Verfahren'], ['T', 'Absaugung an der Entstehungsstelle'], ['T', 'Abschirmung']], ['schweiss', 'handH', 'schweissK', 'schuhe']],
    ['Instandhaltung von Fahrzeugen', [['T', 'Sicherung gegen Absinken und Wegrollen'], ['T', 'Abgasabsaugung']], ['schuhe', 'handM', 'brille', 'kappe']],
    ['Umfüllen und Verwenden von Gefahrstoffen', [['S', 'weniger gefährlicher Stoff'], ['T', 'geschlossenes System, Lüftung'], ['O', 'Betriebsanweisung']], ['korb', 'handC', 'schuerze']],
    ['Hochdruckreinigung', [['T', 'Spritzschutz'], ['O', 'Bereich abgesperrt']], ['schirm', 'gehoer', 'handC', 'schuhe', 'wetter']],
    ['Arbeiten mit Staubentwicklung', [['S', 'staubarmes Verfahren'], ['T', 'Absaugung, Nassverfahren']], ['ffp', 'brille']],
    ['Arbeiten auf Baustellen', [['T', 'Schutzdächer, Absperrungen'], ['O', 'Abstimmung mit anderen Firmen']], ['helm', 'schuhe', 'handM', 'warn']],
    ['Arbeiten auf Dächern', [['T', 'Geländer, Gerüst, Netz'], ['T', 'Arbeit von der Hubarbeitsbühne'], ['O', 'schriftliches Rettungskonzept']], ['gurt', 'helmK', 'schuheDach']],
    ['Arbeiten von der Hubarbeitsbühne', [['T', 'anderer Zugang'], ['O', 'beauftragte Bediener'], ['O', 'schriftliches Rettungskonzept']], ['gurt', 'helmK', 'schuhe']]
  ];
  const ART = [['S', 'S, Substitution'], ['T', 'T, technisch'], ['O', 'O, organisatorisch']];
  const STAND = [['umgesetzt', 'umgesetzt'], ['offen', 'offen'], ['nicht möglich', 'nicht möglich']];
  const psaNeu = (key, ok = false) => { const [sp, name, norm, gegen, grund, ueb] = PSA[key]; return { id: DB.id('i'), sp, name, norm, gegen, grund, ueb, ok }; };
  const taetNeu = ([name, ma = [], ps = []] = ['']) => ({ id: DB.id('t'), name, m: ma.map(([art, t]) => ({ id: DB.id('m'), art, t, st: '' })), p: ps.map(x => psaNeu(x)) });

  // ---------- Gemeinsamer Stand ----------
  async function eintraege() {
    const l = await DB.setting('psaListe'), out = { ...((l && l.eintraege) || {}) };
    for (const [k, x] of Object.entries((await DB.setting('psaNeu')) || {})) if (!out[k] || out[k].g < x.g) out[k] = x;
    return out;
  }
  const alle = async art => Object.entries(await eintraege()).filter(([k, x]) => k.startsWith(art + '|') && x.weg !== 'weg').map(([k, x]) => ({ id: k.slice(2), ...x }));
  const gehoert = (x, k) => x.kundeId ? x.kundeId === k.id : x.kunde === api.kSchl(k);
  let reiheL = Promise.resolve();
  const reihe = fn => { const l = reiheL.then(fn); reiheL = l.catch(() => {}); return l; };
  // fn(eintraege) liefert { 's|id': neuer Wert }
  const merken = fn => reihe(async () => {
    const neu = await fn(await eintraege()), alt = (await DB.setting('psaNeu')) || {}, g = jetzt();
    for (const [key, x] of Object.entries(neu)) { const { id: _, ...rest } = x; alt[key] = { ...rest, g }; }
    await DB.setting('psaNeu', alt);
  });
  // Individual-Kunde ohne Drive-Ordner: Eintrag wartet, bis der Kunde geräteübergreifend bekannt ist
  async function uebertragbar() {
    const kunden = new Map((await DB.all('kunden')).map(k => [k.id, k])), out = [];
    for (const [key, x] of Object.entries((await DB.setting('psaNeu')) || {})) {
      const k = kunden.get(x.kundeId); if (k && k.typ === 'ind' && !k.driveFolderId) continue;
      const { kundeId, ...rest } = x; out.push({ key, g: x.g, wert: { ...rest, kunde: k ? api.kSchl(k) : x.kunde } });
    }
    return out;
  }
  const offenAnzahl = async () => (await uebertragbar()).length;
  const laden = appDir => reihe(async () => {
    const neu = await uebertragbar();
    const { l, n } = await Schutz.eintraege({ datei: LISTE, format: FORMAT, appDir, neu, basis: await DB.setting('psaListe'), was: () => 'PSA, Liste und Bestand', href: '#psa' });
    await DB.setting('psaListe', l);
    const rest = (await DB.setting('psaNeu')) || {}; for (const x of neu) if (rest[x.key] && rest[x.key].g === x.g) delete rest[x.key];
    await DB.setting('psaNeu', rest); return n;
  });

  // ---------- Vorgänge ----------
  let kette = Promise.resolve();
  function aendern(id, fn) {
    const lauf = kette.then(async () => { const v = await DB.get('psa', id); if (!v) throw new Error('Vorgang nicht gefunden.'); const r = await fn(v); if (r === false) return v; v.geaendert = jetzt(); await DB.put('psa', v); return v; });
    kette = lauf.catch(() => {}); return lauf;
  }
  // Wie aendern, aber für Inhalte: eine schon eingeholte Kundenunterschrift gilt dann nicht mehr
  async function inhaltAendern(id, fn) {
    let weg = false; const v = await aendern(id, x => { if (x.status !== 'entwurf') return false; if (x.sig) { x.sig = null; weg = true; } return fn(x); });
    if (weg) { api.toast('Inhalt geändert: Die Unterschrift des Kunden wurde verworfen und ist neu einzuholen.', 6000); await api.render(); }
    return v;
  }
  // von: Vorlage (letzter Stand), dann Fortschreibung mit neuen Kennungen nur für den Vorgang, offene Punkte behalten ihre
  async function neu(kundeId, von) {
    const k = await DB.get('kunden', kundeId); if (!k) throw new Error('Kunde nicht gefunden.');
    const v = { id: DB.id('psa'), art: 'plan', kundeId, status: 'entwurf', datum: heute(), zeit: new Date().toTimeString().slice(0, 5), betrieb: '', gfb: '', naechste: '', rat: '', taet: [], offen: [], kundeName: '', erstellt: jetzt() };
    if (von) for (const f of ['betrieb', 'gfb', 'rat', 'taet', 'offen', 'kundeName', 'logo', 'kopf']) if (von[f] !== undefined) v[f] = JSON.parse(JSON.stringify(von[f]));
    await DB.put('psa', v); return v;
  }
  const plaene = async k => (await alle('p')).filter(x => gehoert(x, k)).sort((a, b) => (b.datum + b.g).localeCompare(a.datum + a.g));
  // Gültig ist je Betrieb/Abteilung der jüngste Plan
  const gueltig = l => { const da = new Set(); return l.filter(x => { const b = str(x.betrieb).toLowerCase(); if (da.has(b)) return false; da.add(b); return true; }); };

  // Vorschläge aus dem, was die App über den Kunden schon weiß: [{ text, quelle, taet }]
  async function vorschlaege(k, v) {
    const out = [], da = new Set(v.taet.map(t => t.name.toLowerCase())), dazu = (quelle, taet) => { if (!da.has(taet[0].toLowerCase())) { da.add(taet[0].toLowerCase()); out.push({ quelle, taet }); } };
    for (const { name, h } of await Gef.produkte(k)) {
      const c = new Set(String(h || '').match(/H\d{3}/g) || []), hat = (...l) => l.some(x => c.has(x)), p = [];
      if (hat('H314', 'H318')) p.push('korb'); else if (hat('H319')) p.push('brille');
      if (hat('H310', 'H311', 'H312', 'H314', 'H315', 'H317')) p.push('handC');
      if (hat('H314')) p.push('schuerze');
      if (p.length) dazu('Gefahrstoffverzeichnis', [`Umgang mit ${name}`, TAETIG[7][1], p]);
    }
    const ba = await DB.setting('driveBA');
    for (const b of (ba && ba.liste) || []) if (b.kundeId === k.id && str(b.kopf && b.kopf.gegenstand)) dazu('Betriebsanweisung', [str(b.kopf.gegenstand)]);
    return out;
  }

  // ---------- Ansichten ----------
  const opt = (l, w, leer) => `${leer === undefined ? '' : `<option value="">${leer}</option>`}${l.map(([v, t]) => `<option value="${e(v)}" ${v === w ? 'selected' : ''}>${e(t)}</option>`).join('')}`;
  const pf = x => x.pf ? Pflicht.attr(x.pf) : '';
  const feld = (t, pfad, w, dis, x = {}) => `<label class="f ${x.kl || ''}"><span>${t}</span>${x.opt ? `<select data-psaf="${e(pfad)}"${pf(x)} ${dis}>${opt(x.opt, w, x.leer)}</select>` : x.rows ? `<textarea rows="${x.rows}" data-psaf="${e(pfad)}"${pf(x)} ${dis}>${e(w || '')}</textarea>` : `<input type="${x.typ || 'text'}" data-psaf="${e(pfad)}"${pf(x)} value="${e(w || '')}" ${x.ph ? `placeholder="${e(x.ph)}"` : ''} ${dis}>`}</label>`;
  function taetHtml(v, t, i, dis) {
    const p = `t.${t.id}`, offen = t.p.filter(x => !x.ok).length;
    return `<details class="card" id="pt_${e(t.id)}"><summary><b>T${i + 1} ${e(t.name || 'ohne Bezeichnung')}</b> <span class="mut">${t.p.length} PSA</span>${offen ? ` <span class="badge warn">${offen} zu bestätigen</span>` : ''} ${Pflicht.sum('PGF')}</summary>
      ${feld('Tätigkeit', p + '.name', t.name, dis, { pf: 'P' })}
      <h3 class="prg">Vorher geprüft (Vorrang vor PSA)</h3><p class="mut">Substitution vor technischen, diese vor organisatorischen Maßnahmen.</p>
      ${t.m.map(m => `<div class="ck">${feld('Maßnahme', `${p}.m.${m.id}.t`, m.t, dis)}<div class="row">${feld('Art', `${p}.m.${m.id}.art`, m.art, dis, { opt: ART, kl: 'grow' })}${feld('Stand', `${p}.m.${m.id}.st`, m.st, dis, { opt: STAND, leer: 'nicht beurteilt', kl: 'grow', pf: t.m.some(y => y.st) ? '' : 'G' })}</div>${dis ? '' : `<button type="button" class="btn del" data-act="psaWeg" data-id="${p}.m.${m.id}">Maßnahme entfernen</button>`}</div>`).join('')}
      ${dis ? '' : `<p ${t.m.length ? '' : 'data-pf="G" data-pfleer="1"'}><button type="button" class="btn" data-act="psaMassNeu" data-id="${e(t.id)}">+ Maßnahme</button></p>`}
      <h3 class="prg">Persönliche Schutzausrüstung</h3>
      ${t.p.map(x => { const q = `${p}.p.${x.id}`; return `<div class="ck"><div class="q"><b>${e(x.name || 'PSA')}</b> <span class="mut">${e((SPALTEN.find(s => s[0] === x.sp) || [])[1] || '').replace('-', '')}</span> ${x.ok ? '<span class="badge ok">bestätigt</span>' : '<span class="badge warn">Vorschlag</span>'}</div>
        <details class="sec"><summary>${e(x.norm || 'Angaben')} ${Pflicht.sum('PGF')}</summary><div class="body"><div class="row">${feld('Bezeichnung', q + '.name', x.name, dis, { kl: 'grow', pf: 'P' })}${feld('Schützt', q + '.sp', x.sp, dis, { opt: SPALTEN.map(([a, b]) => [a, b.replace('-', '')]), kl: 'grow' })}</div>
          ${feld('Mindestanforderung (Norm, Schutzklasse)', q + '.norm', x.norm, dis, { rows: 2, pf: 'F' })}${feld('Schutz gegen', q + '.gegen', x.gegen, dis, { pf: 'G' })}${feld('Grundlage', q + '.grund', x.grund, dis)}${feld('Unterweisung mit praktischer Übung (§ 31 DGUV Vorschrift 1)', q + '.ueb', x.ueb, dis, { opt: UEB })}</div></details>
        ${dis ? '' : `<div class="row" style="margin-top:6px" ${x.ok ? '' : `data-pf="P" data-pfleer="1" id="pok_${e(x.id)}"`}>${x.ok ? '' : `<button type="button" class="btn ye" data-act="psaOk" data-id="${q}">Bestätigen</button>`}<button type="button" class="btn del" data-act="psaWeg" data-id="${q}">Entfernen</button></div>`}</div>`; }).join('') || '<p class="mut">Noch keine PSA festgelegt.</p>'}
      ${dis ? '' : `<label class="f"><span>PSA ergänzen</span><select data-psadazu="${e(t.id)}">${opt(Object.entries(PSA).map(([k, x]) => [k, k === 'frei' ? 'eigene Eingabe' : `${x[1]}${x[2] ? ', ' + x[2].split(',')[0] : ''}`]), '', 'bitte wählen')}</select></label>
      <p>${offen > 1 ? `<button type="button" class="btn ye" data-act="psaOk" data-id="${p}">Alle ${offen} bestätigen</button> ` : ''}${Vorgang.wegKnopf('psaWeg', p, 'Tätigkeit entfernen')}</p>`}</details>`;
  }
  const taetOpt = v => [['', 'gesamter Betrieb'], ...v.taet.map((t, i) => [t.id, `T${i + 1} ${t.name}`])];
  function offenHtml(v, o, i, dis) {
    const p = `o.${o.id}`;
    return `<div class="card"><b>Offener Punkt ${i + 1}</b><label class="f"><span>Tätigkeit</span><select data-psaf="${p}.t" ${dis}>${opt(taetOpt(v), o.t || '')}</select></label>${feld('Festgestellt', p + '.fest', o.fest, dis)}${feld('Maßnahme', p + '.mass', o.mass, dis, { rows: 2 })}
      <div class="row">${feld('Verantwortlich (Funktion)', p + '.wer', o.wer, dis, { kl: 'grow', ph: 'z. B. Lagerleitung' })}${feld('Frist, leer = sofort', p + '.frist', o.frist, dis, { typ: 'date', kl: 'grow' })}</div>${dis ? '' : Vorgang.wegKnopf('psaWeg', p)}</div>`;
  }
  const links = v => `${v.ablage ? `<p style="overflow-wrap:anywhere">Ablage: ${e(v.ablage.pfad)} <a href="https://drive.google.com/drive/folders/${e(v.ablage.ordnerId)}" target="_blank" rel="noopener">öffnen ↗</a></p>` : ''}
    ${v.docxId ? `<p><a class="btn" href="https://drive.google.com/file/d/${e(v.docxId)}/view" target="_blank" rel="noopener">Word</a> ${Pdf.knopf(v.docxId, v.pdfId)}${v.pdfId ? ` <a class="btn" href="https://drive.google.com/file/d/${e(v.pdfId)}/view" target="_blank" rel="noopener">PDF</a>` : ''}</p>` : ''}${v.pdfFehler ? `<p><span class="badge warn">PDF nicht erzeugt</span> ${e(v.pdfFehler)}</p>` : ''}`;
  // Gemeinsamer Abschluss für Plan und Prüfung
  async function abschlussHtml(v, k, text) {
    const zu = v.status !== 'entwurf', dis = zu ? 'disabled' : '';
    return `<div class="card"><h3>Abschluss</h3>${Kopf.wahl(v.kopf, 'data-psaf="kopf"', dis)}${await Logo.wahl(k, v.logo, 'data-psaf="logo"', dis)}
      ${await Uf.sifaZeile()}
      ${feld('Name des Unterzeichners beim Kunden (Druckschrift)', 'kundeName', v.kundeName, dis)}
      ${Uf.feld('psa', v.id, v.sig, { wer: 'Kunde', dis: zu, nr: '1' })}
      ${zu ? `<p><button type="button" class="btn" data-act="psaOeffnen" data-id="${e(v.id)}">Wieder öffnen und bearbeiten</button></p>` : `<p><button type="button" class="btn ${v.sig ? 'ye' : ''}" data-act="psaAbschluss" data-id="${e(v.id)}">2. Speichern &amp; abgleichen</button></p>`}
      <p class="mut">${text} Mit „Speichern &amp; abgleichen“ gibst du das Dokument frei, erst dann wird deine Unterschrift eingesetzt. Hochgeladen wird nur dieser Vorgang.</p>
      ${links(v)}
      <p class="row wrap"><button type="button" class="btn" data-act="psaWord" data-id="${e(v.id)}">Vorschau (Word) herunterladen</button> ${Vorgang.wegKnopf('psaLoeschen', v.id, 'Aus der App entfernen')}</p></div>`;
  }
  const kopfKarte = v => `<div class="card"><span class="badge ${v.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[v.status]}</span> ${Pflicht.badge(v)}${v.status !== 'entwurf' ? Pflicht.kasten(v) : ''}`;
  const kopfTitel = (t, k) => `<h2>${t}</h2><p class="mut">${e(k.name || '')} · ${e(kundeArt(k))}</p>`;
  async function planHtml(v) {
    const k = await DB.get('kunden', v.kundeId) || {}, zu = v.status !== 'entwurf', dis = zu ? 'disabled' : '', vor = zu || !k.id ? [] : await vorschlaege(k, v);
    vorCache = vor;
    return `${kopfTitel('PSA-Plan', k)}${kopfKarte(v)}
        <div class="row" style="margin-top:8px">${feld('Stand', 'datum', v.datum, dis, { typ: 'date', kl: 'grow', pf: 'P' })}${feld('Nächste Überprüfung (freiwillig)', 'naechste', v.naechste, dis, { typ: 'date', kl: 'grow' })}</div>
        ${feld('Betrieb / Abteilung', 'betrieb', v.betrieb, dis, { ph: 'z. B. Lager und Umschlag', pf: 'F' })}${feld('Anlage zur Gefährdungsbeurteilung', 'gfb', v.gfb, dis, { ph: 'z. B. Lager, Stand 15.12.2026' })}
        <p class="mut">Ohne Datum gilt: Überprüfung bei Änderungen, spätestens mit der Gefährdungsbeurteilung.</p></div>
      <h3>Tätigkeiten (${v.taet.length})</h3>${v.taet.map((t, i) => taetHtml(v, t, i, dis)).join('')}
      ${zu ? '' : `<div class="card"><label class="f"><span>Tätigkeit aus dem Katalog</span><select id="psaKatalog" ${v.taet.length ? '' : 'data-pf="P" data-pfleer="1"'}>${opt(TAETIG.map((t, i) => [String(i), t[0]]), '', 'bitte wählen')}</select></label>
        <p><button type="button" class="btn" data-act="psaTaetNeu">+ Eigene Tätigkeit</button></p><p class="mut">Der Katalog ist ein Vorschlag. Maßgeblich sind Gefährdungsbeurteilung und Sicherheitsdatenblatt, jede PSA bitte prüfen und bestätigen.</p></div>
      ${vor.length ? `<details class="card" id="psaVor"><summary><b>Vorschläge aus den Kundendaten (${vor.length})</b></summary><div class="list">${vor.map((x, i) => `<div class="lrow"><span class="grow">${e(x.taet[0])}<br><span class="mut">${e(x.quelle)}</span></span><button type="button" class="btn" data-act="psaVor" data-id="${i}">Übernehmen</button></div>`).join('')}</div></details>` : ''}`}
      <h3>Offene Punkte (${v.offen.length})</h3>${v.offen.map((o, i) => offenHtml(v, o, i, dis)).join('')}
      ${zu ? '' : `<p class="row wrap"><button type="button" class="btn" data-act="psaOffenNeu">+ Offener Punkt</button> <button type="button" class="btn" data-act="psaOffenAuto">Aus dem Stand der Maßnahmen vorschlagen</button></p><p class="mut">Offene Punkte erscheinen nach dem Abgleich unter Fristen und Mängel.</p>`}
      <div class="card">${feld('Betriebs- oder Personalrat', 'rat', v.rat, dis, { opt: [['ja', 'beteiligt'], ['nein', 'nicht vorhanden']], leer: 'offen, bleibt zum Ankreuzen' })}</div>
      ${await abschlussHtml(v, k, `Ablage nach ${ORDNER}/PSA-Plan als Word. Ergebnis und Verantwortung für die Auswahl der PSA bleiben beim Unternehmen.`)}`;
  }
  let vorCache = [];

  const zeile = (v, titel) => `<div class="lrow"><a href="#${v.art === 'plan' ? 'psa' : 'psag'}/${e(v.id)}"><span class="grow">${titel}</span>${Pflicht.badge(v)}<span class="badge ${v.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[v.status]}</span></a>${Vorgang.wegKnopf('psaLoeschen', v.id)}</div>`;
  const zeileDrive = (x, titel, art) => `<div class="lrow"><a href="https://drive.google.com/file/d/${e(x.pdfId || x.docxId)}/view" target="_blank" rel="noopener"><span class="grow">${titel}</span><span class="badge ok">in Drive ↗</span></a>${art === 'p' ? `<button type="button" class="btn" data-act="psaFort" data-id="${e(x.id)}">Fortschreiben</button>` : ''}${Vorgang.wegKnopf('psaLoeschen', x.id)}</div>`;
  const NAME = { plan: 'PSA-Plan', pruefung: 'Prüfung PSAgA' };
  // Vorgänge im Gerät und aus Drive, neueste zuerst; k: nur dieser Kunde
  async function vorgaenge(k, art) {
    const lokal = (await DB.all('psa')).filter(v => (!k || v.kundeId === k.id) && (!art || v.art === art)), ids = new Set(lokal.map(v => v.id)), nach = Object.fromEntries((await DB.all('kunden')).map(x => [x.id, x]));
    const t = (kunde, was, datum, betrieb) => `${k ? '' : e(kunde) + '<br>'}<span class="${k ? '' : 'mut'}">${was} · ${api.datumDE(datum)}${betrieb ? ' · ' + e(betrieb) : ''}</span>`;
    const fort = v => v.art === 'plan' && v.status === 'synchronisiert' ? `<div class="lrow" style="border:0"><button type="button" class="btn" data-act="psaFort" data-id="${e(v.id)}">Plan vom ${api.datumDE(v.datum)} fortschreiben</button></div>` : '';
    const out = lokal.map(v => ({ d: v.datum + v.erstellt, h: zeile(v, t(nach[v.kundeId] ? nach[v.kundeId].name : '?', NAME[v.art], v.datum, v.betrieb)) + (k ? fort(v) : '') }));
    for (const [p, a] of [['p', 'plan'], ['r', 'pruefung']]) if (!art || art === a) for (const x of await alle(p)) if (!ids.has(x.id) && (!k || gehoert(x, k))) out.push({ d: x.datum + x.g, h: zeileDrive(x, t(x.kundeName, NAME[a], x.datum, x.betrieb), p) });
    return out.sort((a, b) => b.d.localeCompare(a.d)).map(x => x.h);
  }
  const views = {
    async psa(arg) {
      if (arg.startsWith('neu~')) { const v = await neu(arg.slice(4)); location.replace('#psa/' + v.id); return '<p class="mut">Wird angelegt …</p>'; }
      if (arg && !arg.startsWith('-')) { const v = await DB.get('psa', arg); return v ? (v.art === 'plan' ? planHtml(v) : Psag.html(v)) : '<p>Vorgang nicht im Gerät. In Drive liegende Vorgänge stehen beim Kunden.</p>'; }
      const l = await vorgaenge(), best = (await Psag.stuecke()).length;
      return Menue.seite('psa', arg, 'PSA und PSA gegen Absturz', [
        { id: 'plan', symbol: 'schild', titel: 'Neuer PSA-Plan', klein: 'Kunde wählen', haupt: 1, html: () => Menue.kundeWaehlen('psa', k => '#psa/neu~' + encodeURIComponent(k.id)) },
        { id: 'pruefung', symbol: 'gurt', titel: 'Neue Prüfung PSAgA', klein: 'Kunde wählen', haupt: 1, html: () => Menue.kundeWaehlen('psa', k => '#psag/neu~' + encodeURIComponent(k.id)) },
        { id: 'liste', symbol: 'liste', titel: 'Pläne und Prüfungen', klein: 'öffnen und fortsetzen', marke: l.length, html: () => `<div class="list card">${l.slice(0, 60).join('') || '<span class="mut">keine</span>'}</div>` },
        { id: 'bestand', symbol: 'fach', titel: 'Bestand PSAgA', klein: 'Ausrüstung je Kunde', marke: best, html: () => Psag.bestandKunden() },
        { act: 'bstFinden', symbol: 'code', titel: 'Etikett scannen', klein: 'freiwillig' },
        { href: '#kd/-neu', symbol: 'blatt', titel: 'Ausgabe&shy;nachweis', klein: 'leeres Formular' }]);
    }
  };
  async function kundenBlock(k) {
    if (!k) return '';
    const l = await vorgaenge(k), n = (await Psag.stuecke(k)).length, id = encodeURIComponent(k.id);
    return `<details class="card" id="kPsa"><summary class="btn"><b>PSA und PSAgA (${l.length})</b></summary><div class="list card">${l.join('') || '<span class="mut">keine</span>'}</div>
      <p><a class="btn pri" href="#psa/neu~${id}">Neuer PSA-Plan</a> <a class="btn pri" href="#psag/neu~${id}">Neue Prüfung PSAgA</a> <a class="btn" href="#psag/k~${id}">Bestand PSAgA (${n})</a></p></details>`;
  }

  // ---------- Eingaben ----------
  const hier = () => api.aktuell().arg;
  // Ziel eines Pfads: t.<id>[.m|p.<id>], o.<id>, g.<id>… (js/psag.js), sonst der Vorgang selbst
  function ziel(v, t) {
    if (!t.length) return v;
    if (t[0] === 't') { const x = v.taet.find(y => y.id === t[1]); return !x || !t[2] ? x : x[t[2]].find(y => y.id === t[3]); }
    if (t[0] === 'o') return v.offen.find(y => y.id === t[1]);
    return Psag.ziel(v, t);
  }
  const NEUTRAL = new Set(['kundeName', 'logo', 'kopf']);   // ändern nichts an dem, was der Kunde unterschreibt
  async function eingabe(el, still) {
    const pfad = el.dataset.psaf, t = pfad.split('.'), f = t.pop(), w = el.type === 'checkbox' ? el.checked : el.value;
    if (pfad === 'datum' && !w) { api.toast('Ohne Datum geht es nicht, das bisherige bleibt.', 4000); await api.render(); return; }
    if ((el.type === 'date' || el.type === 'month') && ((!w && el.validity.badInput) || (w && w < '1980'))) return;   // Jahr wird noch getippt
    const fn = v => { const z = ziel(v, t); if (!z || (z[f] ?? '') === w) return false; z[f] = w; if (v.art === 'pruefung') Psag.nachEingabe(v, t, f); };
    await (NEUTRAL.has(pfad) ? aendern : inhaltAendern)(hier(), fn);
    if (!still && (el.matches('select,[type=checkbox],[type=month],[type=date]') || f === 'name')) await api.render();
  }
  // luecken: fehlende Angaben nach Stufen (js/pflicht.js), hin: übrige Hinweise
  function pruefen(v) {
    const L = [], hin = [], f = p => `[data-psaf="${p}"]`, nr = t => 'T' + (v.taet.indexOf(t) + 1), n = (s, l, t, z) => { if (l.length) L.push({ s, t: `${t}: ${l.map(nr).join(', ')}`, z: z(l[0]) }); };
    if (!v.taet.length) L.push({ s: 'P', t: 'Mindestens eine Tätigkeit', z: '#psaKatalog' });
    n('P', v.taet.filter(t => !str(t.name)), 'Bezeichnung der Tätigkeit', t => f(`t.${t.id}.name`));
    const mit = (t, g) => t.p.find(g), pn = (s, g, txt, feldName) => n(s, v.taet.filter(t => mit(t, g)), txt, t => f(`t.${t.id}.p.${mit(t, g).id}.${feldName}`));
    pn('P', x => !str(x.name), 'Bezeichnung der PSA', 'name');
    const u = v.taet.flatMap(t => t.p.filter(x => !x.ok)); if (u.length) L.push({ s: 'P', t: `${u.length} vorgeschlagene PSA noch nicht bestätigt`, z: '#pok_' + u[0].id });
    pn('G', x => !str(x.gegen), 'Schutz gegen welche Gefährdung', 'gegen');
    n('G', v.taet.filter(t => !t.m.some(m => m.st)), 'Vorrangige Maßnahmen beurteilt', t => t.m.length ? f(`t.${t.id}.m.${t.m[0].id}.st`) : `#pt_${t.id} [data-act=psaMassNeu]`);
    pn('F', x => !str(x.norm), 'Mindestanforderung (Norm)', 'norm');
    if (!str(v.betrieb)) L.push({ s: 'F', t: 'Betrieb / Abteilung', z: f('betrieb') });
    const ohne = v.taet.filter(t => !t.p.length); if (ohne.length) hin.push(`Ohne PSA, im Plan steht „keine PSA erforderlich“: ${ohne.map(nr).join(', ')}`);
    const o = v.offen.map((x, i) => str(x.fest) && str(x.mass) && str(x.wer) ? 0 : i + 1).filter(Boolean); if (o.length) hin.push(`Offener Punkt unvollständig (Feststellung, Maßnahme oder Verantwortliche): ${o.join(', ')}`);
    return { luecken: L, hin };
  }
  // Offene Punkte aus nicht beurteilten oder offenen vorrangigen Maßnahmen
  function offenVorschlagen(v) {
    let n = 0; const dazu = (t, key, fest, mass) => { if (v.offen.some(o => o.key === key)) return; v.offen.push({ id: DB.id('o'), key, t: t.id, fest, mass, wer: '', frist: '' }); n++; };
    for (const t of v.taet) {
      for (const m of t.m) if (m.st === 'offen' && str(m.t)) dazu(t, 'm' + m.id, `Noch nicht umgesetzt: ${m.t}`, `${m.t} umsetzen (${m.art})`);
      if (!t.m.some(m => m.st)) dazu(t, 't' + t.id, 'Vorrangige Maßnahmen nicht geprüft', `${t.m.filter(m => str(m.t)).map(m => `${m.t} (${m.art})`).join(', ') || 'Substitution, technische und organisatorische Maßnahmen'} prüfen`);
    }
    return n;
  }
  async function abschluss(id) {
    await kette; const v = await DB.get('psa', id), k = await DB.get('kunden', v.kundeId), M = v.art === 'plan' ? { pruefen, was: 'PSA-Plan', folge: 'Fehlendes steht im Plan als „offen“, nicht bestätigte PSA als „noch zu bestätigen“. Der Plan bleibt als unvollständig markiert und lässt sich ergänzen.' } : { pruefen: Psag.pruefen, was: 'Prüfung PSAgA', folge: Psag.FOLGE };
    if (!k) { api.toast('Kunde ist nicht im Gerät.'); return; }
    if (await Logo.fehlt(v.logo, k)) return;
    const { luecken, hin } = await M.pruefen(v, k); Busy.aus();
    if (!(await Uf.sifa(true))) hin.push(`${Uf.FEHLT}, das Feld bleibt leer`);
    if (!v.sig) hin.push('Keine Unterschrift des Kunden, das Feld bleibt für die Unterschrift auf Papier frei');
    if (!(await Pflicht.fragen(M.was, luecken, { hin, folge: M.folge, kunde: k }))) return;
    await Vorgang.abschliessen({ was: M.was, sync: () => api.sync({ art: 'psa', id }), render: api.render, toast: api.toast, angekommen: async () => ((await DB.get('psa', id)) || {}).status === 'synchronisiert',
      setzen: async () => { await aendern(id, x => { if (x.art === 'pruefung') Psag.ungeprueft(x); x.pfOffen = Pflicht.vermerk(luecken); x.status = 'bereit'; }); if (v.art === 'pruefung') await Psag.inBestand(id); } });
  }
  async function aktion(t) {
    const act = t.dataset.act, x = t.dataset.id || ''; if (!act || !act.startsWith('psa')) return false;
    const id = hier(), zeigen = async el => { await api.render(); const d = document.getElementById(el); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); } };
    const taetDazu = async tt => { const n = taetNeu(tt); await inhaltAendern(id, v => { v.taet.push(n); }); await zeigen('pt_' + n.id); };
    switch (act) {
      case 'psaTaetNeu': await taetDazu(); return true;
      case 'psaVor': if (vorCache[+x]) await taetDazu(vorCache[+x].taet); return true;
      case 'psaMassNeu': await inhaltAendern(id, v => { v.taet.find(y => y.id === x).m.push({ id: DB.id('m'), art: 'T', t: '', st: '' }); }); await api.render(); return true;
      case 'psaOk': await inhaltAendern(id, v => { const z = ziel(v, x.split('.')); for (const p of z.p || [z]) p.ok = true; }); await api.render(); return true;
      case 'psaOffenNeu': await inhaltAendern(id, v => { v.offen.push({ id: DB.id('o'), t: '', fest: '', mass: '', wer: '', frist: '' }); }); await api.render(); return true;
      case 'psaOffenAuto': { let n = 0; await inhaltAendern(id, v => { n = offenVorschlagen(v); return n > 0 ? undefined : false; }); api.toast(n ? `${n} offene Punkte ergänzt. Verantwortliche und Frist bitte eintragen.` : 'Nichts zu ergänzen.'); await api.render(); return true; }
      case 'psaWeg': {
        Busy.aus(); if (!confirm('Eintrag entfernen?')) return true;
        const p = x.split('.'), z = p.pop();
        await inhaltAendern(id, v => { if (p.length === 1) { const l = p[0] === 't' ? 'taet' : 'offen'; v[l] = v[l].filter(y => y.id !== z); if (l === 'taet') for (const o of v.offen) if (o.t === z) o.t = ''; } else { const tt = v.taet.find(y => y.id === p[1]); tt[p[2]] = tt[p[2]].filter(y => y.id !== z); } });
        await api.render(); return true;
      }
      case 'psaFort': {   // neuer Plan auf Grundlage eines früheren, auch wenn dieser nur in Drive liegt
        let von = await DB.get('psa', x), kid = von && von.kundeId;
        if (!von) {
          const l = (await alle('p')).find(y => y.id === x), k = l && (await DB.all('kunden')).find(y => gehoert(l, y)); if (!k) { api.toast('Kunde ist nicht im Gerät.'); return true; }
          if (!navigator.onLine) { api.toast('Der frühere Plan liegt in Drive, dafür ist Netz nötig.', 5000); return true; }
          await Drive.signIn(true); von = (await Drive.readJson(l.jsonId)).plan; kid = k.id;
        }
        const n = await neu(kid, von); location.hash = 'psa/' + n.id; return true;
      }
      case 'psaAbschluss': await abschluss(x); return true;
      case 'psaOeffnen': {
        const v = await DB.get('psa', x); Busy.aus();
        if (!confirm(`Wieder öffnen?\n\n${v.sig ? 'Die Unterschrift des Kunden wird verworfen, sie gilt nur für den bisherigen Inhalt. ' : ''}${v.docxId ? 'Beim nächsten „Speichern & abgleichen“ ersetzt die neue Fassung die Dateien in Drive.' : ''}`)) return true;
        await aendern(x, y => { y.status = 'entwurf'; y.sig = null; }); await api.render(); return true;
      }
      case 'psaWord': { await kette; const v = await DB.get('psa', x), k = await DB.get('kunden', v.kundeId); api.speichern(await dokument(v, k, true), 'VORSCHAU_' + dateiname(v, 'docx')); api.toast('Vorschau wird heruntergeladen, ohne Unterschriften.'); return true; }
      case 'psaLoeschen': {
        await kette; const v = await DB.get('psa', x), key = ['p', 'r'].map(a => a + '|' + x), ein = await eintraege(), da = key.find(y => ein[y] && ein[y].weg !== 'weg'), q = v || (da && ein[da]); if (!q) { await api.render(); return true; }
        const k = v && await DB.get('kunden', v.kundeId);
        if (!Vorgang.entfernenOk({ was: `${NAME[v ? v.art : da[0] === 'p' ? 'plan' : 'pruefung']} vom ${api.datumDE(q.datum)} (${k ? k.name : q.kundeName || '?'})`, imDrive: !!da, ueberall: true, zusatz: (v ? v.art === 'pruefung' : da[0] === 'r') ? 'Der Bestand bleibt unverändert.' : '' })) return true;
        if (da) await merken(l => ({ [da]: { ...l[da], weg: 'weg' } }));
        if (v) { for (const f of await DB.byIndex('dateien', 'besuch', x)) await DB.del('dateien', f.id); await DB.del('psa', x); }
        api.toast('Aus der App entfernt.'); if (hier() === x) location.hash = 'kunde/' + encodeURIComponent(q.kundeId || (k && k.id) || ''); else await api.render(); return true;
      }
    }
    return false;
  }

  // ---------- Word ----------
  const dateiname = (v, ext) => v.art === 'plan' ? `PSA-Plan_${v.betrieb ? san(v.betrieb).slice(0, 60) + '_' : ''}${v.datum}_${v.zeit.replace(':', '')}.${ext}` : `PSAgA-Pruefung_${v.datum}_${v.zeit.replace(':', '')}.${ext}`;
  // Anfang und Ende sind bei Plan und Protokoll gleich
  async function anfang(d, O, v, k, titel, grund, vorschau) {
    const F = Word.Formular;
    if (v.logo) { const l = await Logo.bild(k); O.push(Word.par(d.bild(l.blob, l.w, l.h, 4.5 * 360000, 1.6 * 360000, 'Kundenlogo'), { after: 40, jc: 'right' })); }
    if (vorschau) O.push(Word.txt('VORSCHAU, noch nicht freigegeben und ohne Unterschriften', { b: 1, c: 'C62F22', sz: 18 }));
    O.push(F.kopf(titel, grund));
  }
  async function unterschriften(d, v, kunde, ich, vorschau, links = true) {
    const s = vorschau ? null : await Uf.sifa(), a = { titel: kunde, sig: vorschau ? null : v.sig, unter: v.sig ? Uf.unter(v.sig, v.kundeName, api.datumDE) : '' }, b = { titel: ich, sig: s, unter: `${api.datumDE(v.datum)}, ${PERSON}` };
    return Uf.block(d, links ? [a, b] : [b, a]);
  }
  const dokument = (v, k, vorschau) => v.art === 'plan' ? planWord(v, k, vorschau) : Psag.word(v, k, vorschau);
  async function planWord(v, k, vorschau) {
    const F = Word.Formular, d = Word.dokument(), O = [], tn = id => { const i = v.taet.findIndex(t => t.id === id); return i < 0 ? 'Betrieb' : 'T' + (i + 1); };
    await anfang(d, O, v, k, 'PSA-Plan', '§§ 3 bis 5 Arbeitsschutzgesetz, §§ 2 und 3 PSA-Benutzungsverordnung, §§ 29 bis 31 DGUV Vorschrift 1', vorschau);
    O.push(F.daten([['Unternehmen', k.name], ['Anschrift', adresse(k)], ['Betrieb / Abteilung', str(v.betrieb) || 'offen'], ['Anlage zur Gefährdungsbeurteilung', v.gfb], ['Stand / nächste Überprüfung', `${api.datumDE(v.datum)} / ${v.naechste ? api.datumDE(v.naechste) : 'bei Änderungen, spätestens mit der Gefährdungsbeurteilung'}`]]));
    O.push(Word.txt('Der Plan legt fest, welche persönliche Schutzausrüstung (PSA) bei welcher Tätigkeit zu tragen ist. PSA kommt erst in Betracht, wenn technische und organisatorische Maßnahmen nicht ausreichen.', { before: 140, after: 40 }));
    const sp = SPALTEN.slice(0, 8), atem = v.taet.map((t, i) => t.p.some(x => x.sp === 'atem') ? 'T' + (i + 1) : '').filter(Boolean);
    O.push(F.titel('Übersicht'), F.raster([5.4, 1.3, 1.4, 1.4, 1.4, 1.3, 1.7, 1.5, 1.6], ['Tätigkeit', ...sp.map(s => ({ t: s[1], jc: 'center' }))], v.taet.map((t, i) => [`T${i + 1}  ${str(t.name) || 'ohne Bezeichnung'}`, ...sp.map(s => ({ t: t.p.some(x => x.sp === s[0]) ? 'X' : '', jc: 'center' }))]).concat(v.taet.length ? [] : [[{ t: 'offen, noch keine Tätigkeit festgelegt', span: 9 }]]), 400));
    O.push(F.klein(`X = Tragepflicht. ${atem.length ? `Atemschutz ist festgelegt bei ${atem.join(', ')}, siehe unten.` : 'Atemschutz ist nach den erfassten Angaben bei keiner dieser Tätigkeiten vorgesehen.'}`));
    const art = v.taet.flatMap((t, i) => { const m = t.m.filter(q => str(q.t) && q.st);
      return [`T${i + 1}  ${str(t.name) || 'ohne Bezeichnung'}. Vorher geprüft: ${m.map(q => `${q.t} (${q.art}) ${q.st}`).join(', ') || `noch nicht beurteilt${v.offen.some(o => o.t === t.id) ? ', siehe offene Punkte' : ''}`}`, ...(t.p.length ? t.p.map(x => [{ t: `${str(x.name) || 'offen'}${x.ok ? '' : ' (noch zu bestätigen)'}`, b: 1 }, str(x.norm) || 'offen', str(x.gegen) || 'offen', x.grund, wertTxt(x.ueb)]) : [[{ t: 'keine PSA erforderlich', span: 5 }]])]; });
    O.push(F.titel('Festlegung je Tätigkeit'), F.raster([3.2, 4.9, 3.9, 3.6, 1.4], ['PSA', 'Mindestanforderung', 'Schutz gegen', 'Grundlage', 'Übung'], art, 370));
    O.push(F.klein('S = Substitution, T = technisch, O = organisatorisch. „Übung: ja“ = Unterweisung mit praktischer Übung nach § 31 DGUV Vorschrift 1 vor der ersten Benutzung und danach mindestens jährlich. Maßgeblich ist die Normausgabe auf der Kennzeichnung.'));
    O.push(F.titel('Offene Punkte'), v.offen.length ? F.raster([0.8, 1.6, 4.2, 5.6, 2.8, 2.0], ['Nr.', 'Tätigkeit', 'Festgestellt', 'Maßnahme', 'Verantwortlich', 'Frist'], v.offen.map((o, i) => [String(i + 1), tn(o.t), o.fest, o.mass, o.wer, o.frist ? api.datumDE(o.frist) : 'sofort']), 400) : Word.txt('Keine.'));
    O.push(F.titel('Das Unternehmen'), F.punkte(['stellt die PSA kostenlos, passend und in ausreichender Zahl zur persönlichen Verwendung bereit und hört die Beschäftigten vorher an', 'stellt nur PSA mit CE-Kennzeichnung und EU-Konformitätserklärung bereit und sorgt für Reinigung, Wartung und Ersatz', 'unterweist vor der ersten Benutzung und danach mindestens einmal jährlich und hält dies schriftlich fest', 'achtet darauf, dass die PSA getragen wird, und passt den Plan bei neuen Tätigkeiten, Stoffen oder Arbeitsmitteln an']));
    O.push(Word.txt('Die Verantwortung für die Auswahl und Bereitstellung der PSA bleibt beim Unternehmen.', { before: 120, after: 120 }), F.daten([['Betriebs- oder Personalrat', `${v.rat === 'ja' ? '☒' : '☐'} beteiligt    ${v.rat === 'nein' ? '☒' : '☐'} nicht vorhanden`]]));
    O.push(await unterschriften(d, v, 'Unternehmen (Leitung oder Vertretung)', 'SiFa (beratend)', vorschau));
    return d.fertig(O, `PSA-Plan, ${k.name}, Stand ${api.datumDE(v.datum)}`, { formular: 1, sz: 22, kopf: [Kopf.art(v.kopf), 'Arbeitssicherheit | PSA-Plan'] });
  }
  const wertTxt = u => (UEB.find(x => x[0] === u) || UEB[0])[1];

  // ---------- Abgleich ----------
  async function abgleich(kundenOrdner, appDir, nurId) {
    const offen = (await DB.all('psa')).filter(v => v.status === 'bereit' && (!nurId || v.id === nurId)), fehler = []; let n = 0, i = 0;
    for (const v of offen) {
      const was = NAME[v.art]; Busy.text(`Abgleich: ${was} ${++i} von ${offen.length} …`);
      try {
        const k0 = await DB.get('kunden', v.kundeId); if (!k0) throw new Error('Kunde nicht im Gerät');
        await Uf.sifa(true);
        const kid = await kundenOrdner(k0), k = await DB.get('kunden', k0.id) || k0, [o1, o2] = v.art === 'plan' ? [ORDNER, 'PSA-Plan'] : Psag.ordner(v), dir = v.ablage ? v.ablage.ordnerId : await Drive.ensureFolder(o2, await Drive.ensureFolder(o1, kid));
        const ablage = v.ablage || { pfad: `${await Dateien.kundenPfad(k)}/${o1}/${o2}`, ordnerId: dir }, kunde = { typ: k.typ, nr: k.nr || null, myasiId: k.typ === 'asd' ? k.myasiId || null : null, name: k.name };
        if (v.art === 'pruefung') n += await Psag.fotosHochladen(v, dir);
        const docxId = await Drive.upload(dateiname(v, 'docx'), DOCX, await dokument(v, k), dir, v.docxId || undefined); await aendern(v.id, x => { x.docxId = docxId; x.ablage = ablage; });
        let pdfId = v.pdfId || null, pdfFehler = null;
        if (pdfId) try { Busy.text(`Abgleich: ${was}, PDF erneuern …`); pdfId = await Drive.upload(dateiname(v, 'pdf'), 'application/pdf', await Drive.pdfAusWord(docxId, appDir), dir, v.pdfId || undefined); } catch (err) { console.warn('PDF', err); pdfFehler = err.message || String(err); }
        const { sig, ...inhalt } = v, daten = { format: v.art === 'plan' ? 'mg-asi-psa-plan/1' : 'mg-asi-psaga-pruefung/1', app: CONFIG.appVersion, kunde, datum: v.datum, unterschriebenAm: sig ? sig.am : null, dokument: { docxId, pdfId }, ablage: { ...ablage, kundenordnerId: kid }, ...(v.art === 'plan' ? { plan: inhalt } : { pruefung: await Psag.daten(inhalt) }), uebertragen: jetzt() };
        const jsonId = await Drive.upload(dateiname(v, 'json'), 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), dir, v.jsonId || undefined);
        const e1 = { kundeId: k.id, kunde: api.kSchl(k), kundeName: k.name, datum: v.datum, docxId, pdfId, jsonId, ordnerId: dir };
        await merken(async () => ({ [(v.art === 'plan' ? 'p|' : 'r|') + v.id]: v.art === 'plan' ? { ...e1, betrieb: v.betrieb, naechste: v.naechste, offen: v.offen.map(o => { const t = v.taet.find(y => y.id === o.t); return { id: o.id, fest: o.fest, mass: o.mass, wer: o.wer, frist: o.frist, taet: t ? t.name : '' }; }) } : { ...e1, ...Psag.eintrag(v) } }));
        await aendern(v.id, x => { Object.assign(x, { docxId, pdfId, pdfFehler, jsonId, ablage }); if (x.status === 'bereit') { x.status = 'synchronisiert'; x.syncAm = jetzt(); } }); n++;
      } catch (err) { console.error(was, err); fehler.push(`${was} vom ${api.datumDE(v.datum)}: ${err.message || err}`); }
    }
    n += await laden(appDir);
    if (fehler.length) throw new Error(fehler.join('; '));
    return n;
  }

  // Für Fristen und Mängel (js/fri.js): alles, was dafür gebraucht wird, je Kunde
  async function stand() {
    const p = await alle('p'), r = await alle('r'), s = (await alle('s')).filter(x => !x.weg), jung = (a, b) => (b.datum + b.g).localeCompare(a.datum + a.g);
    return k => ({ plaene: gueltig(p.filter(x => gehoert(x, k)).sort(jung)), pruefungen: r.filter(x => gehoert(x, k)).sort(jung), stuecke: s.filter(x => gehoert(x, k)) });
  }

  function init(a) {
    api = a; Psag.init(a);
    Uf.quelle('psa', {
      async kopf(id) { await kette; const v = await DB.get('psa', id), k = await DB.get('kunden', v.kundeId) || {}; return [`<b>${NAME[v.art]}</b> · ${e(k.name)} · ${api.datumDE(v.datum)}<br><span>${v.art === 'plan' ? `${e(v.betrieb)} ${v.taet.length} Tätigkeiten, ${v.offen.length} offene Punkte. Bestätigt wird die Festlegung der PSA durch das Unternehmen.` : 'Bestätigt wird, dass das Prüfprotokoll erhalten wurde.'}</span>`, `Unterschrift (Kunde)${v.kundeName ? ': ' + e(v.kundeName) : ''}`]; },
      setzen: (id, sig) => aendern(id, v => { v.sig = sig; })
    });
    const fehler = err => { console.error(err); api.toast(err.message || String(err), 6000); }, warte = new WeakMap();
    document.addEventListener('change', ev => {
      const el = ev.target; if (!el.matches) return;
      if (el.matches('[data-psaf]')) { clearTimeout(warte.get(el)); eingabe(el).catch(fehler); }
      else if (el.id === 'psaKatalog' && el.value) { const n = taetNeu(TAETIG[+el.value]); inhaltAendern(hier(), v => { v.taet.push(n); }).then(() => api.render()).then(() => { const d = document.getElementById('pt_' + n.id); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); } }).catch(fehler); }
      else if (el.dataset.psadazu && el.value) inhaltAendern(hier(), v => { v.taet.find(t => t.id === el.dataset.psadazu).p.push(psaNeu(el.value, false)); }).then(() => api.render()).catch(fehler);
    });
    document.addEventListener('input', ev => {   // Texte schon während der Eingabe sichern
      const el = ev.target; if (!el.matches || !el.matches('input[type=text][data-psaf],textarea[data-psaf]')) return;
      clearTimeout(warte.get(el)); warte.set(el, setTimeout(() => { if (el.isConnected) eingabe(el, true).catch(() => {}); }, 600));
    });
  }
  return { views, aktion, init, kundenBlock, abgleich, uebersicht: laden, offenAnzahl, alle, eintraege, merken, gehoert, aendern, inhaltAendern, stand, anfang, unterschriften, abschlussHtml, kopfKarte, kopfTitel, feld, opt, adresse, PERSON, STATUS, warten: () => kette, _test: { pruefen, planWord, PSA, TAETIG, vorschlaege } };
})();
