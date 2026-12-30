// Schutz vor Überschreiben (Marco 30.12.2026): Haben zwei Geräte denselben Vorgang geändert, geht kein Stand still verloren.
// Verglichen werden drei Fassungen: basis (letzter gemeinsamer Stand), hier (dieses Gerät) und dort (Drive, anderes Gerät).
//   Nur eine Seite geändert, oder beide verschiedene Felder: wird ohne Rückfrage zusammengeführt.
//   Beide dasselbe Feld verschieden: Bei Vorgängen entscheidet Marco (fragen, block), in gemeinsamen Listen gilt die neuere Angabe,
//   und die ersetzte steht als Hinweis im Infocenter (hinweis).
// Gegen gleichzeitiges Hochladen: Drive.upload prüft mit „stand“ unmittelbar vorher, ob die Datei noch die gelesene ist (js/drive.js).
const Schutz = (() => {
  const OHNE = new Set(['g', 'geaendert', 'uebertragen']);   // Zeitstempel sind keine Inhalte
  const leer = x => x === undefined || x === null || x === '' || (typeof x === 'object' && !Object.keys(x).length);
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const kopie = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  // Vergleichstext: Reihenfolge der Felder, leere Felder und Zeitstempel spielen keine Rolle
  const text = x => Array.isArray(x) ? '[' + x.map(text).join() + ']' : obj(x)
    ? '{' + Object.keys(x).filter(k => !OHNE.has(k) && !leer(x[k])).sort().map(k => JSON.stringify(k) + ':' + text(x[k])).join() + '}' : JSON.stringify(leer(x) ? null : x);
  const gleich = (a, b) => (leer(a) && leer(b)) || text(a) === text(b);
  // Listen, deren Einträge eine eindeutige Kennung (id oder key) haben
  const kennung = (...ll) => ['id', 'key'].find(n => ll.every(l => l.every(x => obj(x) && x[n] !== undefined) && new Set(l.map(x => x[n])).size === l.length));

  // liefert { wert, konflikte: [{ pfad, hier, dort }] }; bei Konflikten steht im Wert zunächst „hier“.
  // ganz: Feldnamen, die nur als Ganzes übernommen werden
  function mischen(basis, hier, dort, ganz = []) {
    const konflikte = [];
    const lauf = (b, h, d, pfad) => {
      if (gleich(h, d)) return h === undefined ? d : h;
      if (gleich(h, b)) return d;
      if (gleich(d, b)) return h;
      if (!ganz.includes(pfad[pfad.length - 1])) {
        if (obj(h) && obj(d)) {
          const out = {}, bb = obj(b) ? b : {};
          for (const k of new Set([...Object.keys(h), ...Object.keys(d)])) {
            const w = OHNE.has(k) ? (String(h[k] || '') >= String(d[k] || '') ? h[k] : d[k]) : lauf(bb[k], h[k], d[k], [...pfad, k]);
            if (w !== undefined) out[k] = w;
          }
          return out;
        }
        if (Array.isArray(h) && Array.isArray(d)) {
          const bb = Array.isArray(b) ? b : [], f = kennung(h, d);
          if (f) {
            const nach = l => new Map(l.map(x => [x[f], x])), H = nach(h), D = nach(d), B = nach(bb.filter(obj)), out = [];
            for (const id of new Set([...H.keys(), ...D.keys()])) {
              const x = H.get(id), y = D.get(id), z = B.get(id);
              if (x && y) out.push(lauf(z, x, y, [...pfad, { [f]: id }]));
              else if (!z || !gleich(x || y, z)) out.push(x || y);   // neu, oder hier gelöscht und dort geändert: behalten
            }
            return out;
          }
          if (h.length === d.length && h.length === bb.length) return h.map((x, i) => lauf(bb[i], x, d[i], [...pfad, i]));
        }
      }
      konflikte.push({ pfad, hier: h, dort: d });
      return h;
    };
    return { wert: kopie(lauf(basis, hier, dort, [])), konflikte: kopie(konflikte).map((k, i) => ({ ...k, pfad: konflikte[i].pfad })) };
  }
  // Wert an einem Pfad setzen, z. B. ['massnahmen', { id: 'm1' }, 'text']; liefert das Ziel (bei leerem Pfad den Wert selbst)
  function setzen(ziel, pfad, wert) {
    if (!pfad.length) return kopie(wert);
    const suche = (o, s) => obj(s) ? o.findIndex(x => Object.entries(s).every(([k, v]) => x[k] === v)) : s;
    let o = ziel;
    for (const s of pfad.slice(0, -1)) { const k = suche(o, s); if (o[k] === undefined || o[k] === null) o[k] = {}; o = o[k]; }
    const k = suche(o, pfad[pfad.length - 1]);
    if (wert === undefined) { if (!Array.isArray(o)) delete o[k]; } else o[k] = kopie(wert);
    return ziel;
  }
  const waehlen = (wert, konflikte, wahl) => { for (const k of konflikte) wert = setzen(wert, k.pfad, k[wahl]); return wert; };

  // Ein Eintrag mit Zeitstempel g (gemeinsame Listen, Baustellen). Bei Konflikten gilt das neuere Gerät. mitBasis: Einträge ohne
  // gemeinsamen Stand sind ein Konflikt (sonst nur „neuerer gilt“, für Bestände aus der Zeit vor diesem Schutz).
  function eintrag(b, h, d, mitBasis = true) {
    if (gleich(h, d)) return { wert: String(h.g || '') >= String(d.g || '') ? h : d, konflikte: [] };
    if (b && gleich(h, b)) return { wert: d, konflikte: [] };
    if (b && gleich(d, b)) return { wert: h, konflikte: [] };
    const gilt = String(h.g || '') >= String(d.g || '') ? 'hier' : 'dort', neuer = gilt === 'hier' ? h : d;
    if (!b && !mitBasis) return { wert: neuer, konflikte: [] };
    if (!!h.weg !== !!d.weg) return { wert: neuer, gilt, konflikte: [{ pfad: ['weg'], hier: h.weg ? 'entfernt' : 'geändert', dort: d.weg ? 'entfernt' : 'geändert' }] };
    const r = mischen(b, h, d);
    return { wert: { ...waehlen(r.wert, r.konflikte, gilt), g: new Date().toISOString() }, gilt, konflikte: r.konflikte };
  }

  // ---------- Anzeige ----------
  const NAMEN = { weg: 'Eintrag', w: 'Antwort', n: 'Notiz' };
  const zeig = w => { if (leer(w)) return 'leer'; if (typeof w === 'boolean') return w ? 'ja' : 'nein'; if (typeof w === 'object') return Array.isArray(w) && w.every(x => typeof x !== 'object') ? `„${w.join(', ')}“` : 'anderer Inhalt'; w = String(w); return `„${w.length > 120 ? w.slice(0, 120) + ' …' : w}“`; };
  const feld = (pfad, namen) => (namen && namen(pfad)) || pfad.filter(s => typeof s === 'string').map(s => NAMEN[s] || s).join(', ') || 'Inhalt';
  const zeilen = (konflikte, namen) => konflikte.map(k => `${feld(k.pfad, namen)}: hier ${zeig(k.hier)}, anderes Gerät ${zeig(k.dort)}`);
  // Zum Speichern am Vorgang, mit fertigem Text
  const merkbar = (konflikte, namen) => { const z = zeilen(konflikte, namen); return konflikte.map((k, i) => ({ ...k, text: z[i] })); };
  const liste = z => z.length > 8 ? [...z.slice(0, 8), `und ${z.length - 8} weitere`] : z;

  // Rückfrage beim Speichern am Bildschirm: 'hier' | 'dort' | null (abgebrochen)
  async function fragen(was, konflikte, namen) {
    Busy.aus();
    const w = await Vorgang.dialog('Zwei Stände', `${was} wurde inzwischen auf einem anderen Gerät geändert. Verschiedene Felder sind schon zusammengeführt. Welche Angabe gilt hier?\n\n${liste(zeilen(konflikte, namen)).map(z => '• ' + z).join('\n')}`,
      [['hier', 'Dieses Gerät', 'pri'], ['dort', 'Anderes Gerät'], ['ab', 'Abbrechen']]);
    return w === 'ab' ? null : w;
  }
  // Hinweis im Vorgang, wenn der Konflikt beim Abgleich auffiel. act: Knopf mit data-wahl="hier|dort"
  const block = (konflikte, act, id, e) => !(konflikte || []).length ? '' : `<div class="hint schutz"><span class="badge warn">Zwei Stände</span> Auf einem anderen Gerät wurde dasselbe anders eingetragen. Bis zur Entscheidung wird nichts hochgeladen.
    <ul>${konflikte.map(k => `<li>${e(k.text)}</li>`).join('')}</ul>
    <button type="button" class="btn" data-act="${act}" data-wahl="hier" data-id="${e(id)}">Dieses Gerät gilt</button> <button type="button" class="btn" data-act="${act}" data-wahl="dort" data-id="${e(id)}">Anderes Gerät gilt</button></div>`;
  // Entscheidung eintragen: Der andere Stand gilt danach als bekannt, der nächste Abgleich läuft ohne Rückfrage durch
  const entscheiden = (hier, basis, konflikte, wahl) => ({ basis: waehlen(kopie(basis) || {}, konflikte, 'dort'), hier: wahl === 'dort' ? waehlen(kopie(hier), konflikte, 'dort') : hier });

  // Hinweise fürs Infocenter (nur auf diesem Gerät): Angabe wurde in einer gemeinsamen Liste durch die neuere ersetzt
  let kette = Promise.resolve();
  const aendern = fn => { const l = kette.then(async () => DB.setting('schutzHinweise', fn((await DB.setting('schutzHinweise')) || []))); kette = l.catch(() => {}); return l; };
  const hinweise = async () => (await DB.setting('schutzHinweise')) || [];
  const hinweis = (was, texte, href = '') => aendern(l => [{ id: DB.id('h'), am: new Date().toISOString(), was, texte: liste(texte), href }, ...l].slice(0, 50));
  const ersetzt = (was, r, namen, href) => r.konflikte.length ? hinweis(was, zeilen(r.konflikte, namen).map(z => `${z}. Es gilt die neuere Angabe (${r.gilt === 'hier' ? 'dieses Gerät' : 'anderes Gerät'})`), href) : null;
  const gelesen = id => aendern(l => id ? l.filter(x => x.id !== id) : []);

  // Gemeinsame Liste { eintraege: { schlüssel: { …, g } } } lesen, eigene Einträge neu [{ key, g, wert }] einarbeiten, zurückschreiben.
  // basis: zuletzt bekannter Stand; vorher(eintraege): weitere Änderung, true = hochladen; was(key, wert): Bezeichnung für Hinweise
  const eintraege = ({ datei, format, appDir, neu, basis, vorher, was, namen, href }) => Drive.wiederholen(async () => {
    const x = await Drive.listeLesen(datei, appDir, { format, eintraege: {} }), l = x.l, alt = (basis && basis.eintraege) || {}, hin = [];
    if (l.format !== format) throw new Error(`${datei}: unbekanntes Format.`);
    let n = 0;
    for (const y of neu) {
      const d = l.eintraege[y.key];
      if (d && d.g === y.g) continue;   // schon übertragen
      const r = d ? eintrag(alt[y.key], { ...y.wert, g: y.g }, d) : { wert: y.wert, konflikte: [] };
      if (r.konflikte.length) hin.push([was(y.key, d), r]);
      if (r.wert !== d) { l.eintraege[y.key] = r.wert; n++; }
    }
    const extra = vorher ? vorher(l.eintraege) : false;
    if (n || extra) { l.geaendert = new Date().toISOString(); await Drive.listeSchreiben(datei, appDir, l, x); }
    for (const [w, r] of hin) await ersetzt(w, r, namen, href);
    return { l, n };
  });

  return { gleich, kopie, mischen, waehlen, eintrag, eintraege, zeilen, merkbar, fragen, block, entscheiden, hinweis, hinweise, ersetzt, gelesen };
})();
