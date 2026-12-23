// SiGeKo: Marcos Mutterplan (Excel, 150 Bausteine) für den SiGe-Plan (js/sige.js).
// Die Datei bleibt in Drive (myASI/_Module/09_SiGeKo/10_Vorlagen, Dateiname enthält „Mutterplan“) und wird hier nur gelesen.
// Änderungen in Excel wirken nach dem nächsten Laden. Die Bausteine stehen bewusst nicht im öffentlichen Quelltext.
const Mpl = (() => {
  const ORT = ['_Module', '09_SiGeKo', '10_Vorlagen'], SETTING = 'sigeMutterplan';
  // Spalten nach Überschrift, damit eingefügte Spalten oder Projektwochen nicht stören
  const KATALOG = { nr: /^lfd\.? ?Nr/i, phase: /^Bauphase/i, gewerk: /^Gewerk/i, t: /^Gefährdung/i, urs: /^Ursache/i, betr: /^Betroffene/i, m: /^Schutzmaßnahmen/i, gr: /Vorschriften/i, zust: /^Verantwortlich/i, kontr: /^Kontroll/i, bem: /^Bemerkung/i, a2: /^Anhang II/i };
  const PLAN = { koord: /^Koordination gegenseitige/i, unterl: /^Mitgeltende/i };
  const daten = async () => (await DB.setting(SETTING)) || null;

  function spalten(blatt, zeilen, muster, breite) {
    const out = {};
    for (const z of zeilen) for (let s = 1; s <= breite; s++) { const t = blatt.text(z, s); if (t) for (const [k, re] of Object.entries(muster)) if (!out[k] && re.test(t)) { out[k] = s; break; } }
    return out;
  }
  function lesen(blatt) {
    const kat = blatt('Bausteinkatalog'), plan = blatt('SiGePlan_Mutterplan');
    const sp = kat ? spalten(kat, [1], KATALOG, 20) : {};
    if (!['nr', 'phase', 't', 'm', 'gr'].every(k => sp[k])) throw new Error('Mutterplan: Blatt „Bausteinkatalog“ mit den Spalten lfd. Nr., Bauphase, Gefährdung, Schutzmaßnahmen und Vorschriften nicht gefunden.');
    const zusatz = {};
    if (plan) { const pz = [...plan.zeilen.keys()].sort((a, b) => a - b), ps = spalten(plan, pz.slice(0, 9), PLAN, 200);
      for (const z of pz) { const m = plan.text(z, 2).match(/^\[(\d+)\]/); if (m) zusatz[+m[1]] = Object.fromEntries(Object.entries(ps).map(([k, s]) => [k, plan.text(z, s)])); } }
    return [...kat.zeilen.keys()].filter(z => z > 1).sort((a, b) => a - b).map(z => { const x = Object.fromEntries(Object.entries(sp).map(([k, s]) => [k, kat.text(z, s)])); return { ...x, nr: +x.nr, ...(zusatz[+x.nr] || {}) }; }).filter(x => x.nr && x.t);
  }
  async function laden() {
    const alt = await daten(); if (!navigator.onLine) return alt;
    let dir = CONFIG.rootFolderId;
    for (const n of ORT) { dir = await Drive.findFolder(n, dir); if (!dir) return alt; }
    const f = (await Drive.list(`'${dir}' in parents and trashed=false`, 'files(id,name,modifiedTime)', 'modifiedTime desc')).find(x => /Mutterplan.*\.xlsx$/i.test(x.name));
    if (!f || (alt && alt.id === f.id && alt.mod === f.modifiedTime)) return alt;
    const l = lesen(await GefXlsx.blaetter(await Drive.blob(f.id))); if (!l.length) throw new Error(`„${f.name}“ enthält keine Bausteine.`);
    const neu = { id: f.id, mod: f.modifiedTime, name: f.name, l }; await DB.setting(SETTING, neu); return neu;
  }
  const kennung = nr => `[${String(nr).padStart(3, '0')}]`;
  const phasen = d => [...new Set(d.l.map(x => x.phase))];
  // Prüfhinweise zu Anhang II BaustellV. Die Nummern im Mutterplan (Fassung Dezember 2026) weichen ab: „Nr. 2 (>7 m)“ steht in Nr. 1, „Nr. 3 (<5 m)“ in Nr. 4
  // (gesetze-im-internet.de, Abruf 22.12.2026). Deshalb zählt der Inhalt des Hinweises, die genannte Nummer nur ohne Maßangabe.
  function anhang2(x) {
    const out = new Set(), t = `${x.a2 || ''}; ${x.bem || ''}`;
    if (/>\s*[57]\s*m/.test(t)) out.add('1'); if (/<\s*5\s*m/.test(t)) out.add('4'); if (/ertrink/i.test(t)) out.add('5');
    for (const q of (x.a2 || '').split(';')) if (!/[<>]\s*\d+\s*m/.test(q)) for (const m of q.matchAll(/Nr\. ?(\d+)/g)) out.add(m[1]);
    return [...out].sort((a, b) => a - b);
  }
  // Baustein → Gefährdung im SiGe-Plan
  const alsGef = x => ({ id: DB.id('g'), nr: x.nr, t: x.t, urs: x.urs || '', betr: x.betr || '', m: x.m || '', gr: x.gr || '', ueber: !!x.koord, koord: x.koord || '', zust: x.zust || '', kontr: x.kontr || '', unterl: x.unterl || '', a2: anhang2(x) });
  return { laden, daten, phasen, kennung, alsGef, anhang2, ordner: ['myASI', ...ORT].join('/'), _test: { lesen } };
})();
