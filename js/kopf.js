// Dokumentenkopf mit Logo auf jeder Seite (Marco 30.12.2026): SVG Bremen ist überall voreingestellt, auch bei Individual-Kunden.
// Der Kopf „MG“ kommt nur, wenn er im Dokument ausgewählt ist. Dokumente, die der Betrieb selbst herausgibt (Bestellungen, Aushänge außer „Aushang Gesetze“),
// und die Vorankündigung des Bauherrn sind ohne Kopf voreingestellt.
// Vorlagen der ASD und aus myASI bleiben unverändert, der Kopf steht nur auf eigenen Dokumenten (Marco 30.12.2026).
// Beide Köpfe sind gleich hoch, ein Wechsel verschiebt den Inhalt nicht. Gleicher Aufbau wie kopf.py (Berichte, die Claude erstellt).
// Die Logos liegen nur in Drive (myASI/_app/Kopf_SVG.png, Kopf_MG.png), nie in diesem öffentlichen Repository.
const Kopf = (() => {
  let api;
  const ARTEN = [['svg', 'SVG Bremen'], ['mg', 'MG Marco Guddack'], ['ohne', 'ohne Kopf']];
  const TEXT = { svg: ['Straßenverkehrs-Genossenschaft Bremen eG'], mg: ['MG – Marco Guddack', 'Fachkraft für Arbeitssicherheit, QM-Manager, SiGeKo'] };
  const DATEI = /^kopf_(svg|mg)\.png$/i, HOEHE = { svg: 542925, mg: 347472 };   // EMU: 1,5 cm; MG zweimal um 20 % verkleinert (Marco 30.12.2026)
  const OBEN = 1500, RAND = 400, LINKS = 2362, ZEILE = 865;                      // Zwanzigstel Punkt, wie Begehungsbericht V5
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const art = (w, std = 'svg') => ARTEN.some(a => a[0] === w) ? w : std;

  // ---------- Logos ----------
  async function laden(appDir) {
    const alt = (await DB.setting('kopfLogos')) || {}, neu = { ...alt }, da = new Set(); let anders = false;
    for (const f of await Drive.list(`name contains 'Kopf_' and '${appDir}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc')) {
      const m = DATEI.exec(f.name), a = m && m[1].toLowerCase(); if (!a || da.has(a)) continue;   // gleicher Name doppelt: neueste gilt
      da.add(a); if (alt[a] && alt[a].id === f.id && alt[a].mod === f.modifiedTime) continue;
      neu[a] = { id: f.id, mod: f.modifiedTime, blob: await Drive.blob(f.id) }; anders = true;
    }
    if (anders) await DB.setting('kopfLogos', neu);
    return neu;
  }
  async function logo(a) {
    let l = ((await DB.setting('kopfLogos')) || {})[a];
    if (!l && navigator.onLine && Drive.angemeldet) { try { l = (await laden(await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId)))[a]; } catch (err) { console.warn('Dokumentenkopf', err); } }
    if (!l) throw new Error(`Das Logo für den Dokumentenkopf (Kopf_${a.toUpperCase()}.png in myASI/${CONFIG.appDataFolder}) ist nicht im Gerät. Bitte mit Netz „Alles abgleichen“`);
    return l.blob;
  }

  // ---------- Auswahl im Dokument ----------
  // attr kennzeichnet das Feld für das jeweilige Modul; arten: wählbare Köpfe; std: Voreinstellung
  const wahl = (wert, attr, dis = '', { std = 'svg', arten = ['svg', 'mg', 'ohne'], titel = 'Dokumentenkopf', hinweis = '' } = {}) => `<label class="f"><span>${api.e(titel)}</span><select ${attr} ${dis}>${ARTEN.filter(a => arten.includes(a[0])).map(([w, t]) =>
    `<option value="${w}" ${w === art(wert, std) ? 'selected' : ''}>${api.e(t)}${w === std ? ' (üblich)' : ''}</option>`).join('')}</select></label>${hinweis ? `<p class="mut">${api.e(hinweis)}</p>` : ''}`;

  // ---------- Word ----------
  const parse = d => { const x = new DOMParser().parseFromString(typeof d === 'string' ? d : new TextDecoder().decode(d), 'application/xml'); if (x.getElementsByTagName('parsererror').length) throw new Error('Word-Datei nicht lesbar'); return x; };
  const ser = d => { const s = new XMLSerializer().serializeToString(d); return new TextEncoder().encode(s.startsWith('<?xml') ? s : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s); };
  const wt = (d, n) => [...d.getElementsByTagNameNS(W, n)], setz = (n, k, v) => n.setAttributeNS(W, 'w:' + k, String(v)), zahl = (n, k, sonst) => { const v = n && parseInt(n.getAttributeNS(W, k), 10); return Number.isFinite(v) ? v : sonst; };
  // ein: Dateien der Word-Datei (Zip.lesen); zeile: „Bereich | Dokument“, steht im SVG-Kopf unter dem Firmennamen.
  // Ein vorhandener Kopf der Vorlage wird ersetzt, sein Text (z. B. der Titel des ASA-Protokolls) rückt als Überschrift an den Anfang.
  // oben: vorhandener größerer Seitenrand bleibt (Vorlagen des Kunden)
  async function einsetzen(ein, a, zeile, { oben = false } = {}) {
    if (!TEXT[a]) return ein;
    const b = await logo(a), m = await createImageBitmap(b), hoch = HOEHE[a], breit = Math.round(m.width / m.height * hoch); if (m.close) m.close();
    const hole = n => ein.find(x => x.name === n), dt = hole('word/document.xml'), rt = hole('word/_rels/document.xml.rels'), ct = hole('[Content_Types].xml');
    if (!dt || !rt || !ct) throw new Error('Keine vollständige Word-Datei');
    const doc = parse(dt.data), rels = parse(rt.data), typen = parse(ct.data), body = wt(doc, 'body')[0], { par, run } = Word;
    const ziel = id => { const r = [...rels.documentElement.children].find(x => x.getAttribute('Id') === id); return r && hole('word/' + r.getAttribute('Target').replace(/^\/?(word\/)?/, '')); };
    const alt = wt(doc, 'headerReference').map(r => ziel(r.getAttributeNS(R, 'id'))).filter(Boolean).map(t => [...new Set(wt(parse(t.data), 'p').map(p => wt(p, 't').map(x => x.textContent).join('').trim()).filter(Boolean))].join(' ')).find(Boolean);
    let nr = 0;
    for (const s of wt(doc, 'sectPr')) {
      for (const x of [...s.children]) if (['headerReference', 'titlePg'].includes(x.localName)) x.remove();
      const g = s.getElementsByTagNameNS(W, 'pgSz')[0], r = s.getElementsByTagNameNS(W, 'pgMar')[0], voll = zahl(g, 'w', 11906) - zahl(r, 'left', 1134) - zahl(r, 'right', 1134), id = 'rIdKopf' + ++nr, name = `kopf_mgasi${nr}`;
      if (r) { setz(r, 'top', oben ? Math.max(OBEN, zahl(r, 'top', 0)) : OBEN); setz(r, 'header', RAND); }
      const h = doc.createElementNS(W, 'w:headerReference'); setz(h, 'type', 'default'); h.setAttributeNS(R, 'r:id', id); s.insertBefore(h, s.firstChild);
      const zelle = (w, x) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${x}</w:tc>`, bild = Bn.bildRun('Logo', 'rId1', 900 + nr, breit, hoch);
      const txt = (t, o) => `<w:p><w:pPr><w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b ? '<w:b/>' : ''}<w:color w:val="${o.c}"/><w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/></w:rPr><w:t xml:space="preserve">${Word.x(t)}</w:t></w:r></w:p>`;
      const unten = TEXT[a][1] || zeile;
      ein.push({ name: `word/${name}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="${W}" xmlns:r="${R}"><w:tbl><w:tblPr><w:tblW w:w="${voll}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${LINKS}"/><w:gridCol w:w="${voll - LINKS}"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:val="${ZEILE}" w:hRule="atLeast"/></w:trPr>${zelle(LINKS, `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>${bild}</w:p>`)}${zelle(voll - LINKS, txt(TEXT[a][0], { b: 1, c: '263238', sz: 18 }) + (unten ? txt(unten, { c: '666666', sz: 16 }) : ''))}</w:tr></w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="40" w:lineRule="exact"/></w:pPr></w:p></w:hdr>` },
        { name: `word/_rels/${name}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/image" Target="media/kopf_mgasi.png"/></Relationships>` });
      const neu = (d, n, at) => { const x = d.createElementNS(d.documentElement.namespaceURI, n); for (const [k, v] of Object.entries(at)) x.setAttribute(k, v); return x; };
      rels.documentElement.appendChild(neu(rels, 'Relationship', { Id: id, Type: R + '/header', Target: name + '.xml' }));
      typen.documentElement.appendChild(neu(typen, 'Override', { PartName: `/word/${name}.xml`, ContentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml' }));
      if (nr === 1 && ![...typen.documentElement.children].some(x => x.localName === 'Default' && /^png$/i.test(x.getAttribute('Extension')))) typen.documentElement.insertBefore(neu(typen, 'Default', { Extension: 'png', ContentType: 'image/png' }), typen.documentElement.firstChild);
    }
    if (alt && !/Genossenschaft|Marco Guddack/.test(alt)) body.insertBefore(doc.importNode(parse(`<w:body xmlns:w="${W}">${par(run(alt, { b: 1, sz: 32 }), { after: 120 })}</w:body>`).documentElement.firstChild, true), body.firstChild);
    ein.push({ name: 'word/media/kopf_mgasi.png', data: new Uint8Array(await b.arrayBuffer()) });
    dt.data = ser(doc); rt.data = ser(rels); ct.data = ser(typen);
    return ein;
  }
  const auf = async (blob, a, zeile, o) => TEXT[a] ? Zip.schreiben(await einsetzen(await Zip.lesen(blob), a, zeile, o)) : blob;
  // Für PDF, die im Gerät entstehen (js/kb.js): null ohne Kopf, sonst Logo, seine Höhe in Punkt und die beiden Textzeilen
  const teile = async (a, zeile) => TEXT[a] ? { png: await (await logo(a)).arrayBuffer(), hoch: HOEHE[a] / 12700, texte: [TEXT[a][0], TEXT[a][1] || zeile] } : null;
  return { teile, init: x => { api = x; }, art, laden, wahl, einsetzen, auf };
})();
