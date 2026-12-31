// Pflichtfelder in allen Modulen (Marco 31.12.2026): verpflichtende Felder sind gekennzeichnet, alle anderen sind optional.
// Jede Lücke lässt sich übergehen, nichts sperrt die Weiterarbeit. Stufen: P „Pflicht“, G „gesetzlich verlangt“, F „fachlich nötig“.
// Kennzeichnen: Attribut data-pf="P|G|F" am Eingabefeld oder an einer Gruppe (Knöpfe, Kästchen). Rahmen und Wort verschwinden nach dem Ausfüllen.
//   data-pfleer="1|0" an einer Gruppe: Zustand selbst vorgeben. data-pfo: nur Rahmen ohne Wort. Pflicht.sum('PF') zeigt die Worte im Kopf eines Abschnitts (details, .card), solange darin etwas fehlt.
// Fertigstellen: Pflicht.fragen(was, lücken, { hin, folge }) stellt eine einzige Nachfrage für alles zusammen.
//   Lücke: { s: Stufe, t: Text, z: Selektor des Felds, h: Adresse, falls es auf einer anderen Seite steht }
const Pflicht = (() => {
  const WORT = { P: 'Pflicht', G: 'gesetzlich verlangt', F: 'fachlich nötig' }, FELD = 'input,select,textarea';
  const FOLGE = 'Fehlendes steht im Dokument als „offen“. Der Vorgang bleibt in der Übersicht als unvollständig markiert und lässt sich ergänzen.';
  let api, $view, geplant = false;

  // Ersatz für eine übergangene Bezeichnung, gilt weiter als fehlend
  const ohneName = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `ohne Bezeichnung (${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${z(d.getHours())}.${z(d.getMinutes())})`; };
  const fehlt = w => /^(offen|ohne Bezeichnung( \(.*\))?)?$/i.test(String(w ?? '').trim());
  function leer(el) {
    if (el.dataset.pfleer !== undefined) return el.dataset.pfleer === '1';
    // „offen“ setzt die App nach „Trotzdem weiter“ als Ersatztext ein, das Feld gilt weiter als leer
    if (el.matches(FELD)) return /^(checkbox|radio)$/.test(el.type) ? !el.checked : fehlt(el.value) && !(el.tagName === 'SELECT' && el.value);
    if (el.querySelector('[aria-pressed="true"],input:checked')) return false;
    return ![...el.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]),select,textarea')].some(x => x.value.trim());
  }
  const gesperrt = el => el.matches(FELD) ? el.disabled : !!el.querySelector('input:disabled,select:disabled,textarea:disabled,button:disabled') && !el.querySelector('input:enabled,select:enabled,textarea:enabled,button:enabled');
  // Das Wort steht in der Beschriftung des Felds, ohne Beschriftung direkt davor
  function platz(el) {
    if (el.tagName === 'BUTTON') return [el, 'beforebegin'];
    if (!el.matches(FELD)) return [el.querySelector(':scope > span,:scope > summary,:scope > h3,:scope > b') || el, el.querySelector(':scope > span,:scope > summary,:scope > h3,:scope > b') ? 'beforeend' : 'afterbegin'];
    const l = el.closest('label'), s = l && [...l.children].find(x => x.tagName === 'SPAN' && !x.contains(el));
    return s ? [s, 'beforeend'] : [el, 'beforebegin'];
  }
  const worte = new WeakMap();
  function zeichnen() {
    geplant = false; if (!$view) return;
    let offen = false;
    for (const el of $view.querySelectorAll('[data-pf]')) {
      const s = el.dataset.pf, zu = !WORT[s] || gesperrt(el), an = !zu && leer(el); if (!zu) offen = true;
      if (el.classList.contains('pflicht') !== an) el.classList.toggle('pflicht', an);
      let w = worte.get(el); if (w && (!w.isConnected || w.textContent !== WORT[s])) { w.remove(); worte.delete(el); w = null; }
      if (an && !w && el.dataset.pfo === undefined) {
        w = document.createElement('em'); w.className = 'pfw'; w.textContent = WORT[s]; const [o, wo] = platz(el); o.insertAdjacentElement(wo, w); worte.set(el, w);
      } else if (!an && w) { w.remove(); worte.delete(el); }
    }
    for (const el of $view.querySelectorAll('[data-pfsum]')) {
      const da = el.closest('details,.card'), t = da && da.querySelector(`.pflicht[data-pf="${el.dataset.pfsum}"]`) ? WORT[el.dataset.pfsum] : ''; if (el.textContent !== t) el.textContent = t;
    }
    const alt = $view.querySelector('.pfhin');
    if (offen && !alt) {
      const p = document.createElement('p'); p.className = 'mut pfhin';
      p.innerHTML = '<span class="pfrahmen"></span> Felder mit gelbem Rahmen: Pflicht, gesetzlich verlangt oder fachlich nötig. Alles andere ist optional. Auch mit Lücken kannst du jederzeit weiterarbeiten.';
      const h = $view.querySelector('h2'); if (h) h.insertAdjacentElement('afterend', p); else $view.prepend(p);
    } else if (!offen && alt) alt.remove();
  }
  const spaeter = () => { if (!geplant) { geplant = true; requestAnimationFrame(zeichnen); } };

  // ---------- Nachfrage ----------
  function text(luecken, hin = [], folge = FOLGE) {
    const out = [];
    for (const s of ['P', 'G', 'F']) { const l = luecken.filter(x => x.s === s); if (l.length) out.push(`${WORT[s]}:\n${l.map(x => '- ' + x.t).join('\n')}`); }
    if (hin.length) out.push(`${luecken.length ? 'Weitere Hinweise' : 'Hinweise'}:\n${hin.map(x => '- ' + (x.t || x)).join('\n')}`);
    if (luecken.length && folge) out.push(folge);
    return out.join('\n\n');
  }
  // Liefert 'ok' (nichts offen, nichts gefragt), 'weiter' (bestätigt) oder false (zurück oder zum Feld)
  // Lücke mit halt: Ohne diese Angabe geht das Fertigstellen technisch nicht, der Vorgang bleibt Entwurf (false).
  // hin: Hinweise ohne fehlendes Feld, Text oder { t, z }. kunde: steht er noch nicht fest, bleibt der Vorgang Entwurf (false).
  async function fragen(was, luecken, { hin = [], folge, kunde } = {}) {
    luecken = luecken.filter(Boolean); hin = hin.filter(Boolean);
    if (kunde && kunde.offen) { await kundeFehlt(was, kunde, luecken); return false; }
    if (!luecken.length && !hin.length) return 'ok';
    if (typeof Busy !== 'undefined') Busy.aus();
    const halt = luecken.some(x => x.halt); if (halt) folge = folge || 'Der Vorgang ist im Gerät gespeichert und bleibt Entwurf, bis das ergänzt ist. Du kannst inzwischen weiterarbeiten.';
    const ziel = luecken.find(x => x.halt && (x.z || x.h)) || luecken.find(x => x.z || x.h) || hin.find(x => x.z);
    const w = await Vorgang.dialog(luecken.length ? `${was}: noch nicht vollständig` : `${was}: bitte beachten`, text(luecken, hin, folge),
      [ziel ? ['feld', 'Zum Feld', 'pri'] : ['zurueck', 'Zurück'], ['weiter', 'Trotzdem weiter', ziel ? '' : 'pri']]);
    if (w === 'weiter' && halt) { api.toast('Bleibt als Entwurf im Gerät.', 4000); return false; }
    if (w === 'weiter') return 'weiter';
    if (w === 'feld') await zum(ziel);
    return false;
  }
  // ---------- Kunde steht noch nicht fest ----------
  // Platzhalter im Gerät (Kunde mit offen: true): Man arbeitet weiter, nur Fertigstellen und Drive warten. Der Name kommt später
  // dazu, oder alles geht an einen vorhandenen Kunden.
  async function kundeFehlt(was, k, luecken) {
    if (typeof Busy !== 'undefined') Busy.aus();
    const w = await Vorgang.dialog(`${was}: Kunde steht noch nicht fest`, `Pflicht:\n- Kunde\n\n${luecken.length ? text(luecken, [], '') + '\n\n' : ''}Der Vorgang ist im Gerät gespeichert und bleibt Entwurf, du kannst weiterarbeiten. Fertigstellen und die Ablage in Drive gehen erst, wenn der Kunde feststeht, weil sonst der Ordner fehlt.`,
      [['feld', 'Kunde festlegen', 'pri'], ['weiter', 'Trotzdem weiter']]);
    if (w === 'feld') location.hash = '#kunde/' + k.id; else api.toast('Bleibt als Entwurf im Gerät.', 4000);
  }
  async function platzhalter(stamm = {}) {
    const d = new Date(), zeit = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    let name = `Kunde offen (${zeit})`; const da = await DB.all('kunden'); for (let i = 2; da.some(k => k.name === name); i++) name = `Kunde offen (${zeit}, ${i})`;
    const k = { ...api.indNeu(name, stamm), offen: true }; await DB.put('kunden', k); return k;
  }
  // Auswahl ohne Kunde: „Zum Feld“ oder mit Platzhalter weiter. Liefert die Kunden-ID oder null.
  async function ohneKunde(z, was = 'Neuer Vorgang') {
    const w = await fragen(was, [{ s: 'P', t: 'Kunde', z }], { folge: 'Ohne Kunde bleibt der Vorgang als Entwurf in diesem Gerät. Den Kunden ordnest du später zu, nur die Ablage in Drive wartet so lange.' });
    return w ? (await platzhalter()).id : null;
  }
  const kundeHtml = async k => {
    if (!k.offen) return '';
    const l = (await Menue.sichtbareKunden()).filter(x => x.id !== k.id && !x.offen);
    return `<div class="card" id="kOffen"><h3>Kunde festlegen</h3><p class="mut">Alle Vorgänge unter „${e(k.name)}“ bleiben bis dahin in diesem Gerät.</p>
      <label class="f"><span>Vorhandener Kunde</span><select id="koWahl" data-pf="P"><option value="">bitte wählen</option>${l.map(x => `<option value="${e(x.id)}">${e(x.name)} (${e(kundeArt(x))})</option>`).join('')}</select></label>
      <p><button type="button" class="btn ye" data-act="koWahl" data-id="${e(k.id)}">Vorgänge zuordnen</button></p>
      <label class="f"><span>oder neuer Individual-Kunde: Firmenname</span><input type="text" id="koName" autocomplete="off"></label>
      <p><button type="button" class="btn" data-act="koName" data-id="${e(k.id)}">Namen eintragen</button></p></div>`;
  };
  // Namen des Platzhalters überall ersetzen, wo er wörtlich als Wert übernommen wurde
  function ersetzen(x, alt, neu) {
    if (Array.isArray(x)) return x.map(y => ersetzen(y, alt, neu));
    if (!x || typeof x !== 'object' || Object.getPrototypeOf(x) !== Object.prototype) return x === alt ? neu : x;
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ersetzen(v, alt, neu)]));
  }
  const SPEICHER = ['besuche', 'nachweise', 'pruefungen', 'dokumente', 'gefahrstoffe', 'sitzungen', 'leistungen', 'psa', 'brand', 'kurzberichte', 'baustellen', 'baubegehungen', 'dateien'];
  async function zuordnen(altId, neu) {
    const alt = await DB.get('kunden', altId), kurz = { key: api.kSchl(neu), typ: neu.typ, nr: neu.nr || null, name: neu.name, ...(neu.myasiId ? { myasiId: neu.myasiId } : {}), ...(neu.svg ? { svg: true } : {}) };
    const eins = x => { const y = ersetzen(ersetzen(x, alt.name, neu.name), altId, neu.id); if (y.kunde && typeof y.kunde === 'object') y.kunde = { ...y.kunde, ...kurz }; return y; };
    for (const s of SPEICHER) for (const x of await DB.all(s)) if (x.kundeId === altId || (s === 'dateien' && x.kunde === altId)) await DB.put(s, eins(x));
    await GfB.umhaengen(altId, eins);
    await Wf.umhaengen(altId, neu);
    if (neu.id !== altId) await DB.del('kunden', altId);
  }
  async function aktion(t) {
    const a = t.dataset.act;
    if (a === 'kundeSpaeter') { const k = await platzhalter(); location.hash = t.dataset.ziel.replace('KUNDEOFFEN', encodeURIComponent(k.id)); return true; }
    if (a === 'koWahl') {
      const v = document.getElementById('koWahl').value, k = v && await DB.get('kunden', v); if (!k) { api.toast('Bitte zuerst einen Kunden wählen.'); return true; }
      if (!confirm(`Alle Vorgänge ${k.name} zuordnen?`)) return true;
      await zuordnen(t.dataset.id, k); location.replace('#kunde/' + k.id); api.toast('Zugeordnet. Offene Vorgänge jetzt fertigstellen.', 5000); return true;
    }
    if (a === 'koName') {
      const name = api.sauber(document.getElementById('koName').value), k = await DB.get('kunden', t.dataset.id); if (!name) { api.toast('Bitte zuerst den Firmennamen eintragen.'); return true; }
      const da = (await DB.all('kunden')).find(x => x.id !== k.id && x.typ === 'ind' && api.sauber(x.name).toLowerCase() === name.toLowerCase());
      if (da) { api.toast(`„${da.name}“ gibt es schon, bitte oben wählen.`, 5000); return true; }
      const neu = { ...k, name, stammGeaendert: true }; delete neu.offen; await zuordnen(k.id, neu); await DB.put('kunden', neu); await api.render(); api.toast('Name eingetragen.'); return true;
    }
    return false;
  }

  // Zum fehlenden Feld springen, aufklappen, Eingabe setzen
  async function zum(x) {
    if (x.h && location.hash !== x.h) { location.hash = x.h; }
    let el = null;
    for (let i = 0; i < 40 && !el; i++) { el = x.z ? $view.querySelector(x.z) : null; if (!el) { if (!x.z && i > 5) break; await new Promise(r => setTimeout(r, 100)); } }
    zeichnen();
    el = el || $view.querySelector('.pflicht'); if (!el) { if (api) api.toast('Bitte ergänzen: ' + x.t, 5000); return; }
    for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    el.scrollIntoView({ block: 'center' });
    const f = el.matches(FELD) ? el : el.querySelector('input:enabled:not([type=file]),select:enabled,textarea:enabled,button:enabled'); if (f) f.focus({ preventScroll: true });
    el.classList.add('pfziel'); setTimeout(() => el.classList.remove('pfziel'), 1600);
  }
  // Vermerk am Vorgang nach „Trotzdem weiter“, Anzeige in den Übersichten
  const zeilen = ({ luecken, hin }) => [...luecken.map(x => `${WORT[x.s]}: ${x.t}`), ...hin.map(x => x.t || x)];   // Liste vor der Ausgabe
  const vermerk = luecken => { const l = luecken.filter(Boolean).map(x => x.t); return l.length ? l : null; };
  const badge = v => v && v.pfOffen && v.pfOffen.length ? '<span class="badge warn">unvollständig</span>' : '';
  const e = s => String(s).replace(/[&<>"]/g, z => `&#${z.charCodeAt(0)};`);
  const kasten = v => v && v.pfOffen && v.pfOffen.length ? `<div class="hint"><b>Unvollständig fertiggestellt.</b> Offen: ${v.pfOffen.map(e).join('; ')}</div>` : '';
  const sum = (s = 'P') => [...s].map(x => `<span data-pfsum="${x}"></span>`).join('');   // für zugeklappte Abschnitte
  const attr = (s, wenn = true) => wenn ? ` data-pf="${s}"` : '';

  function init(a) {
    api = a; $view = document.getElementById('view');
    new MutationObserver(spaeter).observe($view, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'data-pfleer', 'data-pf', 'disabled'] });
    document.addEventListener('input', spaeter); document.addEventListener('change', spaeter); spaeter();
  }
  return { init, aktion, ohneKunde, platzhalter, kundeHtml, fragen, zum, ohneName, zeilen, vermerk, badge, kasten, attr, sum, fehlt, text, zeichnen, WORT };
})();
