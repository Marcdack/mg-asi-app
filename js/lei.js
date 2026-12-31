// Leistung (Marco 23.12.2026): tatsächliche Arbeitszeiten zu einem Abrechnungsfall zusammenfassen, gegen den ASD-Leistungskatalog
// prüfen und freigeben. Nur ASD-Kunden. Die App schreibt nie nach myASI: Aus der Freigabe wird ein Auftrag „leistung-erfassen“,
// den Claude erst nach Marcos ausdrücklichem Ja im Chat in myASI einträgt.
// Regeln (Marco 13.12.2026): ein Abrechnungsfall = eine Leistungsnummer, mehrere Arbeitsblöcke = ein Eintrag mit der Summe. Zeiten werden
// nie erfunden, gekürzt oder verteilt; über 8 Std. am Tag und Wochenenden werden nur angezeigt.
// Der Katalog mit den Prüfregeln liegt in Drive (myASI/_app/leistungskatalog.json), nicht im öffentlichen Repo. Bereits abgerechnete
// Leistungen stehen in myASI/_app/leistungen_myasi.json (von Claude lesend aus myASI erstellt).
const Lei = (() => {
  let api;
  const LISTE = 'leistungen.json', FORMAT = 'mg-asi-leistungen/1';
  const KATALOG = 'leistungskatalog.json', KFORMAT = 'mg-asi-leistungskatalog/1';
  const HISTORIE = 'leistungen_myasi.json', HFORMAT = 'mg-asi-leistungen-myasi/1';
  const TAGE_OFFEN = 60;   // so weit zurück werden erfasste Zeiten ohne Leistung angeboten
  const e = s => api.e(s);
  const tagVon = d => d.toLocaleDateString('sv-SE');
  const heute = () => tagVon(new Date());
  const hhmm = iso => iso ? new Date(iso).toTimeString().slice(0, 5) : '';
  const zahl = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const min = t => { const m = /^(\d{2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const stdText = s => { const v = parseFloat(String(s ?? '').replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
  // Minuten eines Arbeitsblocks: aus Beginn und Ende, sonst aus der eingetragenen Dauer
  const blockMin = b => { const a = min(b.von), z = min(b.bis); return a != null && z != null ? Math.max(0, z - a) : a != null || z != null ? 0 : stdText(b.std) * 60; };
  const rund = m => Math.round(m / 60 * 100) / 100;
  const stunden = L => rund((L.bloecke || []).reduce((s, b) => s + blockMin(b), 0));
  const letzterTag = L => (L.bloecke || []).map(b => b.datum).filter(Boolean).sort().pop() || '';
  const datumVon = L => L.datum || letzterTag(L);
  const tage = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  // ---------- Daten aus Drive ----------
  const katalog = () => DB.setting('leiKatalog');
  const historie = () => DB.setting('leiHistorie');
  const liste = async () => (await DB.setting('leiListe')) || { format: FORMAT, eintraege: [] };
  const eintrag = (kat, nr) => (kat && kat.leistungen.find(x => x.nr === +nr)) || null;
  async function ladeDatei(name, format, key, appDir) {
    const f = await Drive.findFile(name, appDir);
    if (!f) return;
    const j = await Drive.readJson(f.id);
    if (j.format !== format) throw new Error(`${name}: unbekanntes Format.`);
    await DB.setting(key, j);
  }
  async function stammLaden(appDir) {
    await ladeDatei(KATALOG, KFORMAT, 'leiKatalog', appDir);
    await ladeDatei(HISTORIE, HFORMAT, 'leiHistorie', appDir);
  }
  // Alle Leistungen: dieses Gerät, ergänzt um die freigegebenen der anderen Geräte
  async function alle() {
    const lokal = await DB.all('leistungen'), ids = new Set(lokal.map(x => x.id));
    return [...lokal, ...(await liste()).eintraege.filter(x => !ids.has(x.id))];
  }
  const hole = async id => (await DB.get('leistungen', id)) || (await liste()).eintraege.find(x => x.id === id) || null;
  const auftragVon = L => L.auftragId ? Desktop.auftragZu('leistung-erfassen', 'leistung', L.id, L.auftragId) : null;
  async function stand(L) {
    if (L.status === 'entwurf') return { k: 'entwurf', t: 'Entwurf', c: '' };
    if (L.status === 'bereit') return { k: 'bereit', t: 'gespeichert, wartet auf Abgleich', c: '' };
    const a = await auftragVon(L), s = a && a.status;
    return s === 'erledigt' ? { k: s, t: 'in myASI erfasst', c: 'ok', a } : s === 'klaerung' ? { k: s, t: 'Klärung nötig', c: 'warn', a }
      : s === 'in-arbeit' ? { k: s, t: 'Claude arbeitet daran', c: '', a } : { k: 'offen', t: 'freigegeben, noch nicht in myASI', c: '', a };
  }

  // Freigegebene Stunden, die im Stundenkonto aus myASI (Datenstand der Kundenliste) noch nicht abgezogen sind
  async function vorgemerkt(liste) {
    const l = [];
    for (const y of (liste || await alle()).filter(y => y.status !== 'entwurf')) l.push({ y, s: await stand(y) });
    return k => l.filter(({ y, s }) => y.kundeId === k.id && (s.k !== 'erledigt' || String(s.a.bearbeitet || '').slice(0, 10) > String(k.stand || '').slice(0, 10))).reduce((n, { y }) => n + stunden(y), 0);
  }

  // ---------- Zeiten aus anderen Modulen ----------
  // Schlüssel aus Kundennummer und Beginn, damit dieselbe Begehung im Gerät und aus Drive nur einmal zählt
  async function quellen() {
    const kunden = Object.fromEntries((await DB.all('kunden')).filter(k => k.typ === 'asd').map(k => [k.id, k])), out = new Map();
    const dazu = (art, kundeId, datum, von, bis, text, extra) => {
      const k = kunden[kundeId];
      if (!k || !von || !bis || !datum) return;
      const uhr = t => min(t) != null ? t : hhmm(t), key = [art, k.nr, min(von) != null ? datum + ' ' + von : new Date(von).toISOString()].join('|');
      if (!out.has(key)) out.set(key, { key, art, kundeId, kundeName: k.name, datum, von: uhr(von), bis: uhr(bis), text, ...extra });
    };
    for (const b of await DB.all('besuche')) if (b.status !== 'erfassung') dazu('begehung', b.kundeId, b.datum, b.beginn, b.ende, 'Begehung' + (b.anlass ? ` (${b.anlass})` : ''), { anlass: b.anlass || '', kp: b.teilnehmer || '' });
    const d = await DB.setting('driveBegehungen');
    for (const x of (d && d.liste) || []) if (x.kunde.typ === 'asd') dazu('begehung', 'asd-' + x.kunde.nr, x.datum, x.beginn, x.ende, 'Begehung' + (x.anlass ? ` (${x.anlass})` : ''), { anlass: x.anlass || '' });
    for (const p of await DB.all('pruefungen')) if (p.status !== 'erfassung') dazu('pruefung', p.kundeId, p.datum, p.beginn, p.ende, p.teil === 'regal' ? 'Regalprüfung' : 'Leiterprüfung', { nr: +((p.leistung || {}).nr) || 0 });
    // ASA-Sitzungen erst mit Protokoll, vorher sind es nur geplante Zeiten. Den Speicher gibt es erst mit dem ASA-Modul.
    for (const s of await DB.all('sitzungen').catch(() => [])) if (s.stufe === 'protokoll' && s.status !== 'entwurf') dazu('asa', s.kundeId, s.datum, s.beginn, s.ende, 'ASA-Sitzung', { anlass: 'ASA-Sitzung' });
    // Prüfungen und Sitzungen, die auf einem anderen Gerät erfasst wurden (Übersichten aus Drive), Kunde als „asd-<Nr>“
    for (const p of ((await DB.setting('friQuellen')) || {}).pruefungen || []) if (p.kunde.typ === 'asd') dazu('pruefung', 'asd-' + p.kunde.nr, p.datum, p.beginn, p.ende, p.teil === 'regal' ? 'Regalprüfung' : 'Leiterprüfung', { nr: p.leistungNr });
    for (const s of await Asa.protokolleDrive()) dazu('asa', s.kunde, s.datum, s.beginn, s.ende, 'ASA-Sitzung', { anlass: 'ASA-Sitzung' });
    return [...out.values()].sort((a, b) => (b.datum + b.von).localeCompare(a.datum + a.von));
  }
  async function quellenOffen(kundeId) {
    const benutzt = new Set((await alle()).flatMap(L => (L.bloecke || []).map(b => b.quelle)).filter(Boolean)), weg = await Desktop.entfernt('leistungszeiten');
    return (await quellen()).filter(q => !benutzt.has(q.key) && !weg.has(q.key) && (!kundeId || q.kundeId === kundeId) && tage(q.datum, heute()) <= TAGE_OFFEN);
  }
  const blockAus = q => ({ id: DB.id('z'), datum: q.datum, von: q.von, bis: q.bis, std: '', was: q.text, quelle: q.key });

  // ---------- Prüfung gegen den Katalog ----------
  // Ergebnis: [Stufe, Text]; r = verhindert die Freigabe, a = bitte prüfen, n = Hinweis
  async function pruefen(L) {
    const out = [], r = (t, z = '[data-leif=nr]') => out.push(['r', t, z]), a = t => out.push(['a', t]), n = t => out.push(['n', t]);
    const kat = await katalog(), hist = await historie(), k = await DB.get('kunden', L.kundeId);
    const x = eintrag(kat, L.nr), R = (x && x.regeln) || {}, std = stunden(L), datum = datumVon(L), H = heute();
    if (!kat) r('Leistungskatalog ist nicht im Gerät. Mit Netz einmal „Katalog laden“.');
    else if (!L.nr) r('Leistungsnummer fehlt.');
    else if (!x) r(`Leistungsnummer ${L.nr} steht nicht im Katalog.`);
    if (!k || k.typ !== 'asd') r('Leistungen gibt es nur für ASD-Kunden.');
    if (!std) r('Arbeitszeit fehlt. Abgerechnet wird nur tatsächlicher Aufwand.', L.bloecke && L.bloecke.length ? '[data-leib=von]' : '[data-act=leiZeit]');
    if (!(L.bem || '').trim()) r('ASD-Bemerkung fehlt.', '[data-leif=bem]');
    if (datum && datum > H) r('Leistungsdatum liegt in der Zukunft.', '[data-leif=datum]');

    // Arbeitsblöcke für sich und gegen alle anderen Leistungen (auch andere Kunden)
    const andere = (await alle()).filter(y => y.id !== L.id);
    const name = y => `${y.nr || 'ohne Nummer'} ${y.kundeName || ''}`.trim() + (y.status === 'entwurf' ? ' (Entwurf)' : '');
    const fremd = andere.flatMap(y => (y.bloecke || []).map(b => ({ b, y })));
    const eigene = L.bloecke || [], tageSumme = {};
    eigene.forEach((b, i) => {
      const wo = `Zeit ${i + 1}`, von = min(b.von), bis = min(b.bis), zb = f => `[data-block="${b.id}"] [data-leib=${f}]`;
      if (!b.datum) { r(`${wo}: Datum fehlt.`, zb('datum')); return; }
      if (b.datum > H) r(`${wo}: Datum liegt in der Zukunft.`, zb('datum'));
      if ((von == null) !== (bis == null)) r(`${wo}: Beginn und Ende gehören zusammen, sonst nur die Dauer eintragen.`, zb('bis'));
      else if (von != null && bis <= von) r(`${wo}: Ende liegt nicht nach dem Beginn.`, zb('bis'));
      else if (!blockMin(b)) r(`${wo}: Dauer fehlt.`, zb('std'));
      const ueber = (c, d) => c.datum === d.datum && min(c.von) != null && min(c.bis) != null && min(d.von) != null && min(d.bis) != null && min(c.von) < min(d.bis) && min(d.von) < min(c.bis);
      eigene.slice(i + 1).forEach((c, j) => { if ((b.quelle && b.quelle === c.quelle) || ueber(b, c)) r(`${wo} und Zeit ${i + j + 2} überschneiden sich.`, zb('von')); });
      const f = fremd.find(({ b: c }) => (b.quelle && b.quelle === c.quelle) || ueber(b, c));
      if (f) r(`${wo} (${api.datumDE(b.datum)}) steckt schon in Leistung ${name(f.y)}. Dieselbe Zeit darf nur einmal abgerechnet werden.`, zb('von'));
      tageSumme[b.datum] = (tageSumme[b.datum] || 0) + blockMin(b);
    });
    for (const [t, m] of Object.entries(tageSumme)) {
      const g = rund(m + fremd.filter(({ b }) => b.datum === t).reduce((s, { b }) => s + blockMin(b), 0));
      if (g > 8) a(`Am ${api.datumDE(t)} sind insgesamt ${zahl(g)} Std. erfasst, mehr als 8 Std. am Tag.`);
      if ([0, 6].includes(new Date(t + 'T12:00').getDay())) a(`Der ${api.datumDE(t)} ist ein ${new Date(t + 'T12:00').getDay() ? 'Samstag' : 'Sonntag'}.`);
    }

    // Regeln der Leistungsnummer
    if (x) {
      if (R.vorOrtPflicht && !L.vo) r(`${x.nr} setzt einen Besuch vor Ort voraus.`, '[data-leif=vo]');
      if (R.kontaktPflicht && !L.kk) r(`${x.nr} setzt einen Kundenkontakt voraus.`, '[data-leif=kk]');
      if ((R.vorOrtPflicht || R.kontaktPflicht) && !(L.kp || '').trim()) a('Kontaktperson fehlt.');
      const gr = k && k.gruppe, rahmen = R.std || (R.stdGruppe && R.stdGruppe[gr]);
      if (R.stdGruppe && !rahmen) a(`Zeitrahmen nicht prüfbar, Betriebsgruppe (K oder B) des Kunden ist nicht bekannt.`);
      if (rahmen && std && !R.anteilVorOrt) {
        const [u, o] = rahmen, wer = R.std ? '' : ` beim ${gr}-Kunden`;
        if (std > o) a(`${x.nr}: üblich${wer} sind ${zahl(u)} bis ${zahl(o)} Std. Den Mehraufwand in der Bemerkung begründen.`);
        else if (std < u) a(`${x.nr}: ${zahl(std)} Std. liegen unter dem üblichen Rahmen${wer} (${zahl(u)} bis ${zahl(o)} Std.). Nur die tatsächliche Zeit abrechnen, nicht aufrunden.`);
      }
      const vorOrt = andere.filter(y => y.kundeId === L.kundeId && (eintrag(kat, y.nr) || {}).vorOrt);
      if (R.spaetererTag) for (const t of Object.keys(tageSumme)) {
        const y = vorOrt.find(y => y.bloecke.some(b => b.datum === t));
        if (y) r(`${x.nr} gilt nur für Dokumentation an einem anderen Tag als der Beratung. Am ${api.datumDE(t)} gibt es schon ${name(y)}.`);
      }
      if (x.vorOrt && !R.gfb && Object.keys(tageSumme).length > 1 && eintrag(kat, 1212)) a('Die Zeiten liegen an mehreren Tagen. Reine Dokumentation an einem späteren Tag gehört unter 1212.');
      if (R.anteilVorOrt && std) {
        const bezug = vorOrt.filter(y => datum && datumVon(y) <= datum && tage(datumVon(y), datum) <= 31).sort((p, q) => datumVon(q).localeCompare(datumVon(p)))[0];
        const max = Math.max(R.std ? R.std[1] : 0, bezug ? stunden(bezug) * R.anteilVorOrt[1] : 0);
        if (!bezug) a(`${x.nr} gehört zu einer Leistung vor Ort. In der App ist dazu in den letzten 31 Tagen keine erfasst.`);
        if (std > max + 0.001) a(`${x.nr}: üblich sind ${R.std ? `${zahl(R.std[0])} bis ${zahl(R.std[1])} Std. bzw. ` : ''}${R.anteilVorOrt.map(v => Math.round(v * 100)).join(' bis ')} % der Zeit vor Ort.`);
      }
      if (x.hinweis) n(`${x.nr}: ${x.hinweis}`);
      if (R.erst && k && k.gfb && +k.gfb.anzahl > 0) a(`${x.nr} ist die Erstbeurteilung, in myASI stehen aber schon ${k.gfb.anzahl} GfB. Neubeurteilung 1602 prüfen.`);

      // Doppelabrechnung: in der App und, soweit bekannt, in myASI. Dieselbe Nummer am selben Tag ist zulässig, wenn es verschiedene
      // Fälle sind (z. B. GfB Büro und GfB Fahrbetrieb), deshalb nur bei gleicher Bemerkung ein Fehler.
      const norm = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const gleich = andere.filter(y => y.kundeId === L.kundeId && +y.nr === x.nr && datumVon(y) === datum);
      if (gleich.some(y => norm(y.bem) === norm(L.bem))) r(`Dieselbe Leistung mit gleicher Bemerkung ist für ${api.datumDE(datum)} schon vorbereitet.`);
      else if (gleich.length) a(`${x.nr} ist für ${api.datumDE(datum)} schon einmal vorbereitet. Nur richtig, wenn es ein anderer Fall ist.`);
      const h = hist && k && hist.kunden[k.nr], hl = (h && h.leistungen) || [];
      if (hl.some(y => +y.nr === x.nr && y.datum === datum)) a(`${x.nr} vom ${api.datumDE(datum)} steht schon in myASI. Nur richtig, wenn es ein anderer Fall ist, sonst Doppelabrechnung.`);
      const nah = R.gfb && datum && hl.filter(y => (eintrag(kat, y.nr) || { regeln: {} }).regeln.gfb && Math.abs(tage(y.datum, datum)) < 365).sort((p, q) => q.datum.localeCompare(p.datum))[0];
      if (nah && !(+nah.nr === x.nr && nah.datum === datum)) a(`GfB-Leistung ${nah.nr} wurde laut myASI am ${api.datumDE(nah.datum)} abgerechnet. Doppelabrechnung ausschließen.`);
      n(!h ? 'Früher in myASI abgerechnete Leistungen dieses Kunden sind der App nicht bekannt. Geprüft wurde nur gegen Leistungen aus der App.'
        : `Geprüft gegen myASI, Stand ${api.datumDE(h.stand || hist.stand)}${h.vollstaendig ? '' : ': bekannt sind nur die letzten Leistungen des Kunden'}.`);
    }
    if (k) {
      if (k.gesperrt) a('Der Kunde ist in myASI gesperrt.');
      if (k.nichtInListe) a('Der Kunde steht nicht mehr in der myASI-Kundenliste.');
      if (k.kontingent && k.kontingent.stdAS != null && std) {
        // Offene Freigaben und alles, was nach dem Datenstand eingetragen wurde, sind im Saldo noch nicht enthalten
        const offen = (await vorgemerkt(andere))(k);
        const rest = Math.round((+k.kontingent.stdAS - offen - std) * 100) / 100;
        if (rest < 0) a(`Stundenkonto danach ${zahl(rest)} Std. (Datenstand ${k.stand ? api.datumDE(String(k.stand).slice(0, 10)) : 'unbekannt'}). ${k.kontingent.ueberziehungsantrag ? 'Ein Überziehungsantrag ist in myASI vermerkt, Umfang prüfen.' : 'Überziehungsantrag 9200 prüfen.'}`);
      }
    }
    const rang = { r: 0, a: 1, n: 2 };
    return out.sort((p, q) => rang[p[0]] - rang[q[0]]);
  }
  const prHtml = l => {
    const f = l.filter(x => x[0] === 'r').length, w = l.filter(x => x[0] === 'a').length;
    return `<p><b>${f ? `${f} Punkt${f > 1 ? 'e' : ''} vor der Freigabe klären` : w ? 'Freigabe möglich, bitte Hinweise prüfen' : 'Keine Auffälligkeiten'}</b></p>` +
      l.map(([s, t]) => `<div class="leipr"><span class="badge ${s === 'r' ? 'warn' : s === 'a' ? 'ind' : ''}">${s === 'r' ? 'Fehler' : s === 'a' ? 'prüfen' : 'Hinweis'}</span><span>${e(t)}</span></div>`).join('');
  };

  // Vorschläge für die Leistungsnummer aus der Beschreibung (Stichworte im Katalog)
  function vorschlaege(kat, text) {
    const t = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim() + ' ';
    if (!kat || t.length < 4) return [];
    return kat.leistungen.map(x => ({ x, p: (x.suche || []).filter(s => t.includes(s.startsWith('=') ? ` ${s.slice(1)} ` : s)).reduce((s, w) => s + w.length, 0) }))
      .filter(y => y.p).sort((a, b) => b.p - a.p).slice(0, 4).map(y => y.x);
  }
  const vorschlagHtml = (kat, L) => {
    const v = vorschlaege(kat, L.bem).filter(x => x.nr !== +L.nr);
    return v.length ? `<p class="mut">Vorschlag aus der Beschreibung, bitte fachlich prüfen:</p><p class="leivor">${v.map(x => `<button type="button" class="btn" data-act="leiNr" data-nr="${x.nr}">${x.nr} ${e(x.name)}</button>`).join('')}</p>` : '';
  };

  // ---------- Vorgänge ----------
  async function neu(kundeId, key) {
    const k = await DB.get('kunden', kundeId), kat = await katalog();
    if (!k || k.typ !== 'asd') throw new Error('Leistungen gibt es nur für ASD-Kunden.');
    const L = { id: DB.id('lei'), kundeId: k.id, kundeNr: k.nr, kundeName: k.name, status: 'entwurf', nr: '', datum: '', bloecke: [], kp: '', bem: '', vo: false, kk: false, erstellt: new Date().toISOString() };
    const q = key && (await quellenOffen(k.id)).find(x => x.key === key);
    if (q) {
      Object.assign(L, { bloecke: [blockAus(q)], bem: q.text, vo: true, kk: true, kp: q.kp || '' });
      const nr = q.nr || (kat && kat.anlass && kat.anlass[q.anlass]);
      if (eintrag(kat, nr)) L.nr = +nr;
    }
    await DB.put('leistungen', L);
    return L;
  }
  let kette = Promise.resolve();   // Änderungen nacheinander speichern
  function aendern(id, fn) {
    const lauf = kette.then(async () => {
      const L = await DB.get('leistungen', id);
      if (!L) throw new Error('Leistung nicht gefunden.');
      fn(L); L.geaendert = new Date().toISOString();
      await DB.put('leistungen', L);
      return L;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }

  // ---------- Ansichten ----------
  const views = {
    async lei(arg) {
      if (!arg || arg.startsWith('-')) return uebersicht(arg);
      if (arg.startsWith('neu~')) {
        const [, kid, ...rest] = arg.split('~');
        const L = await neu(kid, rest.join('~'));
        location.replace('#lei/' + L.id);
        return '<p class="mut">Wird angelegt …</p>';
      }
      return detail(arg);
    }
  };
  const wegKnopf = id => Vorgang.wegKnopf('leiLoeschen', id);
  async function zeile(L, mitKunde) {
    const s = await stand(L), x = eintrag(await katalog(), L.nr), d = datumVon(L);
    const t = `${L.nr || 'ohne Nummer'}${x ? ' ' + e(x.name) : ''}`;
    return `<div class="lrow"><a href="#lei/${e(L.id)}"><span class="grow">${mitKunde ? `${e(L.kundeName)}<br><span class="mut">${t} · ${d ? api.datumDE(d) : 'ohne Datum'} · ${zahl(stunden(L))} Std.</span>` : `${t}<br><span class="mut">${d ? api.datumDE(d) : 'ohne Datum'} · ${zahl(stunden(L))} Std.</span>`}</span><span class="badge ${s.c}">${s.t}</span></a>${wegKnopf(L.id)}</div>`;
  }
  const sortiert = l => l.sort((a, b) => (datumVon(b) || '9').localeCompare(datumVon(a) || '9') || b.erstellt.localeCompare(a.erstellt));
  const sichtbare = async () => { const weg = await Desktop.entfernt('leistungen'); return sortiert((await alle()).filter(L => !weg.has(L.id))); };
  const quelleZeile = (q, mitKunde) => `<div class="lrow"><a href="#lei/neu~${e(q.kundeId)}~${encodeURIComponent(q.key)}"><span class="grow">${mitKunde ? e(q.kundeName) + '<br>' : ''}<span class="${mitKunde ? 'mut' : ''}">${e(q.text)} · ${api.datumDE(q.datum)} · ${q.von} bis ${q.bis} (${zahl(rund(blockMin(q)))} Std.)</span></span><span class="badge">vorbereiten</span></a>${Vorgang.wegKnopf('leiZeitWeg', q.key)}</div>`;
  const katalogHinweis = kat => kat ? '' : '<div class="hint">Der Leistungskatalog ist noch nicht im Gerät. Mit Netz einmal laden, danach geht die Prüfung auch offline.<br><button type="button" class="btn" data-act="leiKatalog" data-busy="Leistungskatalog wird geladen" style="margin-top:6px">Katalog laden</button></div>';

  async function uebersicht(arg) {
    const ans = await DB.setting('ansicht'), a = (ans && ans.ausgeblendet) || {};
    const weg = new Set([...(a.kunden || []), ...(a.geloescht || []).map(x => x.key)]);
    const alleK = (await DB.all('kunden')).filter(k => k.typ === 'asd'), kunden = alleK.filter(k => !weg.has(api.kSchl(k))).sort((x, y) => x.name.localeCompare(y.name, 'de'));
    const gemerkt = Wf.fest() || await DB.setting('leiKunde'), wahl = kunden.some(k => k.id === gemerkt) ? gemerkt : '';
    const kat = await katalog(), offen = await quellenOffen(), l = await sichtbare();
    const monate = new Map();
    for (const L of l) { const m = (datumVon(L) || '').slice(0, 7); if (!monate.has(m)) monate.set(m, []); monate.get(m).push(L); }
    const mName = m => m ? new Date(m + '-15').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : 'Ohne Datum';
    const bloecke = [];
    for (const [m, ls] of monate) {
      const frei = ls.filter(L => L.status !== 'entwurf'), summe = x => zahl(Math.round(x.reduce((s, L) => s + stunden(L), 0) * 100) / 100);
      bloecke.push(`<h3>${mName(m)} <span class="mut">${summe(frei)} Std. freigegeben${frei.length < ls.length ? `, ${summe(ls.filter(L => L.status === 'entwurf'))} Std. im Entwurf` : ''}</span></h3><div class="list card">${(await Promise.all(ls.map(L => zeile(L, true)))).join('')}</div>`);
    }
    const kopf = `<div class="hint">Tatsächliche Zeiten zusammenstellen, gegen den Leistungskatalog prüfen, freigeben. Nach myASI trägt Claude eine Leistung erst nach deinem Ja im Chat ein.</div>`;
    const ind = Wf.fest() && !alleK.some(k => k.id === Wf.fest());
    const neuHtml = () => ind ? '<div class="card"><p>Leistungen für myASI gibt es nur bei ASD-Kunden. Der Kunde des Workflows ist ein Individual-Kunde.</p></div>' : `${kopf}${katalogHinweis(kat)}
      <div class="card"><label class="f"><span>ASD-Kunde</span><select id="leiKunde" data-pf="P" ${Wf.fest() && wahl === Wf.fest() ? 'disabled' : ''}><option value="">bitte wählen</option>${kunden.map(k => `<option value="${e(k.id)}" ${k.id === wahl ? 'selected' : ''}>${e(k.name)} (${e(k.nr)})</option>`).join('')}</select></label>${Vorgang.kundenLeer(kunden, alleK, 'ASD-Kunden')}
        <p>${wahl ? `<a class="btn ye" href="#lei/neu~${e(wahl)}">Neue Leistung</a>` : '<button type="button" class="btn" data-act="leiErstKunde">Neue Leistung</button>'}</p></div>`;
    const zeiten = () => `<div class="list card">${offen.map(q => quelleZeile(q, true)).join('') || '<span class="mut">keine</span>'}</div>
        <p class="mut">Begehungen aller Geräte und Prüfungen dieses Geräts aus den letzten ${TAGE_OFFEN} Tagen. „Entfernen“, wenn die Zeit nicht oder schon direkt in myASI abgerechnet wurde.</p>`;
    const liste = () => `${bloecke.join('') || '<div class="list card"><span class="mut">keine</span></div>'}`;
    const katHtml = () => `<div class="card">
        ${kat ? `<p class="mut">Stand ${api.datumDE(kat.stand)}. ${e(kat.quelle || '')}</p><table class="kv"><tbody>${kat.leistungen.map(x => `<tr><td>${x.nr}</td><td>${e(x.name)}${x.regelText ? `<div class="mut">${e(x.regelText)}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
        <p><button type="button" class="btn" data-act="leiKatalog" data-busy="Leistungskatalog wird geladen">Katalog neu laden</button></p></div>`;
    return Menue.seite('lei', arg, 'Leistung', [
      { id: 'neu', symbol: 'plus', titel: 'Neue Leistung', klein: 'ASD-Kunde wählen', haupt: 1, html: neuHtml },
      { id: 'zeiten', symbol: 'uhr', titel: 'Erfasste Zeiten', klein: 'noch ohne Leistung', marke: offen.length, html: zeiten },
      { id: 'liste', symbol: 'liste', titel: 'Leistungen', klein: 'nach Monat', marke: l.length, html: liste },
      { id: 'katalog', symbol: 'buch', titel: 'Leistungskatalog', klein: kat ? 'Stand ' + api.datumDE(kat.stand) : 'noch nicht geladen', html: katHtml }], kopf);
  }

  async function detail(id) {
    const L = await hole(id);
    if (!L) return '<p>Leistung nicht gefunden.</p>';
    const k = await DB.get('kunden', L.kundeId) || {}, kat = await katalog(), s = await stand(L);
    const zu = L.status !== 'entwurf', dis = zu ? 'disabled' : '', offen = zu ? [] : await quellenOffen(L.kundeId), x = eintrag(kat, L.nr);
    const kp = (k.ansprechListe || []).map(p => p.name).filter(Boolean);
    const block = (b, i) => { const fest = min(b.von) != null && min(b.bis) != null; return `<div class="leiz" data-block="${e(b.id)}">
      <div class="row"><b class="grow">Zeit ${i + 1}: <span data-leidauer>${zahl(rund(blockMin(b)))} Std.</span></b>${b.quelle ? '<span class="badge">aus der Erfassung</span>' : ''}${zu ? '' : `<button type="button" class="btn del" data-act="leiZeitRaus" data-id="${e(b.id)}">Entfernen</button>`}</div>
      <div class="leiz-f"><label class="f"><span>Datum</span><input type="date" data-pf="P" data-leib="datum" value="${e(b.datum)}" max="${heute()}" ${dis}></label>
        <label class="f"><span>Beginn</span><input type="time" data-leib="von" value="${e(b.von)}" ${dis}></label>
        <label class="f"><span>Ende</span><input type="time" data-leib="bis" value="${e(b.bis)}" ${dis}></label>
        <label class="f"><span>oder Dauer in Std.</span><input type="text" inputmode="decimal" ${blockMin(b) ? '' : 'data-pf="P"'} data-leib="std" value="${e(fest ? '' : b.std)}" placeholder="${fest ? 'aus Beginn/Ende' : 'z. B. 1,5'}" ${zu || fest ? 'disabled' : ''}></label></div>
      <label class="f"><span>Was wurde gemacht (nur für dich)</span><input type="text" data-leib="was" value="${e(b.was)}" ${dis}></label></div>`; };
    return `<h2>Leistung</h2>
      <p class="mut"><a href="#kunde/${e(L.kundeId)}">${e(L.kundeName)}</a> · ASD-Kunde ${e(L.kundeNr)}${k.gruppe ? ` · ${e(k.gruppe)}-Kunde` : ''}${k.kontingent && k.kontingent.stdAS != null ? ` · Std. AS ${e(zahl(k.kontingent.stdAS))}` : ''}</p>
      <div class="card"><span class="badge ${s.c}">${s.t}</span>${s.a && s.a.ergebnis && s.a.ergebnis.text ? `<p>${e(s.a.ergebnis.text)}</p>` : ''}</div>
      ${katalogHinweis(kat)}
      <h3>1. Arbeitszeiten</h3>
      <div class="card">${(L.bloecke || []).map(block).join('') || '<p class="mut">Noch keine Zeit eingetragen.</p>'}
        ${zu ? '' : `${offen.map(q => `<button type="button" class="btn leiq" data-act="leiQuelle" data-key="${e(q.key)}">+ ${e(q.text)} ${api.datumDE(q.datum)}, ${q.von} bis ${q.bis}</button>`).join('')}
        <p><button type="button" class="btn" data-act="leiZeit" ${(L.bloecke || []).length ? '' : 'data-pf="P" data-pfleer="1"'}>+ Zeit eintragen</button></p>`}
        <p><b>Summe: <span id="leiSumme">${zahl(stunden(L))}</span> Std.</b> <span class="mut">Mehrere Zeiten zum selben Fall ergeben einen Eintrag.</span></p></div>
      <h3>2. Leistung</h3>
      <div class="card">
        <label class="f"><span>ASD-Bemerkung (Tätigkeit in Stichworten, geht nach myASI)</span><textarea data-pf="P" data-leif="bem" rows="3" ${dis}>${e(L.bem)}</textarea></label>
        <div id="leiVor">${zu ? '' : vorschlagHtml(kat, L)}</div>
        <label class="f"><span>Leistungsnummer</span><select data-pf="P" data-leif="nr" ${dis}><option value="">bitte wählen</option>${((kat && kat.leistungen) || []).map(y => `<option value="${y.nr}" ${y.nr === +L.nr ? 'selected' : ''}>${y.nr} ${e(y.name)}</option>`).join('')}${L.nr && !x ? `<option value="${e(L.nr)}" selected>${e(L.nr)}</option>` : ''}</select></label>
        <p class="mut" id="leiRegel">${e((x && x.regelText) || '')}</p>
        <label class="f"><span>Leistungsdatum</span><input type="date" data-pf="P" data-leif="datum" value="${e(datumVon(L))}" max="${heute()}" ${dis}></label>
        <p class="mut">Vorbelegt mit dem letzten Arbeitstag, änderbar.</p>
        <label class="f"><span>Kontaktperson beim Kunden</span><input type="text" data-leif="kp" value="${e(L.kp)}" list="leiKp" ${dis}></label><datalist id="leiKp">${kp.map(p => `<option value="${e(p)}">`).join('')}</datalist>
        <label class="chk"><input type="checkbox" ${x && x.regeln && x.regeln.vorOrtPflicht ? 'data-pf="P"' : ''} data-leif="vo" ${L.vo ? 'checked' : ''} ${dis}> Besuch vor Ort hat stattgefunden</label>
        <label class="chk"><input type="checkbox" ${x && x.regeln && x.regeln.kontaktPflicht ? 'data-pf="P"' : ''} data-leif="kk" ${L.kk ? 'checked' : ''} ${dis}> Kundenkontakt hat stattgefunden</label></div>
      <h3>3. Prüfung</h3>
      <div class="card" id="leiPr" aria-live="polite">${s.k === 'erledigt' ? '<p class="mut">Bereits in myASI erfasst.</p>' : prHtml(await pruefen(L))}</div>
      <h3>Abschluss</h3>
      <div class="card">
        ${L.status === 'entwurf' ? `<p><button type="button" class="btn ye" data-act="leiAbschluss" data-id="${e(L.id)}">Speichern &amp; abgleichen</button></p>
          <p class="mut">Gibt diese Leistung frei und legt einen Auftrag an Claude an. In myASI steht sie erst nach deinem Ja im Chat.</p>`
          : s.k === 'erledigt' ? '<p class="mut">Korrekturen bitte direkt in myASI, die App ändert dort nichts.</p>'
            : `<p><button type="button" class="btn" data-act="leiOeffnen" data-id="${e(L.id)}" data-busy="Freigabe wird zurückgezogen">Freigabe zurückziehen und bearbeiten</button></p>`}
        <p>${wegKnopf(L.id)}</p></div>`;
  }

  // Abschnitt im Kundendetail, nur ASD
  async function kundenBlock(k) {
    if (!k || k.typ !== 'asd') return '';
    const l = (await sichtbare()).filter(L => L.kundeId === k.id), q = await quellenOffen(k.id);
    const hist = await historie(), h = hist && hist.kunden[k.nr], kat = await katalog();
    return `<details class="card" id="kLei"><summary class="btn"><b>Leistungen (${l.length})</b></summary>
      <div class="list card">${(await Promise.all(l.map(L => zeile(L)))).join('') || '<span class="mut">keine in der App</span>'}</div>
      ${q.length ? `<h3>Erfasste Zeiten ohne Leistung</h3><div class="list card">${q.map(x => quelleZeile(x)).join('')}</div>` : ''}
      ${h && h.leistungen.length ? `<h3>Zuletzt in myASI abgerechnet</h3><table class="kv"><tbody>${h.leistungen.slice().sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 10).map(y => `<tr><td>${api.datumDE(y.datum)}</td><td>${e(y.nr)} ${e((eintrag(kat, y.nr) || {}).name || '')}${y.std ? ` · ${zahl(y.std)} Std.` : ''}</td></tr>`).join('')}</tbody></table>
        <p class="mut">Stand ${api.datumDE(h.stand || hist.stand)}${h.vollstaendig ? '' : ', nur die letzten Leistungen'}.</p>` : ''}
      <p><a class="btn pri" href="#lei/neu~${e(k.id)}">Neue Leistung</a></p></details>`;
  }

  // ---------- Abgleich (aus app.js) ----------
  const jsonBlob = o => new Blob([JSON.stringify(o, null, 2)], { type: 'application/json' });
  async function abgleich(appDir, nurId) {
    if (!nurId) await stammLaden(appDir);
    const offen = (await DB.all('leistungen')).filter(L => L.status === 'bereit' && (!nurId || L.id === nurId)), fertig = [];
    let i = 0;
    for (const roh of offen) {
      Busy.text(`Abgleich: Leistung ${++i} von ${offen.length} …`);
      const kat = await katalog(), x = eintrag(kat, roh.nr), pr = await pruefen(roh), jetzt = new Date().toISOString();
      // Auftrag an Claude: eine Datei je Leistung, bei erneuter Freigabe mit neuer Auftrags-ID überschrieben
      if (roh.auftragDatei && !(await Drive.aktiv(roh.auftragDatei))) roh.auftragDatei = null;
      const L = { ...roh, auftragId: roh.auftragId || DB.id('a') };
      await DB.put('leistungen', L);   // ID vor dem Hochladen merken, damit ein zweiter Versuch keinen zweiten Auftrag erzeugt
      const auftrag = { format: 'mg-asi-auftrag/1', id: L.auftragId, typ: 'leistung-erfassen', erstellt: jetzt, status: 'offen',
        kunde: { typ: 'asd', nr: L.kundeNr, myasiId: ((await DB.get('kunden', L.kundeId)) || {}).myasiId || null, name: L.kundeName },
        leistung: { id: L.id, nr: +L.nr, name: x ? x.name : '', datum: datumVon(L), stunden: stunden(L), kontaktperson: L.kp || '', asdBemerkung: L.bem, vorOrt: !!L.vo, kundenkontakt: !!L.kk,
          zeiten: L.bloecke.map(b => ({ datum: b.datum, von: b.von || '', bis: b.bis || '', stunden: rund(blockMin(b)), was: b.was || '' })) },
        pruefung: { am: jetzt, katalogStand: kat ? kat.stand : null, punkte: pr.map(([s, t]) => ({ stufe: s === 'r' ? 'Fehler' : s === 'a' ? 'prüfen' : 'Hinweis', text: t })) },
        hinweis: `${L.nr} ${x ? x.name : ''}, ${api.datumDE(datumVon(L))}, ${zahl(stunden(L))} Std.`,
        regeln: 'ASD-Kunde: nach myASI nur nach ausdrücklichem Ja im Chat, je Vorgang; die Freigabe in der App zählt nicht als Ja. Vorher in myASI die schon abgerechneten Leistungen des Kunden lesen und Doppelabrechnung ausschließen. Stunden genau wie angegeben, nichts runden, kürzen oder verteilen. Danach zurücklesen und abgleichen.',
        ergebnis: null };
      const ordner = L.auftragDatei ? null : await Drive.ensureFolder('auftraege', appDir);
      L.auftragDatei = await Drive.upload(`Auftrag_Leistung_${L.kundeNr.replace(/[\/\\:*?"<>|]/g, '_')}_${L.id}.json`, 'application/json', jsonBlob(auftrag), ordner, L.auftragDatei || undefined);
      await DB.put('leistungen', L);
      fertig.push({ ...L, status: 'synchronisiert', syncAm: new Date().toISOString() });
    }
    await uebersichtAbgleichen(appDir, fertig);
    for (const L of fertig) await DB.put('leistungen', L);
    if (fertig.length) await Desktop.auftraegeLaden(true);
    return fertig.length;
  }
  // Gemeinsame Liste der freigegebenen Leistungen lesen, eigene ergänzen (neu) oder zurückgezogene herausnehmen (weg).
  // Zurückgezogene Aufträge stehen in „zurueckgezogen“. Fehlt eine eigene Leistung, ohne dort zu stehen (zwei Geräte haben gleichzeitig
  // geschrieben), wird sie wieder ergänzt und nicht im Gerät gelöscht.
  const uebersichtAbgleichen = (appDir, neuE = [], weg = []) => Drive.wiederholen(() => uebersichtEinmal(appDir, neuE, weg));
  async function uebersichtEinmal(appDir, neuE, weg) {
    const x0 = await Drive.listeLesen(LISTE, appDir, { format: FORMAT, eintraege: [] }), l = x0.l;
    if (l.format !== FORMAT) throw new Error(`${LISTE}: unbekanntes Format.`);
    const zurueck = new Set([...(l.zurueckgezogen || []), ...weg.map(x => x.auftragId)]), da = new Set([...l.eintraege, ...neuE, ...weg].map(x => x.id));
    const eigene = (await DB.all('leistungen')).filter(L => L.status === 'synchronisiert');
    const dazu = [...neuE, ...eigene.filter(L => !da.has(L.id) && !zurueck.has(L.auftragId))];
    if (dazu.length || weg.length) {
      const ids = new Set([...dazu, ...weg].map(x => x.id));
      l.eintraege = [...l.eintraege.filter(x => !ids.has(x.id)), ...dazu];
      l.zurueckgezogen = [...zurueck];
      l.geaendert = new Date().toISOString();
      await Drive.listeSchreiben(LISTE, appDir, l, x0);
    }
    await DB.setting('leiListe', l);
    // Auf einem anderen Gerät zurückgezogen oder neu freigegeben: Stand der Liste gilt, eigene Entwürfe bleiben
    for (const L of eigene) {
      const x = l.eintraege.find(y => y.id === L.id);
      if (!x) await DB.del('leistungen', L.id); else if (x.syncAm !== L.syncAm) await DB.put('leistungen', x);
    }
  }
  // Freigabe zurückziehen: nur solange Claude die Leistung nicht bearbeitet. Liefert die Leistung oder null.
  async function zurueckziehen(id) {
    if (!navigator.onLine) { api.toast('Zurückziehen braucht Netz, damit die Leistung nicht trotzdem eingetragen wird.', 6000); return null; }
    await Drive.signIn(true);
    const appDir = await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId);
    await uebersichtAbgleichen(appDir);
    const L = await hole(id);
    if (!L) { api.toast('Diese Leistung wurde inzwischen auf einem anderen Gerät zurückgezogen.', 6000); api.render(); return null; }
    if (L.auftragDatei && await Drive.aktiv(L.auftragDatei)) {
      const c = await Desktop.auftraegeLaden(true), a = c.liste.find(x => x.id === L.auftragId);
      if (c.fehler) { api.toast('Der Stand der Aufträge ist gerade nicht vollständig lesbar. Bitte später noch einmal versuchen.', 6000); return null; }
      if (a && ['erledigt', 'in-arbeit'].includes(a.status)) { api.toast(a.status === 'erledigt' ? 'Die Leistung steht schon in myASI. Korrekturen bitte dort.' : 'Claude trägt die Leistung gerade ein. Bitte im Chat klären.', 7000); api.render(); return null; }
      const { geaendert, ...j } = await Drive.readJson(L.auftragDatei);
      await Drive.upload(null, 'application/json', jsonBlob({ ...j, status: 'zurueckgezogen', zurueckgezogen: new Date().toISOString() }), null, L.auftragDatei);
    }
    const neuL = { ...L, status: 'entwurf', auftragId: null, syncAm: null };
    await DB.put('leistungen', neuL);   // zuerst im Gerät sichern, dann aus der gemeinsamen Liste nehmen
    await uebersichtAbgleichen(appDir, [], [{ id, auftragId: L.auftragId }]);
    await Desktop.auftraegeLaden(true);
    return neuL;
  }

  // ---------- Eingaben und Knöpfe ----------
  async function auffrischen(L) {
    const setze = (id, h) => { const el = document.getElementById(id); if (el) el.innerHTML = h; };
    if (api.aktuell().arg !== L.id) return;
    const kat = await katalog(), x = eintrag(kat, L.nr);
    const pr = prHtml(await pruefen(L));
    setze('leiPr', pr); setze('leiSumme', zahl(stunden(L))); setze('leiVor', vorschlagHtml(kat, L)); setze('leiRegel', e((x && x.regelText) || ''));
    const rg = (x && x.regeln) || {}; for (const [f, an] of [['vo', rg.vorOrtPflicht], ['kk', rg.kontaktPflicht]]) { const el = document.querySelector(`[data-leif=${f}]`); if (el) el.dataset.pf = an ? 'P' : ''; }
    const d = document.querySelector('[data-leif=datum]'); if (d && document.activeElement !== d) d.value = datumVon(L);
    for (const b of L.bloecke) {
      const el = document.querySelector(`[data-block="${b.id}"]`); if (!el) continue;
      const fest = min(b.von) != null && min(b.bis) != null, s = el.querySelector('[data-leib=std]');
      el.querySelector('[data-leidauer]').textContent = `${zahl(rund(blockMin(b)))} Std.`;
      s.disabled = fest; s.dataset.pf = blockMin(b) ? '' : 'P'; s.placeholder = fest ? 'aus Beginn/Ende' : 'z. B. 1,5'; if (fest) s.value = '';
    }
  }
  async function eingabe(el) {
    const id = api.aktuell().arg, f = el.dataset.leif, b = el.dataset.leib;
    const L = await aendern(id, x => {
      if (x.status !== 'entwurf') throw new Error('Freigegebene Leistungen erst zurückziehen, dann bearbeiten.');
      if (b) {
        const z = x.bloecke.find(y => y.id === el.closest('[data-block]').dataset.block); if (!z) return;
        z[b] = el.value;
        if (min(z.von) != null && min(z.bis) != null) z.std = '';
      } else if (f === 'nr') x.nr = +el.value || '';
      else if (f === 'datum') x.datum = el.value === letzterTag(x) ? '' : el.value;   // leer = folgt dem letzten Arbeitstag
      else x[f] = el.type === 'checkbox' ? el.checked : el.value;
    });
    await auffrischen(L);
  }
  async function aktion(t) {
    const id = t.dataset.id;
    switch (t.dataset.act) {
      case 'leiErstKunde': { api.toast('Bitte zuerst den Kunden wählen.'); const s = document.getElementById('leiKunde'); if (s) s.focus(); return true; }
      case 'leiKatalog': {
        if (!navigator.onLine) { api.toast('Braucht Netz.'); return true; }
        await Drive.signIn(true);
        await stammLaden(await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId));
        const kat = await katalog();
        api.toast(kat ? `Leistungskatalog mit ${kat.leistungen.length} Nummern im Gerät.` : `Leistungskatalog in Drive nicht gefunden (myASI/${CONFIG.appDataFolder}/${KATALOG}).`, 5000);
        await api.render(); return true;
      }
      case 'leiZeitWeg': {
        if (!Vorgang.entfernenOk({ was: 'Diese erfasste Zeit', imDrive: true, ueberall: true, zusatz: 'Sie wird dann nicht mehr zur Abrechnung angeboten. Die Begehung oder Prüfung selbst bleibt unverändert.' })) return true;
        await Desktop.entfernen('leistungszeiten', id); await api.render(); return true;
      }
      case 'leiZeit': await aendern(api.aktuell().arg, x => { x.bloecke.push({ id: DB.id('z'), datum: heute(), von: '', bis: '', std: '', was: '', quelle: '' }); }); await api.render(); return true;
      case 'leiQuelle': {
        const q = (await quellenOffen()).find(x => x.key === t.dataset.key);
        if (q) await aendern(api.aktuell().arg, x => { x.bloecke.push(blockAus(q)); x.vo = x.kk = true; if (!x.kp && q.kp) x.kp = q.kp; if (!(x.bem || '').trim()) x.bem = q.text; });
        await api.render(); return true;
      }
      case 'leiZeitRaus': await aendern(api.aktuell().arg, x => { x.bloecke = x.bloecke.filter(b => b.id !== id); }); await api.render(); return true;
      case 'leiNr': { await aendern(api.aktuell().arg, x => { x.nr = +t.dataset.nr; }); await api.render(); return true; }
      case 'leiAbschluss': {
        await kette;
        const L = await DB.get('leistungen', id);
        if (!L || L.status !== 'entwurf') return true;
        const pr = await pruefen(L), f = pr.filter(x => x[0] === 'r'), w = pr.filter(x => x[0] === 'a');
        Busy.aus();
        if (f.length) {   // Nach myASI geht nur Vollständiges: Der Eintrag bleibt Entwurf, weiterarbeiten geht
          await auffrischen(L);
          await Pflicht.fragen('Leistung', f.map(y => ({ s: 'P', t: y[1], z: y[2], halt: true })), { folge: 'Die Leistung ist im Gerät gespeichert und bleibt Entwurf. Nach myASI geht sie erst vollständig. Du kannst inzwischen weiterarbeiten.' });
          return true;
        }
        const x = eintrag(await katalog(), L.nr);
        if (!confirm(`${L.nr} ${x.name}\n${L.kundeName}, ${api.datumDE(datumVon(L))}, ${zahl(stunden(L))} Std.\n${w.length ? '\nBitte prüfen:\n' + w.map(y => '- ' + y[1]).join('\n') + '\n' : ''}\nSind die Zeiten tatsächlich angefallen und alles in Ordnung?`)) return true;
        await Vorgang.abschliessen({ was: 'Leistung', okSchonGefragt: true, sync: () => api.sync({ art: 'leistung', id: L.id }), render: api.render, toast: api.toast,
          angekommen: async () => ((await DB.get('leistungen', L.id)) || {}).status === 'synchronisiert',
          setzen: () => aendern(L.id, y => { y.datum = datumVon(y); y.freigegebenAm = new Date().toISOString(); y.status = 'bereit'; }) });
        return true;
      }
      case 'leiOeffnen': {
        const L = await hole(id); if (!L) return true;
        if (L.status === 'bereit' && !L.auftragId) await aendern(id, x => { x.status = 'entwurf'; });
        else if (await zurueckziehen(id)) api.toast('Freigabe zurückgezogen. Die Leistung ist wieder ein Entwurf in diesem Gerät.', 5000);
        await api.render(); return true;
      }
      case 'leiLoeschen': {
        await kette;
        const L = await hole(id); if (!L) { await api.render(); return true; }
        const s = await stand(L), frei = L.status !== 'entwurf' && !!L.auftragId;
        if (!Vorgang.entfernenOk({ was: `Leistung ${L.nr || 'ohne Nummer'} (${L.kundeName})`, imDrive: s.k === 'erledigt', ueberall: true,
          zusatz: s.k === 'erledigt' ? 'Der Eintrag in myASI bleibt. Für die Prüfung auf Doppelabrechnung zählt die Leistung weiter.' : frei ? 'Die Freigabe wird zurückgezogen, Claude trägt die Leistung dann nicht ein.' : '' })) return true;
        if (s.k === 'erledigt') await Desktop.entfernen('leistungen', id);
        else { if (frei && !(await zurueckziehen(id))) return true; await DB.del('leistungen', id); }
        api.toast('Aus der App entfernt.');
        if (location.hash === '#lei/' + id) { location.hash = 'lei'; return true; }
        await api.render(); return true;
      }
    }
    return false;
  }
  function init(a) {
    api = a;
    document.addEventListener('change', ev => {
      const el = ev.target;
      if (el.id === 'leiKunde') { DB.setting('leiKunde', el.value).then(() => api.render()); return; }
      if (el.matches && el.matches('[data-leif],[data-leib]')) eingabe(el).catch(err => api.toast(err.message || String(err), 6000));
    });
    // Vorschläge schon beim Tippen
    document.addEventListener('input', ev => {
      if (!ev.target.matches('[data-leif=bem]')) return;
      const text = ev.target.value, nr = (document.querySelector('[data-leif=nr]') || {}).value;
      katalog().then(kat => { const v = document.getElementById('leiVor'); if (v) v.innerHTML = vorschlagHtml(kat, { bem: text, nr }); });
    });
  }
  return { views, aktion, init, kundenBlock, abgleich, uebersicht: uebersichtAbgleichen, stammLaden, vorgemerkt, _test: { pruefen, vorschlaege, stunden } };
})();
