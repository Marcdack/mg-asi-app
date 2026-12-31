// Kacheln frei anordnen (Marco 30.12.2026), Handy und PC: Kachel gedrückt halten, an die gewünschte Stelle ziehen, „Fertig“.
// Gilt für alle Kachelfelder (.mkacheln, .dtiles, Zahlen im Infocenter .kpis). Aussehen und Ausgangsreihenfolge bleiben unverändert, gespeichert wird nur eine
// Reihenfolge je Ansicht: DB.setting('kachelOrdnung') = { <Ansicht>: [Titel der Kacheln] }.
// Marco 31.12.2026: Die Anordnung geht über Drive (_app/kachelordnung.json) an die anderen Geräte. Jedes fragt einmal, ob es sie übernehmen soll.
// Ebenso die Seitenleiste am PC (Bereich „leiste“), „Desktop“ bleibt dort immer oben. Die Trennlinien stehen fest nach Position.
// Beim Kunden gilt sie für alle Kunden. Neue oder ausgeblendete Kacheln behalten ihren Platz hinter der Kachel, die im Aufbau davor steht.
const Anordnen = (() => {
  const FELD = '.mkacheln,.dtiles,.kpis', KACHEL = '.mkachel,.dtile,.kpi';
  const HALTEN = 450, HALTEN_AN = 160, SPIEL = 10;   // ms bis zum Greifen (im Anordnen kürzer), Spielraum in px
  let api, ordnung = null, seite = '', bereich = '', an = false, wartet = null, zug = null, finger = false;
  const ausgang = new WeakMap();   // Feld -> Kacheln in der Ausgangsreihenfolge

  // Schlüssel ist der Titel. Auf der Kundenseite gibt es gleiche Titel für „neu“ und „bisherige“ (data-um).
  const schl = k => k.closest('.nav') ? k.dataset.nav || k.id || k.getAttribute('href') : ((k.querySelector(k.matches('.kpi') ? 'span' : 'b') || k).textContent.replace(/\u00ad/g, '').trim()) + (k.dataset.um ? ' +' : '');
  const felder = () => [...document.querySelectorAll('#view :is(' + FELD + ')')];
  const kacheln = f => [...f.children].filter(x => x.matches(KACHEL));
  // Einträge aus dazu, die in liste fehlen, hinter ihrem dortigen Vorgänger einreihen
  function mische(liste, dazu) {
    const l = [...new Set(liste)];
    dazu.forEach((s, i) => { if (!l.includes(s)) l.splice(i ? l.indexOf(dazu[i - 1]) + 1 : 0, 0, s); });
    return l;
  }

  // Seitenleiste am PC. Am Handy (gleiche Navigation, untere Leiste) gilt immer die Ausgangsreihenfolge.
  const LEISTE = 'leiste', FEST = '.m-only,[data-nav=desk]';
  const nav = document.querySelector('.nav'), navAusgang = [...nav.children];
  const eintraege = () => [...nav.children].filter(a => !a.matches(FEST));
  const trennAn = ['besuche', 'https'].map(s => navAusgang.filter(a => !a.matches(FEST)).findIndex(a => schl(a).startsWith(s)));
  const linien = () => eintraege().forEach((a, i) => { a.classList.toggle('trenn1', i === trennAn[0]); a.classList.toggle('trenn2', i === trennAn[1]); });
  function leiste() {
    const o = Desktop.istDesk() && ordnung && ordnung[LEISTE];
    let soll = navAusgang;
    if (o) {
      const l = navAusgang.filter(a => !a.matches(FEST)), nach = new Map(l.map(a => [schl(a), a]));
      soll = [...navAusgang.filter(a => a.matches(FEST)), ...mische(o, [...nach.keys()]).map(s => nach.get(s)).filter(Boolean)];
    }
    if (soll.some((a, i) => nav.children[i] !== a)) nav.append(...soll);
    linien();
  }

  // Umbenannte Kacheln behalten ihren Platz, auch in Anordnungen anderer Geräte. Bei jeder Umbenennung hier eintragen: alter -> neuer Titel.
  const UMBENANNT = { 'Neu von Claude': 'Rückmeldungen' };   // Marco 31.12.2026, v0.6.112
  const sauber = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, l]) => Array.isArray(l) && l.every(x => typeof x === 'string'))
    .map(([s, l]) => [s, [...new Set(l.map(t => UMBENANNT[t] || t))]]));
  const gespeichert = async () => sauber(await DB.setting('kachelOrdnung'));
  async function laden() { if (!ordnung) ordnung = await gespeichert(); }

  // Nach jedem Zeichnen der Ansicht, noch bevor sie sichtbar wird
  function zeichnen(name) {
    loslassen(false);
    if (name !== seite) beenden();
    seite = name;
    leiste();
    for (const f of felder()) {
      const l = kacheln(f); ausgang.set(f, l);
      const o = ordnung && ordnung[seite]; if (!o) continue;
      const nach = new Map(l.map(k => [schl(k), k])), soll = mische(o, [...nach.keys()]).map(s => nach.get(s)).filter(Boolean);
      if (soll.length === l.length) f.append(...soll);
    }
    if (an && !felder().length && bereich !== LEISTE) beenden();
  }

  let geaendert = false, schreibt = Promise.resolve();
  function aendern(fn) {
    const p = schreibt.catch(() => {}).then(async () => {
      const o = await gespeichert();   // frisch lesen, ein zweites Fenster kann geändert haben
      const g = await geteilt();
      fn(o); ordnung = o; await DB.setting('kachelOrdnung', o);
      await DB.setting('kachelGeteilt', { ...g, offen: true });
      geaendert = true; if (!an) melden();
    });
    return (schreibt = p);
  }
  const melden = () => schreibt.catch(() => {}).then(() => { if (geaendert && !an) { geaendert = false; api.teilen(); } });

  // ---------- Auf alle Geräte übertragen ----------
  // DB.setting('kachelGeteilt') = { gesehen: Kennung der zuletzt entschiedenen Anordnung, offen: eigene Änderung noch nicht in Drive,
  // geladen: Drive schon einmal gefragt, letzte: Anordnung aus Drive }. Ohne Antwort auf die Abfrage wird nichts überschrieben.
  const DATEI = 'kachelordnung.json';
  const NAMEN = { start: 'Start', desk: 'Desktop', leiste: 'Seitenleiste', kunde: 'Kundenseite', mehr: 'Mehr', info: 'Infocenter', sig: 'SiGeKo', einstellungen: 'Einstellungen' };
  const NIE_SICHTBAR = { Handy: ['leiste', 'desk'], PC: ['start', 'mehr'] };   // Bereiche der jeweils anderen Bauart: ohne Abfrage mitführen
  const geteilt = async () => {
    const g = await DB.setting('kachelGeteilt');
    return g ? { ...g, ...(g.letzte ? { letzte: { ...g.letzte, ordnung: sauber(g.letzte.ordnung) } } : {}) } : { offen: Object.keys(await gespeichert()).length > 0 };
  };   // vor v0.6.109 Angeordnetes einmal teilen
  const text = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
  const abweichend = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

  // Aus Drive lesen, eigene Änderung hochladen. Liegt dort eine noch nicht entschiedene fremde Anordnung, erst fragen, dann hochladen.
  let kette = Promise.resolve();
  const abgleich = dir => (kette = kette.catch(() => {}).then(() => Drive.wiederholen(() => einmal(dir))));
  async function einmal(dir) {
    const x = await Drive.listeLesen(DATEI, dir, null), ich = await Info.geraet();
    await schreibt.catch(() => {});
    const da = x.l && x.l.format === 'mg-asi-kacheln/1' && x.l.id ? { ...x.l, ordnung: sauber(x.l.ordnung) } : null;
    const g = await geteilt(), o = await gespeichert();
    if (da && da.id !== g.gesehen && da.id !== (g.letzte || {}).id) {
      for (const s of NIE_SICHTBAR[ich.art] || []) if (da.ordnung[s]) o[s] = da.ordnung[s]; else delete o[s];
      ordnung = o; await DB.setting('kachelOrdnung', o);
    }
    if (da) g.letzte = da;
    if (da && text(da.ordnung) === text(o)) { g.gesehen = da.id; g.offen = false; }
    g.geladen = true;
    if (!g.offen || (da && da.id !== g.gesehen)) { await DB.setting('kachelGeteilt', g); return 0; }
    const neu = { format: 'mg-asi-kacheln/1', id: DB.id('k'), zeit: new Date().toISOString(), geraet: ich.name, ordnung: o };
    await Drive.listeSchreiben(DATEI, dir, neu, x);
    await schreibt.catch(() => {});   // währenddessen weiter angeordnet: bleibt offen
    await DB.setting('kachelGeteilt', { ...g, letzte: neu, gesehen: neu.id, offen: text(await gespeichert()) !== text(o) });
    return 1;
  }
  const fehlt = async () => { const g = await geteilt(); return !g.geladen || (!!g.offen && !(g.letzte && g.letzte.id !== g.gesehen)); };

  async function uebernehmen() {
    await schreibt.catch(() => {});
    const g = await geteilt(); if (!g.letzte) return;
    ordnung = g.letzte.ordnung; await DB.setting('kachelOrdnung', ordnung);
    await DB.setting('kachelGeteilt', { ...g, gesehen: g.letzte.id, offen: false });
  }
  const wann = z => new Date(z).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  let fragt = false;
  async function fragen() {
    if (fragt || an || !api.frei()) return;
    fragt = true;
    try {
      const g = await geteilt(), l = g.letzte;
      if (!l || l.id === g.gesehen) return;
      await laden();
      if (an || zug || wartet || !api.frei()) return;
      const wo = abweichend(l.ordnung, ordnung), namen = wo.map(s => NAMEN[s]).filter(Boolean), rest = wo.length - namen.length;
      const wahl = await Vorgang.dialog('Neue Anordnung der Kacheln', `Auf „${l.geraet}“ wurden die Kacheln neu angeordnet (${wann(l.zeit)}). Auf diesem Gerät übernehmen? Betroffen: ${[...namen, ...(rest ? [`${rest} weitere ${rest === 1 ? 'Seite' : 'Seiten'}`] : [])].join(', ')}. Die bisherige Reihenfolge hier wird dabei ersetzt.`,
        [['ja', 'Übernehmen', 'pri'], ['nein', 'Nicht übernehmen']]);
      const h = await geteilt(); if (!h.letzte || h.letzte.id !== l.id) return;   // inzwischen kam eine neuere
      if (wahl === 'ja') { await uebernehmen(); await api.render(); api.toast('Anordnung übernommen.'); }
      else { await DB.setting('kachelGeteilt', { ...h, gesehen: l.id }); api.toast('Die Reihenfolge auf diesem Gerät bleibt.'); if (h.offen) api.teilen(); }
    } finally { fragt = false; }
  }
  const sichern = () => { const name = bereich, l = (name === LEISTE ? eintraege() : felder().flatMap(kacheln)).map(schl); return aendern(o => { o[name] = mische(l, o[name] || []); }); };
  function zuruecksetzen() {
    const name = bereich;
    if (name === LEISTE) return aendern(o => { delete o[name]; }).then(leiste);
    for (const f of felder()) f.append(...(ausgang.get(f) || []));
    return aendern(o => { delete o[name]; });
  }

  function beginnen(k) {
    bereich = nav.contains(k) ? LEISTE : seite;   // darauf bezieht sich „Ausgangsreihenfolge“
    const text = bereich === LEISTE ? 'Seitenleiste: Eintrag halten und verschieben.' : 'Kachel halten und verschieben.';
    if (an) { document.querySelector('.ordb .grow').textContent = text; return; }
    an = true;
    document.body.classList.add('ordnen');
    const d = document.createElement('div'); d.className = 'ordb'; d.setAttribute('role', 'status');
    d.innerHTML = '<span class="grow">' + text + '</span><button type="button" class="btn" data-ord="zurueck">Ausgangs&shy;reihenfolge</button><button type="button" class="btn" data-ord="fertig">Fertig</button>';
    document.body.append(d);
  }
  function beenden() {
    if (!an) return; an = false; loslassen(false);
    document.body.classList.remove('ordnen');
    const d = document.querySelector('.ordb'); if (d) d.remove();
    melden();
  }

  // ---------- Ziehen ----------
  const nichtMehrWarten = () => { if (wartet) clearTimeout(wartet.uhr); wartet = null; };
  const rollt = inNav => inNav ? nav.scrollTop : window.scrollY;
  function greifen() {
    const { k, x, y } = wartet; wartet = null;
    if (!k.isConnected) return;
    beginnen(k);
    zug = { k, feld: k.parentElement, inNav: bereich === LEISTE, x, y, sx: x, sy: y + rollt(bereich === LEISTE), ox: k.offsetLeft, oy: k.offsetTop, ziel: null, neu: false };
    k.classList.add('gezogen');
    if (finger && navigator.vibrate) navigator.vibrate(30);
    rollen();
  }
  function folgen() {
    const { k, feld, inNav, y } = zug, x = inNav ? zug.sx : zug.x;   // Seitenleiste: nur nach oben und unten
    const unter = document.elementFromPoint(x, y), z = unter && unter.closest(inNav ? '.nav a' : KACHEL);
    if (!z || z.parentElement !== feld || z === k || z.matches(FEST)) zug.ziel = null;
    else if (z !== zug.ziel) {   // je Kachel nur einmal tauschen, sonst springen verschieden breite Kacheln hin und her
      zug.ziel = z; zug.neu = true;
      if (k.compareDocumentPosition(z) & Node.DOCUMENT_POSITION_FOLLOWING) z.after(k); else z.before(k);
      if (inNav) linien();
    }
    k.style.transform = `translate(${x - zug.sx - (k.offsetLeft - zug.ox)}px,${y + rollt(inNav) - zug.sy - (k.offsetTop - zug.oy)}px)${inNav ? '' : ' scale(1.04)'}`;
  }
  // Am oberen und unteren Rand weiterblättern
  function rollen() {
    if (!zug) return;
    const v = zug.y < 90 ? -9 : zug.y > window.innerHeight - 140 ? 9 : 0;
    if (v && Math.abs(zug.y + rollt(zug.inNav) - zug.sy) > SPIEL) { (zug.inNav ? nav : window).scrollBy(0, v); folgen(); }
    requestAnimationFrame(rollen);
  }
  function loslassen(merken) {
    nichtMehrWarten();
    if (!zug) return;
    const { k, neu } = zug; zug = null;
    k.classList.remove('gezogen'); k.style.transform = '';
    if (merken && neu) sichern().catch(err => { console.error(err); api.toast('Reihenfolge konnte nicht gespeichert werden.'); });
  }

  function init(a) {
    api = a;
    const kachelVon = ev => ev.target.closest && ev.target.closest('#view :is(' + FELD + ')>:is(' + KACHEL + '),.desk .nav a:not(' + FEST + ')');
    document.addEventListener('pointerdown', ev => {
      finger = ev.pointerType !== 'mouse';
      if (!ev.isPrimary) { loslassen(true); return; }
      const k = kachelVon(ev); if (!k || ev.button || k.parentElement.children.length < 2) return;
      nichtMehrWarten();
      wartet = { k, x: ev.clientX, y: ev.clientY };
      wartet.uhr = setTimeout(greifen, an ? (finger ? HALTEN_AN : 0) : HALTEN);
    });
    document.addEventListener('pointermove', ev => {
      if (!ev.isPrimary) return;
      if (wartet && Math.hypot(ev.clientX - wartet.x, ev.clientY - wartet.y) > SPIEL) nichtMehrWarten();
      if (zug) { zug.x = ev.clientX; zug.y = ev.clientY; folgen(); }
    });
    document.addEventListener('pointerup', () => loslassen(true));
    document.addEventListener('pointercancel', () => loslassen(true));
    // Beim Ziehen mit dem Finger darf die Seite nicht mitrollen, langes Drücken nicht das Menü des Browsers öffnen
    document.addEventListener('touchmove', ev => { if (zug && ev.cancelable) ev.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', ev => { if (zug || (finger && kachelVon(ev))) ev.preventDefault(); });
    document.addEventListener('dragstart', ev => { if (kachelVon(ev)) ev.preventDefault(); });
    // Während des Anordnens öffnet ein Klick keine Kachel
    window.addEventListener('click', ev => {
      if (!an) return;
      const b = ev.target.closest && ev.target.closest('[data-ord]');
      if (b) { if (b.dataset.ord === 'zurueck') zuruecksetzen(); else beenden(); }
      if (b || kachelVon(ev)) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && an) beenden(); });
    window.addEventListener('hashchange', beenden);
    let desk = Desktop.istDesk();
    window.addEventListener('resize', () => { if (desk !== Desktop.istDesk()) { desk = !desk; beenden(); leiste(); } });
  }

  // Einstellungen > Kacheln
  const anzahl = async () => { await laden(); return Object.keys(ordnung).length; };
  const einstellung = async () => { const n = await anzahl(), g = await geteilt(), l = g.letzte, anders = l && text(l.ordnung) !== text(ordnung); return `<div class="card">
      <p>Eine Kachel etwa eine halbe Sekunde gedrückt halten, dann an die gewünschte Stelle ziehen. Am PC mit gedrückter linker Maustaste. Danach „Fertig“.</p>
      <p class="mut">Das geht auf jeder Seite mit Kacheln, auch beim Kunden, und am PC in der Seitenleiste („Desktop“ bleibt dort oben). Beim Kunden gilt die Reihenfolge für alle Kunden. Nach „Fertig“ geht sie über Drive an die anderen Geräte. Jedes fragt einmal, ob es sie übernehmen soll. „Start“ am Handy und „Desktop“ am PC sind verschiedene Seiten und werden getrennt angeordnet.</p></div>
    <div class="card"><p>Selbst angeordnete Bereiche: <b>${n}</b></p>
      ${n ? '<button type="button" class="btn" data-act="kachelnZurueck">Überall die Ausgangsreihenfolge</button>' : ''}</div>
    ${g.offen || l ? `<div class="card">${g.offen ? '<p>Die Anordnung dieses Geräts ist noch nicht in Drive.</p>' : ''}
      ${l ? `<p>Zuletzt geteilt: <b>${api.e(l.geraet)}</b>, ${wann(l.zeit)}${anders ? '' : ', gilt auch hier'}</p>` : ''}
      ${anders ? '<button type="button" class="btn" data-act="kachelnUebernehmen">Auf dieses Gerät übernehmen</button>' : ''}</div>` : ''}`; };
  const alleZurueck = () => aendern(o => { for (const s of Object.keys(o)) delete o[s]; });

  return { init, laden, zeichnen, anzahl, einstellung, alleZurueck, abgleich, fehlt, fragen, uebernehmen };
})();
