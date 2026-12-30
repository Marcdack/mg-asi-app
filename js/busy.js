// Arbeitsanzeige für alle länger laufenden Schritte (Einlesen, Speichern, Abgleich, Laden aus Drive).
// Erscheint nach 250 ms (kurze Schritte flackern nicht): laufender Balken oben + Hinweis mit Text.
// Busy.lauf(text, promiseOderFunktion) | Busy.an(text) -> fertig() | Busy.text(t) aktualisiert den Hinweis.
const Busy = (() => {
  let n = 0, t0 = null, el = null, txt = '';
  function dom() {
    if (el) return el;
    el = document.createElement('div');
    el.id = 'busy'; el.hidden = true; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="busy-bar"></div><div class="busy-txt"><span class="busy-rad"></span><span class="busy-t"></span></div>';
    document.body.appendChild(el);
    return el;
  }
  function zeigen() { const d = dom(); d.querySelector('.busy-t').textContent = txt || 'Wird bearbeitet …'; d.hidden = false; document.body.classList.add('beschaeftigt'); }
  function an(text) {
    n++; txt = text || txt || 'Wird bearbeitet …';
    if (n === 1) { clearTimeout(t0); t0 = setTimeout(zeigen, 250); } else if (el && !el.hidden) zeigen();
    let fertig = false;
    return () => { if (fertig) return; fertig = true; n = Math.max(0, n - 1); if (!n) { clearTimeout(t0); txt = ''; if (el) el.hidden = true; document.body.classList.remove('beschaeftigt'); } };
  }
  function text(t) { txt = t; if (el && !el.hidden) el.querySelector('.busy-t').textContent = t; }
  async function lauf(t, arbeit) { const aus = an(t); try { return await (typeof arbeit === 'function' ? arbeit() : arbeit); } finally { aus(); } }
  // Beschriftung aus dem angeklickten Element
  function label(el_) {
    const s = (el_ && (el_.dataset.busy || el_.getAttribute('aria-label') || el_.textContent) || '').replace(/\s+/g, ' ').trim();
    return s ? (s.length > 45 ? s.slice(0, 44) + '…' : s) + ' …' : 'Wird bearbeitet …';
  }
  return { an, aus: () => { const x = an(); n = 1; x(); }, text, lauf, label };
})();
