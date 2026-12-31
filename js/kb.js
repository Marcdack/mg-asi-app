// Kurzbericht für den Kunden direkt nach der Begehung (Marco 30.12.2026): Arbeitssicherheit, Baustelle und Brandschutz, möglichst eine Seite.
// Entsteht im Gerät aus den eigenen Feststellungen, ohne Netz und ohne Claude. Sofortmaßnahmen stehen immer drin (mit je einem Foto),
// die übrigen Mängel wählt Marco aus. Der Kunde bestätigt nur Übergabe und Besprechung. „Allgemeine Notizen“ kommen nie hinein.
// Datensatz (Speicher kurzberichte): { id: '<art>~<Begehung>', art: besuch | baub | bra, vid, kundeId, wahl: {Punkt: true|false}, name, logo,
//   kopf (Dokumentenkopf, sonst wie in der Begehung),
//   sig: {png, am, ab}, fassungen: [{ am, datei, ab, sigAm, name, blob, word, wordId, driveId }] }. Eine fertige Fassung ändert sich nie mehr: Was der Kunde
//   bekommt, unterschreibt und was in Drive liegt, ist dasselbe PDF.
//   Das Word daneben hat denselben Inhalt und ist zum Weiterbearbeiten. Nach Änderungen entsteht eine neue Fassung daneben.
// Die Ablage folgt der Begehung: Der Ordner entsteht mit deren Abgleich, danach geht auch der Kurzbericht hoch.
const Kb = (() => {
  let api;
  const e = s => api.e(s), str = s => String(s == null ? '' : s).trim(), jetzt = () => new Date().toISOString(), DE = d => api.datumDE(d);
  const WAS = 'Kurzbericht', PERSON = 'Marco Guddack', UNTERNEHMEN = 'Die Verantwortung für die Umsetzung bleibt beim Unternehmen.';
  const STORE = { besuch: 'besuche', baub: 'baubegehungen', bra: 'brand' }, FACHKRAFT = 'SiFa';
  const schluessel = (art, id) => `${{ brand: 'bra', baubegehung: 'baub' }[art] || art}~${id}`;
  const teilen = id => { const i = id.indexOf('~'); return [id.slice(0, i), id.slice(i + 1)]; };
  const leer = (id, kundeId) => { const [art, vid] = teilen(id); return { id, art, vid, kundeId, wahl: {}, name: '', logo: false, sig: null, fassungen: [], erstellt: jetzt() }; };
  let kette = Promise.resolve();
  function aendern(id, fn) {
    const lauf = kette.then(async () => {
      const [art, vid] = teilen(id), v = await DB.get(STORE[art], vid), x = await DB.get('kurzberichte', id) || leer(id, v && v.kundeId);
      fn(x); x.geaendert = jetzt(); await DB.put('kurzberichte', x); return x;
    });
    kette = lauf.catch(() => {}); return lauf;
  }

  // ---------- Inhalt aus den drei Begehungsarten ----------
  // Punkt: { id, ort, text, mass, wer, frist, sofort, an (Vorgabe der Auswahl), foto }
  const zeit = (a, z) => a ? `, ${a}${z ? ` bis ${z}` : ''} Uhr` : '';
  async function ausBesuch(b) {
    const k = await DB.get('kunden', b.kundeId) || {}, fotos = (await DB.byIndex('dateien', 'besuch', b.id)).filter(f => f.art === 'foto').sort((x, y) => x.nr - y.nr);
    const punkte = (b.feststellungen || []).map(x => {
      const [text, rest = ''] = str(x.notiz).replace(/\nGrundlage: .*$/s, '').split(/\nMaßnahme: /);   // Brandschutz-Zusatz bis 0.6.96: Maßnahme stand in der Notiz
      return { id: x.id, ort: x.bereich, text: str(text), mass: str(x.massnahme) || str(rest), wer: str(x.wer), frist: x.sofort ? '' : x.frist, sofort: !!x.sofort, an: true, foto: fotos.find(f => f.fst === x.id) };
    }).filter(x => x.text || x.mass || x.foto);
    // In den Checklisten markierte Mängel: zur Auswahl, aber nicht voreingestellt
    const kat = ((b.ckl || {}).listen || []).length ? await Ckl.katalog() : null;
    if (kat) for (const c of Ckl.export(b, kat, Object.fromEntries(fotos.map(f => [f.id, f.id])))) for (const f of c.fragen) if (f.mangel) punkte.push({ id: `ck|${c.id}|${f.nr}|${f.frage.slice(0, 60)}`, ort: f.abschnitt || c.name,
      text: [f.frage + (f.antwort ? ` Antwort: ${f.antwort}.` : ''), f.angabe, f.bemerkung].map(str).filter(Boolean).join(' '), mass: str(f.massnahmeVorlage), wer: '', frist: '', sofort: false, an: false, foto: fotos.find(y => f.fotos.includes(y.id)) });
    const hin = await Bra.hinweis(b);
    return { titel: 'Kurzbericht zur Begehung Arbeitssicherheit', bereich: 'Arbeitssicherheit', was: 'Begehung', grund: '§ 6 Nr. 3 Arbeitssicherheitsgesetz', k, datum: b.datum, firma: k.name, zu: b.status !== 'erfassung', status: b.status, ordner: ((b.ablage || {}).begehung || {}).ordnerId, pfad: ((b.ablage || {}).begehung || {}).pfad,
      zeit: zeit(api.uhr(b.beginn), api.uhr(b.ende)), kopf: [['Unternehmen', [k.name, Psa.adresse(k)].filter(Boolean).join(', ')], ['Datum, Zeit', ''], ['Teilnehmer', b.teilnehmer], ['Begangene Bereiche', (b.bereiche || []).filter(x => x !== 'Allgemein').join(', ')]],
      punkte, mehr: 0, rolle: FACHKRAFT, kunde: 'Unternehmen', schluss: UNTERNEHMEN, hinweise: hin ? [hin.replace('im Bericht', 'im Kurzbericht')] : [] };
  }
  async function ausBau(g) {
    const T = Bau.teile, b = await DB.get('baustellen', g.baustelleId), s = b.stamm, k = await T.kundeVon(b) || { name: b.kunde.name }, fotos = await T.fotosVon(g.id), sige = !/^(SiFa|Fachkraft)/.test(s.rolle || '');
    const punkt = (m, ref, x = {}) => ({ id: ref, ort: str(m.ort), text: str(m.text), mass: str(m.massnahme), wer: T.firmaName(b, m.firmaId), frist: m.stufe === 'gefahr' ? '' : m.frist, sofort: m.stufe === 'gefahr', an: m.stufe === 'mangel', foto: fotos.find(f => f.ref === ref), ...x });
    // Gefahren aus früheren Begehungen, die nicht als erledigt bestätigt sind, bleiben Sofortmaßnahmen; andere frühere Mängel nur auf Wunsch
    const alt = T.altOffen(g, b).filter(m => (g.kontrolle[m.id] || {}).w !== 'erledigt').map(m => punkt(m, 'k.' + m.id, { text: `${str(m.text)} (offen seit ${DE(m.datum)})`, an: false, frist: m.stufe === 'gefahr' ? '' : (g.kontrolle[m.id] || {}).frist || m.frist }));
    return { titel: 'Kurzbericht zur Baustellenbegehung', bereich: 'Baustellenkoordination (SiGeKo)', was: 'Baustellenbegehung', grund: sige ? '§ 3 Baustellenverordnung' : '§ 6 Nr. 3 Arbeitssicherheitsgesetz', k, datum: g.datum, firma: s.name, zu: g.status !== 'erfassung', status: g.status, ordner: (g.ablage || {}).ordnerId, pfad: (g.ablage || {}).pfad,
      zeit: zeit(T.hhmm(g.beginn), T.hhmm(g.ende)), kopf: [['Baustelle', [s.name, T.adresse(b)].filter(Boolean).join(', ')], str(s.bauherr) ? ['Bauherr', s.bauherr] : ['Auftraggeber', k.name], ['Datum, Zeit', ''], ['Teilnehmer', g.teilnehmer],
        ['Angetroffene Firmen', (b.firmen || []).filter(f => !f.weg && g.anwesend.includes(f.id)).map(f => f.name).join(', ')], ['Laufende Arbeiten', g.arbeiten]],
      punkte: [...g.maengel.map(m => punkt(m, 'm.' + m.id)), ...alt].filter(x => x.text || x.mass || x.foto), mehr: 0, rolle: sige ? 'SiGe-Koordinator' : FACHKRAFT, kunde: 'Bauherr oder Bauleitung', schluss: 'Die Verantwortung des Bauherrn und der ausführenden Unternehmen bleibt unberührt.', hinweise: [] };
  }
  async function ausBrand(v) {
    const T = Bra.teile, k = await DB.get('kunden', v.kundeId) || {}, fotos = await T.fotosVon(v.id), l = T.befunde(v);
    return { titel: 'Kurzbericht zur Brandschutzbegehung', bereich: 'Brandschutz', was: 'Brandschutzbegehung', grund: '§ 10 Arbeitsschutzgesetz, ASR A2.2, ASR A2.3', k, datum: v.datum, firma: k.name, zu: v.status !== 'entwurf', status: v.status, ordner: (v.ablage || {}).ordnerId, pfad: (v.ablage || {}).pfad,
      zeit: '', kopf: [['Unternehmen', [k.name, Psa.adresse(k)].filter(Boolean).join(', ')], ['Datum', ''], ['Teilnehmer', v.teilnehmer], ['Begangene Bereiche', v.bereiche]],
      punkte: l.filter(x => x.w === 'nio').map(x => ({ id: x.ref, ort: str(x.ort), text: [str(x.titel), str(x.n)].filter(Boolean).join(': '), mass: [x.sofort, x.mass].map(str).filter(Boolean).join('. ').replace(/([.!?])\. /, '$1 '), wer: str(x.wer), frist: x.code === 'P1' ? '' : x.frist || 'sofort', sofort: x.code === 'P1', an: x.code !== 'P4', foto: fotos.find(f => f.ref === x.ref) })),
      mehr: l.filter(x => x.w === 'offen').length, rolle: FACHKRAFT, zusatz: T.ROLLE.replace(/^[^,]*/, ''), kunde: 'Unternehmen', schluss: UNTERNEHMEN, hinweise: [] };
  }
  // Begehung mit Auswahl: { sofort, weitere, rest, ab }
  async function modell(id) {
    const [art, vid] = teilen(id), store = STORE[art], v = store && await DB.get(store, vid); if (!v) return null;
    await Bra.teile.warten();
    const m = await ({ besuch: ausBesuch, baub: ausBau, bra: ausBrand })[art](v), r = await DB.get('kurzberichte', id) || leer(id, v.kundeId);
    const an = x => x.sofort || (r.wahl[x.id] === undefined ? x.an : r.wahl[x.id]);
    m.sofort = m.punkte.filter(x => x.sofort); m.weitere = m.punkte.filter(x => !x.sofort && an(x)).sort((x, y) => (!x.frist - !y.frist) || String(x.frist).localeCompare(String(y.frist)));
    m.rest = m.punkte.length - m.sofort.length - m.weitere.length + m.mehr;
    m.kopfArt = Kopf.art(r.kopf || v.kopf);
    // Uhrzeit zählt nicht: Das Ende wird oft erst nach der Übergabe eingetragen
    m.ab = Uf.abdruck([m.datum, m.kopf, [...m.sofort, ...m.weitere].map(({ foto, an: _, ...x }) => [x, foto && foto.id]), m.rest, !!r.logo]);
    return Object.assign(m, { art, v, r, an });
  }
  const letzte = r => r.fassungen[r.fassungen.length - 1] || null;
  const aktuell = m => { const f = letzte(m.r), s = Uf.gilt(m.r.sig, m.ab); return !!f && f.ab === m.ab && (f.kopf || 'ohne') === m.kopfArt && (f.sigAm || '') === ((s && s.am) || '') && (!s || f.name === str(m.r.name)); };

  // ---------- PDF ----------
  const CM = 72 / 2.54, BR = 595.28, HO = 841.89, LI = 2.2 * CM, UN = 1.7 * CM, W = 17 * CM;
  async function pdf(m, { sig = null, sifa = null, name = '', logo = null, vorschau = false, am = jetzt() } = {}) {
    const P = await KdPdf.lib(), doc = await P.PDFDocument.create(), normal = await doc.embedFont(P.StandardFonts.Helvetica), fett = await doc.embedFont(P.StandardFonts.HelveticaBold);
    const farbe = h => P.rgb(...[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)), messen = document.createElement('canvas').getContext('2d');
    const tag = new Date(am).toLocaleDateString('sv-SE');
    const K = await Kopf.teile(m.kopfArt, `${m.bereich} | ${WAS}`), OB = K ? 79 : 2.2 * CM;   // mit Kopf beginnt der Text wie in den Word-Berichten
    let seite, y;   // y: Abstand vom oberen Rand
    const neueSeite = () => { seite = doc.addPage([BR, HO]); y = OB; }; neueSeite();
    const platz = h => { if (y + h > HO - UN) neueSeite(); };
    const std = new Map(), geht = t => { if (!std.has(t)) { let ok = true; try { normal.encodeText(t); } catch (_) { ok = false; } std.set(t, ok); } return std.get(t); };
    const schrift = (g, b) => `${b ? 'bold ' : ''}${g}px Arial, Helvetica, sans-serif`;
    const breite = (t, g, b) => { if (geht(t)) return (b ? fett : normal).widthOfTextAtSize(t, g); messen.font = schrift(100, b); return messen.measureText(t).width * g / 100; };
    function umbruch(t, g, b, max) {
      const out = [];
      for (const abs of String(t == null ? '' : t).replace(/\r/g, '').replace(/[\t\u00a0\u202f\u2009]/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u200b-\u200f\ufeff]/g, '').split('\n')) {
        let z = '';
        for (let w of abs.split(/ +/)) {
          if (breite(z ? z + ' ' + w : w, g, b) <= max) { z = z ? z + ' ' + w : w; continue; }
          if (z) out.push(z);
          while (breite(w, g, b) > max) { let n = w.length - 1; while (n > 1 && breite(w.slice(0, n), g, b) > max) n--; out.push(w.slice(0, n)); w = w.slice(n); }
          z = w;
        }
        out.push(z);
      }
      return out;
    }
    async function zeile(t, x, oben, g, b, c = '000000') {   // oben: Oberkante der Zeile
      if (!t) return;
      if (geht(t)) return void seite.drawText(t, { x, y: HO - oben - g * .93, size: g, font: b ? fett : normal, color: farbe(c) });
      const f = 6, l = document.createElement('canvas'), br = breite(t, g, b); l.width = Math.ceil(br * f) + f * 2; l.height = Math.ceil(g * 1.4 * f);   // Zeichen außerhalb der Standardschrift (ł, ş) als Bild
      const k = l.getContext('2d'); k.font = schrift(g * f, b); k.fillStyle = '#' + c; k.fillText(t, 0, g * f * .93);
      seite.drawImage(await doc.embedPng(l.toDataURL('image/png')), { x, y: HO - oben - l.height / f, width: l.width / f, height: l.height / f });
    }
    async function absatz(t, g, { b = false, c, vor = 0, nach = 0 } = {}) { y += vor; for (const z of umbruch(t, g, b, W)) { platz(g * 1.17); await zeile(z, LI, y, g, b, c); y += g * 1.17; } y += nach; }
    const kasten = (x, oben, b, h, f) => seite.drawRectangle({ x, y: HO - oben - h, width: b, height: h, borderColor: farbe('A6A6A6'), borderWidth: .5, ...(f ? { color: farbe(f) } : {}) });
    const RA = 3, LH = 1.15;
    // Zelle: Text oder { t, b, f (Füllung), bild }. Zu hohe Zeilen werden geteilt, die Kopfzeile wiederholt sich auf neuen Seiten.
    async function tabelle(spalten, kopf, zeilen, { g = 9, min = 17 } = {}) {
      const br = spalten.map(x => x * CM), norm = z => z.map((c, i) => { const o = c && typeof c === 'object' ? c : { t: c }; return { ...o, z: o.bild ? [] : umbruch(o.t, g, o.b, br[i] - 2 * RA) }; });
      const hoch = z => Math.max(min, ...z.map(c => c.bild ? c.bild.h + 5 : c.z.length * g * LH + 5)), ganz = HO - OB - UN - (kopf ? 40 : 0);
      async function malen(z, h) {
        let x = LI;
        for (let i = 0; i < z.length; i++) {
          const c = z[i]; kasten(x, y, br[i], h, c.f);
          if (c.bild) seite.drawImage(c.bild.img, { x: x + (br[i] - c.bild.w) / 2, y: HO - y - (h + c.bild.h) / 2, width: c.bild.w, height: c.bild.h });
          else { let o = y + (h - c.z.length * g * LH) / 2 + .6; for (const t of c.z) { await zeile(t, x + RA, o, g, c.b); o += g * LH; } }
          x += br[i];
        }
        y += h;
      }
      const kz = kopf && norm(kopf.map(t => ({ t, b: true, f: 'D9D9D9' }))), kopfMalen = async () => { if (kz) await malen(kz, hoch(kz)); };
      let erste = true;
      for (const roh of zeilen) {
        let z = norm(roh); const teile = [];
        while (hoch(z) > ganz) { const n = Math.floor((ganz - 5) / (g * LH)); teile.push(z.map(c => ({ ...c, z: c.z.slice(0, n) }))); z = z.map(c => ({ ...c, bild: null, z: c.z.slice(n) })); }
        for (const t of [...teile, z]) {
          const h = hoch(t);
          if (erste) { platz(h + (kz ? hoch(kz) : 0)); await kopfMalen(); erste = false; }
          else if (y + h > HO - UN) { neueSeite(); await kopfMalen(); }
          await malen(t, h);
        }
      }
    }
    const bildLaden = async (blob, bm, hm, png) => { const d = await blob.arrayBuffer(), img = png ? await doc.embedPng(d) : await doc.embedJpg(d), f = Math.min(bm / img.width, hm / img.height); return { img, w: img.width * f, h: img.height * f }; };

    // Dokumentenkopf auf jeder Seite (js/kopf.js). Das Kundenlogo steht oben rechts auf Seite 1, mit Dokumentenkopf in der Mitte.
    async function dokumentenkopf() {
      if (K) {
        const img = await doc.embedPng(K.png);
        for (seite of doc.getPages()) {
          seite.drawImage(img, { x: LI, y: HO - 20 - 21.6 - K.hoch / 2, width: img.width / img.height * K.hoch, height: K.hoch });
          await zeile(K.texte[0], LI + W - breite(K.texte[0], 9, true), 30, 9, true, '263238'); await zeile(K.texte[1], LI + W - breite(K.texte[1], 8), 43, 8, false, '666666');
        }
      }
      if (!logo) return;
      seite = doc.getPages()[0];
      const [w, h] = Logo.passend(logo, 4.5 * CM, 1.5 * CM); seite.drawImage(await doc.embedPng(logo.png), { x: K ? LI + 195 - w / 2 : LI + W - w, y: HO - (K ? 41.6 + h / 2 : .5 * CM + h), width: w, height: h });
    }
    await absatz(m.titel, 16, { b: true, nach: 2 });
    await absatz('Grundlage: ' + m.grund, 9, { c: '595959', nach: 6 });
    await tabelle([4.4, 12.6], null, m.kopf.map(([a, b]) => [a, /^Datum/.test(a) ? DE(m.datum) + m.zeit : str(b)]).filter(z => z[1]).map(([a, b]) => [{ t: a, b: true, f: 'F2F2F2' }, b]), { g: 10, min: 18 });
    const titel = async (t, h) => { platz(h); await absatz(t, 12, { b: true, vor: 9, nach: 3 }); }, offen = 'noch festzulegen', wo = x => x.ort && x.ort !== 'Allgemein' ? `${x.ort}: ${x.text || 'offen'}` : x.text || 'offen';
    await titel('Sofort zu erledigen', 90);
    if (m.sofort.length) {
      const z = []; let n = 0;
      for (const x of m.sofort) z.push([{ t: String(++n), b: true, f: 'FF9B9B' }, wo(x), x.mass || offen, x.wer || offen, x.foto ? { bild: await bildLaden(await api.verkleinern(x.foto.blob, 800, .8), 3.3 * CM, 3.3 * CM) } : 'ohne Foto']);
      await tabelle([.9, 4.9, 5, 2.5, 3.7], ['Nr.', 'Festgestellt', 'Maßnahme', 'Verantwortlich', 'Foto'], z);
    } else await absatz('Bei der Begehung wurde keine Gefahr festgestellt, die sofortiges Handeln erfordert.', 10);
    await titel('Weitere wichtige Mängel', 70);
    if (m.weitere.length) await tabelle([.9, 5.4, 5.8, 2.8, 2.1], ['Nr.', 'Festgestellt', 'Maßnahme', 'Verantwortlich', 'Frist'], m.weitere.map((x, i) => [String(m.sofort.length + i + 1), wo(x), x.mass || 'folgt im ausführlichen Bericht', x.wer || offen, /^\d{4}-/.test(x.frist || '') ? DE(x.frist) : x.frist || offen]));
    else await absatz(m.rest ? 'In diesem Kurzbericht nicht aufgeführt.' : 'Keine weiteren Mängel erfasst.', 10);
    if (m.rest) await absatz(m.rest === 1 ? '1 weiterer Punkt steht im ausführlichen Bericht.' : `${m.rest} weitere Punkte stehen im ausführlichen Bericht.`, 9, { vor: 3 });
    // Schluss bleibt zusammen
    platz(170);
    await absatz((tag === m.datum ? 'Vorläufiger Kurzbericht vom Tag der Begehung.' : `Vorläufiger Kurzbericht zur Begehung vom ${DE(m.datum)}.`) + ' Maßgeblich ist der ausführliche Bericht, er folgt und kann weitere Punkte enthalten.', 10, { b: true, vor: 8, nach: 3 });
    await absatz(`Die Unterschrift bestätigt nur, dass der Kurzbericht übergeben und besprochen wurde. Sie ist keine Zustimmung zu einzelnen Feststellungen. ${m.schluss}`, 10, { nach: 9 });
    const f = W / 2, felder = [[`Erstellt von (${m.rolle})`, sifa, sifa ? `${DE(tag)}, ${PERSON}${m.zusatz || ''}` : ''], [`${m.kunde} (erhalten und besprochen)`, sig && Uf.alsBlob(sig.png), sig ? Uf.unter(sig, name, DE) : '']];
    for (let i = 0; i < 2; i++) {
      const [t, b, u] = felder[i], x = LI + i * f; kasten(x, y, f, 16, 'D9D9D9'); await zeile(t, x + RA, y + 3, 9, true); kasten(x, y + 16, f, 46);
      if (b) { const s = await bildLaden(b, 5 * CM, 1.35 * CM, true); seite.drawImage(s.img, { x: x + 6, y: HO - y - 16 - 46 + (46 - s.h) / 2, width: s.w, height: s.h }); }
      const zl = umbruch(u || 'Ort, Datum, Unterschrift', 9, false, f - 2 * RA).slice(0, 2); kasten(x, y + 62, f, 28); for (let j = 0; j < zl.length; j++) await zeile(zl[j], x + RA, y + 65 + j * 10.5, 9);
    }
    await dokumentenkopf();
    const alle = doc.getPages(); let fuss = `${m.titel}, ${m.firma}, ${DE(m.datum)}`; while (fuss.length > 20 && breite(fuss, 8) > W - 100) fuss = fuss.slice(0, -2);
    for (let i = 0; i < alle.length; i++) {
      seite = alle[i]; await zeile(fuss, LI, HO - 1.2 * CM, 8, false, '595959'); const t = `Seite ${i + 1} von ${alle.length}`; await zeile(t, LI + W - breite(t, 8), HO - 1.2 * CM, 8, false, '595959');
      if (vorschau) await zeile('VORSCHAU, nicht zur Weitergabe', LI, .9 * CM, 10, true, 'C62F22');
    }
    doc.setTitle(`${m.titel}, ${m.firma}, ${DE(m.datum)}`); doc.setAuthor(PERSON); doc.setCreator('MG-ASI'); doc.setProducer('MG-ASI');
    return { blob: new Blob([await doc.save()], { type: 'application/pdf' }), seiten: alle.length };
  }

  // ---------- Word ----------
  // Gleicher Inhalt wie das PDF, zum Weiterbearbeiten (Marco 31.12.2026: jedes Dokument in Word). Entsteht ebenfalls ohne Netz.
  async function word(m, { sig = null, sifa = null, name = '', logo = null, am = jetzt() } = {}) {
    const { par, run, txt, Formular } = Word, { F } = Formular, d = Word.dokument(), tag = new Date(am).toLocaleDateString('sv-SE'), offen = 'noch festzulegen';
    const wo = x => x.ort && x.ort !== 'Allgemein' ? `${x.ort}: ${x.text || 'offen'}` : x.text || 'offen', foto = async x => {
      if (!x.foto) return 'ohne Foto';
      const b = await api.verkleinern(x.foto.blob, 800, .8), g = await d.masse(b); return { xml: par(d.bild(b, g.w, g.h, 3.3 * 360000, 3.3 * 360000, 'Foto'), { after: 0, jc: 'center' }) };
    };
    const B = [Formular.kopf(m.titel, m.grund), Formular.daten(m.kopf.map(([a, b]) => [a, /^Datum/.test(a) ? DE(m.datum) + m.zeit : str(b)]).filter(z => z[1])), Formular.titel('Sofort zu erledigen')];
    if (m.sofort.length) {
      const z = []; let n = 0;
      for (const x of m.sofort) z.push([{ t: String(++n), b: 1, fill: F.rot }, wo(x), x.mass || offen, x.wer || offen, await foto(x)]);
      B.push(Formular.raster([.9, 4.9, 5, 2.5, 3.7], ['Nr.', 'Festgestellt', 'Maßnahme', 'Verantwortlich', 'Foto'], z));
    } else B.push(txt('Bei der Begehung wurde keine Gefahr festgestellt, die sofortiges Handeln erfordert.', { sz: 20 }));
    B.push(Formular.titel('Weitere wichtige Mängel'));
    if (m.weitere.length) B.push(Formular.raster([.9, 5.4, 5.8, 2.8, 2.1], ['Nr.', 'Festgestellt', 'Maßnahme', 'Verantwortlich', 'Frist'], m.weitere.map((x, i) => [String(m.sofort.length + i + 1), wo(x), x.mass || 'folgt im ausführlichen Bericht', x.wer || offen, /^\d{4}-/.test(x.frist || '') ? DE(x.frist) : x.frist || offen])));
    else B.push(txt(m.rest ? 'In diesem Kurzbericht nicht aufgeführt.' : 'Keine weiteren Mängel erfasst.', { sz: 20 }));
    if (m.rest) B.push(Formular.klein(m.rest === 1 ? '1 weiterer Punkt steht im ausführlichen Bericht.' : `${m.rest} weitere Punkte stehen im ausführlichen Bericht.`));
    B.push(par(run((tag === m.datum ? 'Vorläufiger Kurzbericht vom Tag der Begehung.' : `Vorläufiger Kurzbericht zur Begehung vom ${DE(m.datum)}.`) + ' Maßgeblich ist der ausführliche Bericht, er folgt und kann weitere Punkte enthalten.', { b: 1, sz: 20 }), { before: 160, keep: 1 }),
      par(run(`Die Unterschrift bestätigt nur, dass der Kurzbericht übergeben und besprochen wurde. Sie ist keine Zustimmung zu einzelnen Feststellungen. ${m.schluss}`, { sz: 20 }), { keep: 1 }),
      await Uf.block(d, [{ titel: `Erstellt von (${m.rolle})`, sig: sifa, unter: `${DE(tag)}, ${PERSON}${m.zusatz || ''}` }, { titel: `${m.kunde} (erhalten und besprochen)`, sig, unter: sig ? Uf.unter(sig, name, DE) : '' }]));
    let b = await d.fertig(B, `${m.titel}, ${m.firma}, ${DE(m.datum)}`, { formular: 1, sz: 22, kopf: [m.kopfArt, `${m.bereich} | ${WAS}`] });
    if (logo) { const ein = await Zip.lesen(b); Kd.werkzeug.logoWord(ein, logo, m.kopfArt !== 'ohne'); b = await Zip.schreiben(ein); }
    return b;
  }

  // ---------- Ansicht ----------
  const standText = (f, m) => `${new Date(f.am).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}, ${f.sigAm ? 'vom Kunden unterschrieben' : 'ohne Unterschrift des Kunden'} <span class="badge ${f.driveId ? 'ok' : ''}">${f.driveId ? 'in Drive' : m.ordner ? 'wartet auf Abgleich' : 'geht mit der Begehung nach Drive'}</span>`;
  // Abschnitt in der Begehung
  async function block(art, id, besuchId) {
    if (besuchId) return `<h3>${WAS} für den Kunden</h3><div class="card"><p class="mut">Den Kurzbericht erstellst du in der zugehörigen Begehung. Die Mängel aus dem Brandschutz stehen dort, sobald diese Brandschutzbegehung gespeichert ist.</p><p><a class="btn" href="#kb/besuch~${e(besuchId)}">${WAS} öffnen</a></p></div>`;
    const r = await DB.get('kurzberichte', schluessel(art, id)), f = r && letzte(r);
    return `<h3>${WAS} für den Kunden</h3><div class="card"><p><a class="btn" href="#kb/${art}~${e(id)}">${f ? `${WAS} öffnen` : `${WAS} erstellen`}</a>${f ? ` <span class="badge ${f.driveId ? 'ok' : ''}">${f.sigAm ? 'unterschrieben' : 'fertig'}</span>` : ''}</p>
      <p class="mut">Sofortmaßnahmen und wichtigste Mängel auf möglichst einer Seite, mit Unterschrift des Kunden. Geht ohne Netz.</p></div>`;
  }
  const punktHtml = (x, m) => `<div class="ck"><label class="chk"><input type="checkbox" data-kbwahl="${e(x.id)}" ${m.an(x) ? 'checked' : ''} ${x.sofort ? 'disabled' : ''}> <span><b>${e(x.ort || 'ohne Ort')}</b> ${e(x.text || 'Beschreibung offen')}<br><span class="mut">${x.mass ? 'Maßnahme: ' + e(x.mass) : ''}</span>${x.mass ? '' : `<span class="badge warn">Maßnahme offen</span><em class="pfw">${x.sofort ? 'Pflicht' : 'gesetzlich verlangt'}</em>`}
      <br><span class="mut">${e([x.wer || 'Verantwortlicher fehlt', x.sofort ? (x.foto ? 'mit Foto' : 'ohne Foto') : /^\d{4}-/.test(x.frist || '') ? 'bis ' + DE(x.frist) : x.frist || 'Frist fehlt'].join(' · '))}</span></span></label></div>`;
  async function seite(id) {
    const m = await modell(id); if (!m) return '<p>Die Begehung ist nicht in diesem Gerät. Fertige Kurzberichte liegen in Drive im Ordner der Begehung.</p>';
    if (m.art === 'bra' && m.v.besuchId) { location.replace('#kb/besuch~' + m.v.besuchId); return '<p class="mut">Wird geöffnet …</p>'; }
    const { r, k } = m, f = letzte(r), akt = aktuell(m), rest = m.punkte.filter(x => !x.sofort), sig = Uf.gilt(r.sig, m.ab), zurueck = '#' + id.replace('~', '/');
    const mails = [...new Map([...((k.ansprechListe || []).map(p => [str(p.email), p.name])), [str(k.email), '']].filter(x => x[0]).reverse()).entries()].reverse();
    return `<h2>${WAS}</h2><p class="mut">${e(m.firma)} · ${e(kundeArt(k))}</p>
      <p><a href="${e(zurueck)}">${m.was} vom ${DE(m.datum)}</a></p>
      ${m.hinweise.map(t => `<div class="hint">${e(t)}</div>`).join('')}
      <h3>Sofort zu erledigen (${m.sofort.length})</h3><div class="card">${m.sofort.map(x => punktHtml(x, m)).join('') || '<p class="mut">Nichts als sofort eingestuft. Das steht dann auch so im Kurzbericht.</p>'}${m.sofort.length ? '<p class="mut">Immer enthalten, mit dem ersten Foto des Punktes.</p>' : ''}</div>
      <h3>Weitere Mängel (${m.weitere.length} von ${rest.length} ausgewählt)</h3><div class="card">${rest.map(x => punktHtml(x, m)).join('') || '<p class="mut">Keine erfasst.</p>'}
        ${rest.length ? '<p class="mut">Nur die wichtigsten auswählen. Nicht ausgewählte Punkte erscheinen als Anzahl mit Verweis auf den ausführlichen Bericht.</p>' : ''}
        <p><a class="btn" href="${e(zurueck)}">Texte in der Begehung ändern</a></p></div>
      <div class="card"><h3>Abschluss</h3>${Kopf.wahl(m.kopfArt, 'data-kbf="kopf"')}${k.id ? await Logo.wahl(k, r.logo, 'data-kbf="logo"', '') : ''}
        <p><button type="button" class="btn" data-act="kbVorschau">Vorschau (PDF)</button> <span class="mut">vor der Unterschrift mit dem Kunden durchgehen</span></p>
        ${await Uf.sifaZeile()}
        ${Uf.feldFrei('kurz', id, r.sig, m.ab, r.name, 'data-kbf="name"', { wer: m.kunde === 'Unternehmen' ? 'Kunde' : m.kunde })}
        <p class="mut">Bestätigt nur Übergabe und Besprechung, nicht die Zustimmung zu einzelnen Punkten.</p>
        <p><button type="button" class="btn ${akt ? '' : 'ye'}" data-act="kbFertig" ${akt ? 'disabled' : ''}>${m.ordner ? 'Speichern &amp; abgleichen' : 'Kurzbericht fertigstellen'}</button></p>
        <p class="mut">${m.ordner ? 'Übertragen wird nur der Kurzbericht, in den Ordner der Begehung.' : 'Die Datei liegt danach im Gerät und kann sofort verschickt werden. Nach Drive geht sie zusammen mit der Begehung.'}</p></div>
      ${f ? `<div class="card" id="kbFertigK"><h3>Fertiger Kurzbericht</h3><p>${standText(f, m)} ${Pflicht.badge(r)}</p>
        ${akt ? '' : `<p><span class="badge warn">Inhalt oder Unterschrift geändert</span> Die fertige Datei zeigt noch den vorigen Stand. Mit „${m.ordner ? 'Speichern &amp; abgleichen' : 'Kurzbericht fertigstellen'}“ entsteht eine neue Fassung, die alte bleibt erhalten.</p>`}
        ${Dateien.bereitHtml()}
        <p class="row wrap"><button type="button" class="btn ${akt ? 'ye' : ''}" data-act="kbTeilen">Per E-Mail senden (Teilen)</button> <button type="button" class="btn" data-act="kbLaden">PDF herunterladen</button>${f.word ? ' <button type="button" class="btn" data-act="kbWord">Word herunterladen</button>' : ''}</p>
        <p class="mut">Im Teilen-Menü dein E-Mail-Programm wählen. Betreff, Text und PDF sind vorbereitet, Empfänger einsetzen und senden musst du selbst.</p>
        ${mails.length ? `<div class="list">${mails.map(([a, n]) => `<div class="lrow"><span class="grow" style="overflow-wrap:anywhere">${n ? e(n) + '<br>' : ''}<span class="mut">${e(a)}</span></span><button type="button" class="btn" data-act="kbMail" data-mail="${e(a)}">Adresse kopieren</button></div>`).join('')}</div>` : '<p class="mut">Beim Kunden ist keine E-Mail-Adresse hinterlegt.</p>'}
        ${r.fassungen.length > 1 ? `<p class="mut">Frühere Fassungen: ${r.fassungen.slice(0, -1).map(x => e(x.datei)).join(', ')}</p>` : ''}
        ${m.pfad && f.driveId ? `<p style="overflow-wrap:anywhere">Ablage: ${e(m.pfad)} <a href="https://drive.google.com/file/d/${e(f.driveId)}/view" target="_blank" rel="noopener">PDF ↗</a>${f.wordId ? ` <a href="https://drive.google.com/file/d/${e(f.wordId)}/view" target="_blank" rel="noopener">Word ↗</a>` : ''}</p>` : ''}</div>` : ''}`;
  }
  const views = { async kb(id) { return seite(id); } };

  // ---------- Knöpfe und Eingaben ----------
  const hier = () => api.aktuell().arg;
  // Vor Unterschrift und Fertigstellen: Sofortmaßnahmen sollen verständlich sein. Die Texte stehen in der Begehung, dorthin führt „Zum Feld“.
  const FOLGE = 'Im Kurzbericht steht dafür „offen“, „noch festzulegen“ oder der Verweis auf den ausführlichen Bericht.';
  function luecken(m) {
    const h = '#' + m.r.id.replace('~', '/'), feld = (x, f) => ({ h, z: m.art === 'besuch' ? `[data-vof="${f === 'text' ? 'notiz' : 'massnahme'}"][data-id="${x.id}"]` : m.art === 'baub' ? `[data-baum="${x.id.slice(2)}.${f === 'text' ? 'text' : 'massnahme'}"]` : `[data-braf$="${x.id}.${f === 'text' ? 'n' : 'mass'}"]` });
    const ohne = (f, t, s) => { const l = m.weitere.filter(x => !x[f]); return l.length && { s, t: `Weitere Mängel ohne ${t}: ${l.length}`, ...feld(l[0], f === 'mass' ? 'mass' : 'text') }; };
    return [...m.sofort.flatMap(x => [['text', 'Beschreibung'], ['mass', 'Maßnahme']].filter(([f]) => !x[f]).map(([f, t]) => ({ s: 'P', t: `Sofortmaßnahme ${x.ort || 'ohne Ort'}: ${t}`, ...feld(x, f) }))),
      ohne('mass', 'Maßnahme', 'G'), ohne('wer', 'Verantwortlichen', 'F'), ohne('frist', 'Frist', 'F')].filter(Boolean);
  }
  const bereit = m => Pflicht.fragen('Kurzbericht', luecken(m).filter(x => x.s === 'P'), { folge: FOLGE });
  const logoFuer = async m => m.r.logo ? Logo.bild(m.k) : null;
  async function fertigstellen(id) {
    await kette; const m = await modell(id); if (!m || (m.r.logo && await Logo.fehlt(true, m.k))) return;
    const sig = Uf.gilt(m.r.sig, m.ab), sifa = await Uf.sifa(true), hin = [...m.hinweise]; Busy.aus();
    if (m.sofort.some(x => !x.foto)) hin.push('Sofortmaßnahme ohne Foto');
    if (!sifa) hin.push(`${Uf.FEHLT}, das Feld bleibt leer`);
    if (!sig) hin.push('Keine Unterschrift des Kunden, das Feld bleibt für die Unterschrift auf Papier frei'); else if (!str(m.r.name)) hin.push('Name des Unterzeichners fehlt');
    const luecke = luecken(m), ok = await Pflicht.fragen('Kurzbericht', luecke, { hin, folge: FOLGE, kunde: m.k }); if (!ok) return;
    let seiten = 0;
    const setzen = async () => {
      const am = jetzt(), aus = Busy.an('Kurzbericht wird erstellt …');
      try {
        const o = { sig, sifa, name: str(m.r.name), logo: await logoFuer(m), am }, p = await pdf(m, o), w = await word(m, o); seiten = p.seiten;
        await aendern(id, r => {
          const uhr = api.uhr(am).replace(':', ''); let datei = `Kurzbericht_${m.datum}_${uhr}.pdf`; for (let i = 2; r.fassungen.some(x => x.datei === datei); i++) datei = `Kurzbericht_${m.datum}_${uhr}-${i}.pdf`;
          r.pfOffen = Pflicht.vermerk(luecke);
          r.fassungen.push({ am, datei, ab: m.ab, kopf: m.kopfArt, sigAm: sig ? sig.am : '', name: str(m.r.name), blob: p.blob, word: w, driveId: null }); r.ordnerId = m.ordner || r.ordnerId || null;
        });
      } finally { aus(); }
    };
    if (m.ordner) await Vorgang.abschliessen({ was: WAS, okSchonGefragt: ok === 'weiter', sync: () => api.sync({ art: 'kurz', id }), render: api.render, toast: api.toast, setzen, angekommen: async () => !!letzte(await DB.get('kurzberichte', id)).driveId });
    else {
      if (ok !== 'weiter' && !Vorgang.okFrage(WAS)) return; await setzen();
      await Vorgang.meldung('Kurzbericht fertig', `Die Datei liegt im Gerät (${seiten} ${seiten === 1 ? 'Seite' : 'Seiten'}) und kann jetzt verschickt werden. Nach Drive geht sie zusammen mit der Begehung.`);
    }
    await api.render(); const d = document.getElementById('kbFertigK'); if (d) d.scrollIntoView({ block: 'start' });
  }
  async function aktion(t) {
    const a = t.dataset.act; if (!a || !a.startsWith('kb')) return false; const id = hier(); if (a.startsWith('kbTeilen') || a === 'kbLaden' || a === 'kbWord') {
      const m = await modell(id), f = m && letzte(m.r); if (!f || !f.blob) { api.toast('Datei nicht mehr im Gerät. Sie liegt in Drive.'); return true; }
      if (a === 'kbWord') { const n = f.datei.replace(/\.pdf$/, '.docx'); if (f.word) { api.speichern(f.word, n); api.toast(`„${n}“ wird heruntergeladen.`); } return true; }
      if (a === 'kbLaden') { api.speichern(f.blob, f.datei); api.toast(`„${f.datei}“ wird heruntergeladen.`); return true; }
      Busy.aus(); if (!aktuell(m) && !confirm('Die fertige Datei zeigt nicht den aktuellen Stand.\n\nTrotzdem diese Fassung teilen?')) return true;
      await Dateien.teilen(new File([f.blob], f.datei, { type: 'application/pdf' }), { title: `${m.titel} vom ${DE(m.datum)}, ${m.firma}`,
        text: `Guten Tag,\n\nanbei erhalten Sie den Kurzbericht zur ${m.was} vom ${DE(m.datum)}. ${m.sofort.length ? 'Bitte beachten Sie die sofort zu erledigenden Punkte. ' : ''}Der Kurzbericht ist vorläufig, der ausführliche Bericht folgt.\n\nMit freundlichen Grüßen\n${PERSON}` });
      return true;
    }
    if (a === 'kbFertig') { await fertigstellen(id); return true; }
    if (a === 'kbVorschau') { await kette; const m = await modell(id); if (m.r.logo && await Logo.fehlt(true, m.k)) return true; const p = await pdf(m, { logo: await logoFuer(m), vorschau: true }); api.speichern(p.blob, `VORSCHAU_Kurzbericht_${m.datum}.pdf`); api.toast(`Vorschau wird heruntergeladen (${p.seiten} ${p.seiten === 1 ? 'Seite' : 'Seiten'}).`); return true; }
    if (a === 'kbMail') { try { await navigator.clipboard.writeText(t.dataset.mail); api.toast('Adresse kopiert.'); } catch (_) { api.toast('Kopieren nicht möglich: ' + t.dataset.mail, 8000); } return true; }
    return false;
  }

  // ---------- Abgleich ----------
  // Fertige Fassungen in den Ordner der Begehung. Gibt es ihn noch nicht, warten sie auf deren Abgleich.
  async function abgleich(nurId) {
    let n = 0; const fehler = [];
    for (const r of await DB.all('kurzberichte')) {
      if (nurId && r.id !== nurId) continue;
      const m = await modell(r.id).catch(() => null), dir = (m && m.ordner) || r.ordnerId, offen = r.fassungen.filter(f => !f.driveId && f.blob);
      if (!m && (!offen.length || !dir)) { await DB.del('kurzberichte', r.id); continue; }   // Begehung aus dem Gerät entfernt
      if (!dir) continue;
      try {
        for (const f of offen) {
          Busy.text(`Abgleich: ${WAS} ${f.datei} …`);
          let datei = f.datei; for (let i = 2; await Drive.findFile(datei, dir); i++) datei = f.datei.replace('.pdf', `-${i}.pdf`);   // zwei Begehungen am selben Tag teilen sich den Ordner
          // Word zuerst: Bricht es danach ab, bleibt die Fassung offen, das Word wird beim nächsten Mal ersetzt statt doppelt angelegt
          let wordId = f.wordId || null;
          if (f.word) { wordId = await Drive.upload(datei.replace(/\.pdf$/, '.docx'), Pdf.DOCX, f.word, dir, wordId || undefined); await aendern(r.id, x => { const y = x.fassungen.find(z => z.am === f.am); if (y) y.wordId = wordId; }); }
          const driveId = await Drive.upload(datei, 'application/pdf', f.blob, dir);
          await aendern(r.id, x => { const y = x.fassungen.find(z => z.am === f.am); if (y) { y.driveId = driveId; y.datei = datei; } x.fassungen.slice(0, -1).forEach(z => { if (z.driveId) { delete z.blob; delete z.word; } }); }); n++;
        }
      } catch (err) { console.error(WAS, err); fehler.push(`${WAS} vom ${DE(m ? m.datum : r.erstellt.slice(0, 10))}: ${err.message || err}`); }
    }
    if (fehler.length) throw new Error(fehler.join('; '));
    return n;
  }
  const wartend = r => r.fassungen.some(f => !f.driveId && f.blob);
  // Fürs Infocenter: [stand, art, kundeId, datum, href]. Solange die Begehung selbst noch Entwurf ohne Ordner ist, wartet der Kurzbericht still mit.
  async function lokal() {
    const out = [];
    for (const r of await DB.all('kurzberichte')) if (wartend(r)) {
      const v = await DB.get(STORE[r.art], r.vid); if (!v && !r.ordnerId) continue;
      if (v && ['erfassung', 'entwurf'].includes(v.status) && !v.ablage) continue;
      out.push(['wartet', WAS, r.kundeId, v ? v.datum : '', '#kb/' + r.id]);
    }
    return out;
  }
  const offen = async kundeId => (await DB.byIndex('kurzberichte', 'kunde', kundeId)).some(wartend);

  function init(a) {
    api = a;
    Uf.quelle('kurz', {
      async kopf(id) {
        await kette; const m = await modell(id); if (!m || !(await bereit(m))) return null;
        const n = m.sofort.length + m.weitere.length;
        return [`<b>${e(m.titel)}</b> · ${e(m.firma)} · ${DE(m.datum)}<br><span>${n} ${n === 1 ? 'Punkt' : 'Punkte'}, davon ${m.sofort.length} sofort. Bestätigt werden nur Übergabe und Besprechung.</span>`, `Unterschrift (${e(m.kunde)})${m.r.name ? ': ' + e(m.r.name) : ''}`];
      },
      async setzen(id, sig) { const m = await modell(id); await aendern(id, r => { r.sig = sig && { ...sig, ab: m.ab }; }); }
    });
    const fehler = err => { console.error(err); api.toast(err.message || String(err), 6000); };
    document.addEventListener('change', ev => {
      const d = ev.target.dataset, el = ev.target; if (!d) return;
      if (d.kbwahl !== undefined) aendern(hier(), r => { r.wahl[d.kbwahl] = el.checked; }).then(() => api.render()).catch(fehler);
      else if (d.kbf === 'logo') aendern(hier(), r => { r.logo = el.checked; }).then(() => api.render()).catch(fehler);
      else if (d.kbf === 'kopf') aendern(hier(), r => { r.kopf = el.value; }).then(() => api.render()).catch(fehler);
      else if (d.kbf === 'name') aendern(hier(), r => { r.name = el.value; }).catch(fehler);
    });
    document.addEventListener('input', ev => { if (ev.target.dataset && ev.target.dataset.kbf === 'name') { const id = hier(), w = ev.target.value; aendern(id, r => { r.name = w; }).catch(() => {}); } });
  }
  return { views, init, aktion, block, abgleich, lokal, offen, schluessel, _test: { modell, pdf, word } };
})();
