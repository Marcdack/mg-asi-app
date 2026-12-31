// Modul Gefahrstoffe (Marco 23.12.2026): Gefahrstoffverzeichnis nach § 6 Abs. 12 GefStoffV in langer oder kurzer Form.
// Ablauf: Kunde wählen -> neues Verzeichnis aus der Vorlage oder vorhandene Excel -> Sicherheitsdatenblätter (PDF) dazu ->
// App liest aus, gleicht ab, ergänzt leere Felder mit Quelle -> kurz prüfen -> „Speichern & abgleichen“.
// Die Excel in Drive (Kundenordner 100_Gefahrstoffe) ist führend. Vor jeder Änderung kommt der bisherige Stand nach 100_Gefahrstoffe/Archiv.
// Regeln (Arbeitsanweisung GSV-2026.2): nur neuere SDB ändern Zeilen; leere Werte löschen nichts; unklare Zuordnung ändert nichts;
// Arbeitsbereich, Mengenbereich und Mengenbezug kommen nur vom Betrieb und werden nie aus dem SDB abgeleitet.
const Gef = (() => {
  let api;
  const MODUL = ['_Module', '03_Gefahrstoffe'], VORL = '10_Vorlagen', RECHT = '30_Rechtsgrundlagen', WISSEN = 'gef_wissen.json';
  const ORDNER = '100_Gefahrstoffe', LISTE = 'gefahrstoffe.json', FORMAT = 'mg-asi-gefahrstoffe/1';
  const FORM = { lang: 'Lange Form', kurz: 'Kurze Form' };
  const STATUS = { entwurf: 'Entwurf', bereit: 'gespeichert, wartet auf Abgleich', synchronisiert: 'in Drive' };
  const SDBFELD = [['name', 'Produkt-/Handelsname'], ['hersteller', 'Hersteller/Lieferant'], ['artikel', 'Artikel-Nr. / UFI'], ['version', 'SDB-Version'], ['datum', 'SDB-Datum'], ['recht', 'SDB-Rechtsrahmen'], ['signal', 'Signalwort'], ['ghs', 'GHS-Piktogramme'], ['clp', 'CLP-Einstufung'], ['h', 'H-/EUH-Sätze'], ['cmr', 'CMR 1A/1B']];
  const NUR_LANG = ['artikel', 'recht', 'signal', 'ghs'];
  const WAHL = { recht: ['EU (REACH)', 'CH (ChemV)', 'Sonstiges'], signal: ['Gefahr', 'Achtung', 'kein'], cmr: ['Nein', 'Ja', 'Unklar'] };
  const BETRIEB = { lang: [['bereich', 'Arbeitsbereich'], ['menge', 'Mengenbereich'], ['bezug', 'Mengenbezug']], kurz: [['bereich', 'Arbeitsbereich'], ['menge', 'Mengenbereich']] };
  const e = s => api.e(s);
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const heute = () => new Date().toLocaleDateString('sv-SE');
  const { norm, stand } = GefXlsx;
  const gleich = s => norm(s).normalize('NFKC').toLowerCase().replace(/[\u00ad®™©]/g, '').replace(/[‐‑‒–—]/g, '-').replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  const firma = s => gleich(s).replace(/\b(gmbh|co|kg|ag|se|ohg|deutschland|mbh|kgaa|nv|n v|bv|b v)\b/g, ' ').replace(/\s+/g, ' ').trim() || gleich(s);
  const schl = r => gleich(r.name) + '|' + firma(r.hersteller);
  const ufiVon = s => (String(s || '').match(/\b[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}\b/) || [''])[0];
  const artVon = s => gleich(String(s || '').replace(/\/?\s*UFI.*$/i, ''));

  // ---------- Vorlagen und Nachschlagewerte aus Drive (im Gerät zwischengespeichert, offline nutzbar) ----------
  // Setting gefVorlagen: { geladen, lang:{id,mod,name,blob}, kurz:{…}, wissen:{id,mod,daten} }
  async function vorlagenLaden() {
    const alt = (await DB.setting('gefVorlagen')) || {};
    if (!navigator.onLine) return alt;
    let dir = CONFIG.rootFolderId;
    for (const n of MODUL) { dir = await Drive.findFolder(n, dir); if (!dir) return alt; }
    const out = { geladen: new Date().toISOString() }, vd = await Drive.findFolder(VORL, dir), rd = await Drive.findFolder(RECHT, dir);
    const fs = vd ? await Drive.list(`'${vd}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc') : [];
    for (const form of ['lang', 'kurz']) {
      const f = fs.find(x => /^Gefahrstoffverzeichnis.*\.xlsx$/i.test(x.name) && new RegExp(`(^|[_ -])${form}([_ .-]|$)`, 'i').test(x.name));
      if (!f) { if (alt[form]) out[form] = alt[form]; continue; }
      if (alt[form] && alt[form].id === f.id && alt[form].mod === f.modifiedTime) { out[form] = alt[form]; continue; }
      const blob = await Drive.blob(f.id), w = await GefXlsx.oeffnen(blob);
      if (w.form !== form) throw new Error(`Vorlage „${f.name}“ hat nicht den Aufbau der ${form === 'lang' ? 'langen' : 'kurzen'} Form.`);
      out[form] = { id: f.id, mod: f.modifiedTime, name: f.name, blob };
    }
    const g = rd && (await Drive.list(`name='${WISSEN}' and '${rd}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc'))[0];
    if (g) {
      if (alt.wissen && alt.wissen.id === g.id && alt.wissen.mod === g.modifiedTime) out.wissen = alt.wissen;
      else { const d = await Drive.readJson(g.id); if (d && d.format === 'mg-asi-gef-wissen/1') out.wissen = { id: g.id, mod: g.modifiedTime, daten: d }; }
    } else if (alt.wissen) out.wissen = alt.wissen;
    await DB.setting('gefVorlagen', out);
    return out;
  }

  // ---------- Leere Felder ergänzen, immer mit Quelle ----------
  // Lagerklasse nach dem Fließschema TRGS 510 Anhang 2 (Abb. 2.1 bis 2.3): die zuerst zutreffende Eigenschaft gilt.
  // Nur aus der Einstufung im SDB; ist die Brennbarkeit nicht belegt (kein Flammpunkt), bleibt das Feld leer.
  function lagerklasse(r) {
    const h = r.h.filter(c => !c.startsWith('EUH')).map(c => +c.replace(/\D/g, '')), hat = (...n) => n.some(x => h.includes(x)), un = (r.zusatz || {}).un || '';
    const brennbar = typeof (r.zusatz || {}).flammZahl === 'number';
    if (hat(200, 201, 202, 203, 204, 205)) return '1';
    if (hat(222, 223, 229) || /1950|1057/.test(un)) return '2B';
    if (hat(280, 281) || /1051|1052/.test(un)) return '2A';
    if (hat(240, 241)) return '4.1A';
    if (hat(242)) return '5.2';
    if (hat(250, 251, 252)) return '4.2';
    if (hat(260, 261)) return '4.3';
    if (hat(228)) return '4.1B';
    if (hat(206, 207, 208)) return '';
    if (hat(271)) return '5.1A';
    if (hat(272)) return '5.1B';
    if (hat(224, 225, 226)) return '3';
    if (!brennbar) return '';
    if (hat(300, 310, 330)) return '6.1A';
    if (hat(301, 311, 331, 350, 360, 370, 372)) return '6.1C';
    if (hat(314)) return '8A';
    return r.clp.length ? '10' : '';
  }
  // Werte der TRGS 900 tragen teils A (alveolengängig) oder E (einatembar), teils nur einen Verweis
  const mgText = s => /Vgl/i.test(s) ? s : [...s.matchAll(/([\d.,]*\d)\s*\(?([AE])?\)?/g)].map(m => `${m[1]} mg/m³${m[2] ? ` (${m[2]})` : ''}`).join(' und ');
  function ergaenzen(r, wissen) {   // -> { felder, bemerkung:[…] }
    const z = r.zusatz || {}, f = {}, b = [];
    if (z.verwendung) f.verwendung = `${z.verwendung} (laut SDB)`;
    if (z.lgk) f.lgk = z.lgk;
    else { const l = lagerklasse(r); if (l) { f.lgk = l; b.push(`Lagerklasse ${l} aus der Einstufung abgeleitet (TRGS 510 Anhang 2), im SDB nicht genannt`); } }
    for (const k of ['wgk', 'un', 'flamm']) if (z[k]) f[k] = z[k];
    if (z.agw) f.agw = z.agw;
    const w = wissen && wissen.agw, da = w ? (r.cas || []).map(c => w.stoffe[c]).filter(s => s && (s[1] || s[2])) : [];
    if (da.length) {
      f.agw = 'ja';
      const t = da.slice(0, 4).map(([n, ppm, mg]) => `${n.replace(/\s*\((siehe|als|s\.)[^)]*\)/g, '')} ${mg ? mgText(mg) : ppm + ' ppm'}`);
      b.push(`AGW nach ${w.quelle} (Stand ${w.stand}): ${t.join('; ')}${da.length > 4 ? ` und ${da.length - 4} weitere` : ''}`);
    }
    if (r.iso) b.push('Enthält Isocyanate: TRGS 430 beachten');
    return { felder: f, bemerkung: b };
  }

  // ---------- Abgleich ----------
  const vNr = v => String(v || '').replace(/^v/i, '').split(/[.,]/).map(x => parseInt(x, 10) || 0);
  function vergleich(a, b) {   // >0: a neuer, 0 gleich, <0 älter, null nicht vergleichbar. Zuerst Datum, dann Version.
    if (a.datum && b.datum && a.datum !== b.datum) return a.datum > b.datum ? 1 : -1;
    if (a.version && b.version) { const x = vNr(a.version), y = vNr(b.version); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); } return 0; }
    return a.datum && b.datum ? 0 : null;
  }
  // Werte eines SDB einschließlich der Korrekturen aus der Prüfansicht
  function werte(s) {
    const r = s.erg, k = s.korr || {};
    const h = 'h' in k ? k.h.split(/[;,]\s*/).map(norm).filter(Boolean) : r.h || [], clp = 'clp' in k ? k.clp.split(/;\s*/).map(norm).filter(Boolean) : r.clp || [];
    const w = { name: r.name || '', hersteller: r.hersteller || '', artikel: r.artikel || '', version: String(r.version || '').replace(',', '.'), datum: r.datum || '', recht: r.recht || '', signal: r.signal || '', ghs: (r.ghs || []).join('; '), cmr: r.cmr || '', ...k };
    w.h = h.join('; '); w.clp = clp.join('; ');
    return { w, r: { ...r, h, clp } };
  }
  const offenVon = s => { const { w } = werte(s), name = { Produktname: 'name', 'Hersteller/Lieferant': 'hersteller', 'SDB-Datum': 'datum', 'CLP-Einstufung': 'clp', Signalwort: 'signal' }; if (!w.name) return ['Produktname'];   // ohne Namen nie übernehmen, auch nicht nach „Geprüft“
    return s.ok ? [] : (s.erg.offen || []).filter(o => !(s.korr && name[o] in s.korr && w[name[o]])); };

  // Ergebnis je SDB: vorgang neu | aktualisiert | aktuell | aelter | doppelt | pruefen | abgelehnt | aus
  function abgleichen(inhalt, sdbs) {
    const zeilen = inhalt.zeilen, res = [];
    for (const s of sdbs) {
      const x = { s, id: s.id, zeile: null, text: '' }; res.push(x);
      if (!s.erg.gueltig) { x.vorgang = 'abgelehnt'; x.text = s.erg.grund; continue; }
      const { w } = x.w = werte(s);
      if (s.zu === 'aus') { x.vorgang = 'aus'; continue; }
      const offen = offenVon(s);
      if (offen.length) { x.vorgang = 'pruefen'; x.text = `Nicht sicher erkannt: ${offen.join(', ')}. Bitte ergänzen oder bestätigen.`; }
      let treffer = [];
      if (s.zu && s.zu !== 'neu') treffer = zeilen.filter(r => String(r.z) === s.zu);
      else if (!s.zu) {
        const ufi = ufiVon(w.artikel), art = artVon(w.artikel);
        if (ufi) treffer = zeilen.filter(r => ufiVon(r.artikel) === ufi);
        if (!treffer.length && art) treffer = zeilen.filter(r => artVon(r.artikel) === art && firma(r.hersteller) === firma(w.hersteller));
        if (!treffer.length) {
          treffer = zeilen.filter(r => schl(r) === schl(w));
          if (treffer.length === 1 && art && artVon(treffer[0].artikel) && artVon(treffer[0].artikel) !== art) { x.vorgang = 'pruefen'; x.text = 'Gleicher Name, aber andere Artikelnummer. Bitte Zuordnung wählen.'; continue; }
        }
      }
      if (treffer.length > 1) { x.vorgang = 'pruefen'; x.text = 'Passt zu mehreren Zeilen. Bitte Zuordnung wählen.'; continue; }
      x.zeile = treffer[0] || null;
      if (x.vorgang) continue;
      if (!x.zeile) { x.vorgang = 'neu'; continue; }
      const c = vergleich(w, x.zeile);
      if (c === null) { if (!x.zeile.datum && !x.zeile.version) x.vorgang = 'aktualisiert'; else { x.vorgang = 'pruefen'; x.text = 'SDB-Stand nicht vergleichbar. Bitte Version und Datum ergänzen.'; } }
      else { x.vorgang = c > 0 ? 'aktualisiert' : c < 0 ? 'aelter' : 'aktuell'; if (c <= 0) x.text = `Im Verzeichnis: ${stand(x.zeile)}`; }
    }
    // mehrere SDB desselben Produkts: nur das neueste gilt
    const akt = res.filter(x => ['neu', 'aktualisiert'].includes(x.vorgang)), key = x => x.zeile ? 'z' + x.zeile.z : ufiVon(x.w.w.artikel) || (artVon(x.w.w.artikel) ? artVon(x.w.w.artikel) + '|' + firma(x.w.w.hersteller) : schl(x.w.w));
    const gruppen = new Map(); for (const x of akt) if (x.s.zu !== 'neu') gruppen.set(key(x), [...(gruppen.get(key(x)) || []), x]);
    for (const g of gruppen.values()) if (g.length > 1) {
      const best = g.reduce((a, b) => (vergleich(b.w.w, a.w.w) || 0) > 0 ? b : a);
      for (const x of g) if (x !== best) { x.vorgang = 'doppelt'; x.text = `Gleiches Produkt, es gilt „${best.s.datei}“ (${stand(best.w.w)}).`; }
    }
    return res;
  }
  // Betriebliche Angaben sind an Produkt und Hersteller gebunden, damit sie auch nach einer Änderung der Excel passen
  const bKey = x => schl(x);

  // Aus Verzeichnis, SDB und Eingaben den Schreibplan bauen
  function plan(inhalt, n, wissen) {
    const lang = inhalt.form === 'lang', res = abgleichen(inhalt, n.sdbs), p = { kopf: n.kopf, stand: heute(), aendern: [], neu: [], zusatz: [], protokoll: [], res };
    const nrn = inhalt.zeilen.map(r => +(String(r.id || '').match(/^GS-(\d+)$/) || [])[1] || 0);
    let max = Math.max(0, ...nrn);
    const id = () => 'GS-' + String(++max).padStart(4, '0');
    const felderFuer = w => Object.fromEntries(SDBFELD.map(([k]) => k).filter(k => lang || !NUR_LANG.includes(k)).map(k => [k, w[k]]).filter(([, v]) => v));
    const prot = x => p.protokoll.push({ datum: p.stand, alt: '', neu: '', felder: '', datei: '', bemerkung: '', ...x });
    const aend = new Map(), in_ = z => { if (!aend.has(z)) aend.set(z, {}); return aend.get(z); };
    const ids = new Map();
    if (lang) for (const r of inhalt.zeilen) if (!r.id && r.name) { const i = id(); ids.set(r.z, i); in_(r.z).id = i; prot({ id: i, name: r.name, vorgang: 'Übernahme Altbestand', neu: stand(r), felder: 'ID', bemerkung: 'ID ergänzt' }); }
    const idVon = r => r.id || ids.get(r.z) || '';
    const zusatz = (i, name, r, alt) => {   // nur leere Zellen füllen
      if (!lang) return;
      const g = ergaenzen(r, wissen), f = {}, abw = [];
      for (const [k, v] of Object.entries(g.felder)) { if (!alt || !alt[k]) f[k] = v; else if (k !== 'verwendung' && alt[k] !== v && r.zusatz && r.zusatz[k]) abw.push(`${({ lgk: 'Lagerklasse', wgk: 'WGK', un: 'UN-Nr.', flamm: 'Flammpunkt', agw: 'AGW' })[k]} im SDB: ${v}`); }
      if ((!alt || !alt.bemerkung) && g.bemerkung.length) f.bemerkung = g.bemerkung.join('. ') + '.';
      if (Object.keys(f).length || !alt) p.zusatz.push({ id: i, name, felder: f });
      return { abw };
    };
    for (const x of res) {
      const datei = x.s.dateiNeu || x.s.datei;
      if (x.vorgang === 'neu') {
        const { w, r } = x.w, f = { ...felderFuer(w), datei }, b = n.betrieb[bKey(w)] || {};
        for (const [k] of BETRIEB[inhalt.form]) if (b[k]) f[k] = b[k];
        if (lang) { f.id = id(); prot({ id: f.id, name: w.name, vorgang: 'Neuaufnahme', neu: stand(w), felder: 'alle SDB-Felder', datei, bemerkung: bem(x.s) }); zusatz(f.id, w.name, r, null); }
        p.neu.push(f);
      } else if (x.vorgang === 'aktualisiert') {
        const { w, r } = x.w, alt = x.zeile, neu = felderFuer(w), geaendert = [];
        for (const [k, v] of Object.entries(neu)) if (norm(alt[k]) !== norm(v)) { in_(alt.z)[k] = v; geaendert.push(SDBFELD.find(f => f[0] === k)[1]); }
        in_(alt.z).datei = datei;
        if (norm(alt.datei) !== norm(datei)) geaendert.push('SDB-Verweis');
        x.geaendert = geaendert;
        const g = zusatz(idVon(alt), w.name, r, inhalt.zusatz[idVon(alt)] || null);
        if (lang) prot({ id: idVon(alt), name: w.name, vorgang: 'SDB aktualisiert', alt: stand(alt), neu: stand(w), felder: geaendert.join(', '), datei, bemerkung: [bem(x.s), g && g.abw.length ? `Zusatzdaten prüfen: ${g.abw.join(', ')}` : ''].filter(Boolean).join('. ') });
      } else if (x.vorgang === 'aktuell') {
        const alt = x.zeile, i = idVon(alt);
        zusatz(i, alt.name, x.w.r, inhalt.zusatz[i] || null);
      }
    }
    // betriebliche Angaben zu vorhandenen Zeilen: nur leere Felder
    for (const r of inhalt.zeilen) {
      const b = n.betrieb[bKey(r)] || {}, g = [];
      for (const [k, t] of BETRIEB[inhalt.form]) if (b[k] && !r[k]) { in_(r.z)[k] = b[k]; g.push(t); }
      if (g.length && lang) prot({ id: idVon(r), name: r.name, vorgang: 'Manuelle Änderung', neu: stand(r), felder: g.join(', '), bemerkung: 'Betriebliche Angabe' });
    }
    p.aendern = [...aend].map(([z, felder]) => ({ z, felder }));
    // Zählung für die Rückmeldung
    const zahl = v => res.filter(x => x.vorgang === v).length;
    const nachher = [...inhalt.zeilen.map(r => ({ ...r, ...(aend.get(r.z) || {}) })), ...p.neu];
    p.offen = nachher.filter(r => r.name && BETRIEB[inhalt.form].some(([k]) => !r[k]));
    p.zahlen = { geprueft: res.length, neu: zahl('neu'), aktualisiert: zahl('aktualisiert'), aktuell: zahl('aktuell'), aelter: zahl('aelter') + zahl('doppelt'), abgelehnt: zahl('abgelehnt'), pruefen: zahl('pruefen'), produkte: nachher.length, offen: p.offen.length };
    p.fehlt = nachher.filter(r => r.name && (!r.bereich || !r.menge)).length;   // § 6 Abs. 12 GefStoffV
    p.wirkung = p.neu.length + p.aendern.length + p.zusatz.length > 0 || (n.vorhanden && !!n.logo !== inhalt.logo);
    return p;
  }
  // null: ohne Logo (ein früheres wird entfernt), undefined: Logo in der Excel bleibt, weil in der App keins hinterlegt ist
  async function logoVon(n, inhalt) {
    if (!n.logo) return null;
    const k = await DB.get('kunden', n.kundeId);
    return inhalt.logo && !(await Logo.fuer(k)) ? undefined : Logo.bild(k);
  }
  const bem = s => [...(s.erg.hinweise || []), ...(s.korr && Object.keys(s.korr).length ? [`Manuell geprüft und geändert: ${Object.keys(s.korr).map(k => (SDBFELD.find(f => f[0] === k) || [k, k])[1]).join(', ')}`] : [])].join('. ');

  // ---------- Vorgänge ----------
  let kette = Promise.resolve();
  function aendern(id, fn) {
    const lauf = kette.then(async () => { const n = await DB.get('gefahrstoffe', id); if (!n) throw new Error('Verzeichnis nicht gefunden.'); await fn(n); n.geaendert = new Date().toISOString(); await DB.put('gefahrstoffe', n); return n; });
    kette = lauf.catch(() => {}); return lauf;
  }
  const basisCache = new Map();   // Vorgang -> { blob, inhalt }
  async function inhaltVon(n) {
    const d = await DB.get('dateien', n.basisId);
    if (!d) throw new Error('Die Excel zu diesem Vorgang ist nicht mehr im Gerät.');
    const c = basisCache.get(n.id); if (c && c.stand === d.stand) return c.inhalt;
    const inhalt = GefXlsx.lesen(await GefXlsx.oeffnen(d.blob));
    basisCache.set(n.id, { stand: d.stand, inhalt }); return inhalt;
  }
  // Produkte aus dem jüngsten Verzeichnis dieses Kunden im Gerät, für Vorschläge im PSA-Plan: [{ name, h }]
  async function produkte(k) {
    const n = (await DB.byIndex('gefahrstoffe', 'kunde', k.id)).sort((a, b) => String(b.datum).localeCompare(String(a.datum)))[0]; if (!n) return [];
    try { return [...(await inhaltVon(n)).zeilen.map(z => ({ name: z.name, h: z.h })), ...n.sdbs.filter(s => s.erg).map(s => { const { w } = werte(s); return { name: w.name, h: w.h }; })].filter(x => x.name); } catch (err) { console.warn('Gefahrstoffe', err); return []; }
  }
  const wissen = async () => { const v = (await DB.setting('gefVorlagen')) || {}; return v.wissen ? v.wissen.daten : null; };
  async function anlegen(k, form, blob, excel) {   // excel: {driveId, mod, name} bei vorhandener Datei
    const id = DB.id('gef'), basisId = DB.id('gx'), i = GefXlsx.lesen(await GefXlsx.oeffnen(blob));
    const adr = [k.anschrift, [k.plz, k.ort].filter(Boolean).join(' ')].filter(x => x && String(x).trim());
    const kopf = { unternehmen: i.kopf.unternehmen || k.name, standort: i.kopf.standort || (adr.length > 1 && adr[0].includes(k.ort) ? adr[0] : adr.join(', ')), verantwortlich: i.kopf.verantwortlich || '', ...(form === 'lang' ? { sifa: i.kopf.sifa || (await DB.setting('gefSifa')) || '' } : {}) };
    await DB.put('dateien', { id: basisId, besuchId: id, art: 'gefexcel', blob, stand: Date.now() });
    const n = { id, kundeId: k.id, form, status: 'entwurf', datum: heute(), erstellt: new Date().toISOString(), basisId, vorhanden: !!excel, excel: excel || null, logo: i.logo, kopf, sdbs: [], betrieb: {} };
    await DB.put('gefahrstoffe', n);
    return n;
  }
  const dateiname = (n, k) => (n.excel && n.excel.name) || `Gefahrstoffverzeichnis_${san(k.name)}${n.form === 'kurz' ? '_kurz' : ''}.xlsx`;

  async function sdbLesen(id, dateien) {   // dateien: [{name, blob, driveId?}]
    const n0 = await DB.get('gefahrstoffe', id), neu = [], da = new Set(n0.sdbs.map(s => s.datei + '|' + s.groesse));
    let i = 0;
    for (const f of dateien) {
      Busy.text(`Sicherheitsdatenblatt ${++i} von ${dateien.length} wird gelesen …`);
      if (da.has(f.name + '|' + f.blob.size)) continue;
      const erg = await Sdb.lesen(f.blob, f.name), sid = DB.id('sd');
      await DB.put('dateien', { id: sid, besuchId: id, art: 'gefsdb', dateiname: f.name, blob: f.blob });
      neu.push({ id: sid, datei: f.name, groesse: f.blob.size, driveId: f.driveId || null, erg });
    }
    await aendern(id, n => { n.sdbs.push(...neu); });
    api.toast(neu.length ? `${neu.length} Datei(en) gelesen.${neu.length < dateien.length ? ` ${dateien.length - neu.length} waren schon dabei.` : ''}` : 'Diese Dateien sind schon dabei.', 5000);
  }

  // ---------- Übersicht aller Geräte (_app/gefahrstoffe.json) ----------
  const liste = async () => (await DB.setting('gefListe')) || { format: FORMAT, eintraege: [] };
  const istWeg = (x, am) => !!am && am >= (x.uebertragen || '');
  async function eintraege() { const weg = (await DB.setting('gefWeg')) || {}; return (await liste()).eintraege.filter(x => !istWeg(x, x.entfernt) && !istWeg(x, weg[x.id])); }
  const uebersichtAbgleichen = (appDir, neu = []) => Drive.wiederholen(() => uebersichtEinmal(appDir, neu));
  async function uebersichtEinmal(appDir, neu) {
    const x0 = await Drive.listeLesen(LISTE, appDir, { format: FORMAT, eintraege: [] }), l = x0.l;
    if (l.format !== FORMAT) throw new Error(`${LISTE}: unbekanntes Format.`);
    const weg = { ...((await DB.setting('gefWeg')) || {}) };
    let anders = neu.length > 0;
    for (const x of l.eintraege) if (weg[x.id] && istWeg(x, weg[x.id]) && x.entfernt !== weg[x.id]) { x.entfernt = weg[x.id]; anders = true; }
    if (anders) {
      const ids = new Set(neu.map(x => x.id)); l.eintraege = [...l.eintraege.filter(x => !ids.has(x.id)), ...neu]; l.geaendert = new Date().toISOString();
      await Drive.listeSchreiben(LISTE, appDir, l, x0);
    }
    await DB.setting('gefListe', l);
    const jetzt = (await DB.setting('gefWeg')) || {}; for (const [id, am] of Object.entries(weg)) if (jetzt[id] === am) delete jetzt[id];
    await DB.setting('gefWeg', jetzt);
  }

  // ---------- Hochladen ----------
  async function abgleich(kundenOrdner, appDir, nurId) {
    const offen = (await DB.all('gefahrstoffe')).filter(n => n.status === 'bereit' && (!nurId || n.id === nurId)), neu = [], fehler = [];
    if (!nurId) { try { await vorlagenLaden(); } catch (err) { fehler.push(err.message || String(err)); } }
    for (const n of offen) {
      try { neu.push(await hochladen(n, kundenOrdner)); }
      catch (err) { console.error('Gefahrstoffverzeichnis', err); const k = await DB.get('kunden', n.kundeId); fehler.push(`${k ? k.name : 'Kunde fehlt'}: ${err.message || err}`); }
    }
    await uebersichtAbgleichen(appDir, neu);
    if (fehler.length) throw new Error('Gefahrstoffe: ' + fehler.join('; '));
    return neu.length;
  }
  async function hochladen(n, kundenOrdner) {
    const k = await DB.get('kunden', n.kundeId); if (!k) throw new Error('Kunde nicht im Gerät');
    Busy.text('Abgleich: Gefahrstoffverzeichnis vorbereiten …');
    const dir = await Drive.ensureFolder(ORDNER, await kundenOrdner(k)), name = dateiname(n, k);
    const da = await Drive.list(`'${dir}' in parents and trashed=false`, 'files(id,name,size,modifiedTime)');
    // führend ist die Excel in Drive: wurde sie seit dem Einlesen geändert, neu lesen und den Abgleich darauf wiederholen
    let basis = await DB.get('dateien', n.basisId), sicherung = null;
    if (!basis) throw new Error('Excel nicht mehr im Gerät');
    if (!n.excel || !n.excel.driveId) {
      const vorh = da.find(f => f.name === name);
      if (vorh && n.vorhanden) n.excel = { driveId: vorh.id, mod: null, name };   // vom Gerät eingelesene Datei liegt auch in Drive
      else if (vorh) throw new Error(`In ${ORDNER} liegt schon „${name}“. Bitte beim Kunden „Fortschreiben“ wählen, damit nichts überschrieben wird`);
    }
    if (n.excel && n.excel.driveId) {
      const m = await Drive.meta(n.excel.driveId, 'id,name,modifiedTime,trashed');
      if (m.trashed) throw new Error(`„${name}“ liegt in Drive im Papierkorb`);
      if (n.excel.mod === null) sicherung = await Drive.blob(n.excel.driveId);
      else if (n.excel.mod !== m.modifiedTime) {
        basis = { ...basis, blob: await Drive.blob(n.excel.driveId), stand: Date.now() };
        await GefXlsx.oeffnen(basis.blob); await DB.put('dateien', basis); sicherung = basis.blob;
      } else sicherung = basis.blob;
    }
    const w = await GefXlsx.oeffnen(basis.blob), inhalt = GefXlsx.lesen(w), wi = await wissen();
    let p = plan(inhalt, n, wi);
    // Sicherheitsdatenblätter ablegen; gleicher Name mit anderem Inhalt bekommt das SDB-Datum in den Namen
    const hoch = p.res.filter(x => ['neu', 'aktualisiert', 'aktuell'].includes(x.vorgang) && !x.s.driveId);
    let i = 0;
    for (const x of hoch) {
      Busy.text(`Abgleich: Sicherheitsdatenblatt ${++i} von ${hoch.length} hochladen …`);
      const s = n.sdbs.find(s => s.id === x.id), d = await DB.get('dateien', s.id); if (!d) continue;
      let ziel = san(s.datei); const da1 = da.find(f => f.name === ziel);
      if (da1 && +da1.size === d.blob.size) { s.driveId = da1.id; continue; }
      if (da1) { ziel = ziel.replace(/(\.[^.]*)?$/, `_${x.w.w.datum || heute()}$1`); s.dateiNeu = ziel; }
      const da2 = da.find(f => f.name === ziel);
      s.driveId = da2 ? da2.id : await Drive.upload(ziel, 'application/pdf', d.blob, dir);
      if (ziel !== s.datei) s.dateiNeu = ziel;
      await DB.put('gefahrstoffe', n);
    }
    p = plan(inhalt, n, wi);
    Busy.text('Abgleich: Excel schreiben und hochladen …');
    const blob = await GefXlsx.schreiben(w, { ...p, logo: await logoVon(n, inhalt) });
    GefXlsx.lesen(await GefXlsx.oeffnen(blob));   // Gegenprobe: Ergebnis hat weiterhin den Aufbau der Vorlage
    if (sicherung) {
      const arch = await Drive.ensureFolder('Archiv', dir), z = new Date();
      await Drive.upload(name.replace(/\.xlsx$/i, '') + `_Stand_${heute()}_${String(z.getHours()).padStart(2, '0')}${String(z.getMinutes()).padStart(2, '0')}.xlsx`, GefXlsx.MIME, sicherung, arch);
    }
    const driveId = await Drive.upload(name, GefXlsx.MIME, blob, dir, (n.excel && n.excel.driveId) || undefined);
    const kk = await DB.get('kunden', k.id) || k;
    await DB.put('dateien', { ...basis, id: n.basisId, blob, stand: Date.now() });
    basisCache.delete(n.id);
    n.excel = { driveId, name, mod: (await Drive.meta(driveId, 'modifiedTime')).modifiedTime };
    n.ergebnis = { zahlen: p.zahlen, zeilen: p.res.map(x => ({ datei: x.s.dateiNeu || x.s.datei, name: x.w ? x.w.w.name : '', vorgang: x.vorgang, text: x.text, geaendert: x.geaendert || [] })), offen: p.offen.map(r => r.name) };
    n.ablage = { pfad: `${await Dateien.kundenPfad(kk)}/${ORDNER}/${name}`, ordnerId: dir };
    n.status = 'synchronisiert'; n.syncAm = new Date().toISOString();
    await DB.put('gefahrstoffe', n);
    // PDF nicht doppelt im Gerät halten, sie liegen jetzt in Drive
    for (const s of n.sdbs) if (s.driveId) await DB.del('dateien', s.id);
    return { id: driveId, kunde: api.kSchl(kk), kundeName: kk.name, form: n.form, datei: name, driveId, ordnerId: dir, datum: n.datum, produkte: p.zahlen.produkte, offen: p.zahlen.offen, uebertragen: n.syncAm };
  }

  // ---------- Ansichten ----------
  const VG = { neu: ['ok', 'neu'], aktualisiert: ['ok', 'aktualisiert'], aktuell: ['', 'unverändert aktuell'], aelter: ['', 'älter, nicht übernommen'], doppelt: ['', 'doppelt, nicht übernommen'], pruefen: ['warn', 'bitte prüfen'], abgelehnt: ['warn', 'abgelehnt'], aus: ['', 'nicht übernehmen'] };
  const badge = v => `<span class="badge ${VG[v][0]}">${VG[v][1]}</span>`;
  const auf = new Set();   // aufgeklappte SDB
  const views = { async gef(arg) { return String(arg || '').startsWith('ba~') ? GefBa.ansicht(arg.slice(3)) : arg && !arg.startsWith('-') ? vorgang(arg) : uebersicht(arg); } };
  const zeile = (n, t) => `<div class="lrow"><a href="#gef/${e(n.id)}"><span class="grow">${t}</span>${Pflicht.badge(n)}<span class="badge ${n.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[n.status]}</span></a>${Vorgang.wegKnopf('gefWeg', n.id)}</div>`;
  const zeileDrive = (x, t) => `<div class="lrow gefdr"><a href="https://drive.google.com/file/d/${e(x.driveId)}/view" target="_blank" rel="noopener"><span class="grow">${t}</span><span class="badge ok">in Drive ↗</span></a>
    <button type="button" class="btn" data-act="gefFort" data-id="${e(x.driveId)}" data-kunde="${e(x.kunde)}" data-busy="Verzeichnis wird geladen">Fortschreiben</button>${GefBa.knopf(x.driveId, x.kunde)}${Vorgang.wegKnopf('gefWeg', x.id)}</div>`;
  async function start(kundeId) {
    const v = (await DB.setting('gefVorlagen')) || {};
    const k = f => Menue.kachel(kundeId ? `data-act="gefNeu" data-form="${f}" data-id="${e(kundeId)}" ${v[f] ? '' : 'disabled'}` : 'data-act="gefErstKunde"', 'flasche', 'Neu: ' + FORM[f], !kundeId ? 'zuerst Kunde wählen' : f === 'lang' ? '18 Spalten, Zusatzdaten, Protokoll' : '9 Spalten, ein Blatt');
    return `${v.lang && v.kurz ? '' : `<div class="hint">${v.lang || v.kurz ? 'Eine der beiden Vorlagen fehlt im Gerät.' : 'Die Excel-Vorlagen sind noch nicht im Gerät. Mit Netz einmal laden, danach geht es auch offline.'}<br><button type="button" class="btn" data-act="gefVorlagen" data-busy="Vorlagen werden aus Drive geladen" style="margin-top:6px">Vorlagen laden</button></div>`}
      <div class="mkacheln">${k('lang')}${k('kurz')}
      ${kundeId ? Menue.kachel('label', 'laden', 'Excel einlesen', 'vorhandenes Verzeichnis ergänzen', `<input type="file" accept=".xlsx" hidden data-gefexcel="${e(kundeId)}">`) : Menue.kachel('data-act="gefErstKunde"', 'laden', 'Excel einlesen', 'zuerst Kunde wählen')}</div>`;
  }
  async function uebersicht(arg) {
    const ans = await DB.setting('ansicht'), weg = new Set([...((ans && ans.ausgeblendet.kunden) || []), ...(((ans && ans.ausgeblendet.geloescht) || []).map(x => x.key))]);
    const alle = await DB.all('kunden'), kunden = alle.filter(k => !weg.has(api.kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de')), kn = Object.fromEntries(alle.map(k => [k.id, k.name]));
    const gem = Wf.fest() || await DB.setting('kdKunde'), wahl = kunden.some(k => k.id === gem) ? gem : '';
    const opt = (t, nr) => kunden.filter(k => k.typ === t).map(k => `<option value="${e(k.id)}" ${k.id === wahl ? 'selected' : ''}>${e(k.name)}${nr ? ` (${e(k.nr)})` : ''}</option>`).join('');
    const eintr = await listeHtml(null, kn), karten = await start(wahl);
    const neu = () => `
      <div class="card"><label class="f"><span>1. Kunde</span><select id="gefKunde" data-pf="P" ${Wf.fest() && wahl === Wf.fest() ? 'disabled' : ''}><option value="">bitte wählen</option>
        ${Vorgang.kundenGruppe('ASD-Kunden (myASI)', opt('asd', true))}${Vorgang.kundenGruppe('Individual-Kunden', opt('ind'))}</select></label>${Vorgang.kundenLeer(kunden, alle)}
        <p class="mut">2. Gefahrstoffverzeichnis neu anlegen oder vorhandenes einlesen. 3. Sicherheitsdatenblätter (PDF) dazugeben, prüfen, speichern.</p></div>
      ${karten}`;
    const liste = () => `
      <div class="list card">${eintr || '<span class="mut">keine</span>'}</div>
      ${eintr ? '<p class="mut">Entfernen nimmt den Eintrag nur aus der App. Dateien in Drive bleiben.</p>' : ''}`;
    return Menue.seite('gef', arg, 'Gefahrstoffe', [
      { id: 'neu', symbol: 'plus', titel: 'Neues Verzeichnis', klein: 'anlegen oder Excel einlesen', haupt: 1, html: neu },
      { id: 'liste', symbol: 'flasche', titel: 'Verzeichnisse', klein: 'öffnen und fortschreiben', marke: (eintr.match(/class="lrow/g) || []).length, html: liste },
      { href: '#ba', symbol: 'blatt', titel: 'Betriebs&shy;anweisungen', klein: 'je Gefahrstoff', wenn: Desktop.istDesk() }]);
  }
  async function listeHtml(k, kn) {
    const lokal = (await DB.all('gefahrstoffe')).filter(n => !k || n.kundeId === k.id), dr = (await eintraege()).filter(x => !k || x.kunde === api.kSchl(k));
    // je Datei ein Eintrag: ein Vorgang im Gerät geht vor, übertragene stehen als Datei in Drive
    const inArbeit = lokal.filter(n => n.status !== 'synchronisiert'), drIds = new Set(dr.map(x => x.driveId));
    const t = (name, form, d, z = '') => `${k ? '' : e(name) + '<br>'}<span class="${k ? '' : 'mut'}">${FORM[form]} · ${api.datumDE(d)}${z}</span>`;
    return [...inArbeit.map(n => ({ d: '9' + n.erstellt, h: zeile(n, t(kn ? kn[n.kundeId] || '?' : '', n.form, n.datum, ` · ${n.sdbs.length} SDB`)) })),
      ...lokal.filter(n => n.status === 'synchronisiert' && !(n.excel && drIds.has(n.excel.driveId))).map(n => ({ d: n.syncAm, h: zeile(n, t(kn ? kn[n.kundeId] || '?' : '', n.form, n.datum)) })),
      ...dr.map(x => ({ d: x.uebertragen, h: zeileDrive(x, t(x.kundeName, x.form, x.datum, ` · ${x.produkte} Produkte${x.offen ? `, ${x.offen} mit offenen Angaben` : ''}`)) }))]
      .sort((a, b) => b.d.localeCompare(a.d)).slice(0, 60).map(x => x.h).join('');
  }
  async function kundenBlock(k) {
    if (!k) return '';
    const h = await listeHtml(k), n = (h.match(/class="lrow/g) || []).length;
    return `<details class="card" id="kGef"><summary class="btn"><b>Gefahrstoffe (${n})</b></summary><div class="list card">${h || '<span class="mut">keine</span>'}</div>${await start(k.id)}</details>`;
  }

  async function vorgang(id) {
    const n = await DB.get('gefahrstoffe', id); if (!n) return '<p>Verzeichnis nicht gefunden.</p>';
    const k = await DB.get('kunden', n.kundeId) || {};
    const kopf = `<h2>Gefahrstoffverzeichnis</h2><p class="mut">${e(k.name || '')} · ${e(kundeArt(k))}</p>
      <div class="card"><span class="badge">${FORM[n.form]}</span> <span class="badge ${n.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[n.status]}</span> ${Pflicht.badge(n)}${n.status !== 'entwurf' ? Pflicht.kasten(n) : ''}</div>`;
    if (n.status === 'synchronisiert') return kopf + ergebnis(n, k);
    const inhalt = await inhaltVon(n), p = plan(inhalt, n, await wissen()), z = p.zahlen, fest = n.status === 'bereit', dis = fest ? 'disabled' : '';
    const felder = BETRIEB[n.form], listen = inhalt.listen;
    const offene = [...inhalt.zeilen.filter(r => r.name && felder.some(([f]) => !r[f])).map(r => ({ r })), ...p.res.filter(x => x.vorgang === 'neu').map(x => ({ r: { ...x.w.w, id: 'neu' } }))];
    const eing = (key, f, t, w) => `<label class="f"><span>${t}</span><input type="text" list="gef_${f}" data-gefb="${f}" ${f === 'bezug' ? '' : 'data-pf="G"'} data-key="${e(key)}" value="${e(w)}" ${dis}></label>`;
    const fehlt = offene.filter(({ r }) => felder.some(([f]) => !r[f] && !(n.betrieb[bKey(r)] || {})[f])).length;
    return `${kopf}
      <div class="card"><p>${n.vorhanden ? `Vorhandene Excel${n.excel ? ` „${e(n.excel.name)}“` : ''}: ${inhalt.zeilen.length} Produkt(e). Aufbau und Formatierung bleiben erhalten.` : 'Neue Excel aus der hinterlegten Vorlage.'}</p>
        <label class="f"><span>Unternehmen</span><input type="text" data-gefk="unternehmen" value="${e(n.kopf.unternehmen)}" ${dis}></label>
        <label class="f"><span>Standort</span><input type="text" data-gefk="standort" value="${e(n.kopf.standort)}" ${dis}></label>
        <label class="f"><span>Verantwortlich im Betrieb</span><input type="text" data-gefk="verantwortlich" value="${e(n.kopf.verantwortlich)}" ${dis}></label>
        ${n.form === 'lang' ? `<label class="f"><span>Fachkundige Person / SiFa</span><input type="text" data-gefk="sifa" value="${e(n.kopf.sifa || '')}" ${dis}></label>` : ''}</div>
      <h3>Sicherheitsdatenblätter (${n.sdbs.length})</h3>
      ${fest ? '' : `<div class="card" ${n.sdbs.length ? '' : 'data-pf="G" data-pfleer="1"'} id="gefPdfWahl"><p><label class="btn ye">PDF auswählen<input type="file" accept="application/pdf,.pdf" multiple hidden data-gefsdb="${e(n.id)}"></label>
        ${k.driveFolderId ? `<button type="button" class="btn" data-act="gefOrdner" data-id="${e(n.id)}" data-busy="Kundenordner wird gelesen">Neue aus dem Kundenordner</button>` : ''}</p>
        <p class="mut">Mehrere auf einmal möglich. Die App liest sie im Gerät aus. „Kundenordner“ holt PDF aus ${ORDNER}, die im Verzeichnis noch nicht genannt sind.</p></div>`}
      ${z.pruefen ? `<div class="hint"><span class="badge warn">Bitte prüfen</span> ${z.pruefen} Sicherheitsdatenblatt/-blätter werden erst nach Klärung übernommen.</div>` : ''}
      <div class="list card">${p.res.map(x => sdbZeile(x, n, inhalt, dis)).join('') || '<span class="mut">Noch keine. Bitte PDF auswählen.</span>'}</div>
      ${offene.length ? `<h3>Betriebliche Angaben</h3><div class="card">
        <p class="mut">Diese Angaben stehen nicht im Sicherheitsdatenblatt und kommen vom Betrieb. Leer gelassene Felder werden in der Excel als fehlend markiert. Noch offen: ${fehlt} von ${offene.length}.</p>
        ${felder.map(([f]) => `<datalist id="gef_${f}">${listen[f].map(x => `<option value="${e(x)}">`).join('')}</datalist>`).join('')}
        ${!fest && offene.length > 1 ? `<div class="gefb alle"><b>Für alle leeren Felder</b><div class="gefbf">${felder.map(([f, t]) => `<label class="f"><span>${t}</span><input type="text" list="gef_${f}" data-gefalle="${f}"></label>`).join('')}<button type="button" class="btn" data-act="gefAlle" data-id="${e(n.id)}">Eintragen</button></div></div>` : ''}
        <details ${offene.length <= 3 ? 'open' : ''}><summary class="btn">Je Produkt eintragen (${offene.length}) ${Pflicht.sum('G')}</summary>${offene.map(({ r }) => { const b = n.betrieb[bKey(r)] || {}; return `<div class="gefb"><b>${e(r.name)}</b><div class="gefbf">${felder.map(([f, t]) => r[f] ? `<div class="f"><span class="mut">${t}</span><div>${e(r[f])}</div></div>` : eing(bKey(r), f, t, b[f] || '')).join('')}</div></div>`; }).join('')}</details></div>` : ''}
      <h3>Abschluss</h3>
      <div class="card"><p>${zusammen(z)}</p>
        ${n.form === 'lang' ? '<p class="mut">Zusatzdaten (Lagerklasse, WGK, UN-Nr., Flammpunkt, Arbeitsplatzgrenzwert) füllt die App aus dem Sicherheitsdatenblatt, sonst aus TRGS 510 und TRGS 900. Die Quelle steht in der Spalte Bemerkung.</p>' : ''}
        ${await Logo.wahl(k, n.logo, 'data-geflogo', dis)}
        ${fest ? `<p><button type="button" class="btn" data-act="gefOeffnen" data-id="${e(n.id)}">Wieder öffnen und bearbeiten</button></p>`
          : `<p><button type="button" class="btn ye" data-act="gefAbschluss" data-id="${e(n.id)}">Speichern &amp; abgleichen</button></p><p class="mut">Hochgeladen werden nur dieses Verzeichnis und die neuen Sicherheitsdatenblätter nach ${ORDNER}.${n.vorhanden ? ' Der bisherige Stand kommt vorher in den Unterordner Archiv.' : ''}</p>`}
        <p><button type="button" class="btn" data-act="gefExcel" data-id="${e(n.id)}">Excel herunterladen (Vorschau)</button>
          <button type="button" class="btn del" data-act="gefWeg" data-id="${e(n.id)}" style="margin-left:8px">Aus der App entfernen</button></p></div>`;
  }
  const zusammen = z => `${z.geprueft} Sicherheitsdatenblatt/-blätter geprüft: ${z.neu} neu, ${z.aktualisiert} aktualisiert, ${z.aktuell} unverändert${z.aelter ? `, ${z.aelter} älter oder doppelt` : ''}${z.abgelehnt ? `, ${z.abgelehnt} abgelehnt` : ''}${z.pruefen ? `, <b>${z.pruefen} zu prüfen</b>` : ''}. Verzeichnis danach: ${z.produkte} Produkt(e), ${z.offen} mit offenen betrieblichen Angaben.`;
  function sdbZeile(x, n, inhalt, dis) {
    const s = x.s, w = x.w && x.w.w, hin = s.erg.hinweise || [], offen = s.erg.gueltig ? offenVon(s) : [];
    if (!w) return `<div class="lrow fremd"><span class="grow">${e(s.datei)}<br><span class="mut">${e(x.text)}</span></span>${badge(x.vorgang)}${dis ? '' : `${s.erg.hand ? `<button type="button" class="btn" data-act="gefHand" data-id="${e(n.id)}" data-sdb="${e(s.id)}">Von Hand eintragen</button>` : ''}${Vorgang.wegKnopf('gefSdbWeg', n.id, 'Entfernen', `data-sdb="${e(s.id)}"`)}`}</div>`;
    const feld = ([f, t]) => {
      if (n.form === 'kurz' && NUR_LANG.includes(f)) return '';
      const neu = x.vorgang === 'aktualisiert' && x.zeile && norm(x.zeile[f]) !== norm(w[f]) && w[f], v = f === 'datum' ? w[f] : w[f];
      const pf = f === 'name' ? 'data-pf="P"' : f === 'h' && !w.clp ? 'data-pf="G"' : '', ein = WAHL[f] ? `<select data-geff="${f}" data-sdb="${e(s.id)}" ${dis}>${['', ...WAHL[f]].map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>` : `<input type="${f === 'datum' ? 'date' : 'text'}" ${pf} data-geff="${f}" data-sdb="${e(s.id)}" value="${e(v)}" ${dis}>`;
      return `<label class="f"><span>${t}${s.korr && f in s.korr ? ' · geändert' : ''}${neu ? ` · bisher: ${e(f === 'datum' ? GefXlsx.de(x.zeile[f]) : x.zeile[f] || 'leer')}` : ''}</span>${ein}</label>`;
    };
    const erg = ergaenzen(x.w.r, null).felder;
    return `<details class="gefsdb" data-sdb="${e(s.id)}" ${auf.has(s.id) || x.vorgang === 'pruefen' ? 'open' : ''}><summary><span class="grow">${e(w.name || s.datei)}<br><span class="mut">${e([w.hersteller, stand(w), w.clp].filter(Boolean).join(' · '))}</span></span>${Pflicht.sum('PG')}${badge(x.vorgang)}</summary>
      ${x.text ? `<p>${e(x.text)}</p>` : ''}
      ${hin.length ? `<ul class="mut">${hin.map(h => `<li>${e(h)}</li>`).join('')}</ul>` : ''}
      <div class="gefbf">${SDBFELD.map(feld).join('')}</div>
      ${n.form === 'lang' && Object.keys(erg).length ? `<p class="mut">Zusatzdaten: ${e([erg.lgk && 'Lagerklasse ' + erg.lgk, erg.wgk, erg.un, erg.flamm && `Flammpunkt ${erg.flamm} °C`, erg.agw && 'Arbeitsplatzgrenzwert vorhanden'].filter(Boolean).join(' · ') || 'keine')}</p>` : ''}
      ${dis ? '' : `<label class="f"><span>Zuordnung</span><select data-gefzu="${e(s.id)}"><option value="">automatisch${x.zeile ? `: ${e(x.zeile.id || x.zeile.name)}` : ''}</option><option value="neu" ${s.zu === 'neu' ? 'selected' : ''}>als neues Produkt aufnehmen</option><option value="aus" ${s.zu === 'aus' ? 'selected' : ''}>nicht übernehmen</option>${inhalt.zeilen.map(r => `<option value="${r.z}" ${s.zu === String(r.z) ? 'selected' : ''}>${e([r.id, r.name].filter(Boolean).join(' '))}</option>`).join('')}</select></label>
      <p>${offen.length ? `<button type="button" class="btn ye" data-act="gefOk" data-id="${e(n.id)}" data-sdb="${e(s.id)}">Geprüft, so übernehmen</button> ` : ''}<button type="button" class="btn" data-act="gefPdf" data-sdb="${e(s.id)}">PDF ansehen</button> ${Vorgang.wegKnopf('gefSdbWeg', n.id, 'Entfernen', `data-sdb="${e(s.id)}"`)}</p>`}
      <p class="mut">Datei: ${e(s.datei)}</p></details>`;
  }
  function ergebnis(n, k) {
    const r = n.ergebnis || { zahlen: {}, zeilen: [], offen: [] };
    return `<div class="card"><p>${zusammen(r.zahlen)}</p><p style="overflow-wrap:anywhere">Ablage: ${e(n.ablage.pfad)}</p>
        ${Dateien.bereitHtml()}
        <p><a class="btn ye" href="https://drive.google.com/file/d/${e(n.excel.driveId)}/view" target="_blank" rel="noopener">Excel öffnen</a>
          <button type="button" class="btn" data-act="gefExcel" data-id="${e(n.id)}">Herunterladen</button>
          ${navigator.canShare ? `<button type="button" class="btn" data-act="dateiTeilen" data-busy="Datei wird zum Teilen geladen" data-id="${e(n.excel.driveId)}" data-name="${e(n.excel.name)}" data-mime="${GefXlsx.MIME}">Teilen</button>` : ''}
          <a class="btn" href="#dateien/${e(k.id)}~${e(n.ablage.ordnerId)}">Ordner beim Kunden</a></p>
        <p><button type="button" class="btn" data-act="gefFort" data-id="${e(n.excel.driveId)}" data-kunde="${e(k.id ? api.kSchl(k) : '')}" data-busy="Verzeichnis wird geladen">Fortschreiben (neue Sicherheitsdatenblätter)</button> ${k.id ? GefBa.knopf(n.excel.driveId, api.kSchl(k), 'Betriebsanweisungen anfordern') : ''}</p></div>
      ${r.zeilen.length ? `<h3>Sicherheitsdatenblätter</h3><div class="list card">${r.zeilen.map(x => `<div class="lrow fremd"><span class="grow">${e(x.name || x.datei)}<br><span class="mut">${e([x.text, x.geaendert.length ? 'Geändert: ' + x.geaendert.join(', ') : ''].filter(Boolean).join(' ') || x.datei)}</span></span>${badge(x.vorgang)}</div>`).join('')}</div>` : ''}
      ${r.offen.length ? `<h3>Offene betriebliche Angaben (${r.offen.length})</h3><div class="card"><p>${r.offen.map(e).join('; ')}</p><p class="mut">In der Excel eintragen oder über „Fortschreiben“ ergänzen.</p></div>` : ''}
      <p>${Vorgang.wegKnopf('gefWeg', n.id, 'Aus der App entfernen')}</p>`;
  }

  // ---------- Knöpfe ----------
  async function oeffneDrive(kundeSchl, driveId) {
    if (!navigator.onLine) { api.toast('Braucht Netz, die Excel liegt in Drive.', 4000); return; }
    const k = (await DB.all('kunden')).find(x => api.kSchl(x) === kundeSchl); if (!k) { api.toast('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.', 5000); return; }
    const da = (await DB.all('gefahrstoffe')).find(n => n.status !== 'synchronisiert' && n.excel && n.excel.driveId === driveId);
    if (da) { location.hash = 'gef/' + da.id; return; }   // angefangene Fortschreibung fortsetzen
    await Drive.signIn(true);
    const m = await Drive.meta(driveId, 'id,name,modifiedTime,trashed'); if (m.trashed) throw new Error('Die Excel liegt in Drive im Papierkorb.');
    const blob = await Drive.blob(driveId), w = await GefXlsx.oeffnen(blob);
    const n = await anlegen(k, w.form, blob, { driveId, mod: m.modifiedTime, name: m.name });
    location.hash = 'gef/' + n.id;
  }
  async function aktion(t) {
    if (await GefBa.aktion(t)) return true;
    const id = t.dataset.id, sid = t.dataset.sdb;
    switch (t.dataset.act) {
      case 'gefErstKunde': { const kid = await Pflicht.ohneKunde('#gefKunde', 'Neues Verzeichnis'); if (kid) { await DB.setting('kdKunde', kid); await api.render(); } return true; }
      case 'gefVorlagen': {
        if (!navigator.onLine) { api.toast('Braucht Netz.'); return true; }
        await Drive.signIn(true); Drive.cacheLeeren();
        const v = await vorlagenLaden(); await Sdb.laden();
        api.toast(v.lang && v.kurz ? 'Beide Vorlagen sind im Gerät.' : `Nicht gefunden in myASI/${[...MODUL, VORL].join('/')}: Gefahrstoffverzeichnis … ${v.lang ? 'kurz' : v.kurz ? 'lang' : 'lang und kurz'}.xlsx`, 6000);
        api.render(); return true;
      }
      case 'gefNeu': {
        const form = t.dataset.form, k = await DB.get('kunden', id), v = ((await DB.setting('gefVorlagen')) || {})[form]; if (!k || !v) return true;
        const lokal = (await DB.all('gefahrstoffe')).find(n => n.kundeId === id && n.form === form && !n.vorhanden && n.status !== 'synchronisiert');
        if (lokal) { api.toast('Angefangenes Verzeichnis geöffnet.'); location.hash = 'gef/' + lokal.id; return true; }
        const da = (await eintraege()).find(x => x.kunde === api.kSchl(k) && x.form === form); Busy.aus();
        if (da) {
          const w = await Vorgang.dialog('Verzeichnis vorhanden', `Für ${k.name} gibt es schon ein Verzeichnis (${FORM[form]}, ${da.produkte} Produkte). Neue Sicherheitsdatenblätter werden dort ergänzt.`, [['fort', 'Fortschreiben', 'ye'], ['ab', 'Abbrechen']]);
          if (w === 'fort') await Busy.lauf('Verzeichnis wird geladen …', () => oeffneDrive(da.kunde, da.driveId));
          return true;
        }
        const n = await anlegen(k, form, v.blob, null); location.hash = 'gef/' + n.id; return true;
      }
      case 'gefFort': await oeffneDrive(t.dataset.kunde, id); return true;
      case 'gefOrdner': {
        if (!navigator.onLine) { api.toast('Braucht Netz.'); return true; }
        await Drive.signIn(true);
        const n = await DB.get('gefahrstoffe', id), k = await DB.get('kunden', n.kundeId), dir = await Drive.findFolder(ORDNER, k.driveFolderId);
        const inhalt = await inhaltVon(n), genannt = new Set([...inhalt.zeilen.map(r => r.datei), ...n.sdbs.map(s => s.datei)].map(s => norm(s).toLowerCase()));
        const fs = (dir ? await Drive.list(`'${dir}' in parents and mimeType='application/pdf' and trashed=false`, 'files(id,name,size)', 'name') : []).filter(f => !genannt.has(norm(f.name).toLowerCase()));
        if (!fs.length) { api.toast(`Keine weiteren PDF in ${ORDNER}.`, 5000); return true; }
        const l = []; for (const f of fs) { Busy.text(`Lade ${l.length + 1} von ${fs.length} aus Drive …`); l.push({ name: f.name, driveId: f.id, blob: await Drive.blob(f.id) }); }
        await sdbLesen(id, l); api.render(); return true;
      }
      case 'gefOk': if (!werte((await DB.get('gefahrstoffe', id)).sdbs.find(s => s.id === sid)).w.name) { api.toast('Bitte zuerst den Produktnamen eintragen.', 5000); return true; } await aendern(id, n => { n.sdbs.find(s => s.id === sid).ok = true; }); api.render(); return true;
      case 'gefHand': await aendern(id, n => { const s = n.sdbs.find(s => s.id === sid); s.erg = { ...s.erg, gueltig: true, name: '', hersteller: '', artikel: '', version: '', datum: '', recht: '', signal: '', ghs: [], clp: [], h: [], cmr: 'Unklar', cas: [], zusatz: {}, offen: ['Produktname', 'Hersteller/Lieferant', 'SDB-Datum', 'CLP-Einstufung', 'Signalwort'], hinweise: ['PDF ohne lesbaren Text, Angaben von Hand übertragen'] }; }); auf.add(sid); api.render(); return true;
      case 'gefSdbWeg': { Busy.aus(); if (!confirm('Dieses Sicherheitsdatenblatt aus dem Vorgang nehmen?')) return true; await aendern(id, n => { n.sdbs = n.sdbs.filter(s => s.id !== sid); }); await DB.del('dateien', sid); api.render(); return true; }
      case 'gefPdf': { const d = await DB.get('dateien', sid); if (!d) { api.toast('PDF ist nicht mehr im Gerät.'); return true; } const u = URL.createObjectURL(new Blob([d.blob], { type: 'application/pdf' })); if (!window.open(u, '_blank')) api.speichern(d.blob, d.dateiname); setTimeout(() => URL.revokeObjectURL(u), 60000); return true; }
      case 'gefAlle': {
        const w = {}; for (const i of document.querySelectorAll('[data-gefalle]')) if (norm(i.value)) w[i.dataset.gefalle] = norm(i.value);
        if (!Object.keys(w).length) { api.toast('Bitte oben zuerst einen Wert eintragen.'); return true; }
        const keys = [...document.querySelectorAll('[data-gefb]')].filter(i => !norm(i.value) && w[i.dataset.gefb]).map(i => [i.dataset.key, i.dataset.gefb]);
        await aendern(id, n => { for (const [k, f] of keys) (n.betrieb[k] = n.betrieb[k] || {})[f] = w[f]; }); api.render(); return true;
      }
      case 'gefAbschluss': {
        await kette;
        const n = await DB.get('gefahrstoffe', id); if (!n || n.status !== 'entwurf') return true;
        const inhalt = await inhaltVon(n), p = plan(inhalt, n, await wissen()), z = p.zahlen; Busy.aus();
        if (await Logo.fehlt(n.logo && !inhalt.logo, await DB.get('kunden', n.kundeId))) return true;
        if (!p.wirkung && n.sdbs.length) { await Vorgang.meldung('Nichts zu speichern', 'Keines der Sicherheitsdatenblätter führt zu einer Änderung. Das Verzeichnis ist aktuell.'); return true; }
        const hin = [z.pruefen && { t: `${z.pruefen} Sicherheitsdatenblatt/-blätter sind noch zu prüfen und werden nicht übernommen`, z: 'details.gefsdb[open]' }], neuP = p.res.filter(x => x.w && ['neu', 'aktualisiert'].includes(x.vorgang) && !x.w.w.clp && !x.w.w.h);
        const luecken = [!p.res.length && !p.wirkung && { s: 'G', t: 'Mindestens ein Sicherheitsdatenblatt', z: '#gefPdfWahl', halt: true }, neuP.length && { s: 'G', t: `Einstufung (H-Sätze): ${neuP.map(x => x.w.w.name).join(', ')}`, z: `details[data-sdb="${neuP[0].s.id}"] [data-geff=h]` },
          p.fehlt && { s: 'G', t: `Arbeitsbereich oder Mengenbereich bei ${p.fehlt} Produkt(en), nur vom Betrieb`, z: '[data-gefb].pflicht' }].filter(Boolean);
        if (!(await Pflicht.fragen('Gefahrstoffverzeichnis', luecken, { hin, kunde: await DB.get('kunden', n.kundeId), folge: luecken.some(x => x.halt) ? undefined : 'Fehlendes ist in der Excel als fehlend markiert. Das Verzeichnis bleibt in der Übersicht als unvollständig markiert und lässt sich ergänzen.' }))) return true;
        await Vorgang.abschliessen({ was: 'Gefahrstoffverzeichnis', sync: () => api.sync({ art: 'gefahrstoff', id }), render: api.render, toast: api.toast,
          angekommen: async () => ((await DB.get('gefahrstoffe', id)) || {}).status === 'synchronisiert',
          setzen: async () => { if (n.kopf.sifa) await DB.setting('gefSifa', n.kopf.sifa); await aendern(id, x => { x.pfOffen = Pflicht.vermerk(luecken); x.status = 'bereit'; }); } });
        return true;
      }
      case 'gefOeffnen': await aendern(id, n => { if (n.status === 'bereit') n.status = 'entwurf'; }); api.render(); return true;
      case 'gefExcel': {
        await kette;
        const n = await DB.get('gefahrstoffe', id), k = await DB.get('kunden', n.kundeId), d = await DB.get('dateien', n.basisId);
        if (n.status === 'synchronisiert') { api.speichern(d.blob, dateiname(n, k)); return true; }
        const w = await GefXlsx.oeffnen(d.blob), inhalt = GefXlsx.lesen(w);
        api.speichern(await GefXlsx.schreiben(w, { ...plan(inhalt, n, await wissen()), logo: await logoVon(n, inhalt) }), 'VORSCHAU_' + dateiname(n, k)); return true;
      }
      case 'gefWeg': {
        await kette;
        const n = await DB.get('gefahrstoffe', id), x = (await eintraege()).find(y => y.id === id || (n && n.status === 'synchronisiert' && n.excel && y.driveId === n.excel.driveId));
        if (!n && !x) { api.render(); return true; }
        const k = n && await DB.get('kunden', n.kundeId), imDrive = !!x || n.status === 'synchronisiert';
        if (!Vorgang.entfernenOk({ was: `Gefahrstoffverzeichnis (${k ? k.name : x ? x.kundeName : '?'})`, imDrive, ueberall: true, zusatz: n && n.vorhanden && !imDrive ? 'Die vorhandene Excel in Drive bleibt unverändert.' : '' })) return true;
        if (x) { const w = (await DB.setting('gefWeg')) || {}; w[x.id] = new Date().toISOString(); await DB.setting('gefWeg', w); }
        const lokal = n ? [n] : (await DB.all('gefahrstoffe')).filter(y => y.status === 'synchronisiert' && y.excel && y.excel.driveId === x.driveId);
        for (const y of lokal) { for (const d of await DB.byIndex('dateien', 'besuch', y.id)) await DB.del('dateien', d.id); await DB.del('gefahrstoffe', y.id); }
        api.toast(imDrive ? 'Aus der App entfernt. Für die anderen Geräte bitte noch abgleichen.' : 'Aus der App entfernt.', 5000);
        if (n && location.hash === '#gef/' + id) { location.hash = 'gef'; return true; }
        await api.render(); return true;
      }
    }
    return false;
  }
  function init(a) {
    api = a; GefBa.init(a);
    const sicher = f => f.catch(err => { console.error(err); api.toast(err.message || String(err), 7000); });
    document.addEventListener('toggle', ev => { const d = ev.target; if (d.matches && d.matches('details.gefsdb')) auf[d.open ? 'add' : 'delete'](d.dataset.sdb); }, true);
    document.addEventListener('change', ev => {
      const t = ev.target, id = api.aktuell().arg; if (!t.matches) return;
      if (t.id === 'gefKunde') { DB.setting('kdKunde', t.value).then(() => api.render()); return; }
      if (t.matches('[data-geflogo]')) return void sicher(aendern(id, n => { n.logo = t.checked; }));
      if (t.matches('[data-gefk]')) return void sicher(aendern(id, n => { n.kopf[t.dataset.gefk] = norm(t.value); }));
      if (t.matches('[data-gefb]')) return void sicher(aendern(id, n => { (n.betrieb[t.dataset.key] = n.betrieb[t.dataset.key] || {})[t.dataset.gefb] = norm(t.value); }));
      if (t.matches('[data-geff]')) return void sicher(aendern(id, n => { const s = n.sdbs.find(s => s.id === t.dataset.sdb); auf.add(s.id); const alt = werte(s).w; (s.korr = s.korr || {})[t.dataset.geff] = norm(t.value); if (['name', 'hersteller'].includes(t.dataset.geff)) { const a = bKey(alt), b = bKey(werte(s).w); if (n.betrieb[a] && a !== b) { n.betrieb[b] = n.betrieb[a]; delete n.betrieb[a]; } } }).then(() => api.render()));
      if (t.matches('[data-gefzu]')) return void sicher(aendern(id, n => { const s = n.sdbs.find(s => s.id === t.dataset.gefzu); s.zu = t.value || undefined; auf.add(s.id); }).then(() => api.render()));
      if (t.matches('[data-gefsdb]') && t.files.length) { const l = [...t.files].map(f => ({ name: f.name, blob: f })); return void sicher(Busy.lauf('Sicherheitsdatenblätter werden gelesen …', () => sdbLesen(t.dataset.gefsdb, l)).then(() => api.render())); }
      if (t.matches('[data-gefexcel]') && t.files.length) {
        const f = t.files[0]; return void sicher(Busy.lauf('Excel wird eingelesen …', async () => {
          const k = await DB.get('kunden', t.dataset.gefexcel), blob = new Blob([await f.arrayBuffer()], { type: GefXlsx.MIME }), w = await GefXlsx.oeffnen(blob);
          const n = await anlegen(k, w.form, blob, { driveId: null, mod: null, name: f.name }); location.hash = 'gef/' + n.id;
        }));
      }
    });
  }
  return { schl, gleich, produkte, views, aktion, init, kundenBlock, abgleich, uebersicht: uebersichtAbgleichen, vorlagenLaden, _test: { plan, abgleichen, lagerklasse, vergleich, ergaenzen } };
})();
