// Aushang Gesetze mit QR-Codes (Marco 31.12.2026): Auswahl der Vorschriften je Kunde, Raster mit QR-Codes auf die amtlichen Texte.
// Die Word-Vorlage enthält einen eigenen Absatz {{Vorschriften}}, an dessen Stelle kommt die Tabelle (js/kd.js). Gemerkt wird die Auswahl beim Kunden.
// Eine für jeden Betrieb vollständige Liste gibt es nicht, der Aushang behauptet deshalb keine Vollständigkeit.
// Rechtsstand geprüft 31.12.2026. Der Bund plant, einzelne Aushangpflichten zu streichen (§ 26 MuSchG: BR-Drs. 675/26).
const Aush = (() => {
  const FELD = 'Vorschriften', GII = 'https://www.gesetze-im-internet.de/', MAX = 12;
  // [Kennung, Name (Umbruch mit |), Kürzel, Ziel, wann, vorausgewählt]
  const V12 = 'einschlägige staatliche Vorschrift, § 12 DGUV Vorschrift 1';
  const KATALOG = [
    ['arbzg', 'Arbeitszeitgesetz', 'ArbZG', GII + 'arbzg/', 'alle Betriebe, § 16 ArbZG', 1],
    ['agg', 'Allgemeines Gleich-|behandlungsgesetz', 'AGG', GII + 'agg/', 'alle Betriebe, § 12 Abs. 5 AGG', 1],
    ['arbgg61b', 'Klage wegen|Benachteiligung', '§ 61b ArbGG', GII + 'arbgg/__61b.html', 'alle Betriebe, § 12 Abs. 5 AGG', 1],
    ['arbschg', 'Arbeitsschutzgesetz', 'ArbSchG', GII + 'arbschg/', 'alle Betriebe: ' + V12, 1],
    ['jarbschg', 'Jugendarbeits-|schutzgesetz', 'JArbSchG', GII + 'jarbschg/', 'ab einer beschäftigten Person unter 18, § 47 JArbSchG', 1],
    ['muschg', 'Mutterschutzgesetz', 'MuSchG', GII + 'muschg_2018/', 'regelmäßig mehr als drei Frauen, § 26 MuSchG', 1],
    ['arbstaettv', 'Arbeitsstätten-|verordnung', 'ArbStättV', GII + 'arbst_ttv_2004/', 'Betriebe mit Arbeitsstätten: ' + V12, 1],
    ['betrsichv', 'Betriebssicherheits-|verordnung', 'BetrSichV', GII + 'betrsichv_2015/', 'Maschinen, Geräte, Anlagen: ' + V12],
    ['gefstoffv', 'Gefahrstoff-|verordnung', 'GefStoffV', GII + 'gefstoffv_2010/', 'Umgang mit Gefahrstoffen: ' + V12],
    ['laermv', 'Lärm und|Vibrationen', 'LärmVibrationsArbSchV', GII + 'l_rmvibrationsarbschv/', 'Lärm oder Vibrationen: ' + V12],
    ['lasthandhabv', 'Lastenhandhabungs-|verordnung', 'LasthandhabV', GII + 'lasthandhabv/', 'schweres Heben und Tragen: ' + V12],
    ['psabv', 'PSA-Benutzungs-|verordnung', 'PSA-BV', GII + 'psa-bv/', 'persönliche Schutzausrüstung: ' + V12],
    ['arbmedvv', 'Arbeitsmedizinische|Vorsorge', 'ArbMedVV', GII + 'arbmedvv/', 'Tätigkeiten mit Vorsorge: ' + V12],
    ['biostoffv', 'Biostoff-|verordnung', 'BioStoffV', GII + 'biostoffv_2013/', 'biologische Arbeitsstoffe: ' + V12],
    ['baustellv', 'Baustellen-|verordnung', 'BaustellV', GII + 'baustellv/', 'Arbeiten auf Baustellen: ' + V12],
    ['strlschg', 'Strahlenschutz-|gesetz', 'StrlSchG', GII + 'strlschg/', 'Betrieb mit Strahlenschutzverantwortlichem, § 46 StrlSchV'],
    ['strlschv', 'Strahlenschutz-|verordnung', 'StrlSchV', GII + 'strlschv_2018/', 'Betrieb mit Strahlenschutzverantwortlichem, § 46 StrlSchV'],
    ['uvv', 'Unfallverhütungs-|vorschriften', '', '', 'alle Betriebe, § 12 DGUV Vorschrift 1. Der QR-Code richtet sich nach der eingetragenen Berufsgenossenschaft', 1]
  ].map(([id, name, kurz, url, wann, an]) => ({ id, name, kurz, url, wann, an }));
  const UVV = { verkehr: ['BG Verkehr', 'https://www.bg-verkehr.de/medien/medienkatalog/unfallverhuetungsvorschriften'], sonst: ['Übersicht der DGUV', 'https://www.dguv.de/de/praevention/vorschriften_regeln/vorschriften/index.jsp'] };
  const start = () => KATALOG.filter(x => x.an).map(x => x.id).join(',');
  const gewaehlt = f => { const l = String(f[FELD] || '').split(','); return KATALOG.filter(x => l.includes(x.id)).map(x => { if (x.id !== 'uvv') return x; const [kurz, url] = UVV[/verkehr/i.test(f.Berufsgenossenschaft || '') ? 'verkehr' : 'sonst']; return { ...x, kurz, url }; }); };

  // ---------- Auswahl ----------
  function html(f, dis, e) {
    const l = gewaehlt(f).map(x => x.id);
    return `<details class="card" id="aushWahl" open><summary class="btn"><b>Vorschriften mit QR-Code (${l.length})</b></summary>
      <p class="mut">Bitte an den Betrieb anpassen, höchstens ${MAX}. Die Vorauswahl ist ein Vorschlag, eine für jeden Betrieb vollständige Liste gibt es nicht.</p>
      ${KATALOG.map(x => `<label class="chk"><input type="checkbox" data-aush="${x.id}" ${l.includes(x.id) ? 'checked' : ''} ${dis}><span><b>${e(x.name.replace(/-\|/g, '').replace('|', ' '))}</b>${x.kurz ? ` (${e(x.kurz)})` : ''}<br><span class="mut">${e(x.wann)}</span></span></label>`).join('')}
      <p class="mut"><b>Reicht als QR-Code nicht sicher aus</b>, bitte auf Papier bereithalten und unter „Auf Papier einsehbar“ nennen: Tarifverträge (§ 8 TVG), Betriebsvereinbarungen (§ 77 Abs. 2 BetrVG), Ladenschlussrecht in Verkaufsstellen (Bremen: § 13 Abs. 6 Bremisches Ladenschlussgesetz), Entgeltverzeichnisse bei Heimarbeit (§ 8 HAG).</p>
      <p class="mut">Ab drei Jugendlichen zusätzlich Beginn und Ende der Arbeitszeit und der Pausen bekannt machen (§ 48 JArbSchG).</p></details>`;
  }
  // Leere Angaben sperren nichts, die Zeilen bleiben im Ausdruck zum Ausfüllen von Hand. Gesetzlich verlangte werden genannt.
  function leer(f) {
    const ohne = n => !String(f[n] || '').trim(), an = id => gewaehlt(f).some(x => x.id === id);
    return [ohne('Zugang ohne eigenes Handy') && 'Zugang ohne eigenes Handy (die Vorschriften müssen für alle Beschäftigten zugänglich sein)',
      ohne('Aufsichtsbehörde') && an('jarbschg') && 'Aufsichtsbehörde mit Anschrift (wenn Jugendliche beschäftigt sind, § 47 JArbSchG)',
      (ohne('Berufsgenossenschaft') || ohne('BG Geschäftsstelle')) && 'Berufsgenossenschaft mit Geschäftsstelle (§ 138 SGB VII)',
      ohne('Beschwerdestelle AGG') && 'Beschwerdestelle (§ 12 Abs. 5 und § 13 AGG)',
      ohne('Ansprechperson im Betrieb') && 'Ansprechperson (der Schlusssatz des Aushangs verweist auf sie)'].filter(Boolean);
  }
  // Felder mit gelbem Rahmen (Marco 31.12.2026); die Aufsichtsbehörde nur, wenn das Jugendarbeitsschutzgesetz ausgewählt ist
  const pflicht = f => ['Zugang ohne eigenes Handy', 'Berufsgenossenschaft', 'BG Geschäftsstelle', 'Beschwerdestelle AGG', ...(gewaehlt(f).some(x => x.id === 'jarbschg') ? ['Aufsichtsbehörde'] : [])];
  function leerHtml(f, e) {
    const l = leer(f); if (!l.length) return '';
    return `<div class="hint"><b>Noch leer, vor dem Aushängen von Hand eintragen:</b><ul style="margin:4px 0 0;padding-left:18px">${l.map(x => `<li>${e(x)}</li>`).join('')}</ul>Das Erstellen geht trotzdem.</div>`;
  }
  // neue Auswahl nach dem Antippen, null = zu viele
  function umschalten(f, id, an) {
    const l = new Set(gewaehlt(f).map(x => x.id)); if (an) l.add(id); else l.delete(id);
    return l.size > MAX ? null : KATALOG.filter(x => l.has(x.id)).map(x => x.id).join(',');
  }

  // ---------- QR-Codes ----------
  let lib;
  const laden = () => window.qrcode ? Promise.resolve() : lib = lib || new Promise((ok, nein) => { const s = document.createElement('script'); s.src = 'vendor/qrcode/qrcode.js'; s.onload = ok; s.onerror = () => { lib = null; nein(new Error('QR-Code-Baustein konnte nicht geladen werden')); }; document.head.appendChild(s); });
  async function png(url) {
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount(), px = 12, rand = 4, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = (n + 2 * rand) * px;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let s = 0; s < n; s++) if (q.isDark(r, s)) x.fillRect((s + rand) * px, (r + rand) * px, px, px);
    const b = await new Promise(ok => c.toBlob(ok, 'image/png')); return new Uint8Array(await b.arrayBuffer());
  }

  // ---------- Word ----------
  // Raster wie in /stil_dokumente: Linien A6A6A6, Beschriftung in eigener grauer Zeile, zentriert. Bis 8 Codes 3 cm groß, darüber drei Reihen mit 2,3 cm.
  async function einsetzen(ein, f, { parse, ser }) {
    const dt = ein.find(x => x.name === 'word/document.xml'), doc = parse(dt.data), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const p = [...doc.getElementsByTagNameNS(W, 'p')].find(p => [...p.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('').trim() === `{{${FELD}}}`);
    if (!p) return;
    const l = gewaehlt(f); await laden();
    const klein = l.length > 8, mass = klein ? 828000 : 1080000, BR = 2410, w = Word.x, reihen = [];
    const abs = (inhalt, mehr = '') => `<w:p><w:pPr>${mehr}<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>${inhalt}</w:p>`;
    const run = (t, o) => t.split('|').map((x, i) => `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b ? '<w:b/>' : ''}<w:color w:val="${o.c}"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${w(x)}</w:t></w:r>`).join('');
    const zelle = (inhalt, grau) => `<w:tc><w:tcPr><w:tcW w:w="${BR}" w:type="dxa"/>${grau ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ''}<w:vAlign w:val="center"/></w:tcPr>${inhalt}</w:tc>`;
    const zeile = (zellen, hoch) => `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${hoch}" w:hRule="atLeast"/></w:trPr>${zellen}</w:tr>`;
    for (let i = 0; i < l.length; i += 4) {
      const r = [0, 1, 2, 3].map(j => l[i + j]);
      reihen.push(zeile(r.map((x, j) => zelle(abs(x ? Bn.bildRun('QR-Code ' + x.kurz.replace(/[&<>"]/g, ''), 'rIdQr' + (i + j), 700 + i + j, mass, mass) : '', '<w:keepNext/>'))).join(''), klein ? 1361 : 1758),
        zeile(r.map(x => zelle(x ? abs(run(x.name, { b: 1, c: '000000' })) + abs(run(x.kurz, { c: '595959' })) : abs(''), !!x)).join(''), klein ? 680 : 794));
    }
    const linie = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="A6A6A6"/>`).join('');
    if (reihen.length) p.parentNode.insertBefore(doc.importNode(parse(new TextEncoder().encode(`<w:tbl xmlns:w="${W}"><w:tblPr><w:tblW w:w="${4 * BR}" w:type="dxa"/><w:tblBorders>${linie}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${BR}"/>`.repeat(4)}</w:tblGrid>${reihen.join('')}</w:tbl>`)).documentElement, true), p);
    p.remove(); dt.data = ser(doc);
    const rt = ein.find(x => x.name === 'word/_rels/document.xml.rels'), rels = parse(rt.data), ct = ein.find(x => x.name === '[Content_Types].xml'), typen = parse(ct.data);
    for (let i = 0; i < l.length; i++) {
      ein.push({ name: `word/media/qr${i}.png`, data: await png(l[i].url) });
      const r = rels.createElementNS(rels.documentElement.namespaceURI, 'Relationship'); r.setAttribute('Id', 'rIdQr' + i); r.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'); r.setAttribute('Target', `media/qr${i}.png`); rels.documentElement.appendChild(r);
    }
    if (![...typen.documentElement.children].some(x => x.localName === 'Default' && /^png$/i.test(x.getAttribute('Extension')))) { const d = typen.createElementNS(typen.documentElement.namespaceURI, 'Default'); d.setAttribute('Extension', 'png'); d.setAttribute('ContentType', 'image/png'); typen.documentElement.insertBefore(d, typen.documentElement.firstChild); }
    rt.data = ser(rels); ct.data = ser(typen);
  }
  return { FELD, KATALOG, MAX, start, gewaehlt, html, leerHtml, pflicht, umschalten, einsetzen };
})();
