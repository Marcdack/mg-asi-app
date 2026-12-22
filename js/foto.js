// Fotos in allen Modulen: Antippen öffnet das Foto groß, mit „Aus der App entfernen“. Entfernt wird nur die
// Kopie im App-Speicher (IndexedDB). Galerie, Download-Ordner und Drive bleiben unberührt; das kann die App gar nicht.
// Markup: <img data-foto="<dateien-id>"> öffnet die Ansicht. <img data-fthumb="<id>"> lädt das
// Vorschaubild aus der Gerätedatenbank (für Module, die ihr HTML ohne Bild-URL erzeugen).
// data-fotoweg="0" am Bild schaltet das Löschen ab (z. B. abgeschlossene Vorgänge).
const Foto = (() => {
  let api = { render: () => {}, toast: () => {} };
  const nachLoeschen = [];          // Module können aufräumen (z. B. Verknüpfungen in Checklisten)

  async function zeigen(id, opt = {}) {
    const f = await DB.get('dateien', id);
    if (!f || !(f.blob || f.thumb)) { api.toast('Foto nicht mehr im Gerät vorhanden.'); return; }
    const url = URL.createObjectURL(f.blob || f.thumb);
    const ov = document.createElement('div');
    ov.className = 'fv';
    const titel = opt.titel || [f.bereich, f.nr ? 'Foto ' + f.nr : ''].filter(Boolean).join(' · ') || 'Foto';
    ov.innerHTML = `<div class="fv-kopf"><span class="fv-t"></span><button type="button" class="btn" data-fv="zu" aria-label="Schließen">Schließen</button></div>
      <div class="fv-bild"><img alt=""></div>
      <div class="fv-fuss">${f.driveId ? '<span class="mut">bereits in Drive</span>' : ''}${opt.loeschen === false ? '' : '<button type="button" class="btn del" data-fv="weg">Aus der App entfernen</button>'}</div>`;
    ov.querySelector('.fv-t').textContent = titel;
    ov.querySelector('img').src = url;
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

  // Vorschaubilder nachladen (für data-fthumb), auch in später eingefügtem HTML
  async function fuellen(wurzel) {
    for (const img of (wurzel || document).querySelectorAll('img[data-fthumb]:not([src])')) {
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
    new MutationObserver(() => fuellen()).observe(document.body, { childList: true, subtree: true });
  }
  return { init, zeigen, fuellen, nachLoeschen };
})();
