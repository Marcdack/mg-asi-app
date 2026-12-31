// ASA-Sitzung (Arbeitsschutzausschuss, § 11 ASiG): Einladung, Protokoll und Maßnahmen für ASD- und Individual-Kunden.
// Ein Vorgang hat zwei Stufen: „einladung“ (Termin, Teilnehmer, Tagesordnung) und „protokoll“ (Anwesenheit, Unterschriften, Ergebnisse,
// Maßnahmen). Jede Stufe wird für sich abgeschlossen; Word (auf Wunsch PDF) liegt in <Kundenordner>/030_ASA-Sitzungen/<Datum>/, daneben der
// Datensatz ASA-Sitzung_<Datum>.json, damit ein anderes Gerät weiterarbeiten kann.
// Nicht erledigte Maßnahmen gehen in die nächste Sitzung desselben Kunden über. Übersicht aller Geräte: myASI/_app/asa_sitzungen.json.
// Geplante Zeiten stehen in plan, tatsächliche in beginn/ende (HH:MM); nur diese darf das Modul Leistung verwenden.
// Vorlagen: Drive myASI/_Module/08_ASA-Sitzung/10_Vorlagen (nicht im öffentlichen Repo). Die App versendet nichts und schreibt nie nach myASI.
const Asa = (() => {
  let api;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const PFAD = ['_Module', '08_ASA-Sitzung', '10_Vorlagen'], ORDNER = '030_ASA-Sitzungen';
  const LISTE = 'asa_sitzungen.json', FORMAT = 'mg-asi-asa/1', SATZ = 'mg-asi-asa-sitzung/1';
  const STUFE = { einladung: 'Einladung', protokoll: 'Protokoll' };
  // Mitglieder nach § 11 ASiG, danach beratende und weitere Teilnehmer
  const ROLLEN = ['Unternehmer / Beauftragter', 'Betriebs-/Personalrat', 'Betriebsarzt / Betriebsärztin', 'SiFa',
    'Sicherheitsbeauftragte/r', 'Schwerbehindertenvertretung', 'Sonstige'];
  const OFFENE = 'Offene Maßnahmen aus der letzten Sitzung';
  // Vorbelegung und Auswahl der Themen, angelehnt an die Beratungsthemen in BGN ASI 0.50
  const TOPS = ['Begrüßung und Feststellung der Teilnehmer', OFFENE, 'Unfälle, Beinaheunfälle und Berufskrankheiten', 'Ergebnisse der Begehungen',
    'Gefährdungsbeurteilung: Stand und Aktualisierung', 'Unterweisungen und Schulungen', 'Arbeitsmedizinische Vorsorge und betriebsärztliche Themen', 'Verschiedenes und nächster Termin'];
  const WEITERE = ['Brandschutz und Notfallorganisation', 'Erste Hilfe', 'Betriebsanweisungen und Gefahrstoffe', 'Persönliche Schutzausrüstung', 'Prüfung von Arbeitsmitteln und Anlagen',
    'Psychische Belastung bei der Arbeit', 'Besonders schutzbedürftige Personen (Jugendliche, Schwangere, Leiharbeit)', 'Beauftragte Personen und Pflichtenübertragung',
    'Geplante Investitionen und Änderungen im Betrieb', 'Innerbetrieblicher Verkehr', 'Fremdfirmen', 'Neue Vorschriften'];

  const e = s => api.e(s);
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const heute = () => new Date().toLocaleDateString('sv-SE');
  const jetzt = () => new Date().toTimeString().slice(0, 5);
  const adresse = k => { const an = String(k.anschrift || '').trim(); return [an, [k.plz, k.ort].filter(x => x && !an.includes(x)).join(' ')].filter(Boolean).join(', '); };
  const quartal = d => `${d.slice(0, 4)}-${Math.ceil(+d.slice(5, 7) / 3)}`;
  const zeitText = (von, bis) => von ? `${von}${bis ? ` bis ${bis}` : ''} Uhr` : '';
  const statusText = n => n.status === 'entwurf' ? `${STUFE[n.stufe]}: Entwurf` : n.status === 'bereit' ? `${STUFE[n.stufe]}: wartet auf Abgleich` : n.stufe === 'einladung' ? 'eingeladen, in Drive' : 'Protokoll in Drive';
  const spaet = m => !!m.bis && m.bis < heute();

  // ---------- Übersicht aller Geräte ----------
  // eintraege: je Sitzung ein Eintrag mit Stufe, Zeiten, Teilnehmern, Themen und den am Ende offenen Maßnahmen;
  // erledigt {MaßnahmenID: {am, ja}}: zwischen den Sitzungen als erledigt gemeldet. Hier Geändertes wartet in asaErl bzw. asaWeg.
  const leer = () => ({ format: FORMAT, eintraege: [], erledigt: {} });
  const liste = async () => (await DB.setting('asaListe')) || leer();
  const istWeg = (x, am) => !!am && am >= (x.uebertragen || '');
  async function eintraege() { const weg = (await DB.setting('asaWeg')) || {}; return (await liste()).eintraege.filter(x => !istWeg(x, x.entfernt) && !istWeg(x, weg[x.id])); }
  const eintragVon = (n, k) => ({ id: n.id, kunde: api.kSchl(k), kundeName: k.name, stufe: n.stufe, datum: n.datum, plan: n.plan, beginn: n.beginn, ende: n.ende, ort: n.ort, naechste: n.naechste,
    betriebsteil: n.betriebsteil, teilnehmer: n.teilnehmer.map(({ name, firma, rolle, funktion, email }) => ({ name, firma, rolle, funktion, email })), themen: n.themen.map(t => t.titel),
    offen: n.stufe === 'protokoll' ? n.massnahmen.filter(m => m.erl !== 'ja' && m.text.trim()).map(({ id, text, wer, bis, seit }) => ({ id, text, wer, bis, seit: seit || n.datum })) : [],
    dateien: n.dateien, ordnerId: n.ablage ? n.ablage.ordnerId : null, uebertragen: n.syncAm || null });
  // Fertige Protokolle eines Kunden aus Drive und aus diesem Gerät, neueste zuerst
  async function protokolle(k) {
    const lokal = (await DB.byIndex('sitzungen', 'kunde', k.id)).filter(n => n.stufe === 'protokoll' && n.status !== 'entwurf').map(n => eintragVon(n, k)), ids = new Set(lokal.map(x => x.id)), key = api.kSchl(k);
    return [...lokal, ...(await eintraege()).filter(x => x.stufe === 'protokoll' && x.kunde === key && !ids.has(x.id))].sort((a, b) => (b.datum + b.beginn).localeCompare(a.datum + a.beginn));
  }
  const protokolleDrive = async () => (await eintraege()).filter(x => x.stufe === 'protokoll');   // für die Zeiten im Modul Leistung
  const gemeldet = async () => ({ ...((await liste()).erledigt || {}), ...((await DB.setting('asaErl')) || {}) });
  async function offene(k) { const p = (await protokolle(k))[0], erl = await gemeldet(); return p ? p.offen.filter(m => !(erl[m.id] && erl[m.id].ja)) : []; }

  // Für die Fristenübersicht (js/fri.js): alles einmal laden, dann je Kunde Protokolle, offene Maßnahmen und die späteste Einladung
  async function stand() {
    const lokal = await DB.all('sitzungen'), fern = await eintraege(), erl = await gemeldet(), ids = new Set(lokal.map(n => n.id));
    return k => {
      const key = api.kSchl(k), alle = [...lokal.filter(n => n.kundeId === k.id).map(n => ({ ...eintragVon(n, k), status: n.status })), ...fern.filter(x => x.kunde === key && !ids.has(x.id))].filter(x => x.datum);
      const neueste = (a, b) => (b.datum + b.beginn).localeCompare(a.datum + a.beginn), protokolle = alle.filter(x => x.stufe === 'protokoll' && x.status !== 'entwurf').sort(neueste);
      return { protokolle, einladung: alle.filter(x => x.stufe === 'einladung' && x.status !== 'entwurf').sort(neueste)[0] || null, offen: protokolle[0] ? protokolle[0].offen.filter(m => !(erl[m.id] && erl[m.id].ja)) : [] };
    };
  }

  // ---------- Vorgang ----------
  const person = (rolle, x = {}) => ({ id: DB.id('tn'), rolle, funktion: '', name: '', firma: '', email: '', anwesend: '', sig: null, ...x });
  // Marco als anwesende Fachkraft ohne eigene Unterschrift am Handy: Sein Unterschriftsbild wird beim Speichern eingesetzt
  const istSifa = r => r === ROLLEN[3] || r === 'Fachkraft für Arbeitssicherheit';   // bis 0.6.98 ausgeschrieben
  const eigen = t => istSifa(t.rolle) && t.anwesend === 'ja' && !t.sig && (t.name || '').includes(Bau.teile.PERSON);
  async function sifa(k) {
    const l = await DB.setting('kdListe'), a = l && l.allgemein && l.allgemein[k.typ] && l.allgemein[k.typ]['SiFa Name'];
    return (await DB.setting('asaSifa')) || (a && a.v) || (await DB.setting('gefSifa')) || '';
  }
  async function neu(kundeId) {
    const k = await DB.get('kunden', kundeId);
    if (!k) throw new Error('Kunde nicht gefunden.');
    const da = (await DB.byIndex('sitzungen', 'kunde', k.id)).find(n => n.stufe === 'einladung' && n.status === 'entwurf' && !n.ablage);
    if (da) return da;   // angefangene Einladung fortsetzen statt doppelt anlegen
    const v = (await protokolle(k))[0], leiter = (k.ansprechListe || []).find(p => p.name);
    const l = await DB.setting('kdListe'), kd = (l && l.kunden && l.kunden[api.kSchl(k)]) || {};
    const tn = v ? v.teilnehmer.map(x => person(x.rolle, x)) : [
      person(ROLLEN[0], { firma: k.name, name: leiter ? leiter.name : '', email: leiter && leiter.email && !/@svg-bremen\.de$/i.test(leiter.email) ? leiter.email : '' }),
      person(ROLLEN[2], { name: k.betriebsarzt || (kd['Betriebsarzt Name'] || {}).v || '' }),
      person(ROLLEN[3], { name: await sifa(k), firma: k.typ === 'asd' ? 'SVG Bremen eG' : '' }),
      person(ROLLEN[4], { firma: k.name })];
    const n = { id: DB.id('asa'), kundeId, stufe: 'einladung', status: 'entwurf', datum: v && v.naechste && v.naechste >= heute() ? v.naechste : '', plan: { beginn: '', ende: '' }, beginn: '', ende: '', ort: v ? v.ort : '',
      betriebsteil: v ? v.betriebsteil : '', einladender: tn[0] && tn[0].rolle === ROLLEN[0] ? tn[0].name : '', bemerkung: '', naechste: '', teilnehmer: tn,
      themen: (v ? v.themen : TOPS).map(titel => ({ id: DB.id('top'), titel, notiz: '' })), massnahmen: [], logo: false, dateien: {}, erstellt: new Date().toISOString() };
    await uebernehmen(n, k);
    await DB.put('sitzungen', n);
    return n;
  }
  // Offene Maßnahmen des letzten Protokolls vor dieser Sitzung dazunehmen; inzwischen erledigt gemeldete stehen auf „ja“
  async function uebernehmen(n, k) {
    const v = (await protokolle(k)).find(p => p.id !== n.id && (!n.datum || p.datum <= n.datum)); if (!v || !v.offen.length) return;
    const erl = await gemeldet(), da = new Map(n.massnahmen.map(m => [m.id, m]));
    let t = n.themen.find(t => t.titel === OFFENE);
    if (!t) { t = { id: DB.id('top'), titel: OFFENE, notiz: '' }; n.themen.splice(Math.min(1, n.themen.length), 0, t); }
    for (const m of v.offen) {
      const ja = !!(erl[m.id] && erl[m.id].ja);
      if (!da.has(m.id)) n.massnahmen.push({ ...m, thema: t.id, erl: ja ? 'ja' : 'nein', alt: true });
      else if (ja) da.get(m.id).erl = 'ja';
    }
  }
  let kette = Promise.resolve();   // Änderungen nacheinander speichern
  function aendern(id, fn) {
    const lauf = kette.then(async () => {
      const n = await DB.get('sitzungen', id);
      if (!n) throw new Error('Sitzung nicht gefunden.');
      await fn(n); n.geaendert = new Date().toISOString();
      await DB.put('sitzungen', n);
      return n;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }

  // ---------- Vorlagen ----------
  const vorlagenName = (stufe, k) => `ASA_${STUFE[stufe]}_${k.typ === 'ind' ? 'Individual' : 'ASD'}.docx`;
  async function vorlagenLaden() {
    const alt = (await DB.setting('asaVorlagen')) || { dateien: {} };
    if (!navigator.onLine) return alt;
    let dir = CONFIG.rootFolderId;
    for (const n of PFAD) { dir = await Drive.findFolder(n, dir); if (!dir) return alt; }
    const fs = await Drive.list(`'${dir}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc'), dateien = {};
    for (const f of fs.filter(f => /^ASA_(Einladung|Protokoll)_(ASD|Individual)\.docx$/.test(f.name))) {
      if (dateien[f.name]) continue;   // gleicher Name doppelt: neueste gilt
      const da = alt.dateien[f.name];
      dateien[f.name] = da && da.id === f.id && da.mod === f.modifiedTime ? da : { id: f.id, mod: f.modifiedTime, blob: await Drive.blob(f.id) };
    }
    const out = { geladen: new Date().toISOString(), dateien: { ...alt.dateien, ...dateien } };
    await DB.setting('asaVorlagen', out);
    return out;
  }
  const vorlage = async (n, k) => (((await DB.setting('asaVorlagen')) || { dateien: {} }).dateien[vorlagenName(n.stufe, k)]) || null;

  // ---------- Word ----------
  const ZEILE = /\{\{\s*(TN|TOP|M|OM) /;
  const sauber = s => String(s ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim();
  function felder(n, k, sifaTn) {
    const p = n.stufe === 'protokoll', leiter = n.teilnehmer.find(t => t.rolle === ROLLEN[0] && t.name && (!p || t.anwesend !== 'nein'));
    return { 'Firma': k.name, 'Firma mit Anschrift': [k.name, adresse(k)].filter(Boolean).join(', '), 'Firma Anschrift': adresse(k), 'Firma Telefon': k.telefon, 'Kundennummer': k.nr, 'Ort': n.ort || (n.stufe === 'einladung' ? 'offen' : ''), 'Betriebsteil': n.betriebsteil, 'Bemerkung': n.bemerkung, 'Einladender': n.einladender || 'offen',
      'SiFa Name': sifaTn ? sifaTn.name : '', 'SiFa Firma': sifaTn ? sifaTn.firma : '', 'Beratung mit': leiter ? leiter.name : '',
      'Termin': [api.datumDE(n.datum), p ? zeitText(n.beginn, n.ende) : zeitText(n.plan.beginn, n.plan.ende)].filter(Boolean).join(', ') + (p && k.typ === 'asd' && n.ort ? `\nOrt: ${n.ort}` : ''),
      'Nächste Sitzung': n.naechste ? api.datumDE(n.naechste) : 'noch nicht festgelegt' };
  }
  const funktion = t => t.funktion ? (t.rolle === 'Sonstige' ? t.funktion : `${t.rolle}, ${t.funktion}`) : istSifa(t.rolle) ? ROLLEN[3] : t.rolle;
  // Maßnahmen je Thema, nummeriert wie im Protokoll (Thema 3, Maßnahme 3.1)
  const jeThema = n => n.themen.map((t, i) => ({ t, nr: i + 1, ms: n.massnahmen.filter(m => m.thema === t.id).map((m, j) => ({ m, nr: `${i + 1}.${j + 1}` })) }));
  const herkunft = m => m.alt && m.seit ? ` (aus Sitzung vom ${api.datumDE(m.seit)})` : '';
  function zeilenDaten(n) {
    if (n.stufe === 'einladung') {
      const offen = n.massnahmen.filter(m => m.text);
      return [['TOP', n.themen.map((t, i) => ({ art: 'TOP', w: { Nr: i + 1, Titel: t.titel } }))],
        ['OM', (offen.length ? offen : [{ text: 'keine', erl: '', bis: '' }]).map(m => ({ art: 'OM', w: { Text: m.text + herkunft(m), Wer: m.wer, Bis: m.bis ? api.datumDE(m.bis) : '', Stand: m.erl === 'ja' ? 'erledigt' : m.erl ? 'offen' : '' } }))],
        ['TN', n.teilnehmer.filter(t => t.name || t.rolle !== 'Sonstige').map(t => ({ art: 'TN', w: { Name: t.name || 'N. N.', Funktion: funktion(t) } }))]];
    }
    const box = an => an ? '☒' : '☐';
    return [['TN', n.teilnehmer.filter(t => t.name || t.anwesend === 'ja').map(t => ({ art: 'TN', sig: t.anwesend !== 'nein' && t.sig, w: { Name: t.name, Firma: t.firma, Funktion: funktion(t), Unterschrift: t.anwesend === 'nein' ? 'nicht anwesend' : t.anwesend ? '' : 'Anwesenheit offen' } }))],
      ['TOP', jeThema(n).flatMap(x => [{ art: 'TOP', w: { Nr: x.nr, Titel: x.t.titel, Notiz: x.t.notiz } },
        ...x.ms.filter(y => y.m.text.trim()).map(y => ({ art: 'M', w: { Nr: y.nr, Text: y.m.text + herkunft(y.m), Wer: y.m.wer || (y.m.erl === 'ja' ? '' : 'offen'), Bis: y.m.bis ? api.datumDE(y.m.bis) : y.m.erl === 'ja' ? '' : 'offen', Ja: box(y.m.erl === 'ja'), Nein: box(y.m.erl === 'nein') } }))])]];
  }
  async function word(n, k, v) {
    if (!v) throw new Error('Vorlage fehlt im Gerät (mit Netz „Vorlagen laden“).');
    const { TEILE, parse, ser, absaetze, ersetzen, logoWord } = Kd.werkzeug, ein = await Zip.lesen(v.blob), bilder = [];
    const f = felder(n, k, n.teilnehmer.find(t => istSifa(t.rolle) && t.name));
    for (const x of ein.filter(x => TEILE.test(x.name))) {
      const doc = parse(x.data);
      for (const ts of absaetze(doc)) if (!ZEILE.test(ts.map(t => t.textContent).join(''))) ersetzen(ts, name => sauber(f[name]));
      if (x.name === 'word/document.xml') for (const [erste, daten] of zeilenDaten(n)) wiederholen(doc, erste, daten, { absaetze, ersetzen, bilder });
      umbrueche(doc);
      x.data = ser(doc);
    }
    if (bilder.length) {
      const hole = name => ein.find(x => x.name === name), rels = hole('word/_rels/document.xml.rels'), typen = hole('[Content_Types].xml'), r = parse(rels.data), c = parse(typen.data);
      const neuEl = (d, name, attr) => { const el = d.createElementNS(d.documentElement.namespaceURI, name); for (const [a, b] of Object.entries(attr)) el.setAttribute(a, b); return el; };
      for (const b of bilder) {
        r.documentElement.appendChild(neuEl(r, 'Relationship', { Id: b.id, Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', Target: `media/${b.id}.png` }));
        ein.push({ name: `word/media/${b.id}.png`, data: b.png });
      }
      if (![...c.documentElement.children].some(x => x.localName === 'Default' && /^png$/i.test(x.getAttribute('Extension')))) c.documentElement.insertBefore(neuEl(c, 'Default', { Extension: 'png', ContentType: 'image/png' }), c.documentElement.firstChild);
      rels.data = ser(r); typen.data = ser(c);
    }
    // ASD-Vorlagen bleiben unverändert (Marco 30.12.2026), der Dokumentenkopf gilt nur für die eigenen Vorlagen der Individual-Kunden
    const kopf = k.typ === 'ind' ? Kopf.art(n.kopf) : 'ohne'; await Kopf.einsetzen(ein, kopf, `Arbeitssicherheit | ASA-${STUFE[n.stufe]}`);
    if (n.logo && k.typ === 'ind') logoWord(ein, await Logo.bild(k), kopf !== 'ohne');
    return Zip.schreiben(ein);
  }
  // Musterzeilen der Vorlage je Eintrag wiederholen; daten: [{art, w, sig}], art bestimmt die Musterzeile
  function wiederholen(doc, erste, daten, { absaetze, ersetzen, bilder }) {
    const muster = {};
    for (const tr of doc.getElementsByTagNameNS(W, 'tr')) { const m = tr.textContent.match(ZEILE); if (m && !muster[m[1]]) muster[m[1]] = tr; }
    const ort = muster[erste]; if (!ort) throw new Error(`Vorlage passt nicht: Zeile {{${erste} …}} fehlt.`);
    for (const d of daten) {
      if (!muster[d.art]) throw new Error(`Vorlage passt nicht: Zeile {{${d.art} …}} fehlt.`);
      const tr = muster[d.art].cloneNode(true);
      for (const ts of absaetze(tr)) {
        const p = d.sig && /Unterschrift\s*\}\}/.test(ts.map(t => t.textContent).join('')) && ts[0].closest('p');
        ersetzen(ts, name => sauber(d.w[name.replace(/^\w+ /, '')]));
        if (p) {
          const b = atob(d.sig.png.split(',')[1]), id = `rIdAsaSig${bilder.length + 1}`, [cx, cy] = Logo.passend(d.sig, 3.6 * 360000, 1 * 360000).map(Math.round);
          bilder.push({ id, png: Uint8Array.from(b, c => c.charCodeAt(0)) });
          p.appendChild(doc.importNode(new DOMParser().parseFromString(Bn.bildRun(`Unterschrift ${bilder.length}`, id, 100 + bilder.length, cx, cy), 'application/xml').documentElement, true));
        }
      }
      ort.parentNode.insertBefore(tr, ort);
    }
    for (const art of new Set([erste, ...daten.map(d => d.art), ...(erste === 'TOP' && muster.M ? ['M'] : [])])) muster[art].remove();
  }
  function umbrueche(doc) {
    for (const t of [...doc.getElementsByTagNameNS(W, 't')]) {
      const z = t.textContent.split(/\r?\n/); if (z.length < 2) continue;
      t.textContent = z[0];
      let nach = t;
      for (const s of z.slice(1)) {
        const br = doc.createElementNS(W, 'w:br'), neuT = t.cloneNode(false); neuT.textContent = s;
        nach.after(br, neuT); nach = neuT;
      }
    }
  }

  // ---------- Hochladen ----------
  const dateiname = (n, stufe = n.stufe) => `ASA_${STUFE[stufe]}_${n.datum}.docx`;
  async function abgleich(kundenOrdner, appDir, nurId) {
    const offen = (await DB.all('sitzungen')).filter(n => n.status === 'bereit' && (!nurId || n.id === nurId)), fertig = [], fehler = [];
    if (!nurId || offen.length) { try { Busy.text('Abgleich: Vorlagen ASA-Sitzung prüfen …'); await vorlagenLaden(); } catch (err) { console.warn('Vorlagen ASA-Sitzung', err); } }
    let i = 0;
    for (const n of offen) {
      const k = await DB.get('kunden', n.kundeId);
      Busy.text(`Abgleich: ASA-Sitzung ${++i} von ${offen.length} …`);
      try { if (!k) throw new Error('Kunde nicht im Gerät'); await hochladen(n, k, kundenOrdner, appDir); fertig.push(eintragVon(n, (await DB.get('kunden', k.id)) || k)); }
      catch (err) { console.error('ASA-Sitzung', err); fehler.push(`${k ? k.name : 'Sitzung'}: ${err.message || err}`); }
    }
    await uebersicht(appDir, fertig);
    if (fehler.length) throw new Error('ASA-Sitzung: ' + fehler.join('; '));
    return fertig.length;
  }
  async function hochladen(n, k, kundenOrdner, appDir) {
    const v = await vorlage(n, k);
    if (!v) throw new Error(`Vorlage „${vorlagenName(n.stufe, k)}“ fehlt in Drive (myASI/${PFAD.join('/')})`);
    if (n.logo && k.typ === 'ind' && !(await Logo.fuer(k))) throw new Error('Kundenlogo fehlt');
    if (n.jsonId && !(await Drive.aktiv(n.jsonId))) n.jsonId = null;   // in Drive gelöscht: neu anlegen
    if (n.jsonId && n.jsonMod && (await Drive.meta(n.jsonId, 'modifiedTime')).modifiedTime !== n.jsonMod) {
      n.konflikt = true; await DB.put('sitzungen', n);
      throw new Error('Die Sitzung wurde inzwischen auf einem anderen Gerät geändert. Bitte dort oben wählen, welcher Stand gilt');
    }
    const kid = await kundenOrdner(k), dir = await Drive.ensureFolder(n.datum, await Drive.ensureFolder(ORDNER, kid)), name = dateiname(n);
    // Bei neuem Termin entstehen neue Dateien im Ordner des neuen Datums, die alten bleiben liegen
    const alt = n.dateien[n.stufe], d = alt && alt.datum === n.datum ? { ...alt } : { datum: n.datum };
    for (const f of ['driveId', 'pdfId']) if (d[f] && !(await Drive.aktiv(d[f]))) d[f] = null;
    d.driveId = await Drive.upload(name, DOCX, await word(n, k, v), dir, d.driveId || undefined); d.name = name;
    n.dateien = { ...n.dateien, [n.stufe]: d }; await DB.put('sitzungen', n);   // bei Abbruch nicht doppelt anlegen
    // PDF nur auf Wunsch (Marco 31.12.2026), nur ein schon vorhandenes PDF wird mit erneuert (js/pdf.js)
    if (d.pdfId) try { Busy.text('Abgleich: ASA-Sitzung, PDF erneuern …'); d.pdfId = await Drive.upload(name.replace(/\.docx$/, '.pdf'), 'application/pdf', await Drive.pdfAusWord(d.driveId, appDir), dir, d.pdfId || undefined); d.pdfFehler = null; }
    catch (err) { console.warn('PDF', err); d.pdfFehler = err.message || String(err); }
    const kk = (await DB.get('kunden', k.id)) || k;
    n.ablage = { pfad: `${await Dateien.kundenPfad(kk)}/${ORDNER}/${n.datum}/${name}`, ordnerId: dir };
    n.status = 'synchronisiert'; n.syncAm = new Date().toISOString(); n.konflikt = false;
    const { kundeId, jsonId, jsonMod, konflikt, ...satz } = n;
    n.jsonId = await Drive.upload(`ASA-Sitzung_${n.datum}.json`, 'application/json', new Blob([JSON.stringify({ format: SATZ, kunde: api.kSchl(kk), kundeName: kk.name, sitzung: satz }, null, 2)], { type: 'application/json' }), dir, n.jsonId || undefined);
    n.jsonMod = (await Drive.meta(n.jsonId, 'modifiedTime')).modifiedTime;
    n.dateien.jsonId = n.jsonId;
    await DB.put('sitzungen', n);
  }
  const uebersicht = (appDir, fertig = []) => Drive.wiederholen(() => uebersichtEinmal(appDir, fertig));
  async function uebersichtEinmal(appDir, fertig) {
    Busy.text('Abgleich: Übersicht ASA-Sitzungen …');
    const x0 = await Drive.listeLesen(LISTE, appDir, leer()), l = x0.l;
    if (l.format !== FORMAT) throw new Error('Übersicht ASA-Sitzungen hat ein unbekanntes Format.');
    const weg = { ...((await DB.setting('asaWeg')) || {}) }, erl = { ...((await DB.setting('asaErl')) || {}) };
    let anders = fertig.length > 0;
    l.erledigt = l.erledigt || {};
    for (const x of l.eintraege) if (istWeg(x, weg[x.id]) && !istWeg(x, x.entfernt)) { x.entfernt = weg[x.id]; anders = true; }
    for (const [id, x] of Object.entries(erl)) if (!l.erledigt[id] || l.erledigt[id].am < x.am) { l.erledigt[id] = x; anders = true; }
    if (anders) {
      const ids = new Set(fertig.map(x => x.id));
      l.eintraege = [...l.eintraege.filter(x => !ids.has(x.id)), ...fertig]; l.geaendert = new Date().toISOString();
      await Drive.listeSchreiben(LISTE, appDir, l, x0);
    }
    await DB.setting('asaListe', l);
    for (const [key, da, gleich] of [['asaWeg', weg, (a, b) => a === b], ['asaErl', erl, (a, b) => a.am === b.am]]) {
      const j = (await DB.setting(key)) || {}; for (const id of Object.keys(da)) if (j[id] && gleich(j[id], da[id])) delete j[id];
      await DB.setting(key, j);
    }
    // Auf einem anderen Gerät entfernt oder neuer übertragen: Kopie hier löschen, der Eintrag aus Drive gilt. Angefangenes bleibt.
    for (const x of l.eintraege) {
      const n = await DB.get('sitzungen', x.id);
      if (n && n.status === 'synchronisiert' && (istWeg({ uebertragen: n.syncAm }, x.entfernt) || (x.uebertragen || '') > n.syncAm)) await DB.del('sitzungen', n.id);
    }
  }
  // Sitzung aus Drive in dieses Gerät holen (von einem anderen Gerät angelegt)
  async function holen(jsonId, kunde) {
    const j = await Drive.readJson(jsonId);
    if (j.format !== SATZ) throw new Error('Datensatz der Sitzung hat ein unbekanntes Format.');
    const k = (await DB.all('kunden')).find(x => api.kSchl(x) === (kunde || j.kunde));
    if (!k) throw new Error('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.');
    const n = { ...j.sitzung, kundeId: k.id, jsonId, jsonMod: (await Drive.meta(jsonId, 'modifiedTime')).modifiedTime };
    await DB.put('sitzungen', n);
    return n;
  }

  // ---------- Listen ----------
  const views = {
    async asa(arg) {
      if (!arg || arg.startsWith('-')) return start(arg);
      if (arg.startsWith('neu~')) { const n = await neu(arg.slice(4)); location.replace('#asa/' + n.id); return '<p class="mut">Wird angelegt …</p>'; }
      return vorgang(arg);
    }
  };
  const zeile = (n, t) => `<div class="lrow"><a href="#asa/${e(n.id)}"><span class="grow">${t}</span>${Pflicht.badge(n)}<span class="badge ${n.status === 'synchronisiert' ? 'ok' : ''}">${statusText(n)}</span></a>${Vorgang.wegKnopf('asaWeg', n.id)}</div>`;
  const zeileDrive = (x, t) => `<div class="lrow"><a href="#asa/-liste" data-act="asaHolen" data-busy="Sitzung wird aus Drive geladen" data-id="${e(x.id)}"><span class="grow">${t}</span><span class="badge ok">${statusText({ stufe: x.stufe, status: 'synchronisiert' })}</span></a>${Vorgang.wegKnopf('asaWeg', x.id)}</div>`;
  async function sitzungen(k, namen) {
    const lokal = (await DB.all('sitzungen')).filter(n => !k || n.kundeId === k.id), ids = new Set(lokal.map(n => n.id)), key = k && api.kSchl(k);
    const t = (name, n) => `${k ? '' : e(name) + '<br>'}<span class="${k ? '' : 'mut'}">${n.datum ? api.datumDE(n.datum) : 'ohne Termin'}${n.stufe === 'einladung' && n.plan.beginn ? ' · ' + e(n.plan.beginn) + ' Uhr' : ''}</span>`;
    return [...lokal.map(n => ({ d: n.datum || '9', h: zeile(n, t(namen ? namen[n.kundeId] || '?' : '', n)) })),
      ...(await eintraege()).filter(x => !ids.has(x.id) && (!k || x.kunde === key)).map(x => ({ d: x.datum, h: zeileDrive(x, t(x.kundeName, x)) }))].sort((a, b) => b.d.localeCompare(a.d)).map(x => x.h);
  }
  const mZeile = (m, k, name) => `<div class="lrow fremd"><span class="grow">${name ? e(name) + '<br>' : ''}${e(m.text)}<br><span class="mut">${e(m.wer || 'niemand benannt')} · ${m.bis ? 'bis ' + api.datumDE(m.bis) : 'ohne Termin'} · aus Sitzung vom ${api.datumDE(m.seit)}</span></span>
    ${spaet(m) ? '<span class="badge warn">überfällig</span>' : ''}<button type="button" class="btn" data-act="asaErledigt" data-id="${e(m.id)}" data-text="${e(m.text)}">Erledigt</button></div>`;
  const nachTermin = (a, b) => (a.m.bis || '9').localeCompare(b.m.bis || '9');
  async function start(arg) {
    const ans = await DB.setting('ansicht'), weg = new Set([...((ans && ans.ausgeblendet.kunden) || []), ...(((ans && ans.ausgeblendet.geloescht) || []).map(x => x.key))]);
    const alle = await DB.all('kunden'), kunden = alle.filter(k => !weg.has(api.kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de')), namen = Object.fromEntries(alle.map(k => [k.id, k.name]));
    const gem = Wf.fest() || await DB.setting('kdKunde'), wahl = kunden.find(k => k.id === gem);
    const opt = (t, nr) => kunden.filter(k => k.typ === t).map(k => `<option value="${e(k.id)}" ${k === wahl ? 'selected' : ''}>${e(k.name)}${nr ? ` (${e(k.nr)})` : ''}</option>`).join('');
    const s = await sitzungen(null, namen), offen = [], faellig = [];
    for (const k of kunden) {
      for (const m of await offene(k)) offen.push({ m, k });
      const p = (await protokolle(k))[0]; if (p && quartal(p.datum) < quartal(heute())) faellig.push({ k, p });
    }
    offen.sort(nachTermin);
    const hinweis = await vorlagenHinweis();
    const neu = () => `${hinweis}
      <div class="card"><label class="f"><span>Kunde</span><select id="asaKunde" data-pf="P" ${wahl && wahl.id === Wf.fest() ? 'disabled' : ''}><option value="">bitte wählen</option>
        ${Vorgang.kundenGruppe('ASD-Kunden (myASI)', opt('asd', true))}${Vorgang.kundenGruppe('Individual-Kunden', opt('ind'))}</select></label>${Vorgang.kundenLeer(kunden, alle)}
        ${wahl ? `${pflicht(wahl)}<p><a class="btn ye" href="#asa/neu~${e(wahl.id)}">Neue Sitzung</a></p>` : '<p class="mut">Danach „Neue Sitzung“. Teilnehmer, Themen und offene Maßnahmen kommen aus dem letzten Protokoll des Kunden.</p>' + Menue.spaeter('#asa/neu~KUNDEOFFEN')}</div>`;
    const massnahmen = () => `
      <div class="list card" id="asaOffen">${offen.slice(0, 50).map(x => mZeile(x.m, x.k, x.k.name)).join('') || '<span class="mut">keine</span>'}</div>
      ${offen.length > 50 ? `<p class="mut">Die 50 dringendsten von ${offen.length}. Alle stehen beim jeweiligen Kunden.</p>` : ''}`;
    const quartalOffen = () => `<p class="mut">In diesem Quartal noch kein Protokoll.</p>
      <div class="list card">${faellig.map(x => `<div class="lrow"><a href="#asa/neu~${e(x.k.id)}"><span class="grow">${e(x.k.name)}<br><span class="mut">zuletzt ${api.datumDE(x.p.datum)}</span></span><span class="badge">einladen</span></a></div>`).join('')}</div>
        <p class="mut">Der Ausschuss tritt mindestens einmal vierteljährlich zusammen (§ 11 ASiG). Aufgeführt sind nur Kunden mit einem früheren Protokoll in der App.</p>`;
    const liste = () => `
      <div class="list card">${s.slice(0, 50).join('') || '<span class="mut">keine</span>'}</div>
      ${s.length ? `<p class="mut">${s.length > 50 ? `Die neuesten 50 von ${s.length}. ` : ''}Entfernen nimmt die Sitzung nur aus der App, samt ihren offenen Maßnahmen. Dateien in Drive bleiben.</p>` : ''}`;
    const spaete = offen.filter(x => spaet(x.m)).length;
    return Menue.seite('asa', arg, 'ASA-Sitzung', [
      { id: 'neu', symbol: 'plus', titel: 'Neue Sitzung', klein: 'Einladung oder Protokoll', haupt: 1, html: neu },
      { id: 'offen', symbol: 'warnung', titel: 'Offene Maßnahmen', klein: 'aus den Protokollen', marke: spaete ? [spaete + ' überfällig', 'fr-d'] : offen.length, html: massnahmen },
      { id: 'quartal', symbol: 'uhr', titel: 'Einladung fällig', klein: 'kein Protokoll im Quartal', marke: faellig.length, html: quartalOffen },
      { id: 'liste', symbol: 'gruppe', titel: 'Sitzungen', klein: 'öffnen und fortsetzen', marke: s.length, html: liste }]);
  }
  // Beschäftigtenzahl aus den Stammdaten, wenn vorhanden (bei ASD-Kunden aus myASI meist leer)
  function pflicht(k) {
    const z = parseFloat(String(k.mitarbeiter || k.beschaeftigte || '').replace(',', '.')); if (!z) return '';
    return `<p class="mut">${z} Beschäftigte laut Stammdaten: ${z > 20 ? 'Ausschuss in der Regel Pflicht' : 'Ausschuss in der Regel nicht vorgeschrieben'} (§ 11 ASiG, mehr als 20 Beschäftigte, Teilzeit zählt anteilig).</p>`;
  }
  async function vorlagenHinweis() {
    const da = ((await DB.setting('asaVorlagen')) || { dateien: {} }).dateien;
    return Object.keys(da).length >= 4 ? '' : `<div class="hint">Die Vorlagen für Einladung und Protokoll sind noch nicht vollständig im Gerät. Mit Netz einmal laden, danach geht es auch offline.<br><button type="button" class="btn" data-act="asaVorlagen" data-busy="Vorlagen werden aus Drive geladen" style="margin-top:6px">Vorlagen laden</button></div>`;
  }
  async function kundenBlock(k) {
    if (!k) return '';
    const s = await sitzungen(k), o = (await offene(k)).map(m => ({ m })).sort(nachTermin), sp = o.filter(x => spaet(x.m)).length;
    return `<details class="card" id="kAsa"><summary class="btn"><b>ASA-Sitzungen (${s.length})</b>${o.length ? ` <span class="badge ${sp ? 'warn' : ''}">${o.length} Maßnahme${o.length > 1 ? 'n' : ''} offen${sp ? `, ${sp} überfällig` : ''}</span>` : ''}</summary>
      ${pflicht(k)}<div class="list card">${s.join('') || '<span class="mut">keine</span>'}</div>
      ${o.length ? `<h3>Offene Maßnahmen</h3><div class="list card">${o.map(x => mZeile(x.m, k)).join('')}</div>` : ''}
      <p><a class="btn pri" href="#asa/neu~${e(k.id)}">Neue Sitzung</a></p></details>`;
  }

  // ---------- Vorgang anzeigen ----------
  async function vorgang(id) {
    const n = await DB.get('sitzungen', id); if (!n) return '<p>Sitzung nicht gefunden.</p>';
    const k = (await DB.get('kunden', n.kundeId)) || {}, p = n.stufe === 'protokoll', zu = n.status !== 'entwurf', dis = zu ? 'disabled' : '';
    const v = k.id && await vorlage(n, k), kontakte = (k.ansprechListe || []).map(x => x.name).filter(Boolean);
    const feld = (f, t, w, typ = 'text', x = '') => `<label class="f grow"><span>${t}</span><input type="${typ}" data-asa="${f}" value="${e(w || '')}" ${x} ${dis}></label>`;
    const uhr = (f, t, w) => `<div class="asauhr">${feld(f, t, w, 'time')}${zu ? '' : `<button type="button" class="btn" data-act="asaJetzt" data-id="${e(id)}" data-f="${f}">Jetzt</button>`}</div>`;
    return `<h2>ASA-Sitzung: ${STUFE[n.stufe]}</h2>
      <p class="mut">${e(k.name || 'Kunde nicht im Gerät')} · ${e(kundeArt(k))}</p>
      <div class="card"><span class="badge ${n.status === 'synchronisiert' ? 'ok' : ''}">${statusText(n)}</span> ${Pflicht.badge(n)}${zu ? Pflicht.kasten(n) : ''}</div>
      ${n.konflikt ? `<div class="hint"><span class="badge warn">Zwei Stände</span> Diese Sitzung wurde auf einem anderen Gerät geändert. Welcher Stand gilt?<br>
        <button type="button" class="btn" data-act="asaKonflikt" data-wahl="drive" data-id="${e(id)}" style="margin-top:6px">Stand aus Drive holen</button> <button type="button" class="btn" data-act="asaKonflikt" data-wahl="hier" data-id="${e(id)}">Diesen Stand behalten</button></div>` : ''}
      ${k.id && !v ? await vorlagenHinweis() || `<div class="hint">Vorlage „${vorlagenName(n.stufe, k)}“ fehlt im Gerät.</div>` : ''}
      ${zu ? ergebnis(n, k) : ''}
      <h3>Termin</h3>
      <div class="card">
        <div class="asaz">${feld('datum', 'Datum', n.datum, 'date', 'data-pf="P"')}${p ? uhr('beginn', 'Beginn (tatsächlich)', n.beginn) + uhr('ende', 'Ende (tatsächlich)', n.ende) : feld('plan.beginn', 'Beginn', n.plan.beginn, 'time', 'data-pf="F"') + feld('plan.ende', 'voraussichtlich bis', n.plan.ende, 'time')}</div>
        ${p && n.plan.beginn ? `<p class="mut">Eingeladen für ${zeitText(n.plan.beginn, n.plan.ende)}.</p>` : ''}
        ${feld('ort', 'Ort (Raum, Anschrift oder Videokonferenz)', n.ort, 'text', p ? '' : 'data-pf="F"')}${feld('betriebsteil', 'Betriebsteil (freiwillig)', n.betriebsteil)}
        ${p ? '' : feld('einladender', 'Einladung im Namen von (Arbeitgeber oder beauftragte Person)', n.einladender, 'text', 'list="asaKontakte" data-pf="F"') + `<label class="f"><span>Zusätzlicher Text </span><textarea data-asa="bemerkung" rows="2" ${dis}>${e(n.bemerkung)}</textarea></label>`}
        <datalist id="asaKontakte">${kontakte.map(x => `<option value="${e(x)}">`).join('')}</datalist></div>
      <h3>Teilnehmer (${n.teilnehmer.length})</h3>
      ${p && !zu && n.teilnehmer.some(t => !t.anwesend) ? `<p><button type="button" class="btn" data-act="asaAlleDa" data-id="${e(id)}">Alle übrigen als anwesend eintragen</button></p>` : ''}
      <div class="card">${n.teilnehmer.map(t => teilnehmer(n, t, dis)).join('') || '<span class="mut">keine</span>'}
        ${zu ? '' : `<p style="margin-top:10px"><button type="button" class="btn" data-act="asaTnNeu" data-id="${e(id)}">Teilnehmer hinzufügen</button></p>`}</div>
      <h3>${p ? 'Themen und Maßnahmen' : 'Tagesordnung'}</h3>
      <div class="card">${jeThema(n).map(x => thema(n, x, dis, p)).join('')}
        ${zu ? '' : `<label class="f" style="margin-top:12px"><span>Thema hinzufügen</span><select data-asathema="${e(id)}"><option value="">bitte wählen</option><option value="*">eigenes Thema …</option>${[...TOPS, ...WEITERE].filter(t => !n.themen.some(x => x.titel === t)).map(t => `<option>${e(t)}</option>`).join('')}</select></label>`}</div>
      <datalist id="asaWer">${n.teilnehmer.filter(t => t.name).map(t => `<option value="${e(t.name)}">`).join('')}</datalist>
      ${p ? `<div class="card">${feld('naechste', 'Nächste Sitzung (Datum)', n.naechste, 'date')}</div>` : ''}
      <h3>Abschluss</h3>
      <div class="card">${k.typ === 'ind' ? Kopf.wahl(n.kopf, 'data-asakopf', dis) + await Logo.wahl(k, n.logo, 'data-asalogo', dis) : ''}
        ${zu ? `<p><button type="button" class="btn" data-act="asaOeffnen" data-id="${e(id)}">${STUFE[n.stufe]} wieder öffnen und bearbeiten</button></p>`
          : `<p><button type="button" class="btn ye" data-act="asaAbschluss" data-id="${e(id)}" ${v ? '' : 'disabled'}>Speichern &amp; abgleichen</button>${p ? '' : ` <button type="button" class="btn" data-act="asaProtokoll" data-id="${e(id)}">Ohne Einladung protokollieren</button>`}</p>
            <p class="mut">${p ? 'Zuerst unterschreiben lassen, dann speichern. ' : ''}Hochgeladen wird nur diese Sitzung, als Word nach ${ORDNER}.</p>`}
        <p><button type="button" class="btn" data-act="asaWord" data-id="${e(id)}" ${v ? '' : 'disabled'}>Vorschau herunterladen</button> ${Vorgang.wegKnopf('asaWeg', id, 'Aus der App entfernen')}</p></div>`;
  }
  const seg = (act, werte, akt, attr, dis, pf = '') => `<div class="seg" ${pf}>${werte.map(([w, t]) => `<button type="button" data-act="${act}" data-w="${w}" ${attr} aria-pressed="${akt === w}" ${dis}>${t}</button>`).join('')}</div>`;
  function teilnehmer(n, t, dis) {
    const p = n.stufe === 'protokoll', ref = `data-id="${e(n.id)}" data-e="${e(t.id)}"`, ein = (f, l, typ = 'text', x = '') => `<label class="f"><span>${l}</span><input type="${typ}" data-asat="${f}" data-e="${e(t.id)}" value="${e(t[f])}" ${x} ${dis}></label>`;
    return `<div class="asae"><div class="gefbf">
      <label class="f"><span>Rolle</span><select data-asat="rolle" data-e="${e(t.id)}" ${dis}>${ROLLEN.map(r => `<option ${r === (istSifa(t.rolle) ? ROLLEN[3] : t.rolle) ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      ${ein('name', 'Name', 'text', 'list="asaKontakte"')}${ein('firma', 'Firma')}${ein('funktion', 'Funktion / Tätigkeit (freiwillig)')}${p ? '' : ein('email', 'E-Mail (freiwillig)', 'email')}</div>
      ${p ? `<div class="asaz">${seg('asaDa', [['ja', 'anwesend'], ['nein', 'nicht anwesend']], t.anwesend, ref, dis, t.name.trim() ? 'data-pf="G"' : '')}
        ${t.sig ? `<img class="bn-sig" src="${e(t.sig.png)}" alt="Unterschrift ${e(t.name)}" style="max-height:56px">` : ''}
        ${dis || t.anwesend === 'nein' ? '' : `<button type="button" class="btn" data-act="asaSig" ${ref}>${t.sig ? 'Neu unterschreiben' : 'Unterschreiben'}</button>`}</div>` : ''}
      ${dis ? '' : `<p><button type="button" class="btn del" data-act="asaTnWeg" ${ref}>Teilnehmer löschen</button></p>`}</div>`;
  }
  function thema(n, { t, nr, ms }, dis, p) {
    const ref = `data-id="${e(n.id)}" data-e="${e(t.id)}"`;
    return `<div class="asae"><div class="asat"><b>${nr}</b><input type="text" data-asath="titel" data-e="${e(t.id)}" value="${e(t.titel)}" aria-label="Thema ${nr}" ${dis}>
        ${dis ? '' : `<button type="button" class="btn" data-act="asaHoch" ${ref} aria-label="Thema ${nr} nach oben" ${nr === 1 ? 'disabled' : ''}>↑</button><button type="button" class="btn del" data-act="asaThWeg" ${ref} aria-label="Thema ${nr} löschen">×</button>`}</div>
      ${p ? `<label class="f"><span>Ergebnis, Besprochenes</span><textarea data-asath="notiz" data-e="${e(t.id)}" rows="2" ${dis}>${e(t.notiz)}</textarea></label>` : ''}
      ${ms.map(({ m, nr }) => p ? massnahme(n, m, nr, dis) : `<p class="mut">${nr} ${e(m.text)} · ${e(m.wer || 'niemand benannt')}${m.bis ? ' · bis ' + api.datumDE(m.bis) : ''}${m.erl === 'ja' ? ' · erledigt gemeldet' : ''}</p>`).join('')}
      ${p && !dis ? `<p><button type="button" class="btn" data-act="asaMNeu" ${ref}>Maßnahme hinzufügen</button></p>` : ''}</div>`;
  }
  function massnahme(n, m, nr, dis) {
    const ref = `data-id="${e(n.id)}" data-e="${e(m.id)}"`;
    return `<div class="asam"><label class="f"><span>Maßnahme ${nr}${m.alt ? ` · aus Sitzung vom ${api.datumDE(m.seit)}` : ''}</span><textarea data-asam="text" data-pf="F" data-e="${e(m.id)}" rows="2" ${dis}>${e(m.text)}</textarea></label>
      <div class="gefbf"><label class="f"><span>Verantwortlich</span><input type="text" list="asaWer" data-asam="wer" ${m.erl === 'ja' ? '' : 'data-pf="F"'} data-e="${e(m.id)}" value="${e(m.wer)}" ${dis}></label>
        <label class="f"><span>Umsetzung bis${m.erl !== 'ja' && spaet(m) ? ' <b class="badge warn">überfällig</b>' : ''}</span><input type="date" data-asam="bis" ${m.erl === 'ja' ? '' : 'data-pf="F"'} data-e="${e(m.id)}" value="${e(m.bis)}" ${dis}></label></div>
      <div class="asaz"><span class="mut">Umsetzung erfolgt</span>${seg('asaErl', [['ja', 'ja'], ['nein', 'nein']], m.erl, ref, dis)}${dis || m.alt ? '' : `<button type="button" class="btn del" data-act="asaMWeg" ${ref}>Löschen</button>`}</div></div>`;
  }
  function ergebnis(n, k) {
    const link = (id, t, kl = '') => id ? `<a class="btn ${kl}" href="https://drive.google.com/file/d/${e(id)}/view" target="_blank" rel="noopener">${t}</a> ` : '';
    const teile = d => !d ? '' : `<p>${link(d.pdfId, 'PDF ansehen')}${d.pdfId && navigator.canShare ? `<button type="button" class="btn" data-act="dateiTeilen" data-busy="Datei wird zum Teilen geladen" data-id="${e(d.pdfId)}" data-name="${e(d.name.replace(/\.docx$/, '.pdf'))}" data-mime="application/pdf">PDF teilen</button> ` : ''}${link(d.driveId, 'Word in Drive')}${Pdf.knopf(d.driveId, d.pdfId)}</p>
      ${d.pdfFehler ? `<p><span class="badge warn">PDF nicht erzeugt</span> ${e(d.pdfFehler)}. Das Word ist in Drive.</p>` : ''}`;
    const fertig = n.status === 'synchronisiert';
    return `<div class="card">
      ${n.stufe === 'einladung' ? `<p><button type="button" class="btn ye" data-act="asaProtokoll" data-id="${e(n.id)}">Protokoll beginnen</button></p>` : ''}
      ${fertig ? `<p style="overflow-wrap:anywhere">Ablage: ${e(n.ablage.pfad)}</p>${Dateien.bereitHtml()}${teile(n.dateien[n.stufe])}
        ${n.stufe === 'einladung' ? `<p><a class="btn" href="${e(mail(n, k))}">E-Mail vorbereiten</a></p><p class="mut">Öffnet dein Mailprogramm mit Empfängern, Betreff und Text. Die Datei bitte selbst anhängen, die App versendet nichts.</p>` : `<p class="mut">Die App versendet nichts. Weitergabe an die Teilnehmer erst nach deiner Kontrolle.</p>`}
        ${n.stufe === 'protokoll' && n.dateien.einladung ? `<p class="mut">Einladung:</p>${teile(n.dateien.einladung)}` : ''}
        <p><a class="btn" href="#dateien/${e(k.id)}~${e(n.ablage.ordnerId)}">Ordner beim Kunden</a></p>` : ''}</div>`;
  }
  function mail(n, k) {
    const an = [...new Set(n.teilnehmer.map(t => t.email.trim()).filter(x => /^[^\s@,;?&]+@[^\s@,;?&]+$/.test(x)))].join(','), termin = [api.datumDE(n.datum), zeitText(n.plan.beginn, n.plan.ende)].filter(Boolean).join(', ');
    const text = `Sehr geehrte Damen und Herren,\n\nhiermit laden wir Sie zur Sitzung des Arbeitsschutzausschusses ein.\n\nBetrieb: ${k.name}\nTermin: ${termin}\nOrt: ${n.ort}\n\nTagesordnung:\n${n.themen.map((t, i) => `${i + 1}. ${t.titel}`).join('\n')}\n\nDie vollständige Einladung ist angehängt.\n\nMit freundlichen Grüßen\n${n.einladender}`;
    return `mailto:${an}?subject=${encodeURIComponent(`Einladung zur ASA-Sitzung am ${api.datumDE(n.datum)}, ${k.name}`)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`;
  }

  // ---------- Knöpfe ----------
  // Vor dem Abschluss: luecken = fehlende Angaben nach Stufen (js/pflicht.js), hin = was sonst auffällt
  function pruefen(n) {
    const L = [], h = [], namen = l => l.map(t => t.name || t.rolle).join(', '), f = k => `[data-asa="${k}"]`, dazu = (s, t, z, x) => L.push({ s, t, z, ...x });
    if (n.stufe === 'einladung') {
      if (!n.datum) dazu('P', 'Datum der Sitzung', f('datum'), { halt: true });
      if (!n.plan.beginn) dazu('F', 'Beginn', f('plan.beginn')); if (!n.ort.trim()) dazu('F', 'Ort', f('ort')); if (!n.einladender.trim()) dazu('F', 'In wessen Namen eingeladen wird', f('einladender'));
      const o = n.teilnehmer.filter(t => !t.name.trim()); if (o.length) h.push(`Ohne Namen (erscheint als „N. N.“): ${namen(o)}`);
      return { luecken: L, hin: h };
    }
    if (!n.datum) dazu('P', 'Datum der Sitzung (sonst gilt das heutige)', f('datum'));
    const u = n.teilnehmer.filter(t => t.name && !t.anwesend), s = n.teilnehmer.filter(t => t.anwesend === 'ja' && !t.sig && !eigen(t)), M = n.massnahmen.filter(m => m.erl !== 'ja' && (m.text.trim() || m.wer.trim() || m.bis));
    if (u.length) dazu('G', `Anwesenheit: ${namen(u)}`, `[data-act=asaDa][data-e="${u[0].id}"]`);
    if (!n.teilnehmer.some(t => t.rolle === ROLLEN[0] && t.anwesend === 'ja')) h.push('Unternehmer oder Beauftragter ist nicht als anwesend eingetragen. Er gehört nach § 11 ASiG zum Ausschuss');
    for (const [k, t] of [['text', 'Text'], ['wer', 'Verantwortliche'], ['bis', 'Termin']]) { const l = M.filter(m => Pflicht.fehlt(m[k])); if (l.length) dazu('F', `Maßnahmen ohne ${t}: ${l.length}`, `[data-asam=${k}][data-e="${l[0].id}"]`); }
    if (!n.beginn || !n.ende) h.push('Beginn oder Ende der Sitzung fehlt'); else if (n.ende <= n.beginn) h.push('Das Ende liegt nicht nach dem Beginn');
    if (s.length) h.push(`Ohne Unterschrift: ${namen(s)}`);
    if (n.massnahmen.some(m => !m.text.trim() && !m.wer.trim() && !m.bis)) h.push('Ganz leere Maßnahmen werden nicht übernommen');
    return { luecken: L, hin: h };
  }
  const alsUrl = b => new Promise((r, x) => { const f = new FileReader(); f.onload = () => r(f.result); f.onerror = () => x(f.error); f.readAsDataURL(b); });
  async function aktion(t) {
    const act = t.dataset.act; if (!/^asa[A-Z]/.test(act)) return false;
    const id = t.dataset.id, el = t.dataset.e;
    await kette;
    const tu = async fn => { await aendern(id, fn); await api.render(); };
    switch (act) {
      case 'asaVorlagen': {
        if (!navigator.onLine) { api.toast('Braucht Netz.'); break; }
        await Drive.signIn(true); Drive.cacheLeeren();
        const z = Object.keys((await vorlagenLaden()).dateien).length;
        api.toast(z >= 4 ? 'Vorlagen sind im Gerät.' : `Nur ${z} von 4 Vorlagen gefunden (myASI/${PFAD.join('/')}).`, 5000); await api.render(); break;
      }
      case 'asaTnNeu': await tu(n => { n.teilnehmer.push(person('Sonstige')); }); break;
      case 'asaTnWeg': { Busy.aus(); const p = (await DB.get('sitzungen', id)).teilnehmer.find(x => x.id === el); if ((p.name || p.sig) && !confirm(`„${p.name || p.rolle}“ aus der Sitzung löschen?${p.sig ? '\n\nDie Unterschrift geht verloren.' : ''}`)) break; await tu(n => { n.teilnehmer = n.teilnehmer.filter(x => x.id !== el); }); break; }
      case 'asaDa': await tu(n => { const p = n.teilnehmer.find(x => x.id === el); p.anwesend = p.anwesend === t.dataset.w ? '' : t.dataset.w; }); break;
      case 'asaAlleDa': await tu(n => { for (const p of n.teilnehmer) if (!p.anwesend && p.name.trim()) p.anwesend = 'ja'; }); break;
      case 'asaSig': {
        const n = await DB.get('sitzungen', id), k = await DB.get('kunden', n.kundeId), p = n.teilnehmer.find(x => x.id === el); Busy.aus();
        if (!p.name.trim()) { api.toast('Bitte zuerst den Namen eintragen.'); break; }
        const b = await Bn.pad(`<b>Teilnahme an der ASA-Sitzung</b> · ${e(k ? k.name : '')} · ${api.datumDE(n.datum)}<br><span>Die Unterschrift bestätigt die Teilnahme.</span>`, `Unterschrift: ${e(p.name)}`);
        if (!b) break;
        const bmp = await createImageBitmap(b), sig = { png: await alsUrl(b), w: bmp.width, h: bmp.height, am: new Date().toISOString() }; bmp.close();
        await tu(n => { const p = n.teilnehmer.find(x => x.id === el); p.sig = sig; p.anwesend = 'ja'; }); break;
      }
      case 'asaHoch': await tu(n => { const i = n.themen.findIndex(x => x.id === el); if (i > 0) n.themen.splice(i - 1, 0, ...n.themen.splice(i, 1)); }); break;
      case 'asaThWeg': {
        const n = await DB.get('sitzungen', id), x = n.themen.find(x => x.id === el); Busy.aus();
        if (n.massnahmen.some(m => m.thema === el)) { api.toast('Zu diesem Thema gehören Maßnahmen, es bleibt daher auf der Tagesordnung.', 5000); break; }
        if (x.notiz && !confirm(`Thema „${x.titel}“ mit dem eingetragenen Ergebnis löschen?`)) break;
        await tu(n => { n.themen = n.themen.filter(x => x.id !== el); }); break;
      }
      case 'asaMNeu': await tu(n => { n.massnahmen.push({ id: DB.id('m'), thema: el, text: '', wer: '', bis: '', erl: '', seit: '' }); }); break;
      case 'asaMWeg': { Busy.aus(); const m = (await DB.get('sitzungen', id)).massnahmen.find(x => x.id === el); if (m.text && !confirm('Maßnahme löschen?')) break; await tu(n => { n.massnahmen = n.massnahmen.filter(x => x.id !== el); }); break; }
      case 'asaErl': await tu(n => { const m = n.massnahmen.find(x => x.id === el); m.erl = m.erl === t.dataset.w && !m.alt ? '' : t.dataset.w; }); break;
      case 'asaJetzt': await tu(n => { n[t.dataset.f] = jetzt(); if (!n.datum) n.datum = heute(); }); break;
      case 'asaProtokoll': {
        const n = await DB.get('sitzungen', id), k = await DB.get('kunden', n.kundeId);
        if (n.status === 'bereit' && !confirm('Die Einladung ist noch nicht in Drive und wird dann nicht mehr als Datei erzeugt. Trotzdem das Protokoll beginnen?')) break;
        await tu(async n => { n.stufe = 'protokoll'; n.status = 'entwurf'; n.datum = n.datum || heute(); if (k) await uebernehmen(n, k); });
        window.scrollTo(0, 0); break;
      }
      case 'asaAbschluss': {
        const n = await DB.get('sitzungen', id), k = await DB.get('kunden', n.kundeId); if (!n || n.status !== 'entwurf' || !k) break;
        Busy.aus();
        if (await Logo.fehlt(n.logo && k.typ === 'ind', k)) break;
        const { luecken, hin: h } = pruefen(n); if (n.stufe === 'protokoll' && n.teilnehmer.some(eigen) && !(await Uf.sifa(true))) h.push(`${Uf.FEHLT}, im Protokoll bleibt das Feld leer.`);
        const folge = n.stufe === 'einladung' ? (n.datum ? undefined : 'Ohne Datum bleibt die Einladung als Entwurf im Gerät. Du kannst inzwischen weiterarbeiten.') : 'Fehlendes steht im Protokoll als „offen“. Die Sitzung bleibt in der Übersicht als unvollständig markiert und lässt sich ergänzen.';
        if (!(await Pflicht.fragen(`ASA-${STUFE[n.stufe]}`, luecken, { hin: h, kunde: k, folge }))) break;
        await Vorgang.abschliessen({ was: `ASA-${STUFE[n.stufe]}`, sync: () => api.sync({ art: 'sitzung', id }), render: api.render, toast: api.toast,
          angekommen: async () => ((await DB.get('sitzungen', id)) || {}).status === 'synchronisiert',
          setzen: async () => { const s = n.teilnehmer.find(p => istSifa(p.rolle) && p.name); if (s && !(await sifa(k))) await DB.setting('asaSifa', s.name);
            // Eigene Unterschrift im Protokoll, wenn Marco als Fachkraft teilgenommen und nicht selbst am Handy unterschrieben hat
            const u = n.stufe === 'protokoll' && s && eigen(s) ? await Uf.sifa(true) : null; let sig = null;
            if (u) { const bmp = await createImageBitmap(u); sig = { png: await alsUrl(u), w: bmp.width, h: bmp.height, am: new Date().toISOString() }; bmp.close(); }
            await aendern(id, x => { if (sig) x.teilnehmer.find(p => p.id === s.id).sig = sig; x.pfOffen = Pflicht.vermerk(luecken); x.status = 'bereit';
              if (x.stufe === 'protokoll') { x.datum = x.datum || heute(); for (const m of x.massnahmen) if (!m.text.trim() && (m.wer.trim() || m.bis)) m.text = 'offen'; } }); } });
        break;
      }
      case 'asaOeffnen': {
        const n = await DB.get('sitzungen', id); Busy.aus();
        if (n.status === 'synchronisiert' && !confirm('Beim nächsten „Speichern & abgleichen“ ersetzt die neue Fassung die Dateien in Drive. Unterschriften bleiben erhalten, sie bestätigen die Teilnahme. Fortfahren?')) break;
        await tu(n => { n.status = 'entwurf'; }); break;
      }
      case 'asaKonflikt': {
        if (t.dataset.wahl === 'hier') { await tu(n => { n.jsonMod = null; n.konflikt = false; }); api.toast('Dieser Stand gilt. Bitte erneut hochladen.', 5000); break; }
        if (!navigator.onLine) { api.toast('Braucht Netz.'); break; }
        Busy.aus(); if (!confirm('Die Änderungen auf diesem Gerät gehen verloren. Stand aus Drive holen?')) break;
        await Drive.signIn(true); await holen((await DB.get('sitzungen', id)).jsonId); await api.render(); break;
      }
      case 'asaHolen': {
        if (!navigator.onLine) { api.toast('Braucht Netz, die Sitzung liegt in Drive.', 4000); break; }
        const x = (await eintraege()).find(x => x.id === id); if (!x) break;
        await Drive.signIn(true); await holen(x.dateien.jsonId, x.kunde); location.hash = 'asa/' + id; break;
      }
      case 'asaWord': {
        const n = await DB.get('sitzungen', id), k = await DB.get('kunden', n.kundeId);
        api.speichern(await word(n, k, await vorlage(n, k)), (n.status === 'entwurf' ? 'ENTWURF_' : '') + `${san(k.name)}_${dateiname({ ...n, datum: n.datum || 'ohne-Datum' })}`); break;
      }
      case 'asaErledigt': {
        Busy.aus(); if (!confirm(`Als erledigt eintragen?\n\n${t.dataset.text}\n\nIn der nächsten Sitzung steht die Maßnahme dann mit „Umsetzung erfolgt: ja“ und lässt sich dort noch ändern.`)) break;
        await DB.setting('asaErl', { ...((await DB.setting('asaErl')) || {}), [id]: { am: new Date().toISOString(), ja: true } });
        api.toast('Eingetragen. Für die anderen Geräte bitte noch abgleichen.', 5000); await api.render(); break;
      }
      case 'asaWeg': {
        const n = await DB.get('sitzungen', id), x = (await eintraege()).find(y => y.id === id); Busy.aus();
        if (!n && !x) { await api.render(); break; }
        const k = n && await DB.get('kunden', n.kundeId), imDrive = !!x || !!(n && n.ablage), offen = ((x && x.offen) || (n && n.massnahmen.filter(m => m.erl !== 'ja')) || []).length;
        if (!Vorgang.entfernenOk({ was: `ASA-Sitzung (${k ? k.name : x ? x.kundeName : '?'}, ${api.datumDE((n || x).datum) || 'ohne Termin'})`, imDrive, ueberall: true,
          zusatz: [imDrive && n && n.status !== 'synchronisiert' && 'Noch nicht übertragene Änderungen gehen verloren.', offen && 'Offene Maßnahmen dieser Sitzung werden dann nicht mehr verfolgt.'].filter(Boolean).join(' ') })) break;
        if (imDrive) await DB.setting('asaWeg', { ...((await DB.setting('asaWeg')) || {}), [id]: new Date().toISOString() });
        if (n) await DB.del('sitzungen', id);
        api.toast(imDrive ? 'Aus der App entfernt. Für die anderen Geräte bitte noch abgleichen.' : 'Aus der App entfernt.', 5000);
        if (location.hash === '#asa/' + id) location.hash = 'asa'; else await api.render();
      }
    }
    return true;
  }
  function init(a) {
    api = a;
    document.addEventListener('change', ev => {
      const t = ev.target, id = api.aktuell().arg; if (!t.matches) return;
      const sicher = f => f.catch(err => { console.error(err); api.toast(err.message || String(err), 7000); });
      if (t.id === 'asaKunde') { DB.setting('kdKunde', t.value).then(() => api.render()); return; }
      if (t.matches('[data-asakopf]')) return void sicher(aendern(id, n => { n.kopf = t.value; }));
      if (t.matches('[data-asalogo]')) return void sicher(aendern(id, n => { n.logo = t.checked; }));
      if (t.matches('[data-asa]')) return void sicher(aendern(id, n => { const f = t.dataset.asa; if (f.startsWith('plan.')) n.plan[f.slice(5)] = t.value; else n[f] = t.value; }));
      for (const [attr, wo] of [['asat', 'teilnehmer'], ['asath', 'themen'], ['asam', 'massnahmen']]) if (attr in t.dataset) return void sicher(aendern(id, n => { const x = n[wo].find(x => x.id === t.dataset.e); if (x) x[t.dataset[attr]] = t.value; }));
      if (t.matches('[data-asathema]') && t.value) {
        const titel = t.value === '*' ? (prompt('Thema:') || '').trim() : t.value; if (!titel) { t.value = ''; return; }
        // vor „Verschiedenes“ einfügen, wenn das am Ende steht
        return void sicher(aendern(id, n => { const l = n.themen, i = l.length && /^Verschiedenes/.test(l[l.length - 1].titel) ? l.length - 1 : l.length; l.splice(i, 0, { id: DB.id('top'), titel, notiz: '' }); }).then(() => api.render()));
      }
    });
  }
  return { protokolleDrive, views, aktion, init, kundenBlock, abgleich, uebersicht, vorlagenLaden, stand };
})();
