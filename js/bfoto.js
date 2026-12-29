// SiGeKo: Fotos zu den Unterlagen einer Baustelle (Asbest, Arbeits- und Sicherheitsplan: js/fach.js, SiGe-Plan: js/sige.js).
// Angaben zum Foto stehen in der Baustelle, das Bild im Gerät (Speicher „dateien“, art baubild) und nach dem Abgleich in Drive:
//   b.fotos[] = { id, ref, kat, nr, text, zeit, driveId, name, a, g }, ref = Kennung der Unterlage oder „plan“ für den SiGe-Plan
//   a = zuletzt von Hand geändert (für „seitdem geändert“), g = Zeitstempel für die Zusammenführung zweier Geräte
//   Ablage: <Baustelle>/<Ordner der Unterlage>/Fotos. Die Dateien in Drive löscht die App nie.
const BFoto = (() => {
  let api;
  const e = s => api.e(s), B = () => Bau.teile, jetzt = () => new Date().toISOString();
  const da = l => (l || []).filter(x => !x.weg);
  const von = (b, ref) => da(b.fotos).filter(x => x.ref === ref).sort((x, y) => x.nr - y.nr || x.id.localeCompare(y.id));
  const geaendert = (b, ref) => (b.fotos || []).filter(x => x.ref === ref).map(x => x.a);
  const lokale = async id => (await DB.byIndex('dateien', 'besuch', id)).filter(d => d.art === 'baubild');

  // ---------- Ansicht: je Stelle Kamera, Galerie und die Fotos mit Beschreibung ----------
  async function ansicht(b) {
    const hier = new Set((await lokale(b.id)).map(d => d.id));
    const zeile = x => `<div class="prfz">${hier.has(x.id) ? `<img data-fthumb="${e(x.id)}" data-foto="${e(x.id)}" data-fototitel="Foto ${x.nr}" alt="Foto ${x.nr}">` : x.driveId ? `<a class="btn" href="https://drive.google.com/file/d/${e(x.driveId)}/view" target="_blank" rel="noopener">Foto ${x.nr} in Drive</a>` : `<span class="badge warn">Foto ${x.nr} fehlt</span>`}
      <label class="f grow"><span>Foto ${x.nr}, Ort und Beschreibung</span><input type="text" data-bft="${e(x.id)}" value="${e(x.text || '')}"></label>${Vorgang.wegKnopf('bfWeg', x.id)}</div>`;
    const knopf = (ref, k) => ['Foto', 'Galerie'].map((t, i) => `<label class="btn prcam">${t}<input type="file" accept="image/*" ${i ? 'multiple' : 'capture="environment" data-kamera="1"'} hidden data-bfoto="${e(ref)}" data-kat="${e(k)}"></label>`).join('');
    return (ref, stellen) => !stellen ? '' : `<div class="bfotos"><b>Fotos</b>${stellen.map(([k, t]) => { const l = von(b, ref).filter(x => x.kat === k);
      return `<div class="prbef"><div class="row"><span class="grow">${e(t)}${l.length ? ` (${l.length})` : ''}</span>${knopf(ref, k)}</div>${l.length ? `<div class="prfotoliste">${l.map(zeile).join('')}</div>` : ''}</div>`; }).join('')}</div>`;
  }

  async function aufnahme(el) {
    const files = [...el.files], { bfoto: ref, kat } = el.dataset, bid = api.aktuell().arg.split('~')[0]; el.value = '';
    for (const file of files) {
      const zeit = await api.aufnahmezeit(file), blob = await api.verkleinern(file, CONFIG.foto.maxKante, CONFIG.foto.qualitaet), thumb = await api.verkleinern(blob, 320, 0.7), id = DB.id('bi');
      let nr;
      await DB.put('dateien', { id, besuchId: bid, art: 'baubild', aufgenommen: zeit, blob, thumb, mime: 'image/jpeg', driveId: null });
      const b = await B().baustelle(bid, x => { nr = 1 + Math.max(0, ...(x.fotos || []).filter(q => q.ref === ref).map(q => q.nr)); (x.fotos = x.fotos || []).push({ id, ref, kat, nr, text: '', zeit, driveId: null, a: jetzt(), g: jetzt() }); });
      if (el.dataset.kamera && (await DB.setting('fotoKopie')) !== false) api.speichern(file, `MG-ASI_${new Date().toLocaleDateString('sv-SE')}_Baustelle_${B().san(b.stamm.name).replace(/\s+/g, '_')}_${kat}_${String(nr).padStart(3, '0')}.jpg`);
    }
    api.toast(files.length > 1 ? `${files.length} Fotos gespeichert.` : 'Foto gespeichert.'); await B().ruhigZeichnen();
  }
  const text = (bid, id, w) => B().baustelle(bid, b => { const x = (b.fotos || []).find(q => q.id === id); if (x && x.text !== w) Object.assign(x, { text: w, a: jetzt(), g: jetzt() }); });
  const austragen = (bid, passt) => B().baustelle(bid, b => { for (const x of da(b.fotos).filter(passt)) Object.assign(x, { weg: true, a: jetzt(), g: jetzt() }); });
  async function aktion(t) {
    if (t.dataset.act !== 'bfWeg') return false;
    const bid = api.aktuell().arg.split('~')[0], id = t.dataset.id, x = ((await DB.get('baustellen', bid)).fotos || []).find(q => q.id === id); if (!x) return true;
    if (!Vorgang.entfernenOk({ was: `Foto ${x.nr}`, imDrive: !!x.driveId, ueberall: true })) return true;
    await DB.del('dateien', id); await austragen(bid, q => q.id === id); await B().ruhigZeichnen(); return true;
  }
  // Alle Fotos einer entfernten Unterlage
  async function unterlageWeg(bid, ref) { for (const x of von(await DB.get('baustellen', bid), ref)) await DB.del('dateien', x.id); await austragen(bid, x => x.ref === ref); }
  const lokalWeg = async bid => { for (const d of await lokale(bid)) await DB.del('dateien', d.id); };

  // ---------- Dokument: Fotos nebeneinander, beim zugehörigen Abschnitt ----------
  async function dokument(b, ref, stellen, breite, { bild, masse, pflicht }) {
    const l = stellen ? stellen.flatMap(([k, t]) => von(b, ref).filter(x => x.kat === k).map(x => [x, t])) : []; if (!l.length) return [];
    const { par, run, tabelle } = Word, CM = 360000, m3 = breite > 10000 ? 3 : 2, w = Math.floor(breite / m3), n = Math.min(m3, l.length), zellen = [], reihen = [];
    for (const [x, t] of l) {
      const d = await DB.get('dateien', x.id); let blob = d && d.blob;
      // Auf einem anderen Gerät aufgenommen: aus Drive holen. Ein Stand darf nicht ohne das Foto entstehen (pflicht), eine Vorschau schon.
      if (!blob && x.driveId && (pflicht || (navigator.onLine && await Drive.bereit()))) try { blob = await Drive.blob(x.driveId); } catch (err) { if (pflicht) throw err; console.warn('Foto', err); }
      const kl = blob && await api.verkleinern(blob, 1200, 0.8), m = kl && await masse(kl);
      zellen.push({ xml: par(kl ? bild(kl, m.w, m.h, (m3 === 3 ? 7.8 : 7.6) * CM, 5.6 * CM, `Foto ${x.nr}`) : run(x.driveId ? 'Foto liegt in Drive, in dieser Vorschau nicht enthalten' : 'Foto nicht verfügbar', { sz: 18 }), { after: 20, jc: 'center' }) + par(run(`Foto ${x.nr}, ${t}`, { b: 1, sz: 18 }) + (x.text ? run(`: ${x.text}`, { sz: 18 }) : ''), { after: 40, jc: 'center' }) });
    }
    for (let i = 0; i < zellen.length; i += n) reihen.push(Array.from({ length: n }, (_, j) => zellen[i + j] || ''));
    return [par('', { after: 0, keep: 1 }), tabelle(Array(n).fill(w), null, reihen)];
  }

  // Neue Fotos ablegen. Aufruf aus Bau.abgleich vor den Ständen, damit deren Dokumente auf jedem Gerät vollständig sind.
  async function hochladen(b, kundenOrdner) {
    let n = 0; const ordner = {}, offen = da(b.fotos).filter(x => !x.driveId);
    for (const x of offen) {
      const d = await DB.get('dateien', x.id), T = x.ref === 'plan' ? { ordner: 'SiGe-Plan' } : Fach.typVon(b, x.ref); if (!d || !T) continue;
      const k = await B().kundeVon(b); if (!k) throw new Error('Kunde nicht im Gerät');
      const { ORDNER, san } = B(), name = `Foto_${x.zeit ? new Date(x.zeit).toLocaleDateString('sv-SE') : 'ohne-Datum'}_${x.kat}_${String(x.nr).padStart(3, '0')}_${x.id.slice(-4)}.jpg`;
      Busy.text(`Abgleich: Foto ${n + 1} von ${offen.length} …`);
      const dir = ordner[T.ordner] = ordner[T.ordner] || await Drive.ensureFolder('Fotos', await Drive.ensureFolder(T.ordner, await Drive.ensureFolder(san(`Baustelle_${b.stamm.name}`), await Drive.ensureFolder(ORDNER, await kundenOrdner(k, B().istSvg(b))))));
      const driveId = await Drive.upload(name, 'image/jpeg', d.blob, dir);
      await DB.put('dateien', { ...d, driveId });
      await B().baustelle(b.id, q => { Object.assign(q.fotos.find(y => y.id === x.id), { driveId, name, g: jetzt() }); }); n++;
    }
    return n;
  }

  function init(a) {
    api = a;
    const fehler = err => api.toast(err.message || String(err), 6000), warte = new WeakMap(), bid = () => api.aktuell().arg.split('~')[0];
    document.addEventListener('change', ev => {
      const el = ev.target; if (!el.matches) return;
      if (el.matches('input[data-bfoto]') && el.files.length) Busy.lauf('Foto wird gespeichert …', aufnahme(el)).catch(fehler);
      else if (el.matches('[data-bft]')) { clearTimeout(warte.get(el)); text(bid(), el.dataset.bft, el.value).catch(fehler); }
    });
    document.addEventListener('input', ev => {
      const el = ev.target; if (!el.matches || !el.matches('[data-bft]')) return;
      const id = bid(); clearTimeout(warte.get(el)); warte.set(el, setTimeout(() => text(id, el.dataset.bft, el.value).catch(() => {}), 600));
    });
    // In der großen Ansicht entfernt: auch aus der Baustelle austragen
    Foto.nachLoeschen.push(async f => { if (f.art === 'baubild') await austragen(f.besuchId, x => x.id === f.id); });
  }
  return { init, aktion, ansicht, dokument, hochladen, geaendert, unterlageWeg, lokalWeg, von };
})();
