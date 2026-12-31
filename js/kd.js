// Kundendokumente (Marco 22.12.2026): Word- und PDF-Vorlagen mit Kundendaten füllen und im Kundenordner ablegen, für ASD- und Individual-Kunden.
// Die Vorlagen liegen in Drive myASI/_Module/07_Kundendokumente/10_Vorlagen/<Gruppe>/<Dokument>.docx oder .pdf (nicht im öffentlichen Repo).
// Eine neue Vorlage braucht keine Änderung an der App: Platzhalter {{Feldname}} in Word schreiben, Datei in den Gruppenordner legen,
// „Alles abgleichen“. Unbekannte Feldnamen werden als Textfeld abgefragt. „?“ am Ende ({{Ersthelfer?}}) = freiwillige Angabe.
// PDF-Vorlagen haben die Platzhalter in Formularfeldern, siehe js/kd_pdf.js; daraus entsteht nur ein PDF.
// Einmal erfasste Angaben (z. B. Durchgangsarzt) merkt sich die App je Kunde in myASI/_app/kundendokumente.json.
// Die App versendet nichts und schreibt nie nach myASI.
const Kd = (() => {
  let api;
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const PFAD = ['_Module', '07_Kundendokumente', '10_Vorlagen'];
  const LISTE = 'kundendokumente.json';
  const FORMAT = 'mg-asi-kundendokumente/1';
  const GRUPPEN = ['Notfall und Aushänge', 'Brandschutz', 'Erste Hilfe', 'Bestellungen und Nachweise'];
  const STATUS = { entwurf: 'Entwurf', bereit: 'gespeichert, wartet auf Abgleich', synchronisiert: 'in Drive' };
  const BGEN = ['BG Verkehr', 'BG BAU', 'BG ETEM', 'BG RCI', 'BGHM', 'BGHW', 'BGN', 'BGW', 'VBG'];
  const D_ARZT = 'https://diva-online.dguv.de/diva-online/?typ=d-arzt-verfahren';
  const e = s => api.e(s);
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const heute = () => new Date().toLocaleDateString('sv-SE');
  const adresse = k => {
    const an = String(k.anschrift || '').trim();
    const rest = [k.plz, k.ort].filter(x => x && !an.includes(x)).join(' ');
    return [an, rest].filter(Boolean).join(', ');
  };
  // Unterordner im Kundenordner nach Gruppe
  const ziel = gruppe => /brand/i.test(gruppe) ? '080_Brandschutz' : /bestell|beauftrag|nachweis/i.test(gruppe) ? '110_Beauftragte' : '190_Aushänge_und_Infos';

  // Bestellungen betreffen einzelne Beschäftigte: Name, Lehrgang usw. nicht beim Kunden merken, nicht ins nächste Dokument übernehmen
  const jePerson = gruppe => ziel(gruppe) === '110_Beauftragte';

  // Bekannte Felder. aus: aus dem Kundenstamm (wird nicht gemerkt); start: Vorschlag aus dem Kundenstamm;
  // allg: gilt für alle Kunden derselben Art (ASD und Individual getrennt)
  const kontakte = k => { const l = (k.ansprechListe || []).filter(p => p.name).map(p => [p.name, p.funktion, p.telefon || p.mobil].filter(Boolean).join(', ')); return l.length ? l : [k.ansprech].filter(Boolean); };
  const BEKANNT = {
    'Firma': { aus: k => k.name }, 'Firma Anschrift': { aus: adresse }, 'Firma Telefon': { aus: k => k.telefon }, 'Kundennummer': { aus: k => k.typ === 'asd' ? k.nr : '' },
    'Stand': { aus: heute, typ: 'date' }, 'Datum': { aus: heute, typ: 'date' },
    'SiFa Name': { allg: true }, 'SiFa Telefon': { allg: true },
    'Nächste Überprüfung': { start: () => { const d = new Date(); return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear() + 2}`; } },   // Brandschutzordnung: mindestens alle 2 Jahre (DGUV Information 205-001 9.4.2)
    'Nächste Prüfung Aushang': { aus: () => { const d = new Date(); return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear() + 1}`; } },   // jährlich; aus statt start, damit kein altes Datum gemerkt wird
    'Ansprechperson im Betrieb': { start: k => { const l = kontakte(k); return l.length === 1 ? l[0] : ''; } },   // bei mehreren wählt Marco aus
    [Aush.FELD]: { start: Aush.start },
    'Rettungsleitstelle': { start: () => '112' }, 'Gebäude': { start: adresse },
    'Betriebsarzt Name': { start: k => k.betriebsarzt }, 'Berufsgenossenschaft': { start: k => k.bg }
  };
  const spez = name => BEKANNT[name] || {};
  const typ = name => spez(name).typ || (/telefon|handy|mobil/i.test(name) ? 'tel' : /datum$/i.test(name) ? 'date' : 'text');
  const wertText = (name, v) => typ(name) === 'date' ? (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? api.datumDE(v) : v || '') : String(v || '').trim();

  // ---------- Word: Platzhalter lesen und ersetzen ----------
  const MUSTER = /\{\{\s*([^{}]+?)\s*\}\}/g;
  const TEILE = /^word\/(document|header\d*|footer\d*)\.xml$/;
  const parse = u8 => { const d = new DOMParser().parseFromString(new TextDecoder().decode(u8), 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('Vorlage nicht lesbar.'); return d; };
  const ser = d => { let x = new XMLSerializer().serializeToString(d); if (!x.startsWith('<?xml')) x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + x; return new TextEncoder().encode(x); };
  const absatzVon = n => { let p = n.parentNode; while (p && !(p.namespaceURI === W && p.localName === 'p')) p = p.parentNode; return p; };
  // Textstücke je Absatz; Word verteilt einen Platzhalter oft auf mehrere Stücke
  function absaetze(doc) {
    const m = new Map();
    for (const t of doc.getElementsByTagNameNS(W, 't')) { const p = absatzVon(t); if (!m.has(p)) m.set(p, []); m.get(p).push(t); }
    return [...m.values()];
  }
  const feldTeile = roh => ({ name: roh.replace(/\?$/, '').replace(/\s+/g, ' ').trim(), frei: /\?$/.test(roh) });
  async function felderLesen(blob, art) {
    if (art === 'pdf') {
      const felder = [];
      for (const roh of await KdPdf.platzhalter(blob)) { const f = feldTeile(roh); if (f.name && !felder.some(y => y.name === f.name)) felder.push(f); }
      return { felder, seiten: 0 };
    }
    const ein = await Zip.lesen(blob), felder = [];
    if (!ein.some(x => x.name === 'word/document.xml')) throw new Error('Keine vollständige Word-Datei.');
    for (const x of ein.filter(x => TEILE.test(x.name))) {
      for (const ts of absaetze(parse(x.data))) {
        for (const m of ts.map(t => t.textContent).join('').matchAll(MUSTER)) {
          const f = feldTeile(m[1]);
          if (f.name && !felder.some(y => y.name === f.name)) felder.push(f);
        }
      }
    }
    const app = ein.find(x => x.name === 'docProps/app.xml');
    const s = app && new TextDecoder().decode(app.data).match(/<Pages>(\d+)<\/Pages>/);
    return { felder, seiten: s ? +s[1] : 0 };
  }
  function ersetzen(ts, wert) {
    const voll = ts.map(t => t.textContent).join('');
    const treffer = [...voll.matchAll(MUSTER)];
    for (const m of treffer.reverse()) {   // von hinten, damit die Positionen davor gültig bleiben
      const a = m.index, z = a + m[0].length;
      let pos = 0, gesetzt = false;
      for (const t of ts) {
        const txt = t.textContent, von = pos, bis = pos + txt.length; pos = bis;
        if (bis <= a || von >= z) continue;
        t.textContent = txt.slice(0, Math.max(0, a - von)) + (gesetzt ? '' : wert(feldTeile(m[1]).name)) + txt.slice(Math.min(txt.length, z - von));
        t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
        gesetzt = true;
      }
    }
    return treffer.length;
  }
  // Kundenlogo: in Word oben rechts auf Seite 1 (schwebend, verschiebt keinen Text), in PDF nur auf bekannten freien Flächen.
  // Maße in Punkt von unten links; Aushänge ohne Eintrag (z. B. Erste Hilfe) haben keinen Platz für ein Logo.
  const LOGO_PDF = [
    { muster: /^Brandschutzordnung Teil A \(ohne Hausalarm\)/i, platz: [330, 72, 205, 52], rechts: true },
    { muster: /^Brandschutzordnung Teil A/i, platz: [395, 744, 140, 40], rechts: true },
    { muster: /^Brände verhüten/i, platz: [45, 38, 190, 44] }
  ];
  const logoPlatz = n => n.art === 'pdf' ? LOGO_PDF.find(x => x.muster.test(n.name.normalize('NFC'))) : {};
  // Aushänge ohne Rand (Alarmplan) und fertige PDF haben oben keinen Platz für den Dokumentenkopf
  // Voreinstellung: vom Unternehmen herausgegebene Dokumente ohne Kopf, der Aushang der Gesetze mit SVG-Kopf (Marco 31.12.2026)
  const kopfStd = n => /^Aushang Gesetze/i.test(n.name) ? 'svg' : 'ohne';
  const kopfPlatz = n => n.art !== 'pdf' && !/^Alarmplan/i.test(n.name);
  const logoVon = async n => n.logo && logoPlatz(n) ? { ...(await Logo.bild(await DB.get('kunden', n.kundeId))), ...logoPlatz(n) } : null;
  function logoWord(ein, l, mitte = false) {   // mitte: Platz oben rechts ist vom Dokumentenkopf belegt
    const CM = 360000, R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture', A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    const hole = name => ein.find(x => x.name === name), aendereXml = (name, fn) => { const x = hole(name), d = parse(x.data); fn(d); x.data = ser(d); };
    const [cx, cy] = Logo.passend(l, 4.5 * CM, 1.6 * CM).map(Math.round), id = 'rIdKundenlogo';
    ein.push({ name: 'word/media/kundenlogo.png', data: l.png });
    aendereXml('[Content_Types].xml', d => {
      const ns = d.documentElement.namespaceURI;
      if ([...d.getElementsByTagNameNS(ns, 'Default')].some(x => /^png$/i.test(x.getAttribute('Extension')))) return;
      const n = d.createElementNS(ns, 'Default'); n.setAttribute('Extension', 'png'); n.setAttribute('ContentType', 'image/png'); d.documentElement.insertBefore(n, d.documentElement.firstChild);
    });
    aendereXml('word/_rels/document.xml.rels', d => {
      const n = d.createElementNS(d.documentElement.namespaceURI, 'Relationship'); n.setAttribute('Id', id); n.setAttribute('Type', R + '/image'); n.setAttribute('Target', 'media/kundenlogo.png'); d.documentElement.appendChild(n);
    });
    aendereXml('word/document.xml', d => {
      const sz = d.getElementsByTagNameNS(W, 'pgSz')[0], breite = (sz ? +sz.getAttributeNS(W, 'w') : 11906) * 635;
      const r = new DOMParser().parseFromString(`<w:r xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="${A}" xmlns:pic="${PIC}"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251999000" behindDoc="0" locked="0" layoutInCell="0" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${Math.round(mitte ? 8.85 * CM - cx / 2 : breite - 1.2 * CM - cx)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${Math.round((mitte ? 0.65 : 0.3) * CM + (1.6 * CM - cy) / 2)}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="9901" name="Kundenlogo" descr="Kundenlogo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="9901" name="Kundenlogo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`, 'application/xml');
      const p = d.getElementsByTagNameNS(W, 'p')[0], ppr = [...p.children].find(x => x.localName === 'pPr');
      p.insertBefore(d.importNode(r.documentElement, true), ppr ? ppr.nextSibling : p.firstChild);
    });
  }
  async function word(n, v) {
    if (!v) throw new Error('Vorlage fehlt im Gerät (mit Netz „Vorlagen laden“).');
    const ein = await Zip.lesen(v.blob);
    if (istAush(v)) await Aush.einsetzen(ein, n.f, { parse, ser });
    for (const x of ein.filter(x => TEILE.test(x.name))) {
      const doc = parse(x.data);
      let treffer = 0;
      for (const ts of absaetze(doc)) treffer += ersetzen(ts, name => wertText(name, n.f[name]));
      if (treffer) x.data = ser(doc);
    }
    const kopf = kopfPlatz(n) ? Kopf.art(n.kopf, kopfStd(n)) : 'ohne'; await Kopf.einsetzen(ein, kopf, `Arbeitssicherheit | ${n.name}`, { oben: true });
    const l = await logoVon(n); if (l) logoWord(ein, l, kopf !== 'ohne');
    return Zip.schreiben(ein);
  }
  // Unterschriften: Spalten der Unterschriftentabelle in der Word-Vorlage. Am Handy unterschreibt, wer dort steht, Marco nur in Spalten der Fachkraft.
  // Ausgabenachweis (Marco 30.12.2026): bleibt leeres Formular, keine Personendaten in der App.
  const EIGEN = /\bSiFa\b|Fachkraft für Arbeitssicherheit|Prüferin|Prüfer/, sigSpalten = async (n, v) => n.art === 'pdf' || !v || v.fehler || /Ausgabenachweis/i.test(n.name) ? [] : Uf.felderVon(v.blob);
  // Dokument mit Unterschriften (nur Endfassung, nicht die Vorschau eines Entwurfs)
  async function wordFertig(n, v) {
    const ein = await Zip.lesen(await word(n, v)), sigs = {}, s = await Uf.sifa(true);
    for (const t of await sigSpalten(n, v)) { const x = (n.sigs || {})[t]; if (x) sigs[t] = { sig: x, unter: Uf.unter(x, (n.sigName || {})[t], api.datumDE) }; else if (EIGEN.test(t) && s) sigs[t] = { sig: s, unter: `${api.datumDE(n.f.Stand || n.datum)}, Marco Guddack` }; }
    await Uf.einsetzen(ein, sigs); return Zip.schreiben(ein);
  }
  async function sigHtml(n, v, zu) {
    const l = await sigSpalten(n, v); if (!l.length) return /Ausgabenachweis/i.test(n.name) ? '<p class="mut">Unterschriften auf Papier: Der ausgefüllte Nachweis enthält Daten der Beschäftigten und bleibt beim Unternehmen.</p>' : '';
    return (await Promise.all(l.map(async (t, i) => EIGEN.test(t) ? Uf.sifaZeile() : `<div class="ck"><b>${e(t)}</b><label class="f"><span>Name in Druckschrift (freiwillig)</span><input type="text" data-kdsig="${e(t)}" value="${e((n.sigName || {})[t] || '')}" ${zu ? 'disabled' : ''}></label>${Uf.feld('kd', n.id + '|' + i, (n.sigs || {})[t], { wer: t.replace(/\s*\(.*$/, ''), dis: zu })}</div>`))).join('');
  }
  const fuellePdf = async (n, v) => KdPdf.fuellen(v.blob, roh => { const { name } = feldTeile(roh); return wertText(name, n.f[name]); }, await logoVon(n));
  // Seitenzahl des von Google erzeugten PDF (Seitenobjekte stehen dort unkomprimiert); 0 = nicht ermittelbar
  async function pdfSeiten(blob) {
    return ((new TextDecoder('latin1').decode(await blob.arrayBuffer())).match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  }

  // ---------- Vorlagen aus Drive (im Gerät zwischengespeichert, offline nutzbar) ----------
  // Setting kdVorlagen: {geladen, gruppen:[Name], vorlagen:[{key:'<Gruppe>/<Name>', art:'docx'|'pdf', id, mod, name, gruppe, blob, felder, seiten, fehler}]}
  async function vorlagenLaden() {
    const alt = await DB.setting('kdVorlagen');
    if (!navigator.onLine) return alt || null;
    let dir = CONFIG.rootFolderId;
    for (const n of PFAD) { dir = await Drive.findFolder(n, dir); if (!dir) return alt || null; }
    const gruppen = await Drive.list(`'${dir}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`, 'files(id,name)');
    const out = { geladen: new Date().toISOString(), gruppen: gruppen.map(g => g.name), vorlagen: [] };
    for (const g of gruppen) {
      const fs = await Drive.list(`'${g.id}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc');
      // Word vor PDF: Liegt neben der Word-Vorlage ein gleichnamiges PDF, gilt das Word
      const nutzbar = fs.filter(f => /\.(docx|pdf)$/i.test(f.name) && !f.name.startsWith('~$')).sort((a, b) => /pdf$/i.test(a.name) - /pdf$/i.test(b.name));
      for (const f of nutzbar) {
        const art = /\.pdf$/i.test(f.name) ? 'pdf' : 'docx', name = f.name.replace(/\.(docx|pdf)$/i, ''), key = g.name + '/' + name;
        if (out.vorlagen.some(v => v.key === key)) continue;   // gleicher Name doppelt: neueste gilt
        const da = alt && alt.vorlagen.find(v => v.key === key && v.id === f.id && v.mod === f.modifiedTime && !v.fehler);
        if (da) { out.vorlagen.push(da); continue; }
        const v = { key, art, id: f.id, mod: f.modifiedTime, name, gruppe: g.name, felder: [], seiten: 0, fehler: null };
        v.blob = await Drive.blob(f.id);
        try { Object.assign(v, await felderLesen(v.blob, art)); } catch (err) { v.fehler = err.message || String(err); }
        out.vorlagen.push(v);
      }
    }
    const rang = g => { const i = GRUPPEN.indexOf(g); return i < 0 ? 99 : i; };
    out.gruppen.sort((a, b) => rang(a) - rang(b) || a.localeCompare(b, 'de'));
    out.vorlagen.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    await DB.setting('kdVorlagen', out);
    return out;
  }
  async function vorlage(key) { const c = await DB.setting('kdVorlagen'); return (c && c.vorlagen.find(v => v.key === key)) || null; }

  // ---------- Gemerkte Angaben und Übersicht aller Geräte ----------
  // Gemeinsamer Stand (kdListe) und eigene, noch nicht übertragene Angaben (kdNeu, Kunden nach Geräte-ID). Feld = {v, am}, neuere gilt.
  const leer = () => ({ format: FORMAT, allgemein: { asd: {}, ind: {} }, kunden: {}, eintraege: [] });
  const leerNeu = () => ({ allgemein: { asd: {}, ind: {} }, kunden: {} });
  const mische = (a = {}, b = {}) => { const o = { ...a }; for (const [f, x] of Object.entries(b)) if (!o[f] || o[f].am <= x.am) o[f] = x; return o; };
  const liste = async () => (await DB.setting('kdListe')) || leer();
  // Aus der App entfernte Dokumente (Marco 22.12.2026): Die Dateien in Drive bleiben. In der Übersicht steht dann entfernt = Zeitpunkt,
  // damit der Eintrag auf keinem Gerät zurückkommt. kdWeg {id: Zeitpunkt} = hier entfernt, noch nicht übertragen (geht auch offline).
  const istWeg = (x, am) => !!am && am >= (x.uebertragen || '');   // danach neu übertragene Fassungen gelten wieder
  async function eintraegeSichtbar() {
    const weg = (await DB.setting('kdWeg')) || {};
    return (await liste()).eintraege.filter(x => !istWeg(x, x.entfernt) && !istWeg(x, weg[x.id]));
  }
  const offeneAngaben = async () => (await DB.setting('kdNeu')) || leerNeu();
  async function angaben(k) {
    const l = await liste(), neu = await offeneAngaben();
    return { kunde: mische(l.kunden[api.kSchl(k)], neu.kunden[k.id]), allg: mische(l.allgemein[k.typ], neu.allgemein[k.typ]) };
  }
  async function merken(n, k, v) {
    const da = await angaben(k), neu = await offeneAngaben(), am = new Date().toISOString();
    for (const { name } of v.felder) {
      const s = spez(name);
      if (s.aus || typ(name) === 'date' || (jePerson(v.gruppe) && !s.allg)) continue;
      const wert = wertText(name, n.f[name]), alt = (s.allg ? da.allg : da.kunde)[name];
      if (wert === (alt ? alt.v : '')) continue;
      const o = s.allg ? neu.allgemein[k.typ] : (neu.kunden[k.id] = neu.kunden[k.id] || {});
      o[name] = { v: wert, am };
    }
    await DB.setting('kdNeu', neu);
  }

  // ---------- Vorgänge ----------
  async function neu(kundeId, key) {
    const k = await DB.get('kunden', kundeId), v = await vorlage(key);
    if (!k) throw new Error('Kunde nicht gefunden.');
    if (!v) throw new Error('Vorlage ist nicht im Gerät. Bitte „Vorlagen laden“.');
    const entwurf = (await DB.byIndex('dokumente', 'kunde', k.id)).find(n => n.vorlage === key && n.status === 'entwurf');
    if (entwurf) return entwurf;   // angefangenen Entwurf fortsetzen statt doppelt anlegen
    const a = await angaben(k), f = {};
    // Berufsgenossenschaft steht bei ASD-Kunden nicht im Stamm: letzte Angabe aus der Gesprächs-Checkliste
    const bg = k.bg || ((await DB.byIndex('besuche', 'kunde', k.id)).sort((x, y) => String(y.datum).localeCompare(String(x.datum))).map(b => ((b.checkliste || {}).bg_name || {}).w).find(Boolean));
    for (const { name } of v.felder) {
      const s = spez(name), g = (s.allg ? a.allg : a.kunde)[name];
      f[name] = String((s.aus ? s.aus(k) : g ? g.v : name === 'Berufsgenossenschaft' ? bg : s.start ? s.start(k) : '') || '');
    }
    const n = { id: DB.id('kd'), kundeId, vorlage: key, name: v.name, gruppe: v.gruppe, art: v.art || 'docx', status: 'entwurf', datum: heute(), zeit: new Date().toTimeString().slice(0, 5), f, erstellt: new Date().toISOString() };
    await DB.put('dokumente', n);
    return n;
  }
  let kette = Promise.resolve();   // Änderungen nacheinander speichern
  function aendern(id, fn) {
    const lauf = kette.then(async () => {
      const n = await DB.get('dokumente', id);
      if (!n) throw new Error('Dokument nicht gefunden.');
      fn(n); n.geaendert = new Date().toISOString();
      await DB.put('dokumente', n);
      return n;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }
  const dateiname = n => `${san(n.name)}_${n.f.Stand || n.datum}_${n.zeit.replace(':', '')}.${n.art === 'pdf' ? 'pdf' : 'docx'}`;
  const istAush = v => !!v && v.felder.some(x => x.name === Aush.FELD);
  // Verpflichtende Angaben (Liste von Marco am 31.12.2026 freigegeben), alles andere ist optional
  const NOETIG = [[/Alarmplan|Notfallplan/i, /^(Ersthelfer|Sammelplatz|Durchgangsarzt|Krankenhaus)/], [/^(Erste[- ]Hilfe)/i, /^(Ersthelfer|Rettungsleitstelle|Erste-Hilfe-Material|Verbandkasten|Verbandkästen|Material)/], [/^Brandschutzordnung Teil A/i, /^Sammelplatz/]];
  const stufe = (n, v, name) => istAush(v) ? (Aush.pflicht(n.f).includes(name) ? 'G' : '') : NOETIG.some(([d, f]) => d.test(n.name.normalize('NFC')) && f.test(name)) ? 'F' : '';
  const luecken = (n, v) => v.felder.filter(x => stufe(n, v, x.name) && !wertText(x.name, n.f[x.name])).map(x => ({ s: stufe(n, v, x.name), t: x.name, z: `[data-kdf="${x.name}"]` }));

  // Dokumente, von denen beim selben Kunden nur eines aushängen soll (Marco 22.12.2026: warnen, nicht sperren)
  const NUR_EINES = [{ muster: /^(Brandschutzordnung Teil A|Brände verhüten)/i, text: 'eine Brandschutzordnung Teil A' }];
  async function doppelt(n, k) {
    const r = NUR_EINES.find(x => x.muster.test(n.name.normalize('NFC')));
    if (!r || !k) return null;
    const lokal = await DB.byIndex('dokumente', 'kunde', k.id), ids = new Set(lokal.map(x => x.id)), key = api.kSchl(k);
    const andere = [...lokal, ...(await eintraegeSichtbar()).filter(x => x.kunde === key && !ids.has(x.id))]
      .filter(x => x.id !== n.id && x.name !== n.name && r.muster.test(x.name.normalize('NFC')));
    if (!andere.length) return null;
    return `Für diesen Kunden ist bereits ${r.text} angelegt: ${[...new Set(andere.map(x => `„${x.name}“ vom ${api.datumDE(x.datum)}`))].join(', ')}. Die Aushänge geben nicht ganz dasselbe vor, je Gebäude sollte nur einer hängen.`;
  }

  // ---------- Ansichten ----------
  const views = {
    async kd(arg) {
      if (!arg || arg.startsWith('-')) return uebersicht(arg);
      if (arg.startsWith('neu~')) {
        const [, kid, ...rest] = arg.split('~');
        const n = await neu(kid, rest.join('~'));
        location.replace('#kd/' + n.id);
        return '<p class="mut">Wird angelegt …</p>';
      }
      return dokument(arg);
    }
  };
  const wegKnopf = id => Vorgang.wegKnopf('kdLoeschen', id);
  const zeile = (n, titel) => `<div class="lrow"><a href="#kd/${e(n.id)}"><span class="grow">${titel}</span>${Pflicht.badge(n)}<span class="badge ${n.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[n.status]}</span></a>${wegKnopf(n.id)}</div>`;
  const zeileDrive = (x, titel) => `<div class="lrow"><a href="https://drive.google.com/file/d/${e(x.pdfId || x.driveId)}/view" target="_blank" rel="noopener"><span class="grow">${titel}</span><span class="badge ok">in Drive ↗</span></a>${wegKnopf(x.id)}</div>`;
  // Auswahl der hinterlegten Dokumente, nach Gruppen; ohne Kunde nur zur Ansicht
  function auswahl(c, kundeId) {
    if (!c) return `<div class="hint">Die Vorlagen sind noch nicht im Gerät. Mit Netz einmal laden, danach geht das Ausfüllen auch offline.<br><button type="button" class="btn" data-act="kdVorlagen" data-busy="Vorlagen werden aus Drive geladen" style="margin-top:6px">Vorlagen laden</button></div>`;
    return c.gruppen.map(g => {
      const vs = c.vorlagen.filter(v => v.gruppe === g);
      return `<h3>${e(g)}</h3>${vs.length ? `<div class="mkacheln">${vs.map(v => v.fehler ? Menue.kachel('disabled', 'blatt', e(v.name), 'Vorlage nicht lesbar: ' + e(v.fehler))
        : Menue.kachel(kundeId ? `href="#kd/neu~${e(kundeId)}~${encodeURIComponent(v.key)}"` : 'data-act="kdErstKunde"', 'blatt', e(v.name), kundeId ? 'ausfüllen' : 'zuerst Kunde wählen')).join('')}</div>` : '<p class="mut">Noch keine Vorlage hinterlegt.</p>'}`;
    }).join('');
  }
  async function uebersicht(arg) {
    const ans = await DB.setting('ansicht');
    const weg = new Set([...((ans && ans.ausgeblendet.kunden) || []), ...(((ans && ans.ausgeblendet.geloescht) || []).map(x => x.key))]);
    const alle = await DB.all('kunden');
    const kunden = alle.filter(k => !weg.has(api.kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const kn = Object.fromEntries(alle.map(k => [k.id, k.name]));
    const gemerkt = Wf.fest() || await DB.setting('kdKunde'), wahl = kunden.some(k => k.id === gemerkt) ? gemerkt : '';
    const opt = (t, nr) => kunden.filter(k => k.typ === t).map(k => `<option value="${e(k.id)}" ${k.id === wahl ? 'selected' : ''}>${e(k.name)}${nr ? ` (${e(k.nr)})` : ''}</option>`).join('');
    const c = await DB.setting('kdVorlagen');
    const lokal = await DB.all('dokumente'), ids = new Set(lokal.map(n => n.id));
    const eintr = [...lokal.map(n => ({ d: n.datum + n.zeit, h: zeile(n, `${e(kn[n.kundeId] || '?')}<br><span class="mut">${e(n.name)} · ${api.datumDE(n.datum)}</span>`) })),
      ...(await eintraegeSichtbar()).filter(x => !ids.has(x.id)).map(x => ({ d: x.datum, h: zeileDrive(x, `${e(x.kundeName)}<br><span class="mut">${e(x.name)} · ${api.datumDE(x.datum)}</span>`) }))]
      .sort((a, b) => b.d.localeCompare(a.d));
    const neu = () => `
      <div class="card"><label class="f"><span>1. Kunde</span><select id="kdKunde" data-pf="P" ${Wf.fest() && wahl === Wf.fest() ? 'disabled' : ''}><option value="">bitte wählen</option>
        ${Vorgang.kundenGruppe('ASD-Kunden (myASI)', opt('asd', true))}${Vorgang.kundenGruppe('Individual-Kunden', opt('ind'))}</select></label>${Vorgang.kundenLeer(kunden, alle)}
        <p class="mut">2. Dokument antippen, vorausgefüllte Angaben prüfen, speichern.</p></div>
      ${auswahl(c, wahl)}`;
    const liste = () => `
      <div class="list card">${eintr.slice(0, 50).map(x => x.h).join('') || '<span class="mut">keine</span>'}</div>
      ${eintr.length ? '<p class="mut">Entfernen nimmt das Dokument nur aus der App. Bereits übertragene Dateien bleiben in Drive.</p>' : ''}
      ${eintr.length > 50 ? `<p class="mut">Die neuesten 50 von ${eintr.length}. Ältere stehen beim jeweiligen Kunden.</p>` : ''}`;
    const eigene = () => `<div class="card">
        <p><b>Word:</b> An die gewünschten Stellen Platzhalter in doppelten geschweiften Klammern schreiben, z. B. {{Firma}} oder {{Ersthelfer}}, und die Datei in Drive in den passenden Gruppenordner legen: myASI/${PFAD.join('/')}. Danach „Alles abgleichen“.</p>
        <p><b>PDF:</b> Ausfüllbare PDF gehen direkt, der Name des Textfelds wird zum Feldnamen. Ein PDF ohne Formularfelder wird unverändert abgelegt.</p>
        <p>Automatisch gefüllt werden: ${Object.keys(BEKANNT).filter(x => BEKANNT[x].aus).map(x => `{{${x}}}`).join(', ')}. Jeder andere Name wird als Feld abgefragt und beim Kunden gemerkt, außer bei Bestellungen und Nachweisen. Ein Fragezeichen am Ende, z. B. {{Hinweis?}}, macht die Angabe freiwillig.</p>
        <p><button type="button" class="btn" data-act="kdVorlagen" data-busy="Vorlagen werden aus Drive geladen">Vorlagen neu laden</button>${c ? ` <span class="mut">Stand ${new Date(c.geladen).toLocaleString('de-DE')}</span>` : ''}</p></div>`;
    return Menue.seite('kd', arg, 'Kundendokumente', [
      { id: 'neu', symbol: 'plus', titel: 'Neues Dokument', klein: 'Alarmplan, Bestellungen u. a.', haupt: 1, html: neu },
      { id: 'liste', symbol: 'liste', titel: 'Erstellte Dokumente', klein: 'öffnen und fortsetzen', marke: eintr.length, html: liste },
      { id: 'vorlagen', symbol: 'blatt', titel: 'Eigene Vorlagen', klein: 'ergänzen und neu laden', html: eigene }]);
  }
  // Vorschläge aus anderen Kunden derselben Art (ASD und Individual bleiben getrennt)
  async function vorschlaege(k, name) {
    const l = await liste(), neuA = await offeneAngaben(), alle = await DB.all('kunden'), werte = new Map();
    for (const x of alle.filter(x => x.typ === k.typ && x.id !== k.id)) {
      const a = mische(l.kunden[api.kSchl(x)], neuA.kunden[x.id]);
      if (a[name] && a[name].v) werte.set(a[name].v, a);
    }
    return werte;
  }
  const UEBERNEHMEN = /^(Durchgangsarzt|Krankenhaus|Betriebsarzt) Name$/;   // Einrichtungen, die mehrere Kunden teilen
  const AUSWAHL = /^(Aufsichtsbehörde|BG Geschäftsstelle)$/;   // nur zur Auswahl anbieten
  async function dokument(id) {
    const n = await DB.get('dokumente', id);
    if (!n) return '<p>Dokument nicht gefunden.</p>';
    const k = await DB.get('kunden', n.kundeId) || {}, v = await vorlage(n.vorlage);
    const zu = n.status !== 'entwurf', dis = zu ? 'disabled' : '';
    const feld = async x => {
      const { name } = x, st = stufe(n, v, name);
      if (name === Aush.FELD) return '';   // eigener Abschnitt mit Auswahl
      const s = spez(name), w = n.f[name] || '';
      const vs = name === 'Berufsgenossenschaft' ? BGEN : name === 'Ansprechperson im Betrieb' ? kontakte(k) : UEBERNEHMEN.test(name) || AUSWAHL.test(name) ? [...(await vorschlaege(k, name)).keys()] : [];
      const lid = 'kdl_' + name.replace(/\W/g, '_');
      const adr = adresse(k);
      const hilfe = zu ? '' : name === 'Durchgangsarzt Name' ? `<a href="${D_ARZT}" target="_blank" rel="noopener">Durchgangsarzt suchen (DGUV) ↗</a>`
        : name === 'Krankenhaus Name' && adr ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Krankenhaus Notaufnahme bei ' + adr)}" target="_blank" rel="noopener">Krankenhaus in der Nähe suchen (Google Maps) ↗</a>` : '';
      return `<label class="f"><span>${e(name)}${s.allg ? ` · gilt für alle ${k.typ === 'ind' ? 'Individual' : 'ASD'}-Kunden` : ''}</span>
        <input type="${typ(name)}" data-kdf="${e(name)}" ${st ? `data-pf="${st}"` : ''} value="${e(w)}" ${vs.length ? `list="${lid}"` : ''} ${dis}></label>
        ${vs.length ? `<datalist id="${lid}">${vs.map(x => `<option value="${e(x)}">`).join('')}</datalist>` : ''}${hilfe ? `<p class="mut" style="margin-top:-4px">${hilfe}</p>` : ''}`;
    };
    const stamm = [], weitere = [], warnung = await doppelt(n, k.id ? k : null);
    for (const x of v ? v.felder : []) (spez(x.name).aus ? stamm : weitere).push(await feld(x));
    const ordner = ziel(n.gruppe);
    return `<h2>${e(n.name)}</h2>
      <p class="mut">${e(k.name || '')} · ${e(kundeArt(k))}</p>
      <div class="card"><span class="badge ${n.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[n.status]}</span> ${Pflicht.badge(n)}${zu ? Pflicht.kasten(n) : ''}</div>
      ${!v ? '<div class="hint">Die Vorlage zu diesem Dokument ist nicht im Gerät oder wurde in Drive umbenannt oder entfernt.<br><button type="button" class="btn" data-act="kdVorlagen" data-busy="Vorlagen werden aus Drive geladen" style="margin-top:6px">Vorlagen laden</button></div>' : ''}
      ${warnung ? `<div class="hint" id="kdDoppelt"><span class="badge warn">Achtung</span> ${e(warnung)}</div>` : ''}
      ${stamm.length ? `<h3>Aus den Kundendaten</h3><div class="card">${stamm.join('')}<p class="mut">Änderungen gelten nur für dieses Dokument, Kundenstamm und myASI bleiben unverändert.</p></div>` : ''}
      ${weitere.length ? `<h3>Weitere Angaben</h3><div class="card">${weitere.join('')}${istAush(v) ? `<div id="aushLeer">${zu ? '' : Aush.leerHtml(n.f, e)}</div>` : ''}<p class="mut">${jePerson(n.gruppe) ? 'Diese Angaben stehen nur in diesem Dokument, die App übernimmt sie nicht in andere. Alle Felder können leer bleiben und von Hand ausgefüllt werden, dann wird kein Name gespeichert. Je Person ein eigenes Dokument anlegen.' : 'Diese Angaben merkt sich die App beim Speichern und trägt sie in weitere Dokumente ein. Anschriften und Telefonnummern bitte vor der Übergabe prüfen.'}</p></div>` : ''}
      ${istAush(v) ? Aush.html(n.f, dis, e) : ''}
      <h3>Abschluss</h3>
      <div class="card">
        ${!kopfPlatz(n) ? '<p class="mut">Auf diesem Aushang ist kein Platz für einen Dokumentenkopf.</p>' : Kopf.wahl(n.kopf, 'data-kdkopf', dis, { std: kopfStd(n), hinweis: kopfStd(n) !== 'ohne' ? 'SVG ist voreingestellt, MG nur nach Auswahl.' : 'Herausgeber ist das Unternehmen, deshalb üblich ohne Kopf. Mit Kopf bitte prüfen, ob das Dokument auf die vorgesehenen Seiten passt.' })}
        ${logoPlatz(n) ? await Logo.wahl(k, n.logo, 'data-kdlogo', dis) : '<p class="mut">Auf diesem Aushang ist kein Platz für ein Kundenlogo.</p>'}
        ${await sigHtml(n, v, zu)}
        ${n.status === 'entwurf' ? `<p><button type="button" class="btn ye" data-act="kdAbschluss" data-id="${e(n.id)}" ${v ? '' : 'disabled'}>Speichern &amp; abgleichen</button></p>
          <p class="mut">Hochgeladen wird nur dieses Dokument, ${n.art === 'pdf' ? 'als PDF' : 'als Word'} nach ${e(ordner)}.</p>`
          : `<p><button type="button" class="btn" data-act="kdOeffnen" data-id="${e(n.id)}">Wieder öffnen und bearbeiten</button></p>`}
        <p><button type="button" class="btn" data-act="kdWord" data-id="${e(n.id)}" ${v ? '' : 'disabled'}>Vorschau herunterladen</button>
          <button type="button" class="btn del" data-act="kdLoeschen" data-id="${e(n.id)}" style="margin-left:8px">Aus der App entfernen</button></p>
      </div>
      ${n.ablage ? `<h3>Übergabe an den Kunden</h3><div class="card"><p style="overflow-wrap:anywhere">Ablage: ${e(n.ablage.pfad)}</p>
        ${n.seitenWarnung ? `<p><span class="badge warn">PDF hat ${e(n.seitenWarnung)} Seiten</span> Vorgesehen: ${v ? e(v.seiten) : 1}. Bitte lange Einträge kürzen.</p>` : ''}
        ${(n.eng || []).length ? `<p><span class="badge warn">Text zu lang</span> Passt nicht ganz ins Feld: ${n.eng.map(e).join('; ')}. Bitte kürzen.</p>` : ''}
        ${n.pdfFehler ? `<p><span class="badge warn">PDF nicht erzeugt</span> ${e(n.pdfFehler)}. Das Word ist in Drive.</p>` : ''}
        ${Dateien.bereitHtml()}
        <p>${n.pdfId ? `<a class="btn" href="https://drive.google.com/file/d/${e(n.pdfId)}/view" target="_blank" rel="noopener">PDF ansehen</a>
          ${navigator.canShare ? `<button type="button" class="btn" data-act="dateiTeilen" data-busy="Datei wird zum Teilen geladen" data-id="${e(n.pdfId)}" data-name="${e(dateiname(n).replace(/\.docx$/, '.pdf'))}" data-mime="application/pdf">PDF teilen</button>` : ''}` : ''}
          ${n.driveId ? `<a class="btn" href="https://drive.google.com/file/d/${e(n.driveId)}/view" target="_blank" rel="noopener">Word in Drive</a> ${Pdf.knopf(n.driveId, n.pdfId, v && v.seiten)}` : ''}
          <a class="btn" href="#dateien/${e(k.id)}~${e(n.ablage.ordnerId)}">Ordner beim Kunden</a></p>
        <p class="mut">Die App versendet nichts von selbst.</p></div>` : ''}`;
  }

  // Abschnitt im Kundendetail
  async function kundenBlock(k) {
    if (!k) return '';
    const l = (await DB.byIndex('dokumente', 'kunde', k.id)).sort((a, b) => b.datum.localeCompare(a.datum));
    const ids = new Set(l.map(n => n.id)), key = api.kSchl(k);
    const d = (await eintraegeSichtbar()).filter(x => x.kunde === key && !ids.has(x.id));
    return `<details class="card" id="kKd"><summary class="btn"><b>Kundendokumente (${l.length + d.length})</b></summary>
      <div class="list card">${[...l.map(n => zeile(n, `${e(n.name)} · ${api.datumDE(n.datum)}`)), ...d.map(x => zeileDrive(x, `${e(x.name)} · ${api.datumDE(x.datum)}`))].join('') || '<span class="mut">keine</span>'}</div>
      ${auswahl(await DB.setting('kdVorlagen'), k.id)}
    </details>`;
  }

  // ---------- Abgleich (aus app.js sync) ----------
  async function abgleich(kundenOrdner, appDir, nurId) {
    const offen = (await DB.all('dokumente')).filter(n => n.status === 'bereit' && (!nurId || n.id === nurId));
    if (!nurId || offen.length) { try { Busy.text('Abgleich: Vorlagen Kundendokumente prüfen …'); await vorlagenLaden(); } catch (err) { console.warn('Vorlagen Kundendokumente', err); } }
    const eintraege = [], fehler = [];
    let i = 0;
    for (const n of offen) {
      Busy.text(`Abgleich: Kundendokument ${++i} von ${offen.length} …`);
      const k = await DB.get('kunden', n.kundeId);
      if (!k) continue;
      const v = await vorlage(n.vorlage);
      if (!v || v.fehler) { fehler.push(`Vorlage „${n.name}“ fehlt oder ist nicht lesbar`); continue; }
      if (n.logo && logoPlatz(n) && !(await Logo.fuer(k))) { fehler.push(`Kundenlogo für „${k.name}“ fehlt`); continue; }
      const kid = await kundenOrdner(k), ordner = ziel(n.gruppe);
      const dir = await Drive.ensureFolder(ordner, kid);
      if (n.art === 'pdf') {
        const r = await fuellePdf(n, v);
        n.pdfId = await Drive.upload(dateiname(n), 'application/pdf', r.blob, dir, n.pdfId || undefined); n.eng = r.eng;
      } else {
        n.driveId = await Drive.upload(dateiname(n), DOCX, await wordFertig(n, v), dir, n.driveId || undefined);
        n.seitenWarnung = null;
        if (n.pdfId) try {   // PDF nur auf Wunsch (Marco 31.12.2026), nur ein schon vorhandenes PDF wird mit erneuert (js/pdf.js)
          Busy.text(`Abgleich: Kundendokument ${i} von ${offen.length}, PDF erneuern …`);
          const pdf = await Drive.pdfAusWord(n.driveId, appDir);
          const s = await pdfSeiten(pdf);
          n.seitenWarnung = v.seiten && s > v.seiten ? s : null;
          n.pdfId = await Drive.upload(dateiname(n).replace(/\.docx$/, '.pdf'), 'application/pdf', pdf, dir, n.pdfId || undefined);
          n.pdfFehler = null;
        } catch (err) { console.warn('PDF', err); n.pdfFehler = err.message || String(err); }
      }
      const kk = await DB.get('kunden', k.id) || k;   // Ordnername kann beim Anlegen ergänzt worden sein
      n.ablage = { pfad: `${await Dateien.kundenPfad(kk)}/${ordner}/${dateiname(n)}`, ordnerId: dir };
      n.status = 'synchronisiert'; n.syncAm = new Date().toISOString();
      await DB.put('dokumente', n);
      eintraege.push({ id: n.id, kunde: api.kSchl(kk), kundeName: kk.name, name: n.name, gruppe: n.gruppe, datum: n.f.Stand || n.datum, datei: dateiname(n), driveId: n.driveId || null, pdfId: n.pdfId || null, uebertragen: n.syncAm });
    }
    await uebersichtAbgleichen(appDir, eintraege);
    if (fehler.length) throw new Error('Kundendokumente: ' + fehler.join('; ') + '.');
    return eintraege.length;
  }
  const uebersichtAbgleichen = (appDir, eintraege = []) => Drive.wiederholen(() => uebersichtEinmal(appDir, eintraege));
  async function uebersichtEinmal(appDir, eintraege) {
    Busy.text('Abgleich: Übersicht Kundendokumente …');
    const x0 = await Drive.listeLesen(LISTE, appDir, leer()), l = x0.l, bekannt = await liste(), hin = [];
    if (l.format !== FORMAT) throw new Error('Übersicht Kundendokumente hat ein unbekanntes Format.');
    const neuA = await offeneAngaben();
    let geaendert = eintraege.length > 0;
    const weg = (await DB.setting('kdWeg')) || {};
    for (const x of l.eintraege) if (istWeg(x, weg[x.id]) && !istWeg(x, x.entfernt)) { x.entfernt = weg[x.id]; geaendert = true; }
    const fertig = [];   // [Art, Schlüssel, Feld, Zeit] der übertragenen Angaben
    // Dasselbe Feld inzwischen auf einem anderen Gerät anders eingetragen: neuere Angabe gilt, die ersetzte steht im Infocenter
    const pruefe = (was, alt = {}, da = {}, neu) => {
      const t = Object.entries(neu).filter(([f, x]) => da[f] && da[f].v !== x.v && da[f].am !== x.am && !(alt[f] && alt[f].v === da[f].v))
        .map(([f, x]) => `${Schutz.zeilen([{ pfad: [f], hier: x.v, dort: da[f].v }])[0]}. Es gilt die neuere Angabe (${da[f].am <= x.am ? 'dieses Gerät' : 'anderes Gerät'})`);
      if (t.length) hin.push([was, t]);
    };
    for (const t of ['asd', 'ind']) for (const [name, x] of Object.entries(neuA.allgemein[t])) {
      pruefe('Gemerkte Angaben für Kundendokumente', bekannt.allgemein[t], l.allgemein[t], { [name]: x });
      l.allgemein[t] = mische(l.allgemein[t], { [name]: x }); fertig.push(['allgemein', t, name, x.am]);
    }
    for (const [kid, felder] of Object.entries(neuA.kunden)) {
      const k = await DB.get('kunden', kid);
      if (!k || (k.typ === 'ind' && !k.driveFolderId)) continue;   // Individual-Kunde noch ohne Drive-Ordner: später
      const key = api.kSchl(k);
      pruefe(`Gemerkte Angaben: ${k.name}`, bekannt.kunden[key], l.kunden[key], felder);
      l.kunden[key] = mische(l.kunden[key], felder);
      for (const [name, x] of Object.entries(felder)) fertig.push(['kunden', kid, name, x.am]);
    }
    if (geaendert || fertig.length) {
      const ids = new Set(eintraege.map(x => x.id));
      l.eintraege = [...l.eintraege.filter(x => !ids.has(x.id)), ...eintraege];
      l.geaendert = new Date().toISOString();
      await Drive.listeSchreiben(LISTE, appDir, l, x0);
      for (const [w, t] of hin) await Schutz.hinweis(w, t, '#kd');
    }
    await DB.setting('kdListe', l);
    const wegJetzt = (await DB.setting('kdWeg')) || {};
    for (const [id, am] of Object.entries(weg)) if (wegJetzt[id] === am) delete wegJetzt[id];
    await DB.setting('kdWeg', wegJetzt);
    // Auf einem anderen Gerät entfernt: auch hier aus der Liste nehmen, angefangene Bearbeitungen bleiben
    for (const x of l.eintraege.filter(x => istWeg(x, x.entfernt))) {
      const n = await DB.get('dokumente', x.id);
      if (n && n.status === 'synchronisiert' && istWeg({ uebertragen: n.syncAm }, x.entfernt)) await DB.del('dokumente', n.id);
    }
    // Nur entfernen, was übertragen ist; inzwischen neu erfasste Angaben bleiben offen
    const jetzt = await offeneAngaben();
    for (const [art, s, name, am] of fertig) {
      const o = jetzt[art][s];
      if (o && o[name] && o[name].am === am) delete o[name];
      if (art === 'kunden' && o && !Object.keys(o).length) delete jetzt.kunden[s];
    }
    await DB.setting('kdNeu', jetzt);
  }

  // ---------- Eingaben und Knöpfe ----------
  const aushLeer = n => { const d = document.getElementById('aushLeer'); if (d) { d.innerHTML = Aush.leerHtml(n.f, e); const l = Aush.pflicht(n.f); document.querySelectorAll('[data-kdf]').forEach(x => { x.dataset.pf = l.includes(x.dataset.kdf) ? 'G' : ''; }); } };
  async function eingabe(el) {
    const id = api.aktuell().arg, name = el.dataset.kdf;
    let weg = false; const n = await aendern(id, x => { if ((x.f[name] || '') !== el.value && x.sigs) { weg = true; delete x.sigs; } x.f[name] = el.value; });
    if (weg) { api.toast('Inhalt geändert: Unterschriften wurden verworfen und sind neu einzuholen.', 6000); await api.render(); return; }
    aushLeer(n);
    if (UEBERNEHMEN.test(name)) {   // Anschrift und Telefon derselben Einrichtung ergänzen, wenn leer
      const k = await DB.get('kunden', n.kundeId);
      const a = k && (await vorschlaege(k, name)).get(el.value), art = name.replace(/ Name$/, ''), dazu = {};
      if (a) for (const z of ['Anschrift', 'Telefon']) { const f = `${art} ${z}`; if (f in n.f && !n.f[f] && a[f] && a[f].v) dazu[f] = a[f].v; }
      if (Object.keys(dazu).length) { await aendern(id, x => Object.assign(x.f, dazu)); api.render(); }
    }
  }
  async function aktion(t) {
    switch (t.dataset.act) {
      case 'kdErstKunde': { const kid = await Pflicht.ohneKunde('#kdKunde', 'Neues Dokument'); if (kid) { await DB.setting('kdKunde', kid); await api.render(); } return true; }
      case 'kdVorlagen': {
        if (!navigator.onLine) { api.toast('Braucht Netz.'); return true; }
        await Drive.signIn(true); Drive.cacheLeeren();
        const c = await vorlagenLaden();
        api.toast(c ? `${c.vorlagen.length} Vorlage(n) im Gerät.` : 'Vorlagenordner in Drive nicht gefunden (myASI/' + PFAD.join('/') + ').', 5000);
        api.render(); return true;
      }
      case 'kdAbschluss': {
        await kette;
        const n = await DB.get('dokumente', t.dataset.id), v = n && await vorlage(n.vorlage);
        if (!n || n.status !== 'entwurf' || !v) return true;
        if (await Logo.fehlt(n.logo && logoPlatz(n), await DB.get('kunden', n.kundeId))) return true;
        const kunde = await DB.get('kunden', n.kundeId), l = luecken(n, v), warnung = await doppelt(n, kunde);
        Busy.aus();
        if (!(await Pflicht.fragen(n.name, l, { hin: [warnung], kunde, folge: 'Diese Stellen bleiben im Dokument leer und lassen sich von Hand oder später in der App ergänzen. Das Dokument bleibt als unvollständig markiert.' }))) return true;
        await Vorgang.abschliessen({ was: n.name, sync: () => api.sync({ art: 'dokument', id: n.id }), render: api.render, toast: api.toast,
          angekommen: async () => ((await DB.get('dokumente', n.id)) || {}).status === 'synchronisiert',
          setzen: async () => { await merken(n, await DB.get('kunden', n.kundeId), v); await aendern(n.id, x => { x.pfOffen = Pflicht.vermerk(l); x.status = 'bereit'; }); } });
        return true;
      }
      case 'kdOeffnen': {
        const n = await DB.get('dokumente', t.dataset.id);
        if (n.status === 'synchronisiert' && !confirm('Beim nächsten „Speichern & abgleichen“ ersetzt die neue Fassung die Dateien in Drive. Der Stand wird auf heute gesetzt, am Handy geleistete Unterschriften werden verworfen.\n\nSoll die alte Fassung erhalten bleiben, stattdessen beim Kunden ein neues Dokument anlegen. Fortfahren?')) return true;
        await aendern(n.id, x => { x.status = 'entwurf'; delete x.sigs; if ('Stand' in x.f) x.f.Stand = heute(); });
        api.render(); return true;
      }
      case 'kdWord': {
        await kette;
        const n = await DB.get('dokumente', t.dataset.id);
        const v = await vorlage(n.vorlage);
        let blob;
        if (n.art === 'pdf') { const r = await fuellePdf(n, v); blob = r.blob; if (r.eng.length) api.toast('Zu lang für das Feld: ' + r.eng.join('; '), 7000); }
        else blob = n.status === 'entwurf' ? await word(n, v) : await wordFertig(n, v);
        api.speichern(blob, (n.status === 'entwurf' ? 'ENTWURF_' : '') + dateiname(n));
        return true;
      }
      case 'kdLoeschen': {
        await kette;
        const id = t.dataset.id, n = await DB.get('dokumente', id), x = (await eintraegeSichtbar()).find(y => y.id === id);
        if (!n && !x) { api.render(); return true; }
        const k = n && await DB.get('kunden', n.kundeId), imDrive = !!(x || n.driveId || n.pdfId);
        if (!Vorgang.entfernenOk({ was: `„${(n || x).name}“ (${k ? k.name : x ? x.kundeName : '?'}, ${api.datumDE((n || x).datum)})`, imDrive, ueberall: true,
          zusatz: imDrive && n && n.status !== 'synchronisiert' ? 'Noch nicht übertragene Änderungen gehen verloren.' : '' })) return true;
        if (imDrive) { const weg = (await DB.setting('kdWeg')) || {}; weg[id] = new Date().toISOString(); await DB.setting('kdWeg', weg); }
        if (n) await DB.del('dokumente', id);
        api.toast(imDrive ? 'Aus der App entfernt. Für die anderen Geräte bitte noch abgleichen.' : 'Aus der App entfernt.', 5000);
        if (n && location.hash === '#kd/' + id) { location.hash = 'kunde/' + n.kundeId; return true; }
        await api.render();
        return true;
      }
    }
    return false;
  }
  function init(a) {
    api = a;
    Uf.quelle('kd', {
      async kopf(key) { await kette; const [id, i] = key.split('|'), n = await DB.get('dokumente', id), k = await DB.get('kunden', n.kundeId) || {}, t = (await sigSpalten(n, await vorlage(n.vorlage)))[+i]; return [`<b>${e(n.name)}</b> · ${e(k.name || '')} · ${api.datumDE(n.f.Stand || n.datum)}<br><span>${e(t)}</span>`, `Unterschrift${(n.sigName || {})[t] ? ': ' + e(n.sigName[t]) : ''}`]; },
      async setzen(key, sig) { const [id, i] = key.split('|'), n = await DB.get('dokumente', id), t = (await sigSpalten(n, await vorlage(n.vorlage)))[+i]; await aendern(id, x => { x.sigs = { ...x.sigs }; if (sig) x.sigs[t] = sig; else delete x.sigs[t]; if (!Object.keys(x.sigs).length) delete x.sigs; }); }
    });
    document.addEventListener('change', ev => {
      const el = ev.target;
      if (el.matches && el.matches('[data-kdsig]')) { aendern(api.aktuell().arg, x => { x.sigName = { ...x.sigName, [el.dataset.kdsig]: el.value }; }).catch(err => api.toast(err.message || String(err), 6000)); return; }
      if (el.id === 'kdKunde') { DB.setting('kdKunde', el.value).then(() => api.render()); return; }
      if (el.matches && el.matches('[data-kdkopf]')) { aendern(api.aktuell().arg, x => { x.kopf = el.value; }).catch(err => api.toast(err.message || String(err), 6000)); return; }
      if (el.matches && el.matches('[data-kdlogo]')) { aendern(api.aktuell().arg, x => { x.logo = el.checked; }).catch(err => api.toast(err.message || String(err), 6000)); return; }
      if (el.matches && el.matches('[data-aush]')) {
        let zuviel = false; const id = api.aktuell().arg;
        aendern(id, x => { const w = Aush.umschalten(x.f, el.dataset.aush, el.checked); if (w === null) zuviel = true; else x.f[Aush.FELD] = w; }).then(n => {
          if (zuviel) { el.checked = false; api.toast(`Höchstens ${Aush.MAX} Vorschriften passen auf eine Seite.`, 5000); }
          const b = document.querySelector('#aushWahl summary b'); if (b) b.textContent = `Vorschriften mit QR-Code (${Aush.gewaehlt(n.f).length})`;
          aushLeer(n);
        }).catch(err => api.toast(err.message || String(err), 6000)); return;
      }
      if (el.matches && el.matches('[data-kdf]')) eingabe(el).catch(err => api.toast(err.message || String(err), 6000));
    });
  }
  return { views, aktion, init, kundenBlock, abgleich, uebersicht: uebersichtAbgleichen, vorlagenLaden, word, werkzeug: { TEILE, parse, ser, absaetze, ersetzen, logoWord, pdfSeiten }, _test: { felderLesen, pdfSeiten, ziel } };
})();
