// Kacheln frei anordnen (Marco 30.12.2026), Handy und PC: Kachel gedrückt halten, an die gewünschte Stelle ziehen, „Fertig“.
// Gilt für alle Kachelfelder (.mkacheln, .dtiles, Zahlen im Infocenter .kpis). Aussehen und Ausgangsreihenfolge bleiben unverändert, gespeichert wird nur eine
// Reihenfolge je Ansicht in diesem Gerät: DB.setting('kachelOrdnung') = { <Ansicht>: [Titel der Kacheln] }.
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

  async function laden() { if (!ordnung) ordnung = (await DB.setting('kachelOrdnung')) || {}; }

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

  async function aendern(fn) {
    const o = (await DB.setting('kachelOrdnung')) || {};   // frisch lesen, ein zweites Fenster kann geändert haben
    fn(o); ordnung = o; await DB.setting('kachelOrdnung', o);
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
  const einstellung = async () => { const n = await anzahl(); return `<div class="card">
      <p>Eine Kachel etwa eine halbe Sekunde gedrückt halten, dann an die gewünschte Stelle ziehen. Am PC mit gedrückter linker Maustaste. Danach „Fertig“.</p>
      <p class="mut">Das geht auf jeder Seite mit Kacheln, auch beim Kunden, und am PC in der Seitenleiste („Desktop“ bleibt dort oben). Beim Kunden gilt die Reihenfolge für alle Kunden. Sie wird nur in diesem Gerät gespeichert.</p></div>
    <div class="card"><p>Selbst angeordnete Bereiche: <b>${n}</b></p>
      ${n ? '<button type="button" class="btn" data-act="kachelnZurueck">Überall die Ausgangsreihenfolge</button>' : ''}</div>`; };
  const alleZurueck = () => aendern(o => { for (const s of Object.keys(o)) delete o[s]; });

  return { init, laden, zeichnen, anzahl, einstellung, alleZurueck };
})();
