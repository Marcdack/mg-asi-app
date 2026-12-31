// Fotos in allen Modulen: Antippen öffnet das Foto groß, mit „Aus der App entfernen“. Entfernt wird nur die
// Kopie im App-Speicher (IndexedDB). Galerie, Download-Ordner und Drive bleiben unberührt; das kann die App gar nicht.
// Markup: <img data-foto="<dateien-id>"> öffnet die Ansicht. <img data-fthumb="<id>"> lädt das
// Vorschaubild aus der Gerätedatenbank (für Module, die ihr HTML ohne Bild-URL erzeugen).
// data-fotoweg="0" am Bild schaltet das Löschen ab (z. B. abgeschlossene Vorgänge).
const Foto = (() => {
  let api = { render: () => {}, toast: () => {} };
  const werkzeuge = [];             // Module können Knöpfe ergänzen: async fn(foto) -> [{ id, text, tun }] oder [{ id, wahl, wert, tun }]
  const MARKIERBAR = ['foto', 'prfoto', 'baufoto', 'psafoto', 'brfoto'];
  const nachLoeschen = [];          // Module können aufräumen (z. B. Verknüpfungen in Checklisten)

  async function zeigen(id, opt = {}) {
    const f = await DB.get('dateien', id);
    if (!f || !(f.blob || f.thumb)) { api.toast('Foto nicht mehr im Gerät vorhanden.'); return; }
    const url = URL.createObjectURL(f.blob || f.thumb);
    const ov = document.createElement('div');
    ov.className = 'fv';
    const titel = opt.titel || [f.bereich, f.nr ? 'Foto ' + f.nr : ''].filter(Boolean).join(' · ') || 'Foto';
    const aenderbar = opt.loeschen !== false && !f.driveId, extra = [];
    if (aenderbar && MARKIERBAR.includes(f.art)) {
      extra.push({ id: 'marke', text: f.marken && f.marken.length ? 'Markierung ändern' : 'Markieren', tun: () => markieren(id) });
      for (const fn of werkzeuge) extra.push(...await fn(f));
    }
    ov.innerHTML = `<div class="fv-kopf"><span class="fv-t"></span><button type="button" class="btn" data-fv="zu" aria-label="Schließen">Schließen</button></div>
      <div class="fv-bild"><img alt=""></div>
      ${extra.length ? '<div class="fv-fuss fv-werk"></div>' : ''}<div class="fv-fuss">${f.driveId ? '<span class="mut">bereits in Drive</span>' : ''}${opt.loeschen === false ? '' : '<button type="button" class="btn del" data-fv="weg">Aus der App entfernen</button>'}</div>`;
    ov.querySelector('.fv-t').textContent = titel;
    ov.querySelector('img').src = url;
    for (const w of extra) {
      const el = document.createElement(w.wahl ? 'select' : 'button');
      if (w.wahl) { el.setAttribute('aria-label', 'Zuordnung'); for (const [v, t] of w.wahl) el.add(new Option(t, v, false, v === w.wert)); }
      else { el.type = 'button'; el.className = 'btn'; el.textContent = w.text; }
      el.dataset.fvw = w.id;
      el.addEventListener(w.wahl ? 'change' : 'click', async ev => {
        ev.stopPropagation();
        try { if (await w.tun(el.value)) { zu(); api.render(); } } catch (err) { console.error(err); api.toast(err.message || String(err), 6000); }
      });
      ov.querySelector('.fv-werk').appendChild(el);
    }
    document.body.appendChild(ov);
    const zu = () => { URL.revokeObjectURL(url); ov.remove(); window.removeEventListener('keydown', taste); };
    const taste = ev => { if (ev.key === 'Escape') zu(); };
    window.addEventListener('keydown', taste);
    ov.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-fv]');
      if (!b) { if (ev.target === ov || ev.target.classList.contains('fv-bild')) zu(); return; }
      if (b.dataset.fv === 'zu') return zu();
      if (b.dataset.fv === 'weg') {
        if (!confirm('Foto aus der App entfernen?\n\nDas Original in der Galerie bzw. im Download-Ordner bleibt erhalten' + (f.driveId ? ', ebenso die bereits nach Drive übertragene Datei.' : '.'))) return;
        await DB.del('dateien', id);
        for (const fn of nachLoeschen) { try { await fn(f); } catch (err) { console.warn(err); } }
        zu(); api.toast('Foto aus der App entfernt.'); api.render();
      }
    });
  }

  // ---------- Markieren und Ausschnitt (freiwillig, Marco 29.12.2026) ----------
  // Das unmarkierte Bild bleibt als „original“ im Gerät, die Formen als „marken“ (Bildpunkte). Bis zur Übertragung lässt sich alles zurücknehmen.
  const ROT = '#e00000';
  function zeichne(c, bmp, marken, ausschnitt) {
    const x = c.getContext('2d'), b = Math.max(3, Math.round(Math.max(c.width, c.height) / 170));
    x.drawImage(bmp, 0, 0);
    const linie = m => {
      const [l, o, w, h] = [Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.abs(m.x2 - m.x1), Math.abs(m.y2 - m.y1)];
      x.beginPath();
      if (m.t === 'rahmen') x.rect(l, o, w, h);
      else if (m.t === 'kreis') x.ellipse(l + w / 2, o + h / 2, w / 2, h / 2, 0, 0, 7);
      else {
        const wi = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), sp = Math.min(b * 6, Math.hypot(w, h) / 2);
        x.moveTo(m.x1, m.y1); x.lineTo(m.x2, m.y2);
        for (const d of [2.6, -2.6]) { x.moveTo(m.x2, m.y2); x.lineTo(m.x2 + sp * Math.cos(wi + d), m.y2 + sp * Math.sin(wi + d)); }
      }
      x.stroke();
    };
    x.lineCap = x.lineJoin = 'round';
    for (const m of marken) for (const [farbe, breite] of [['#fff', b * 1.9], [ROT, b]]) { x.strokeStyle = farbe; x.lineWidth = breite; linie(m); }
    if (ausschnitt) {
      const [l, o, w, h] = kasten(ausschnitt);
      x.fillStyle = '#000a'; x.beginPath(); x.rect(0, 0, c.width, c.height); x.rect(l, o, w, h); x.fill('evenodd');
      x.strokeStyle = '#ffd400'; x.lineWidth = b; x.strokeRect(l, o, w, h);
    }
  }
  const kasten = m => [Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.abs(m.x2 - m.x1), Math.abs(m.y2 - m.y1)].map(Math.round);
  const alsJpeg = c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));

  // modus 'markieren' liefert { marken, blob }, 'ausschnitt' liefert das Teilbild als Blob, null = abgebrochen
  async function bearbeiten(f, modus) {
    const bmp = await createImageBitmap(f.original || f.blob), aus = modus === 'ausschnitt';
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const marken = aus ? [] : (f.marken || []).map(m => ({ ...m }));
    let form = 'kreis', jetzt = null, wahl = null;
    const ov = document.createElement('div'); ov.className = 'fv fve';
    ov.innerHTML = `<div class="fv-kopf"><span class="fv-t">${aus ? 'Ausschnitt: Rahmen um die Stelle ziehen' : 'Mit dem Finger über die Stelle ziehen'}</span><button type="button" class="btn" data-m="ab">Abbrechen</button></div>
      <div class="fv-bild"></div>
      <div class="fv-fuss">${aus ? '' : `<div class="seg" role="group" aria-label="Form">${[['kreis', 'Kreis'], ['pfeil', 'Pfeil'], ['rahmen', 'Rahmen']].map(([v, t]) => `<button type="button" data-form="${v}" aria-pressed="${v === form}">${t}</button>`).join('')}</div>
        <button type="button" class="btn" data-m="zurueck">Rückgängig</button>`}<button type="button" class="btn" data-m="ok">Übernehmen</button></div>`;
    ov.querySelector('.fv-bild').appendChild(c);
    const bild = () => { zeichne(c, bmp, jetzt && !aus ? [...marken, jetzt] : marken, aus ? jetzt || wahl : null);
      const z = ov.querySelector('[data-m=zurueck]'); if (z) z.disabled = !marken.length; ov.querySelector('[data-m=ok]').disabled = aus && !wahl; };
    const punkt = ev => { const r = c.getBoundingClientRect(), g = (v, n) => Math.max(0, Math.min(n, v)); return [g((ev.clientX - r.left) / r.width * c.width, c.width), g((ev.clientY - r.top) / r.height * c.height, c.height)]; };
    c.addEventListener('pointerdown', ev => { if (jetzt) return; ev.preventDefault(); c.setPointerCapture(ev.pointerId); const [x, y] = punkt(ev); jetzt = { t: form, x1: x, y1: y, x2: x, y2: y, z: ev.pointerId }; });
    c.addEventListener('pointermove', ev => { if (!jetzt || ev.pointerId !== jetzt.z) return; [jetzt.x2, jetzt.y2] = punkt(ev); bild(); });
    const ende = ev => {
      if (!jetzt || ev.pointerId !== jetzt.z) return;
      const { z, ...m } = jetzt; jetzt = null;
      const min = Math.max(c.width, c.height) * 0.02, w = Math.abs(m.x2 - m.x1), h = Math.abs(m.y2 - m.y1);   // versehentliches Antippen zählt nicht
      if (ev.type !== 'pointercancel' && (aus ? w > min && h > min : Math.hypot(w, h) > min)) { if (aus) wahl = m; else marken.push(m); }
      bild();
    };
    c.addEventListener('pointerup', ende); c.addEventListener('pointercancel', ende);
    document.body.appendChild(ov); bild();
    return new Promise(res => {
      const zu = w => { window.removeEventListener('keydown', taste, true); ov.remove(); bmp.close && bmp.close(); res(w); };
      const taste = ev => { if (ev.key === 'Escape') { ev.stopImmediatePropagation(); zu(null); } };
      window.addEventListener('keydown', taste, true);
      ov.addEventListener('click', async ev => {
        ev.stopPropagation();
        const b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.form) { form = b.dataset.form; ov.querySelectorAll('[data-form]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
        if (b.dataset.m === 'ab') return zu(null);
        if (b.dataset.m === 'zurueck') { marken.pop(); return bild(); }
        if (!aus) return zu({ marken, blob: marken.length ? await alsJpeg(c) : null });
        const [l, o, w, h] = kasten(wahl), t = document.createElement('canvas'); t.width = w; t.height = h;
        t.getContext('2d').drawImage(bmp, l, o, w, h, 0, 0, w, h);
        if (Math.max(w, h) < 400) api.toast(`Der Ausschnitt ist klein (${w} × ${h} Bildpunkte). Eine Nahaufnahme zeigt mehr.`, 6000);
        zu(await alsJpeg(t));
      });
    });
  }
  async function markieren(id) {
    const f = await DB.get('dateien', id), r = await bearbeiten(f, 'markieren'); if (!r) return false;
    const g = await DB.get('dateien', id); if (!g || g.driveId) { api.toast('Das Foto ist inzwischen übertragen und lässt sich nicht mehr ändern.'); return true; }
    const org = g.original || g.blob;
    if (r.marken.length) { g.original = org; g.marken = r.marken; g.blob = r.blob; } else { g.blob = org; delete g.original; delete g.marken; }
    g.thumb = await api.verkleinern(g.blob, 320, 0.7);
    await DB.put('dateien', g); api.toast(r.marken.length ? 'Markierung gespeichert.' : 'Ohne Markierung gespeichert.'); return true;
  }

  // Vorschaubilder nachladen (für data-fthumb), auch in später eingefügtem HTML
  // Bilder in zugeklappten Abschnitten erst beim Aufklappen, das hält große Begehungen am Handy flüssig.
  const verdeckt = img => { for (let d = img.closest('details'); d; d = d.parentElement.closest('details')) if (!d.open && !(d.firstElementChild && d.firstElementChild.matches('summary') && d.firstElementChild.contains(img))) return true; return false; };
  async function fuellen(wurzel) {
    for (const img of (wurzel || document).querySelectorAll('img[data-fthumb]:not([src])')) {
      if (verdeckt(img) || img.hasAttribute('src')) continue;
      img.setAttribute('src', '');
      const f = await DB.get('dateien', img.dataset.fthumb);
      if (!f) { img.closest('.fthumbw') ? img.closest('.fthumbw').remove() : img.remove(); continue; }
      const u = URL.createObjectURL(f.thumb || f.blob); img.src = u; img.onload = () => URL.revokeObjectURL(u);
    }
  }

  function init(a) {
    api = Object.assign(api, a);
    document.addEventListener('click', ev => {
      const img = ev.target.closest('[data-foto]');
      if (!img) return;
      ev.preventDefault(); ev.stopPropagation();
      zeigen(img.dataset.foto, { loeschen: img.dataset.fotoweg !== '0', titel: img.dataset.fototitel });
    }, true);
    document.addEventListener('toggle', ev => { if (ev.target.open) fuellen(ev.target); }, true);
    new MutationObserver(() => fuellen()).observe(document.body, { childList: true, subtree: true });
  }
  return { init, zeigen, fuellen, nachLoeschen, werkzeuge, bearbeiten };
})();
