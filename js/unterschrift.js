// Gemeinsamer Unterschriften-Baustein für alle Formulare (Marco 30.12.2026): Marcos Unterschrift wird beim Erstellen eingesetzt,
// der Kunde unterschreibt mit dem Finger am Handy oder später auf Papier (leeres Feld im Dokument).
// Marcos Unterschrift kommt nur aus Drive (_Module/05_Betreuungsnachweis/10_Vorlagen), nie aus dem öffentlichen Repo.
// Kundenunterschrift im Vorgang: { png: dataURL, am: Zeitpunkt, name }. Ändert sich danach der Inhalt, muss sie neu eingeholt werden.
// Ein Modul meldet sich mit quelle(name, { kopf(key) -> [Kopfzeile, Linie] als HTML, setzen(key, sig | null) }) an.
const Uf = (() => {
  let api;
  const quellen = {}, CM = 360000, e = s => api.e(s);
  const quelle = (name, q) => { quellen[name] = q; };

  // ---------- Marcos Unterschrift ----------
  // holen: fehlt sie im Gerät, einmal aus Drive laden (nur mit Netz und gültiger Anmeldung)
  async function sifa(holen) {
    let v = await DB.setting('bnVorlage');
    if (!(v && v.sifa) && holen && navigator.onLine && Drive.angemeldet) { try { v = await Bn.vorlageLaden(true); } catch (err) { console.warn('Unterschrift', err); } }
    return (v && v.sifa) || null;
  }
  const FEHLT = 'Deine Unterschrift ist nicht im Gerät';
  const sifaZeile = async () => (await sifa()) ? '<p>Deine Unterschrift: wird beim Erstellen eingesetzt.</p>'
    : `<p>Deine Unterschrift: <span class="badge warn">nicht im Gerät</span> <span class="mut">„Alles abgleichen“ lädt sie aus Drive. Sonst bleibt das Feld leer.</span></p>`;

  // ---------- Kunde ----------
  const alsUrl = b => new Promise((ok, nein) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => nein(r.error); r.readAsDataURL(b); });
  function alsBlob(url) { const [k, d] = url.split(','), b = atob(d); return new Blob([Uint8Array.from(b, c => c.charCodeAt(0))], { type: k.slice(5, k.indexOf(';')) }); }
  const wann = s => s && s.am ? new Date(s.am).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
  // Bedienfeld. wer: „Kunde“, „Bauherr“ …; dis: Vorgang gesperrt; nr: Nummer des Schritts, leer = freiwillig ohne Nummer
  function feld(name, key, sig, { wer = 'Kunde', dis = false, nr = '' } = {}) {
    const k = `data-uf="${e(name)}" data-id="${e(key)}"`;
    if (sig && sig.png) return `<p>${e(wer)}: unterschrieben am ${e(wann(sig))}</p><img class="bn-sig" src="${e(sig.png)}" alt="Unterschrift ${e(wer)}">
      ${dis ? '' : `<p class="row wrap"><button type="button" class="btn" data-act="ufHolen" ${k}>Neu unterschreiben</button> <button type="button" class="btn" data-act="ufWeg" ${k}>Unterschrift verwerfen</button></p>`}`;
    return dis ? `<p class="mut">${e(wer)}: Unterschrift auf Papier, Feld im Dokument ist leer.</p>`
      : `<p><button type="button" class="btn ye" data-act="ufHolen" ${k}>${nr ? nr + '. ' : ''}${e(wer)} am Handy unterschreiben lassen</button><br><span class="mut">Oder auf Papier: Dann bleibt das Feld im Dokument frei.</span></p>`;
  }
  async function aktion(t) {
    const a = t.dataset.act; if (a !== 'ufHolen' && a !== 'ufWeg') return false;
    const q = quellen[t.dataset.uf], key = t.dataset.id; if (!q) return true;
    Busy.aus();
    if (a === 'ufWeg') { if (confirm('Unterschrift verwerfen?')) { await q.setzen(key, null); await api.render(); } return true; }
    const r = await q.kopf(key); if (!r) return true;   // Voraussetzung fehlt, Modul hat gemeldet
    const b = await Bn.pad(r[0], r[1]); if (!b) return true;
    await q.setzen(key, { png: await alsUrl(b), am: new Date().toISOString() });
    api.toast('Unterschrift übernommen.'); await api.render(); return true;
  }

  // Vorgänge, deren Inhalt an vielen Stellen geändert wird (Baustellen): Prüfwert des Inhalts beim Unterschreiben.
  // Ändert sich der Inhalt, gilt die Unterschrift nicht mehr und kommt in kein Dokument.
  function abdruck(x) { let h = 5381; const s = JSON.stringify(x); for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return s.length + '-' + h; }
  const gilt = (sig, ab) => sig && sig.png && sig.ab === ab ? sig : null;
  const ohneMeta = d => Object.fromEntries(Object.entries(d || {}).filter(([k]) => !/^(sig|sigName|logo|kopf|anlass|ang_.*|kalk.*)$/.test(k)));
  // Bedienfeld mit Namensfeld für Unterlagen, die sonst keine Unterschrift des Kunden haben. attr: Attribut des Namensfelds
  const feldFrei = (name, key, sig, ab, wert, attr, { wer = 'Auftraggeber', dis = false } = {}) => `<label class="f"><span>Name des Unterzeichners (Druckschrift)</span><input type="text" ${attr} value="${e(wert || '')}" ${dis ? 'disabled' : ''}></label>
    ${sig && !gilt(sig, ab) ? '<p><span class="badge warn">Inhalt geändert</span> Die Unterschrift gilt nicht mehr, bitte neu einholen.</p>' : ''}${feld(name, key, gilt(sig, ab), { wer, dis })}`;

  // ---------- Word ----------
  // Absätze für eine am Handy geleistete Unterschrift unter einer Unterlage; ohne Unterschrift leer
  const absaetze = async (d, sig, name, titel, datumDE) => sig ? [Word.titel(titel), Word.par(await bild(d, sig, 'Unterschrift Kunde'), { after: 0, keep: 1 }), Word.txt(unter(sig, name, datumDE))] : [];
  // Bild der Unterschrift als Textstück; s: Blob oder { png }
  async function bild(d, s, name, breite = 5, hoehe = 1.3) {
    const b = s instanceof Blob ? s : alsBlob(s.png), m = await d.masse(b);
    return d.bild(b, m.w, m.h, breite * CM, hoehe * CM, name);
  }
  // Unterschriftenblock im Stil der Formulare. felder: [{ titel, sig: Blob | {png} | null, unter: Text bei vorhandener Unterschrift }]
  async function block(d, felder, breite = 9638) {
    const { par, run, txt, tabelle, Formular } = Word, w = Math.floor(breite / felder.length), bilder = [];
    for (const f of felder) bilder.push({ xml: par(f.sig ? await bild(d, f.sig, 'Unterschrift') : run(' '), { before: f.sig ? 100 : 760, after: f.sig ? 40 : 100, keep: 1 }) });
    return txt('', { sz: 10, after: 40, keep: 1 }) + tabelle(felder.map(() => w), felder.map(f => ({ t: f.titel, keep: 1 })), [bilder, felder.map(f => f.sig ? f.unter : 'Ort, Datum, Unterschrift')], { linie: Formular.F.linie, kopf: Formular.F.kopf, sz: 18, rand: 60 });
  }
  const unter = (sig, name, datumDE) => [datumDE(new Date(sig.am).toLocaleDateString('sv-SE')), name].filter(x => String(x || '').trim()).join(', ');

  // ---------- Word-Vorlagen mit Unterschriftentabelle (Kundendokumente) ----------
  // Tabelle: Kopfzeile mit den Beteiligten, leere Zeile, Zeile „Ort, Datum, Unterschrift“
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const kinder = (n, name) => [...n.childNodes].filter(c => c.nodeType === 1 && c.namespaceURI === W && c.localName === name);
  function tabellen(doc) {   // -> [{ titel, zelle, unten }]
    const out = [];
    for (const tbl of doc.getElementsByTagNameNS(W, 'tbl')) {
      const z = kinder(tbl, 'tr').map(tr => kinder(tr, 'tc')), txt = c => c.textContent.replace(/\s+/g, ' ').trim();
      for (let i = 2; i < z.length; i++) if (z[i].length && z[i].every(c => /^Ort, Datum, Unterschrift$/.test(txt(c))) && z[i - 1].length === z[i].length && z[i - 1].every(c => !txt(c)) && z[i - 2].length === z[i].length)
        z[i].forEach((c, j) => out.push({ titel: txt(z[i - 2][j]), zelle: z[i - 1][j], unten: c }));
    }
    return out;
  }
  async function felderVon(blob) {
    const x = (await Zip.lesen(blob)).find(y => y.name === 'word/document.xml');
    return x ? tabellen(Kd.werkzeug.parse(x.data)).map(t => t.titel) : [];
  }
  // sigs: { Titel: { sig: Blob | {png}, unter } }, ein: Dateien der Word-Datei
  async function einsetzen(ein, sigs) {
    if (!Object.keys(sigs).length) return;
    const { parse, ser } = Kd.werkzeug, d = ein.find(x => x.name === 'word/document.xml'), doc = parse(d.data), neu = []; let n = 0;
    for (const t of tabellen(doc)) {
      const s = sigs[t.titel]; if (!s) continue;
      const b = s.sig instanceof Blob ? s.sig : alsBlob(s.sig.png), m = await createImageBitmap(b), [cx, cy] = Logo.passend({ w: m.width, h: m.height }, 5 * CM, 1.3 * CM).map(Math.round), id = `rIdUnterschrift${++n}`;
      const p = kinder(t.zelle, 'p')[0]; p.appendChild(doc.importNode(new DOMParser().parseFromString(Bn.bildRun(`Unterschrift ${n}`, id, 9910 + n, cx, cy), 'application/xml').documentElement, true));
      const ts = [...t.unten.getElementsByTagNameNS(W, 't')]; ts.forEach((x, i) => { x.textContent = i ? '' : s.unter; });
      neu.push({ rid: id, datei: `media/unterschrift${n}.png`, blob: b });
    }
    if (!n) return;
    d.data = ser(doc); await medien(ein, neu);
  }
  // Bilder in eine bestehende Word-Datei aufnehmen: [{ rid, datei, blob }]
  async function medien(ein, bilder) {
    if (!bilder.length) return;
    const { parse, ser } = Kd.werkzeug, hole = n => ein.find(x => x.name === n), rel = hole('word/_rels/document.xml.rels'), ct = hole('[Content_Types].xml'), r = parse(rel.data), c = parse(ct.data);
    for (const b of bilder) {
      const q = r.createElementNS(r.documentElement.namespaceURI, 'Relationship'); q.setAttribute('Id', b.rid); q.setAttribute('Type', R + '/image'); q.setAttribute('Target', b.datei); r.documentElement.appendChild(q);
      ein.push({ name: 'word/' + b.datei, data: new Uint8Array(await b.blob.arrayBuffer()) });
    }
    if (![...c.documentElement.children].some(x => x.localName === 'Default' && /^png$/i.test(x.getAttribute('Extension')))) { const x = c.createElementNS(c.documentElement.namespaceURI, 'Default'); x.setAttribute('Extension', 'png'); x.setAttribute('ContentType', 'image/png'); c.documentElement.insertBefore(x, c.documentElement.firstChild); }
    rel.data = ser(r); ct.data = ser(c);
  }
  return { init: a => { api = a; }, quelle, sifa, sifaZeile, FEHLT, feld, aktion, bild, block, unter, felderVon, einsetzen, medien, alsBlob, abdruck, gilt, ohneMeta, feldFrei, absaetze };
})();
