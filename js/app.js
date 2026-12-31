// MG-ASI App, mobile Erfassung. Stand 0.1.0 (Grundgerüst).
(() => {
  const $view = document.getElementById('view');
  const $sync = document.getElementById('syncBtn');
  const $toast = document.getElementById('toast');
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const heute = () => new Date().toLocaleDateString('sv-SE');   // Ortszeit: toISOString wäre kurz nach Mitternacht noch der Vortag
  const uhr = d => d ? new Date(d).toTimeString().slice(0, 5) : '';
  const datumDE = iso => iso ? iso.split('-').reverse().join('.') : '';
  const sauber = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  // Zieladresse für Google Maps (Navigation). Öffnet auf Android die Maps-App, am PC maps.google.com.
  const navZiel = k => {
    const an = String(k.anschrift || '').trim();
    const rest = [k.plz, k.ort].filter(x => x && !an.includes(x)).join(' ');
    return [an, rest].filter(Boolean).join(', ');
  };
  const navLink = k => navZiel(k) ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(navZiel(k))}&travelmode=driving` : '';
  // Kundendaten: aufklappbarer Abschnitt „Gefährdungsbeurteilungen“ (GfB aus myASI nur bei ASD-Kunden, Checklisten der App bei allen)
  async function gfbAbschnitt(k) {
    const asd = k.typ === 'asd';
    const n = asd ? await GfBM.anzahl(k) : null;
    const cl = await GfB.kundenListe(k);
    const zahl = asd ? (n != null ? n : (k.gfb && k.gfb.anzahl != null ? k.gfb.anzahl : null)) : cl.anzahl;
    return `<details class="card" id="kGfb"><summary class="btn"><b>Gefährdungsbeurteilungen${zahl != null ? ' (' + e(zahl) + ')' : ''}</b></summary>
      ${asd ? `<h3>In myASI</h3>
        ${k.gfb ? `<p>${e(k.gfb.anzahl ?? 0)} GfB in myASI laut Kundenliste, letzte Bewertung ${k.gfb.letzteBewertung ? datumDE(String(k.gfb.letzteBewertung).slice(0, 10)) : 'k. A.'}.</p>` : ''}
        ${await GfBM.kundenBlock(k)}
        <p><a class="btn" href="#gfbm/${e(k.id)}">GfB aus myASI öffnen</a></p>` : ''}
      <h3>GfB-Checklisten in der App</h3>
      <div class="list card">${cl.html || '<span class="mut">keine in diesem Gerät</span>'}</div>
      <p><a class="btn pri" href="#gfb/neu~${e(k.id)}">Neue GfB-Checkliste</a></p>
    </details>`;
  }
  // ASD-Adresse: in der App geänderte Adresse hat Vorrang, die myASI-Adresse bleibt sichtbar (myasiAdr), nie nach myASI schreiben.
  const adrAnwenden = (id, x, adr) => {
    const a = adr[id], m = { anschrift: x.anschrift || '', ort: x.ort || '' };
    if (!a) return { myasiAdr: m, adrAbw: null, plz: '' };
    const neuInMyasi = !!a.basis && (a.basis.anschrift !== m.anschrift || a.basis.ort !== m.ort);
    return { anschrift: a.anschrift || '', plz: a.plz || '', ort: a.ort || '', myasiAdr: m, adrAbw: { am: a.am, neuInMyasi } };
  };
  // Eingabefelder der Individual-Stammdaten (gleiche Felder wie die Excel-Vorlage)
  const indFelder = k => IndImport.STAMM.map(f => `<label class="f"><span>${e(f.t)}${f.k === 'ansprech' ? ' (mehrere durch ; trennen)' : ''}</span><input type="${f.k === 'email' ? 'email' : 'text'}" name="${f.k}" ${f.k === 'plz' || f.k === 'beschaeftigte' ? 'inputmode="numeric"' : ''} value="${e(k[f.k] || '')}"></label>`).join('');
  const STATUS = { erfassung: 'in Erfassung', abgeschlossen: 'abgeschlossen, wartet auf Abgleich', synchronisiert: 'in Drive' };
  let toastT;
  function toast(msg, ms = 3500) {
    $toast.textContent = msg; $toast.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { $toast.hidden = true; }, ms);
  }

  // ---------- Fotos verkleinern ----------
  // Rechnet in einem eigenen Prozess (Worker), damit die App dabei bedienbar bleibt. Immer nur ein Bild zur Zeit, sonst wird am
  // Handy der Speicher knapp. Kann der Browser das nicht oder scheitert es, geht es wie früher im Fenster selbst.
  const BILD = `const masse = (b, k) => { const f = Math.min(1, k / Math.max(b.width, b.height)); return [Math.round(b.width * f), Math.round(b.height * f)]; };
    onmessage = async ({ data: { datei, kante, q } }) => {
      try {
        const bmp = await createImageBitmap(datei, { imageOrientation: 'from-image' }), [w, h] = masse(bmp, kante), c = new OffscreenCanvas(w, h);
        c.getContext('2d').drawImage(bmp, 0, 0, w, h); bmp.close();
        postMessage({ blob: await c.convertToBlob({ type: 'image/jpeg', quality: q }) });
      } catch (err) { postMessage({ fehler: String(err && err.message || err) }); }
    };`;
  let bildProzess = null, bildUhr = null, bildKette = Promise.resolve(), bildGeht = typeof Worker === 'function' && typeof OffscreenCanvas === 'function';
  const bildEnde = () => { if (bildProzess) bildProzess.terminate(); bildProzess = null; };
  function imProzess(datei, kante, q) {
    clearTimeout(bildUhr);
    if (!bildProzess) { const u = URL.createObjectURL(new Blob([BILD], { type: 'text/javascript' })); bildProzess = new Worker(u); setTimeout(() => URL.revokeObjectURL(u), 10000); }
    const w = bildProzess;
    return new Promise((res, rej) => {
      const uhr = setTimeout(() => rej(new Error('keine Antwort')), 30000), ende = fn => x => { clearTimeout(uhr); fn(x); };
      w.onmessage = ende(ev => ev.data.blob ? res(ev.data.blob) : rej(new Error(ev.data.fehler)));
      w.onerror = ende(ev => { ev.preventDefault(); rej(new Error(ev.message || 'Worker')); });
      w.postMessage({ datei, kante, q });
    }).finally(() => { bildUhr = setTimeout(bildEnde, 20000); });   // danach den Speicher wieder freigeben
  }
  function verkleinern(file, maxKante, q) {
    const l = bildKette.then(async () => {
      if (bildGeht) try { return await imProzess(file, maxKante, q); } catch (err) { console.warn('Bild im Fenster verkleinern', err); clearTimeout(bildUhr); bildEnde(); }
      return imFenster(file, maxKante, q);
    });
    bildKette = l.catch(() => {});
    return l;
  }
  async function imFenster(file, maxKante, q) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const f = Math.min(1, maxKante / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    c.width = c.height = 0;
    return blob;
  }
  // Aufnahmezeit aus EXIF (DateTimeOriginal), sonst Dateidatum. Ergebnis als ISO-Zeit.
  async function aufnahmezeit(file) {
    try {
      const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
      if (v.getUint16(0) !== 0xFFD8) throw 0;
      let o = 2;
      while (o + 4 < v.byteLength) {
        const m = v.getUint16(o), len = v.getUint16(o + 2);
        if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = v.getUint16(t) === 0x4949;
          const u16 = x => v.getUint16(x, le), u32 = x => v.getUint32(x, le);
          const ifd = (start, tag) => { const n = u16(start); for (let i = 0; i < n; i++) { const e = start + 2 + i * 12; if (u16(e) === tag) return e; } return null; };
          const ex = ifd(t + u32(t + 4), 0x8769);
          if (ex) {
            const d = ifd(t + u32(ex + 8), 0x9003) || ifd(t + u32(ex + 8), 0x9004);
            if (d) {
              let txt = ''; const off = t + u32(d + 8);
              for (let i = 0; i < 19; i++) txt += String.fromCharCode(v.getUint8(off + i));
              const m2 = txt.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
              if (m2) return new Date(+m2[1], m2[2] - 1, +m2[3], +m2[4], +m2[5], +m2[6]).toISOString();
            }
          }
          break;
        }
        if ((m & 0xFF00) !== 0xFF00) break;
        o += 2 + len;
      }
    } catch (_) {}
    return new Date(file.lastModified || Date.now()).toISOString();
  }
  const urls = [];
  const objUrl = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  function urlsFreigeben() { while (urls.length) URL.revokeObjectURL(urls.pop()); }

  // Schlüssel eines Kunden, der auf allen Geräten gleich ist (Individual-Kunden über ihren Drive-Ordner)
  // Neuer Individual-Kunde (Formular und Baustellenbetreuung). Pflicht ist nur der Firmenname, der Rest lässt sich nachtragen.
  const stammVon = k => Object.fromEntries(IndImport.STAMM.map(f => [f.k, k[f.k] || '']));
  const stammName = p => (IndImport.STAMM.find(f => f.k === p[0]) || {}).t;
  const indNeu = (name, stamm) => ({ id: DB.id('ind'), typ: 'ind', name, ...Object.fromEntries(IndImport.STAMM.map(f => [f.k, ''])), ...stamm, erstellt: new Date().toISOString(), driveFolderId: null, stammGeaendert: true });
  const kSchl = k => k.typ === 'ind' && k.driveFolderId ? 'ind-ordner:' + k.driveFolderId : k.id;

  // Kundenliste: Standorte unter dem Hauptstandort ein- und ausklappen (Marco 22.12.2026). Grundstellung zu,
  // der Zustand bleibt je Gerät gespeichert. Beim Suchen klappen Treffer unter Standorten vorübergehend auf.
  let standorteAuf = new Set(), sucheAuf = new Map();
  function standorteZeigen() {
    const liste = document.getElementById('kliste'); if (!liste) return;
    const q = (document.getElementById('ksuche') || { value: '' }).value.toLowerCase().trim();
    const zeilen = [...liste.querySelectorAll('[data-such]')], trifft = z => !q || z.dataset.such.includes(q);
    for (const z of zeilen) {
      if (z.dataset.haupt) continue;   // Standorte setzt ihr Hauptstandort
      const selbst = trifft(z), kn = z.querySelector('[data-act="standorte"]');
      if (!kn) { z.hidden = !selbst; continue; }
      const orte = zeilen.filter(s => s.dataset.haupt === kn.dataset.id), treffer = orte.some(trifft);
      const auf = !q ? standorteAuf.has(kn.dataset.id) : sucheAuf.has(kn.dataset.id) ? sucheAuf.get(kn.dataset.id) : !selbst && treffer;
      z.hidden = !selbst && !treffer;
      for (const s of orte) s.hidden = !auf || !(selbst || trifft(s));
      kn.setAttribute('aria-expanded', String(auf));
    }
  }

  function ablageHtml(a) {
    if (!a) return '';
    const ord = id => id ? ` <a href="https://drive.google.com/drive/folders/${e(id)}" target="_blank" rel="noopener">öffnen ↗</a>` : '';
    return `<div class="card"><h3>Ablage in Drive</h3><table class="kv"><tbody>
      <tr><td>Begehung und Checkliste</td><td>${e(a.begehung.pfad)}${ord(a.begehung.ordnerId)}</td></tr>
      ${a.checklisteDocx ? `<tr><td>Checkliste (Word)</td><td><a href="https://drive.google.com/file/d/${e(a.checklisteDocx)}/view" target="_blank" rel="noopener">öffnen ↗</a> ${Pdf.knopf(a.checklisteDocx)}</td></tr>` : ''}
      ${a.fotos ? `<tr><td>Fotos</td><td>${e(a.fotos.pfad)}${ord(a.fotos.ordnerId)}</td></tr>` : ''}
      ${a.sdb ? `<tr><td>Sicherheitsdatenblätter</td><td>${e(a.sdb.pfad)}</td></tr>` : ''}
      ${a.kundenordnerId ? `<tr><td>Kundenordner</td><td>${ord(a.kundenordnerId).trim()}</td></tr>` : ''}
    </tbody></table></div>`;
  }
  window.ablageHtml = ablageHtml;

  // Seite „Kunden“: Suche und drei Kacheln (Marco 29.12.2026). ASD- und Individual-Kunden bleiben getrennte Listen.
  async function kundenStart() {
    const ans = await DB.setting('ansicht'), aus = new Set(((ans || {}).ausgeblendet || {}).kunden || []), gel = geloeschtSet(ans);
    const sicht = (await DB.all('kunden')).filter(k => !aus.has(kSchl(k)) && !gel.has(kSchl(k))), n = typ => sicht.filter(k => k.typ === typ).length;
    // Leeres Gerät erklären, sonst sieht „0“ nach verlorenen Kunden aus (Marco 30.12.2026)
    return `<h2>Kunden</h2>${(await DB.all('kunden')).length ? '' : Vorgang.kundenLeer([], [])}${await Menue.kundenSuche('kunden', `<div class="mkacheln">
      ${Menue.kachel('href="#kunden/asd"', 'firma', 'ASD-Kunden', 'aus myASI', Menue.zahl(n('asd')))}
      ${Menue.kachel('href="#kunden/ind"', 'person', 'Individual-Kunden', 'eigene und SVG-Kunden', Menue.zahl(n('ind')))}
      ${Menue.kachel('href="#neuer-individual"', 'plus', 'Neukunde', 'Individual-Kunden anlegen', '', 'haupt')}</div>`)}`;
  }

  // ---------- Ansichten ----------
  const views = {
    async kunden(arg) {
      if (arg !== 'asd' && arg !== 'ind') return kundenStart();
      const typ = arg;
      const ans = await DB.setting('ansicht');
      const aus = new Set(ans ? ans.ausgeblendet.kunden || [] : []);
      const zeige = !!(await DB.setting('zeigeAusKunden'));
      const gel = geloeschtSet(ans);
      const typAlle = (await DB.all('kunden')).filter(k => k.typ === typ && !gel.has(kSchl(k)));
      const nAus = typAlle.filter(k => aus.has(kSchl(k))).length;
      let alle = typAlle.filter(k => zeige || !aus.has(kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
      if (typ === 'ind') {   // Standorte eingerückt unter ihrem Hauptkunden
        const ids = new Set(alle.map(k => k.id));
        const oben = alle.filter(k => !k.hauptId || !ids.has(k.hauptId));
        alle = oben.flatMap(h => [h, ...alle.filter(s => s.hauptId === h.id)]);
      }
      standorteAuf = new Set((await DB.setting('standorteAuf')) || []); sucheAuf = new Map();
      const sichtbar = new Set(alle.map(k => k.id)), nOrte = {};
      for (const k of alle) if (k.hauptId && sichtbar.has(k.hauptId)) nOrte[k.hauptId] = (nOrte[k.hauptId] || 0) + 1;
      return `
        <h2>${typ === 'asd' ? 'ASD-Kunden' : 'Individual-Kunden'}</h2>
        <p><input type="search" id="ksuche" placeholder="Suchen: Name, Nummer, Ort" autocomplete="off"></p>
        ${typ === 'ind' ? `<p><a class="btn" href="#neuer-individual">+ Neukunde anlegen</a> <a class="btn" href="#ind-import" style="margin-left:8px">Aus Excel anlegen / aktualisieren</a></p>` : `<p><a class="btn" href="#myasi">ASD-Kunden aus myASI aktualisieren</a> <span class="mut">${(() => { const st = typAlle.map(k => k.stand).filter(Boolean).sort().pop(); return st ? 'Datenstand ' + datumDE(String(st).slice(0, 10)) : ''; })()}</span></p>`}
        ${!typAlle.length ? `<div class="hint">${typ === 'asd' ? 'Noch keine ASD-Kunden im Gerät. Die Liste kommt aus Drive (myASI/_app/kunden_asd.json).<br><button type="button" class="btn ye" data-act="alles" data-busy="Alles abgleichen" style="margin-top:6px">Kunden aus Drive laden</button>' : 'Noch keine Individual-Kunden angelegt.'}</div>` : ''}
        <div class="list card" id="kliste">
          ${alle.map(k => { const weg = aus.has(kSchl(k)); const ort = k.hauptId && sichtbar.has(k.hauptId), n = nOrte[k.id]; return `<div class="lrow ${k.typ === 'ind' ? 'kind' : ''} ${weg ? 'ausgebl' : ''} ${ort ? 'standort' : ''}" ${ort ? `data-haupt="${e(k.hauptId)}"` : ''} data-such="${e((k.name + ' ' + (k.nr || '') + ' ' + (k.ort || '') + ' ' + (k.bereiche || '')).toLowerCase())}">${n ? `<button type="button" class="item klapp" data-act="standorte" data-id="${e(k.id)}" aria-expanded="false"><span class="pfeil" aria-hidden="true"></span>` : `<a href="#kunde/${e(k.id)}">`}
            <span class="grow"><b>${e(k.name)}</b>${k.gruppe ? ` <span class="badge">${e(k.gruppe)}</span>` : ''}<br><span class="mut">${[k.nr, k.ort, k.bereiche].filter(Boolean).map(e).join(' · ')}</span>${k.typ === 'asd' ? `<br><span class="mut">${[
              k.ansprechListe && k.ansprechListe[0] ? 'AP ' + e(k.ansprechListe[0].name) : '',
              k.kontingent && k.kontingent.stdAS != null ? `<span class="${+k.kontingent.stdAS < 0 ? 'neg' : ''}">Std. AS ${e(k.kontingent.stdAS)}</span>` : '',
              k.gfb ? (k.gfb.letzteBewertung ? 'GfB ' + datumDE(String(k.gfb.letzteBewertung).slice(0, 10)) : '<span class="neg">keine GfB</span>') : ''].filter(Boolean).join(' · ')}</span>` : ''}</span>${k.gesperrt ? '<span class="badge warn">gesperrt</span>' : ''}${k.nichtInListe ? '<span class="badge warn">nicht in myASI-Liste</span>' : ''}
            <span class="badge ${k.typ === 'ind' ? 'ind' : ''}">${k.typ === 'ind' ? (k.hauptId ? 'Standort' : n ? `${n} Standort${n > 1 ? 'e' : ''}` : k.svg ? 'SVG' : 'Individual') : 'ASD'}</span>${n ? '</button>' : '</a>'}
            ${n ? `<a class="btn" href="#kunde/${e(k.id)}" aria-label="${e(k.name)} öffnen">Öffnen</a>` : ''}${k.typ === 'ind' && navLink(k) ? `<a class="btn" href="${e(navLink(k))}" target="_blank" rel="noopener" aria-label="Navigation zu ${e(k.name)}">Route</a>` : ''}
            <button type="button" class="btn ${weg ? '' : 'del'}" data-act="kundeAus" data-id="${e(k.id)}" data-an="${weg ? '0' : '1'}">${weg ? 'Zurückholen' : 'Entfernen'}</button>${weg ? `<button type="button" class="btn del" data-act="kundeLoeschen" data-id="${e(k.id)}">Endgültig löschen</button>` : ''}</div>`; }).join('')}
        </div>
        ${nAus ? `<p class="mut">${nAus} Kunde(n) entfernt. <button class="btn" data-act="zeigeAusKunden">${zeige ? 'entfernte verbergen' : 'entfernte anzeigen'}</button></p>` : ''}
        <p class="mut">„Entfernen“ blendet den Kunden in allen Apps aus. „Endgültig löschen“ (bei entfernten Kunden) löscht ihn aus allen Apps. Kundenordner und Begehungen in Drive bleiben in beiden Fällen unverändert.</p>`;
    },

    async 'neuer-individual'(hauptId) {
      const h = hauptId && await DB.get('kunden', hauptId);
      return `
        <h2>${h ? 'Standort anlegen' : 'Individual-Kunde anlegen'}</h2>
        ${h ? `<p>Hauptkunde: <b>${e(h.name)}</b>. Der Standort bekommt in Drive einen eigenen Ordner unter ${e(h.name)}/Standorte.</p>` : ''}
        <div class="hint">Individual-Kunden werden von der SVG betreut, haben keinen Bezug zu ASD oder myASI und werden nur unter myASI/Individual_Kunden abgelegt.</div>
        <form class="card" id="indForm">
          ${h ? `<input type="hidden" name="hauptId" value="${e(h.id)}">` : ''}
          <label class="f"><span>${h ? 'Name des Standorts (wird Ordnername)' : 'Firmenname (wird Ordnername)'}</span><input type="text" name="name" data-pf="P" value="${h ? e(h.name.replace(/\s*-\s*Hauptsitz\s*$/i, '')) + ' - ' : ''}"></label>
          ${indFelder({})}
          <button class="btn pri" type="submit">Speichern</button>
        </form>`;
    },

    async 'adr-bearbeiten'(id) {
      const k = await DB.get('kunden', id);
      if (!k) return '<p>Kunde nicht gefunden.</p>';
      if (k.typ === 'ind') { location.replace('#ind-bearbeiten/' + encodeURIComponent(id)); return ''; }
      const m = k.myasiAdr || { anschrift: k.anschrift, ort: k.ort };
      return `<h2>Adresse ändern: ${e(k.name)}</h2>
        <div class="hint">Die Änderung gilt nur in der App (alle Geräte) und wird nicht nach myASI übertragen. In myASI steht: <b>${e(navZiel(m) || 'keine Anschrift')}</b>. Wenn die Adresse dauerhaft anders ist, die Korrektur bitte in myASI bzw. bei der ASD veranlassen.</div>
        <form class="card" id="adrForm"><input type="hidden" name="kid" value="${e(k.id)}">
          <label class="f"><span>Straße und Hausnummer</span><input type="text" name="anschrift" value="${e(k.anschrift || '')}"></label>
          <label class="f"><span>PLZ</span><input type="text" name="plz" inputmode="numeric" value="${e(k.plz || '')}"></label>
          <label class="f"><span>Ort</span><input type="text" name="ort" value="${e(k.ort || '')}"></label>
          <button class="btn pri" type="submit">Speichern</button> <a class="btn" href="#kunde/${e(k.id)}" style="margin-left:8px">Abbrechen</a>
        </form>`;
    },

    async 'ind-bearbeiten'(id) {
      const k = await DB.get('kunden', id);
      if (!k || k.typ !== 'ind') return '<p>Kunde nicht gefunden.</p>';
      return `<h2>Stammdaten: ${e(k.name)}</h2>
        <p class="mut">Der Name ist zugleich der Ordnername in Drive und wird hier nicht geändert.</p>
        <form class="card" id="indForm"><input type="hidden" name="kid" value="${e(k.id)}">
          ${indFelder(k)}
          <button class="btn pri" type="submit">Speichern</button> <a class="btn" href="#kunde/${e(k.id)}" style="margin-left:8px">Abbrechen</a>
        </form>`;
    },

    async kunde(id) {
      const k = await DB.get('kunden', id);
      if (!k) return `<p>Kunde nicht gefunden.</p>`;
      const bs = (await DB.byIndex('besuche', 'kunde', id)).sort((a, b) => b.datum.localeCompare(a.datum));
      const haupt = k.hauptId && await DB.get('kunden', k.hauptId);
      const gelK = geloeschtSet(await DB.setting('ansicht'));
      const standorte = k.typ === 'ind' && !k.hauptId ? (await DB.all('kunden')).filter(s => s.hauptId === k.id && !gelK.has(kSchl(s))).sort((a, b) => a.name.localeCompare(b.name, 'de')) : [];
      await Menue.gemerkt(k);
      const stamm = `          <div class="row"><span class="badge ${k.typ === 'ind' ? 'ind' : ''}">${e(kundeArt(k))}</span>${k.gruppe ? `<span class="badge">${e(k.gruppe)}-Kunde</span>` : ''}${k.gesperrt ? '<span class="badge warn">in myASI gesperrt</span>' : ''}</div>
          ${k.nichtInListe ? '<p><span class="badge warn">nicht mehr in der myASI-Kundenliste</span></p>' : ''}
          ${k.bereiche ? `<p class="mut">Betreuungsbereiche: ${e(k.bereiche)}</p>` : ''}
          ${k.kontingent || k.gfb ? `<table class="kv"><tbody>
            ${k.branche ? `<tr><td>Branche</td><td>${e(k.branche)}</td></tr>` : ''}
            ${k.vertrag ? `<tr><td>Vertrag</td><td>${e(k.vertrag)}${k.betreuungSeit ? ', betreut seit ' + datumDE(k.betreuungSeit) : ''}</td></tr>` : ''}
            ${k.mitarbeiter ? `<tr><td>Beschäftigte</td><td>${e(k.mitarbeiter)}</td></tr>` : ''}
            ${k.kontingent ? `<tr><td>Std. AS / JEZ</td><td class="${+k.kontingent.stdAS < 0 ? 'neg' : ''}">${e(k.kontingent.stdAS ?? 'k. A.')} / ${e(k.kontingent.jez ?? 'k. A.')}${k.kontingent.sperre ? ' <span class="badge warn">Sperre</span>' : ''}${k.kontingent.ueberziehungsantrag ? ' <span class="badge">Überziehungsantrag</span>' : ''}</td></tr>` : ''}
            ${k.gfb ? `<tr><td>GfB</td><td>${e(k.gfb.anzahl ?? 0)} in myASI, letzte Bewertung ${k.gfb.letzteBewertung ? datumDE(String(k.gfb.letzteBewertung).slice(0, 10)) : 'k. A.'}</td></tr>` : ''}
            ${k.telefon || k.email ? `<tr><td>Kontakt</td><td>${e(k.telefon || '')} ${e(k.email || '')}</td></tr>` : ''}
            ${k.stand ? `<tr><td>Datenstand myASI</td><td>${e(/^\d{4}-\d{2}-\d{2}/.test(k.stand) ? datumDE(k.stand.slice(0, 10)) : k.stand)}</td></tr>` : ''}
          </tbody></table>` : ''}
          <p>${e(k.anschrift || '')}${k.plz || k.ort ? (k.anschrift ? ', ' : '') + e([k.plz, k.ort && !(k.anschrift || '').includes(k.ort) ? k.ort : ''].filter(Boolean).join(' ')) : ''}</p>
          ${k.typ === 'ind' ? `<table class="kv"><tbody>${IndImport.STAMM.filter(f => !['anschrift', 'plz', 'ort'].includes(f.k) && k[f.k]).map(f => `<tr><td>${e(f.t)}</td><td>${f.k === 'email' ? `<a href="mailto:${e(k[f.k])}">${e(k[f.k])}</a>` : f.k === 'telefon' ? `<a href="tel:${e(k[f.k])}">${e(k[f.k])}</a>` : e(k[f.k])}</td></tr>`).join('')}</tbody></table>
            <p><a class="btn" href="#ind-bearbeiten/${e(k.id)}">Stammdaten bearbeiten</a></p>` : ''}
          ${k.ansprechListe && k.ansprechListe.length ? `<h3>Ansprechpartner</h3><table class="kv"><tbody>${k.ansprechListe.map(p => `<tr><td>${e(p.funktion || '')}</td><td>${e(p.name)}${p.telefon ? `<br><a href="tel:${e(p.telefon)}">${e(p.telefon)}</a>` : ''}${p.mobil ? `<br><a href="tel:${e(p.mobil)}">${e(p.mobil)}</a>` : ''}${p.email ? `<br><a href="mailto:${e(p.email)}">${e(p.email)}</a>` : ''}</td></tr>`).join('')}</tbody></table>`
            : k.ansprech && k.typ !== 'ind' ? `<p class="mut">Ansprechpartner: ${e(String(k.ansprech).replace(/\[object Object\] ?/g, ''))}</p>` : ''}
          ${k.typ === 'asd' && k.adrAbw ? `<div class="hint">Adresse in der App geändert${k.adrAbw.am ? ' am ' + datumDE(String(k.adrAbw.am).slice(0, 10)) : ''}, nicht in myASI. In myASI steht: ${e(navZiel(k.myasiAdr || {}) || 'keine Anschrift')}.${k.adrAbw.neuInMyasi ? ' <b>In myASI wurde die Adresse inzwischen geändert.</b>' : ''}
            <br><button class="btn" data-act="adrMyasi" data-id="${e(k.id)}" data-busy="myASI-Adresse wird übernommen" style="margin-top:6px">myASI-Adresse übernehmen</button></div>` : ''}
          ${k.typ === 'asd' ? `<p><a class="btn" href="#adr-bearbeiten/${e(k.id)}">Adresse ändern</a></p>` : ''}
          ${navLink(k) ? `<p><a class="btn" href="${e(navLink(k))}" target="_blank" rel="noopener">Navigation starten (Google Maps)</a></p>` : '<p class="mut">Keine Anschrift hinterlegt, Navigation nicht möglich.</p>'}
          ${k.driveFolderId ? `<a class="btn" href="#dateien/${e(k.id)}" style="margin-left:8px">Dateien (Drive)</a>` : `<span class="mut" style="margin-left:8px">${k.offen ? 'Der Kundenordner entsteht, sobald der Kunde feststeht.' : 'Kundenordner wird beim nächsten Abgleich angelegt.'}</span>`}
          <button class="btn del" data-act="kundeAus" data-id="${e(k.id)}" data-an="1" style="margin-left:8px">Kunde entfernen</button>
`;
      const beg = `<div class="list card">${bs.map(b => `<div class="lrow"><a href="#besuch/${e(b.id)}"><span class="grow">${datumDE(b.datum)} ${uhr(b.beginn)}</span>${Pflicht.badge(b)}<span class="badge">${STATUS[b.status]}</span></a>${Vorgang.wegKnopf('besuchLoeschen', b.id)}</div>`).join('') || '<span class="mut">keine</span>'}</div>`;
      const ortBlock = k.typ === 'ind' && !k.hauptId ? `<details class="card" id="kStandorte"><summary class="btn"><b>Standorte (${standorte.length})</b></summary>
          <div class="list">${standorte.map(s => `<div style="display:flex;align-items:center;gap:8px"><a style="flex:1" href="#kunde/${e(s.id)}"><span class="grow">${e(s.name)}<br><span class="mut">${e(navZiel(s))}</span></span></a>${navLink(s) ? `<a class="btn" href="${e(navLink(s))}" target="_blank" rel="noopener" style="flex:0 0 auto;width:auto" aria-label="Navigation zu ${e(s.name)}">Route</a>` : ''}</div>`).join('') || '<span class="mut">noch keine</span>'}</div>
          <p><a class="btn" href="#neuer-individual/${e(k.id)}">+ Standort anlegen</a></p></details>` : '';
      return `
        <h2>${e(k.name)}</h2>
        ${haupt ? `<p>Standort von <a href="#kunde/${e(haupt.id)}">${e(haupt.name)}</a></p>` : ''}
        ${Schutz.block(k.stammKonflikt, 'stammKonflikt', k.id, e)}
        ${await Pflicht.kundeHtml(k)}
        ${await Menue.kundeSeite(k, { stamm, beg, nBeg: bs.length, gfb: () => gfbAbschnitt(k), standorte: ortBlock })}`;
    },

    async besuche(arg) {
      const bs = (await DB.all('besuche')).sort((a, b) => (b.datum + b.id).localeCompare(a.datum + a.id));
      const kunden = Object.fromEntries((await DB.all('kunden')).map(k => [k.id, k]));
      // Abgeglichene Begehungen aller Geräte aus Drive (ohne die, die hier im Gerät liegen, und ohne ausgeblendete)
      const dc = await DB.setting('driveBegehungen');
      const ans = await DB.setting('ansicht');
      const aus = new Set(ans ? ans.ausgeblendet.begehungen || [] : []);
      const hier = new Set(bs.map(b => b.jsonId).filter(Boolean));
      const fremd = dc ? dc.liste.filter(x => !hier.has(x.id) && !aus.has(x.id)) : [];
      const geraet = () => `<div class="list card">${bs.map(b => `<div class="lrow"><a href="#besuch/${e(b.id)}">
        <span class="grow">${e(kunden[b.kundeId] ? kunden[b.kundeId].name : '?')}<br><span class="mut">${datumDE(b.datum)} ${uhr(b.beginn)}</span></span>
        ${Pflicht.badge(b)}<span class="badge ${b.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[b.status]}</span></a>
        <button type="button" class="btn del" data-act="besuchLoeschen" data-id="${e(b.id)}" >Entfernen</button></div>`).join('') || '<span class="mut">keine</span>'}</div>
        <p class="mut">Entfernen nimmt den Besuch mit Fotos und SDB nur aus diesem Gerät. Originale in Galerie/Download und bereits nach Drive übertragene Dateien bleiben erhalten.</p>`;
      const drive = () => `<div class="list card">${fremd.map(x => `<div class="lrow"><a href="#dbeg/${e(x.id)}">
          <span class="grow">${e(x.kunde.name)}<br><span class="mut">${datumDE(x.datum)} ${uhr(x.beginn)} · ${x.fotos} Fotos</span></span>
          <span class="badge ok">in Drive</span></a>
          ${Desktop.entfKnopf('begehungen', x.id, false, `Begehung ${x.kunde.name} vom ${datumDE(x.datum)}, ${uhr(x.beginn)} Uhr`)}</div>`).join('') || `<span class="mut">${dc ? 'keine' : 'Noch nicht geladen. „Alles abgleichen“ holt sie aus Drive.'}</span>`}</div>
        ${dc ? `<p class="mut">Stand ${new Date(dc.geladen).toLocaleString('de-DE')}. Laufende Erfassungen bleiben auf dem Gerät, auf dem sie erfasst werden.</p>` : ''}`;
      return Menue.seite('besuche', arg, 'Besuche', [
        { href: '#begneu', symbol: 'plus', titel: 'Neue Begehung', klein: 'Kunde wählen', haupt: 1 },
        { id: 'geraet', symbol: 'geraet', titel: 'In diesem Gerät', klein: 'erfasste Besuche', marke: bs.length, html: geraet },
        { id: 'drive', symbol: 'wolke', titel: 'Von anderen Geräten', klein: 'aus Drive', marke: fremd.length, html: drive }]);
    },

    async besuch(id) {
      const b = await DB.get('besuche', id);
      if (!b) return '<p>Besuch nicht gefunden.</p>';
      const k = await DB.get('kunden', b.kundeId);
      const dateien = await DB.byIndex('dateien', 'besuch', id);
      const fotos = dateien.filter(d => d.art === 'foto').sort((a, c) => a.nr - c.nr);
      const frei = fotos.filter(f => !f.fst || !(b.feststellungen || []).some(x => x.id === f.fst));   // ohne Feststellung
      const sdb = dateien.filter(d => d.art === 'sdb');
      const zu = b.status !== 'erfassung';
      const bereiche = b.bereiche || [];
      const ck = CHECKLISTE.abschnitte.map(a => {
        const n = a.punkte.filter(p => { const v = (b.checkliste || {})[p.id]; return v && (v.w !== undefined && v.w !== ''); }).length;
        return `<details class="sec"><summary>${e(a.titel)} <span class="mut">(${n}/${a.punkte.length})</span></summary><div class="body">
          ${a.punkte.map(p => feld(p, (b.checkliste || {})[p.id] || {}, false)).join('')}</div></details>`;
      }).join('');
      return `
        ${await Wf.besuchBlock(b)}
        <h2>${e(k ? k.name : '?')}</h2>
        <div class="card">
          <div class="row"><span class="badge">${STATUS[b.status]}</span>${Pflicht.badge(b)}${b.syncAm ? `<span class="mut">Drive: ${new Date(b.syncAm).toLocaleString('de-DE')}</span>` : ''}</div>
          <div class="row" style="margin-top:10px">
            <label class="f grow"><span>Datum</span><input type="date" data-feld="datum" value="${e(b.datum)}" ${zu ? 'disabled' : ''}></label>
          </div>
          <div class="row">
            <label class="f grow"><span>Beginn</span><input type="time" data-feld="beginn" value="${uhr(b.beginn)}" ${zu ? 'disabled' : ''}></label>
            <label class="f grow"><span>Ende</span><input type="time" data-feld="ende" value="${uhr(b.ende)}" ${zu ? 'disabled' : ''}></label>
          </div>
          ${zu ? '' : `<div class="row"><button class="btn" data-act="jetzt" data-v="beginn">Beginn jetzt</button><button class="btn" data-act="jetzt" data-v="ende">Ende jetzt</button></div>`}
          <label class="f" style="margin-top:10px"><span>Anlass</span>
            <select data-feld="anlass" ${zu ? 'disabled' : ''}>${['', 'Erstbegehung', 'Wiederholungsbegehung', 'Nachbegehung', 'Sonstiges'].map(o => `<option ${b.anlass === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          <label class="f"><span>Teilnehmer</span><input type="text" data-feld="teilnehmer" value="${e(b.teilnehmer || '')}" ${zu ? 'disabled' : ''}></label>
        </div>
        ${zu ? Pflicht.kasten(b) : ''}
        ${await Bn.besuchHinweis(b, k)}

        <h3>Gesprächs-Checkliste</h3>
        ${b.status === 'synchronisiert' ? `<p class="mut">${b.ckGeaendert ? '<span class="badge warn">geändert</span> Wird beim nächsten Abgleich in Drive und in der Word-Datei aktualisiert.' : 'Nachträglich änderbar. Änderungen gehen beim nächsten Abgleich nach Drive, die Word-Datei wird neu erzeugt.'}</p>` : ''}
        ${Schutz.block(b.konflikt, 'ckKonflikt', id, e)}
        ${ck}
        ${await Ckl.besuchBlock(b, k, zu)}
        ${ablageHtml(b.ablage)}

        ${Vof.block(b, k, fotos, zu)}
        ${zu && !b.notizen ? '' : `<h3>Allgemeine Notizen</h3>
        <div class="card"><label class="f"><span>Eindrücke, Absprachen, Merkpunkte ohne einzelnen Mangel</span><textarea rows="4" data-feld="notizen" ${zu ? 'disabled' : ''}>${e(b.notizen || '')}</textarea></label>${Dik.knopf('[data-feld="notizen"]', zu)}
          <p class="mut">Steht in der Word-Checkliste und in der Begehungsdatei für Claude. Mängel bitte als Feststellung erfassen.</p></div>`}
        ${await Bra.besuchBlock(b, zu)}

        <h3>Weitere Fotos (${frei.length}, ausgewählt ${frei.filter(f => f.auswahl).length})</h3>
        <div class="card">
          ${zu ? '' : `
          <div class="row">
            <select id="bereich" class="grow" aria-label="Bereich">${bereiche.map(x => `<option ${b.aktBereich === x ? 'selected' : ''}>${e(x)}</option>`).join('')}<option value="__neu">+ neuer Bereich</option></select>
          </div>
          <div class="row" style="margin-top:8px">
            <label class="btn ye grow">Foto aufnehmen<input type="file" accept="image/*" capture="environment" hidden data-act="foto" data-kamera="1"></label>
            <label class="btn">aus Galerie<input type="file" accept="image/*" multiple hidden data-act="foto"></label>
          </div>`}
          <p class="mut">Foto antippen: groß ansehen, markieren, Ausschnitt, einer Feststellung zuordnen oder aus der App entfernen (Original in der Galerie bleibt). Kreis oben rechts: für Drive auswählen (gelb umrandet = wird übertragen).</p>
          <div class="photos">${frei.map(f => `<div class="ph ${f.auswahl ? 'sel' : ''}">
              <img alt="${e(f.bereich)} ${f.nr}" src="${objUrl(f.thumb || f.blob)}" decoding="async" data-foto="${e(f.id)}" ${b.status === 'erfassung' ? '' : 'data-fotoweg="0"'}><button type="button" class="chk" data-act="fotoWahl" data-id="${e(f.id)}" ${f.driveId ? 'disabled' : ''} aria-label="für Drive auswählen">${f.driveId ? '☁' : f.auswahl ? '✓' : ''}</button><span class="cap">${e(f.bereich)} ${f.nr}</span></div>`).join('')}</div>
        </div>

        <h3>Sicherheitsdatenblätter (${sdb.length})</h3>
        <div class="card">
          ${zu ? '' : `<div class="row">
            <label class="btn grow">SDB fotografieren<input type="file" accept="image/*" capture="environment" hidden data-act="sdb"></label>
            <label class="btn grow">SDB-Datei wählen<input type="file" accept="application/pdf,image/*" hidden data-act="sdb"></label></div>`}
          <div class="list">${sdb.map(s => `<div class="row ck"><span class="grow">${e(s.produkt || s.dateiname)}</span><span class="badge ${s.driveId ? 'ok' : ''}">${s.driveId ? 'in Drive' : 'lokal'}</span></div>`).join('')}</div>
        </div>

        ${await Kb.block('besuch', b.id)}
        <div class="card">${Kopf.wahl(b.kopf, 'data-feld="kopf"', zu ? 'disabled' : '', { hinweis: 'Gilt für die Checkliste und als Vorgabe für den Begehungsbericht.' })}</div>
        <div class="card">
          ${b.status === 'erfassung' ? `<button class="btn pri" data-act="abschliessen">Speichern und abschließen</button>
            <p class="mut">Danach werden die ausgewählten Fotos, SDB und die Checkliste nach Drive übertragen, ohne Netz selbsttätig beim nächsten Öffnen mit Verbindung.</p>` : ''}
          ${b.status === 'abgeschlossen' ? `<button class="btn ye" data-act="besuchHoch">Diese Begehung hochladen</button> <button class="btn" data-act="oeffnen">wieder öffnen</button>` : ''}
          ${b.status === 'synchronisiert' ? `<p class="mut">Weiterbearbeitung am Desktop.</p>` : ''}
        </div>
        <p><button type="button" class="btn del" data-act="besuchLoeschen" data-id="${e(b.id)}">Aus der App entfernen</button></p>`;
    }
  };

  function feld(p, v, zu) {
    const dis = zu ? 'disabled' : '';
    const name = `data-ck="${e(p.id)}"`;
    let input;
    if (p.t === 'jnn') {
      input = `<div class="seg" role="group" aria-label="${e(p.q)}">${['ja', 'nein', 'NV'].map(o => `<button type="button" ${name} data-v="${o}" aria-pressed="${v.w === o}" ${dis}>${o}</button>`).join('')}</div>`;
    } else {
      const typ = p.t === 'zahl' ? 'number' : p.t === 'datum' ? 'date' : 'text';
      input = `<input type="${typ}" ${p.t === 'zahl' ? 'inputmode="numeric" min="0"' : ''} ${name} value="${e(v.w || '')}" ${dis}>`;
    }
    return `<div class="ck"><div class="q">${e(p.q)}</div>${input}
      <input type="text" class="mut" style="margin-top:6px" placeholder="Notiz" data-cknotiz="${e(p.id)}" value="${e(v.n || '')}" ${dis}></div>`;
  }

  const istInstalliert = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  Object.assign(views, Desktop.views, BA.views, MyASI.views, Dateien.views, GfB.views, GfBM.views, IndImport.views, Ckl.views, Bn.views, Pr.views, Bst.views, Psa.views, Psag.views, Bra.views, Kb.views, Kd.views, Gef.views, Asa.views, Lei.views, Wf.views, Fri.views, Sig.views, Bau.views, Sige.views, Asb.views, Asp.views, Vor.views, Ufs.views, Plp.views, Unt.views, Ang.views, Info.views, Menue.views, Einst.views);
  Desktop.init({ e, toast, datumDE, uhr, render: () => render(), besuchStand });
  BA.init({ e, toast, datumDE, uhr, render: () => render() });
  Kopf.init({ e });
  Pdf.init({ e, toast, render: () => render(), aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Logo.init({ e, toast, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell });
  Foto.init({ toast, render: () => render(), verkleinern });
  Dik.init({ toast });
  Vof.init({ e, toast, datumDE, render: () => render(), aktuell: () => aktuell, aendern: (fn, id) => besuchAendern(fn, false, id), verkleinern });
  MyASI.init({ e, toast, render: () => render(), sync: () => abgleichen({ nur: ['kunden'] }) });
  Dateien.init({ e, toast, render: () => render() });
  GfB.init({ e, toast, datumDE, render: () => render() });
  Ckl.init({ e, toast, datumDE, render: () => render() });
  GfBM.init({ e, toast, datumDE, render: () => render() });
  IndImport.init({ e, toast, render: () => render(), sync: () => abgleichen({ nur: ['kunden'] }), sauber, kSchl, speichern: (b, n) => kopieSpeichern(b, n) });
  Bn.init({ e, toast, datumDE, heute, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Pr.init({ e, toast, datumDE, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n), verkleinern, aufnahmezeit });
  Bst.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Uf.init({ e, toast, render: () => render() });
  Psa.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n), verkleinern, aufnahmezeit });
  Bra.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n), verkleinern, aufnahmezeit, besuchAendern: (fn, id) => besuchAendern(fn, false, id) });
  Kb.init({ e, toast, datumDE, uhr, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n), verkleinern });
  Kd.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });

  Gef.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Sige.init({ e, toast, datumDE, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  BFoto.init({ e, toast, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n), verkleinern, aufnahmezeit });
  Fach.init({ e, toast, datumDE, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Ang.init({ e, toast, datumDE, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Unt.init({ sigekoOrdner: async k => k.typ === 'asd' ? sigekoOrdner(k, await kundenIds()) : k.driveFolderId, kSchl, e, toast, datumDE, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Asa.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n) });
  Bau.init({ e, toast, datumDE, kSchl, sauber, indNeu, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell, speichern: (b, n) => kopieSpeichern(b, n), verkleinern, aufnahmezeit });
  Lei.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, aktuell: () => aktuell });
  Wf.init({ e, toast, datumDE, kSchl, render: () => render(), sync: vorgangHochladen, verkleinern, besuchAendern: (fn, id) => besuchAendern(fn, true, id) });
  Fri.init({ e, toast, datumDE, kSchl, render: () => render() });
  Info.init({ e, toast, datumDE, render: () => render() });
  Pflicht.init({ indNeu, sauber, kSchl, toast, render: () => render() });
  Menue.init({ e, datumDE, kSchl, navLink, ersetzen: h => hinauf(h) });
  Einst.init({ e, kSchl, istInstalliert });
  Anordnen.init({ e, toast, render: () => render(), teilen: () => kachelnTeilen(), frei: () => !syncLaeuft && !inBearbeitung() && document.visibilityState === 'visible' && (OBEN.includes(aktuell.name) || aktuell.name === 'kunde') && !(document.activeElement && document.activeElement.matches('input,textarea,select')) });

  // ---------- Router ----------
  // Beim Öffnen der App immer die Startseite des Geräts: PC „Desktop“, Handy „Start“, egal was die Adresse sagt.
  // Neuladen (auch nach Update), Rückkehr von Google, vom System entladene Seite und „in neuem Tab öffnen“ bleiben, wo sie waren.
  (function startseite() {
    const [n] = location.hash.slice(1).split('/'), heim = Desktop.istDesk() ? 'desk' : 'start';
    const nav = performance.getEntriesByType('navigation')[0];
    const ausApp = !!document.referrer && document.referrer.startsWith(location.origin + location.pathname);
    const geoeffnet = !!nav && nav.type === 'navigate' && !document.wasDiscarded && !Drive.rueckkehr && !ausApp;
    if (geoeffnet || !n || n === 'start' || n === 'desk') history.replaceState(null, '', '#' + heim);
  })();
  let aktuell = { name: 'start', arg: '' };
  // Berührt der Nutzer gerade den Bildschirm? Selbsttätiges Neuzeichnen und Neuladen warten so lange, sonst geht ein Tippen ins Leere.
  let finger = false, beruehrt = 0;
  const merkeBeruehrung = an => () => { finger = an; beruehrt = Date.now(); };
  document.addEventListener('pointerdown', merkeBeruehrung(true), { capture: true, passive: true });
  for (const x of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) document.addEventListener(x, merkeBeruehrung(false), { capture: true, passive: true });
  window.addEventListener('scroll', () => { beruehrt = Date.now(); }, { passive: true });
  const unberuehrt = ms => (!finger || Date.now() - beruehrt > 10000) && Date.now() - beruehrt > ms;

  // Ein neuer Aufruf überholt den laufenden: Eine langsam geladene Seite erscheint nicht mehr über der inzwischen geöffneten.
  // leise: selbsttätig, ersetzt die Seite nur, wenn sich etwas geändert hat
  let zeichnet = Promise.resolve(), zeichenNr = 0, zeichenOffen = 0, gezeichnet = '';
  const render = leise => { zeichenOffen++; return (zeichnet = zeichnen(leise === 'leise', ++zeichenNr).finally(() => { zeichenOffen--; })); };
  const STAND = /<p class="mut infostand">[\s\S]*?<\/p>/;
  async function zeichnen(leise, nr) {
    const [name, arg] = (location.hash.slice(1) || (Desktop.istDesk() ? 'desk' : 'start')).split('/');
    const offen = [...document.querySelectorAll('details.sec')].map(d => d.open);
    const gleich = aktuell.name === name && aktuell.arg === (arg ? decodeURIComponent(arg) : '');
    const auf = [...document.querySelectorAll('details.card[id][open]')].map(d => d.id);   // Abschnitte beim Kunden
    urlsFreigeben();
    const y = window.scrollY;
    aktuell = { name: views[name] ? name : 'start', arg: arg ? decodeURIComponent(arg) : '' };
    const ausR = Busy.an('Lädt …');
    let html;
    try { await Anordnen.laden(); const wfZeile = await Wf.rahmen(aktuell.name, aktuell.arg); html = wfZeile + await views[aktuell.name](aktuell.arg); }
    catch (err) { console.error(err); html = `<div class="hint">Konnte nicht geladen werden: ${e(err.message || err)}</div>`; }
    finally { ausR(); }
    if (nr !== zeichenNr) return zeichnet;
    if (leise && gleich && html.replace(STAND, '') === gezeichnet.replace(STAND, '')) {   // nur die Zeile „Stand“ erneuern
      const alt = $view.querySelector('.infostand'), neu = html.match(STAND);
      if (alt && neu) alt.outerHTML = neu[0];
      gezeichnet = html; updSync(); Anordnen.fragen().catch(err => console.warn('Anordnung', err)); return;
    }
    if (leise && !unberuehrt(600)) return leiseZeichnen();   // während des Ladens berührt
    $view.innerHTML = gezeichnet = html;
    Anordnen.zeichnen(aktuell.name);   // eigene Reihenfolge der Kacheln
    if (gleich) document.querySelectorAll('details.sec').forEach((d, i) => { if (offen[i]) d.open = true; });
    if (gleich) for (const id of auf) { const d = document.getElementById(id); if (d) d.open = true; }
    document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', false));
    const punkt = Desktop.istDesk() ? { bau: 'sig', baub: 'sig', sige: 'sig', asb: 'sig', asp: 'sig', vor: 'sig', ufs: 'sig', plp: 'sig', unt: 'sig', ang: 'sig', bst: 'pr', psag: 'psa', kb: 'besuche' }[aktuell.name] || aktuell.name : Menue.leiste(aktuell.name);
    document.querySelectorAll(`[data-nav="${punkt}"]`).forEach(a => a.setAttribute('aria-current', 'page'));
    nachRender(y);
    updSync();
    Anordnen.fragen().catch(err => console.warn('Anordnung', err));
  }
  async function nachRender(y) {
    const sp = document.getElementById('speicher');
    if (sp && navigator.storage && navigator.storage.estimate) {
      const s = await navigator.storage.estimate();
      const pers = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      sp.innerHTML = `Belegt ${(s.usage / 1e6).toFixed(1)} MB von ${(s.quota / 1e9).toFixed(1)} GB.<br>` + (pers
        ? 'Daten im Gerät geschützt: ja. Das System löscht sie nicht von selbst.'
        : 'Daten im Gerät geschützt: <b>nein</b>. Bei Speichermangel könnte das System sie löschen. Daher Begehungen bald abgleichen. Die App fragt den Schutz automatisch an, nach Installation wird er meist gewährt.');
    }
    if (y) window.scrollTo(0, y);
    standorteZeigen();
    Menue.nachRender();
    Desktop.nachRender();
    Bn.nachRender();
    Pr.nachRender();
  }
  // Zurück-Pfeil: sichtbar in Unteransichten (Kunde, Besuch, Detail, Editor, Formulare)
  const OBEN = ['desk', 'dbeg', 'ba', 'gfb', 'pr', 'bst', 'psa', 'bra', 'kd', 'gef', 'asa', 'lei', 'sig', 'bau', 'sige', 'asb', 'asp', 'vor', 'ufs', 'plp', 'unt', 'auftraege', 'wf', 'start', 'begneu', 'weiter', 'mehr', 'kunden', 'besuche', 'einstellungen', 'info', 'fri'];
  let schritte = 0;
  const $back = document.getElementById('backBtn');
  function backZeigen() {
    const [n, a] = (location.hash.slice(1) || '').split('/');
    $back.hidden = !n || ((n === 'start' || n === 'desk') && !a);   // überall außer auf der Startseite
  }
  // Ohne eigenen Verlauf (nach Neuladen) eine Ebene höher, ohne neuen Verlaufseintrag, sonst führte der nächste Klick wieder zurück
  const hinauf = h => { schritte--; location.replace('#' + h); };
  $back.addEventListener('click', () => {
    if (schritte > 0) { schritte -= 2; history.back(); return; }
    const [n, a] = location.hash.slice(1).split('/');
    if (['bau', 'sige', 'asb', 'asp', 'vor', 'ufs', 'plp', 'unt'].includes(n) && !a) { hinauf('sig'); return; }
    if (n === 'kb' && a) { hinauf(decodeURIComponent(a).replace('~', '/')); return; }
    if (n === 'wf' && a) { hinauf(a.includes('~') ? 'wf/' + a.split('~')[0] : 'wf'); return; }
    if (n === 'ang' && a) { hinauf('unt/' + a); return; }
    if (OBEN.includes(n) && !a) { hinauf(Desktop.istDesk() ? 'desk' : Menue.leiste(n) === 'mehr' && n !== 'mehr' ? 'mehr' : 'start'); return; }
    hinauf({ kunde: 'kunden', 'neuer-individual': 'kunden/ind', 'ind-import': 'kunden/ind', 'ind-bearbeiten': 'kunden/ind', 'adr-bearbeiten': 'kunden', myasi: 'kunden/asd', gfbm: 'gfbm', dateien: 'kunden', bn: 'kunden', pr: 'pr', psag: 'psa', bra: 'bra', kd: 'kd', gef: 'gef', asa: 'asa', lei: 'lei', baub: 'bau', besuch: 'besuche', erfassung: 'besuche', cklwahl: 'besuche' }[n] || (OBEN.includes(n) ? n : (Desktop.istDesk() ? 'desk' : 'start')));
  });
  // Eingaben nicht verlieren: offenes Feld vor Ansichtswechsel, App-Wechsel oder Schließen verlassen, damit sein
  // change-Ereignis speichert; kurz warten, bis die Speicherung durch ist, dann neu zeichnen.
  function eingabeSichern() {
    const a = document.activeElement;
    if (a && a !== document.body && a.matches('input,textarea,select,[contenteditable]')) { a.blur(); return a.type !== 'search'; }   // Suchfelder speichern nichts
    return false;
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') eingabeSichern(); });
  window.addEventListener('pagehide', eingabeSichern);
  window.addEventListener('hashchange', () => { schritte++; backZeigen(); const w = eingabeSichern(); setTimeout(() => { window.scrollTo(0, 0); render().then(() => automatik('wechsel')); }, w ? 250 : 0); });
  backZeigen();
  // Dauerhaften Speicher still anfragen (Chrome/Android entscheidet selbst, bei installierter App meist ja).
  const schutz = () => { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {}); };
  schutz();

  function kopieSpeichern(blob, name) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) { console.warn('Kopie nicht gespeichert', err); }
  }

  // ---------- Aktionen ----------
  // Änderungen am Besuch nacheinander, damit gleichzeitiges Tippen und Fotografieren sich nicht überschreibt
  let besuchKette = Promise.resolve();
  function besuchAendern(fn, checkliste, id = aktuell.arg) {
    const l = besuchKette.then(async () => {
      const b = await DB.get('besuche', id); if (!b) throw new Error('Besuch nicht gefunden.');
      fn(b); b.geaendert = new Date().toISOString();
      if (checkliste && b.status === 'synchronisiert') b.ckGeaendert = true;
      await DB.put('besuche', b);
      return b;
    });
    besuchKette = l.catch(() => {});
    return l;
  }
  function zeitAus(datum, hhmm) { return hhmm ? new Date(`${datum}T${hhmm}`).toISOString() : null; }

  document.addEventListener('click', async ev => {
    const t = ev.target.closest('[data-act],[data-ck]');
    if (!t || t.disabled) return;
    const ausB = Busy.an(Busy.label(t));
    try {
      if (t.dataset.ck) {               // ja / nein / NV
        const b = await besuchAendern(b => { b.checkliste = b.checkliste || {}; const v = b.checkliste[t.dataset.ck] || {}; v.w = v.w === t.dataset.v ? '' : t.dataset.v; b.checkliste[t.dataset.ck] = v; }, true);
        t.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(b.checkliste[t.dataset.ck].w === x.dataset.v)));
        return;
      }
      switch (t.dataset.act) {
        case 'abschnitt': case 'kundenArt': Menue.aktion(t); return;
        case 'neuerBesuch': {
          const b = { id: DB.id('b'), kundeId: t.dataset.id, datum: heute(), beginn: new Date().toISOString(), ende: null,
            status: 'erfassung', checkliste: {}, bereiche: ['Allgemein'], aktBereich: 'Allgemein', fotoNr: 0, erstellt: new Date().toISOString(),
            ...(t.dataset.wf ? { wfId: t.dataset.wf, anlass: t.dataset.anlass || '' } : {}) };   // aus dem Workflow begonnen
          await DB.put('besuche', b); schutz(); location.hash = 'besuch/' + b.id; return;
        }
        case 'besuchLoeschen': {
          const b = await DB.get('besuche', t.dataset.id); if (!b) return;
          const k = await DB.get('kunden', b.kundeId);
          const dateien = await DB.byIndex('dateien', 'besuch', b.id);
          const imDrive = b.status === 'synchronisiert' || dateien.some(d => d.driveId);
          if (!Vorgang.entfernenOk({ was: `Besuch ${k ? k.name : ''} vom ${datumDE(b.datum)}, ${uhr(b.beginn)} Uhr, mit ${dateien.length} Foto(s)/SDB`, imDrive,
            zusatz: b.status === 'synchronisiert' ? 'Die Begehung steht danach weiter unter „Von anderen Geräten (Drive)“ und am PC.' : imDrive ? 'Noch nicht übertragene Teile gehen verloren.' : '' })) return;
          for (const d of dateien) await DB.del('dateien', d.id);
          await DB.del('besuche', b.id);
          toast('Aus der App entfernt.');
          if (location.hash.startsWith('#besuch/')) { location.hash = 'besuche'; return; }
          updSync(); return render();
        }
        case 'updateSuchen': {
          if (!navigator.onLine) { toast('Kein Netz.'); return; }
          const online = await versionOnline();
          if (online && online === CONFIG.appVersion) { toast(`Aktuell: Version ${online}.`); return; }
          return updateLaden(online);
        }
        case 'alles': return abgleichen({ update: true });
        case 'kundeLoeschen': {
          const k = await DB.get('kunden', t.dataset.id); if (!k) return;
          if (!navigator.onLine) { toast('Endgültiges Löschen gilt für alle Geräte und braucht deshalb Netz.', 5000); return; }
          const gelA = geloeschtSet(await DB.setting('ansicht'));
          if ((await DB.all('kunden')).some(x => x.hauptId === k.id && !gelA.has(kSchl(x)))) { toast('Dieser Kunde hat noch Standorte. Erst die Standorte löschen.', 6000); return; }
          const bs = await DB.byIndex('besuche', 'kunde', k.id);
          if (bs.some(b => b.status !== 'synchronisiert' || b.ckGeaendert)) { toast('Zu diesem Kunden gibt es Besuche, die noch nicht nach Drive übertragen sind. Erst abgleichen oder die Besuche löschen.', 6000); return; }
          if (!confirm(`Kunde „${k.name}“ endgültig aus der App löschen?\n\nEr verschwindet auf allen Geräten, auch aus der Liste der entfernten Kunden${bs.length ? `, zusammen mit ${bs.length} bereits übertragenen Besuch(en) in diesem Gerät` : ''}.` +
            (k.typ === 'asd' ? '\n\nDer Kunde steht weiter in der myASI-Kundenliste. Die App merkt sich die Löschung, damit er beim Abgleich nicht wiederkommt.' : '') +
            '\n\nKundenordner, Begehungen und Dateien in Drive bleiben unverändert. Wiederherstellen: Einstellungen > „Gelöschte Kunden“.')) return;
          await Desktop.geloescht({ key: kSchl(k), name: k.name, am: new Date().toISOString() });
          await kundeLokalLoeschen(k);
          toast('Kunde endgültig gelöscht.');
          if (location.hash.startsWith('#kunde/')) { location.hash = 'kunden'; return; }
          return render();
        }
        case 'kundeVerbergen': {
          if (!navigator.onLine) { toast('Braucht Netz.', 4000); return; }
          if (!confirm(`„${t.dataset.name}“ aus der Liste der gelöschten Kunden entfernen?\n\nDanach ist kein Wiederherstellen in der App mehr möglich. Der Kunde bleibt gelöscht und kommt beim Abgleich nicht wieder. Drive bleibt unverändert.`)) return;
          await Desktop.geloeschtVerbergen(t.dataset.key);
          toast('Aus der Liste entfernt.'); return render();
        }
        case 'kundeWieder': {
          if (!navigator.onLine) { toast('Braucht Netz.', 4000); return; }
          await Desktop.geloescht({ key: t.dataset.key }, true);
          toast('Wiederhergestellt. Er erscheint nach dem nächsten Abgleich unter „entfernte anzeigen“.', 5000); return render();
        }
        case 'standorte': {
          const id = t.dataset.id, auf = t.getAttribute('aria-expanded') !== 'true';
          if (document.getElementById('ksuche').value.trim()) sucheAuf.set(id, auf);   // während der Suche nur vorübergehend
          else { if (auf) standorteAuf.add(id); else standorteAuf.delete(id); await DB.setting('standorteAuf', [...standorteAuf]); }
          return standorteZeigen();
        }
        case 'zeigeAusKunden': await DB.setting('zeigeAusKunden', !(await DB.setting('zeigeAusKunden'))); return render();
        case 'kundeAus': {
          const k = await DB.get('kunden', t.dataset.id); if (!k) return;
          if (t.dataset.an === '0') {
            await Desktop.ausblenden(kSchl(k), false, 'kunden'); toast('Kunde wieder sichtbar.'); return render();
          }
          const bs = await DB.byIndex('besuche', 'kunde', k.id);
          if (k.typ === 'ind' && !k.driveFolderId) {   // nur in diesem Gerät angelegt, noch nicht in Drive
            if (bs.length) { toast('Zu diesem Kunden gibt es noch Besuche im Gerät. Erst diese löschen.', 5000); return; }
            if ((await DB.all('baustellen')).some(b => b.kundeId === k.id)) { toast('Zu diesem Kunden gibt es noch Baustellen im Gerät. Erst diese entfernen oder abgleichen.', 5000); return; }
            if (!confirm(`Individual-Kunde „${k.name}“ entfernen?\n\nEr ist noch nicht in Drive angelegt und nur in diesem Gerät vorhanden.`)) return;
            await Logo.lokalWeg(k.id); await DB.del('kunden', k.id); toast('Kunde entfernt.');
          } else {
            if (!navigator.onLine) { toast('Entfernen gilt für alle Geräte und braucht deshalb Netz.', 5000); return; }
            if (!confirm(`Kunde „${k.name}“ aus der App entfernen?\n\nEr wird auf allen Geräten ausgeblendet. Kundenordner, Begehungen und Dateien in Drive bleiben unverändert.${bs.length ? `\nIm Gerät liegen noch ${bs.length} Besuch(e) zu diesem Kunden, sie bleiben erhalten.` : ''}\n\nZurückholen: Kunden > „entfernte anzeigen“.`)) return;
            await Desktop.ausblenden(kSchl(k), true, 'kunden'); toast('Kunde entfernt.');
          }
          if (location.hash.startsWith('#kunde/')) { location.hash = 'kunden'; return; }
          return render();
        }
        case 'jetzt': await besuchAendern(b => { b[t.dataset.v] = new Date().toISOString(); }); return render();
        case 'fotoWahl': {
          const f = await DB.get('dateien', t.dataset.id); f.auswahl = !f.auswahl; await DB.put('dateien', f);
          t.closest('.ph').classList.toggle('sel', f.auswahl); t.textContent = f.auswahl ? '✓' : ''; return;
        }
        case 'abschliessen': {
          // Eine Nachfrage für alles: fehlende Angaben, Ende, Brandschutz, Betreuungsnachweis (js/pflicht.js)
          const bid = aktuell.arg, luecken = await Vof.luecken(bid), b = await DB.get('besuche', bid), k = await DB.get('kunden', b.kundeId);
          const ende = b.ende || new Date().toISOString();
          if (b.beginn && new Date(ende) <= new Date(b.beginn)) { toast('Ende liegt vor dem Beginn. Bitte Zeiten prüfen.', 6000); return; }
          const ok = await Pflicht.fragen('Begehung', luecken, { kunde: k, hin: [
            !b.ende && { t: `Kein Ende eingetragen. „Trotzdem weiter“ setzt das Ende auf jetzt (${uhr(ende)} Uhr).`, z: '[data-feld=ende]' }, await Bra.hinweis(b),
            await Bn.fehlt(k) && 'Erstbesuch: Für diesen Kunden liegt noch kein unterschriebener Betreuungsnachweis vor.'] });
          if (!ok) return;
          await Vorgang.abschliessen({ was: 'Begehung', okSchonGefragt: ok === 'weiter', sync: () => vorgangHochladen({ art: 'besuch', id: bid }), render, toast,
            angekommen: async () => ((await DB.get('besuche', aktuell.arg)) || {}).status === 'synchronisiert',
            setzen: () => besuchAendern(x => { x.ende = ende; x.status = 'abgeschlossen'; x.pfOffen = Pflicht.vermerk(luecken); x.abgeschlossenAm = new Date().toISOString(); }) });
          return render();
        }
        case 'ckKonflikt': {
          await besuchAendern(b => { const r = Schutz.entscheiden(b.checkliste || {}, b.ckBasis, b.konflikt || [], t.dataset.wahl); b.checkliste = r.hier; b.ckBasis = r.basis; b.jsonMod = b.jsonMod || '-'; b.konflikt = null; }, true);
          await updSync(); toast('Entscheidung gespeichert. Sie geht mit dem nächsten Abgleich nach Drive.', 5000); return render();
        }
        case 'stammKonflikt': {
          const k = await DB.get('kunden', t.dataset.id); if (!k || !k.stammKonflikt) return render();
          const r = Schutz.entscheiden(stammVon(k), k.stammBasis, k.stammKonflikt, t.dataset.wahl);
          await DB.put('kunden', { ...k, ...r.hier, stammBasis: r.basis, stammKonflikt: null, stammGeaendert: true });
          await updSync(); toast('Entscheidung gespeichert. Sie geht mit dem nächsten Abgleich nach Drive.', 5000); return render();
        }
        case 'oeffnen': await besuchAendern(b => { b.status = 'erfassung'; }); return render();
        case 'zumInfo': location.hash = 'info'; return;
        case 'besuchHoch': return vorgangHochladen({ art: 'besuch', id: aktuell.arg }, true);
        case 'anmelden': await Drive.signIn(true); toast('Google-Anmeldung erfolgreich.'); ausB(); automatik('angemeldet'); return;
        case 'bleibenEin':
          if (!navigator.onLine) { toast('Braucht Netz.', 4000); return; }
          if (!(await Drive.weiterleiten({ einrichten: true }))) toast('Google ist gerade nicht erreichbar.', 5000);
          return;
        case 'bleibenAus': Drive.bleibenAus(); toast('Angemeldet bleiben: aus.'); return render();
        case 'kachelnUebernehmen': await Anordnen.uebernehmen(); await render(); toast('Anordnung übernommen.'); break;
        case 'kachelnZurueck': await Anordnen.alleZurueck(); await render(); toast('Überall gilt wieder die Ausgangsreihenfolge.'); break;
        case 'persist': {
          const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false;
          toast(ok ? 'Dauerhafter Speicher gewährt.' : 'Nicht gewährt. Nach Installation der App erneut versuchen.'); return render();
        }
        default:
          if (await Pflicht.aktion(t)) return;
          if (await Vof.aktion(t)) return;
          if (await Desktop.aktion(t)) return;
          if (await BA.aktion(t)) return;
          if (await MyASI.aktion(t.dataset.act, t)) return;
          if (await Dateien.aktion(t.dataset.act, t)) return;
          if (await Pdf.aktion(t)) return;
          if (await GfB.aktion(t)) return;
          if (await Ckl.aktion(t)) return;
          if (await GfBM.aktion(t)) return;
          if (await IndImport.aktion(t)) return;
          if (await Bn.aktion(t)) return;
          if (await Pr.aktion(t)) return;
          if (await Bst.aktion(t)) return;
          if (await Uf.aktion(t)) return;
          if (await Psag.aktion(t)) return;
          if (await Psa.aktion(t)) return;
          if (await Bra.aktion(t)) return;
          if (await Kb.aktion(t)) return;
          if (await Bau.aktion(t)) return;
          if (await Sige.aktion(t)) return;
          if (await BFoto.aktion(t)) return;
          if (await Fach.aktion(t)) return;
          if (await Unt.aktion(t)) return;
          if (await Ang.aktion(t)) return;
          if (await Logo.aktion(t)) return;
          if (await Kd.aktion(t)) return;
          if (await Gef.aktion(t)) return;
          if (await Asa.aktion(t)) return;
          if (await Lei.aktion(t)) return;
          if (await Wf.aktion(t)) return;
          if (await Fri.aktion(t)) return;
          if (await Info.aktion(t)) return;
          if (t.dataset.act === 'adrMyasi') {
            if (!navigator.onLine) { toast('Braucht Netz.', 4000); return; }
            await Drive.signIn(true);
            const k = await DB.get('kunden', t.dataset.id); if (!k) return;
            await Desktop.adresse(k.id, null);
            const m = k.myasiAdr || {};
            Object.assign(k, { anschrift: m.anschrift || '', ort: m.ort || '', plz: '', adrAbw: null });
            await DB.put('kunden', k); toast('Adresse aus myASI übernommen.'); render(); return;
          }
          return;
        case 'install':
          if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; toast(r.outcome === 'accepted' ? 'Wird installiert.' : 'Installation abgebrochen.'); }
          else toast('Chrome bietet die Installation hier nicht direkt an. Bitte über das Chrome-Menü (⋮) „App installieren“ bzw. „Zum Startbildschirm hinzufügen“ wählen.', 9000);
          return;
      }
    } catch (err) { console.error(err); toast(err.message || String(err), 6000); }
    finally { ausB(); }
  });

  document.addEventListener('change', async ev => {
    const t = ev.target;
    const ausB = t.type === 'file' ? Busy.an('Datei wird verarbeitet …') : Busy.an('Speichert …');
    try {
      if (t.dataset.act === 'fotoKopie') { await DB.setting('fotoKopie', t.checked); toast(t.checked ? 'Kopie ins Gerät: an.' : 'Kopie ins Gerät: aus.'); return; }
      if (t.dataset.vof) { await Vof.geaendert(t); return; }
      if (t.dataset.feld === 'datum' && !t.value) { toast('Ohne Datum geht es nicht, das bisherige bleibt.', 4000); return render(); }
      if (t.dataset.feld) {
        await besuchAendern(b => {
          if (t.dataset.feld === 'beginn' || t.dataset.feld === 'ende') b[t.dataset.feld] = zeitAus(b.datum, t.value);
          else if (t.dataset.feld === 'datum') {
            const bz = uhr(b.beginn), ez = uhr(b.ende); b.datum = t.value; b.beginn = zeitAus(t.value, bz); b.ende = zeitAus(t.value, ez);
          } else b[t.dataset.feld] = t.value;
        });
      } else if (t.dataset.ck !== undefined && t.tagName === 'INPUT') {
        await besuchAendern(b => { b.checkliste = b.checkliste || {}; const v = b.checkliste[t.dataset.ck] || {}; v.w = t.value; b.checkliste[t.dataset.ck] = v; }, true);
      } else if (t.dataset.cknotiz) {
        await besuchAendern(b => { b.checkliste = b.checkliste || {}; const v = b.checkliste[t.dataset.cknotiz] || {}; v.n = t.value; b.checkliste[t.dataset.cknotiz] = v; }, true);
      } else if (t.id === 'bereich') {
        let neu = t.value;
        if (neu === '__neu') { neu = (prompt('Name des Bereichs, z. B. Werkstatt, Lager, Büro') || '').trim(); if (!neu) return render(); }
        await besuchAendern(b => { if (!b.bereiche.includes(neu)) b.bereiche.push(neu); b.aktBereich = neu; });
        return render();
      } else if (t.dataset.act === 'foto' && t.files.length) {
        const files = [...t.files]; t.value = '';
        toast(`${files.length} Foto(s) werden gespeichert …`);
        await Vof.sichern();
        let vofRef = t.dataset.vofref || '';
        for (const file of files) {
          const zeit = await aufnahmezeit(file);
          const blob = await verkleinern(file, CONFIG.foto.maxKante, CONFIG.foto.qualitaet);
          const thumb = await verkleinern(blob, 320, 0.7);
          let ziel = null;
          const b = await besuchAendern(x => { x.fotoNr = (x.fotoNr || 0) + 1; ziel = vofRef ? Vof.fotoZiel(x, vofRef) : null; });
          if (ziel) vofRef = ziel.id;
          const fotoId = DB.id('f');
          if (t.dataset.cklref) await Ckl.fotoVerknuepfen(b.id, t.dataset.cklref, fotoId);
          await DB.put('dateien', { id: fotoId, besuchId: b.id, art: 'foto', nr: b.fotoNr, bereich: ziel ? ziel.bereich : b.aktBereich || 'Allgemein', ...(ziel ? { fst: ziel.id } : {}),
            aufgenommen: zeit, blob, thumb, mime: 'image/jpeg', auswahl: true, driveId: null });
          // Kopie des Originals ins Gerät (Download-Ordner), nur bei Aufnahme mit der App-Kamera; Galerie-Fotos sind schon im Gerät
          if (t.dataset.kamera && (await DB.setting('fotoKopie')) !== false) {
            const k = await DB.get('kunden', b.kundeId);
            kopieSpeichern(file, `MG-ASI_${b.datum}_${sauber(k ? k.name : 'Kunde').replace(/\s+/g, '_')}_${String(b.fotoNr).padStart(3, '0')}.jpg`);
          }
        }
        toast('Gespeichert.'); return render();
      } else if (t.dataset.act === 'sdb' && t.files.length) {
        const file = t.files[0]; t.value = '';
        const produkt = (prompt('Produktname (und Hersteller), soweit lesbar', '') || '').trim();
        let blob = file, mime = file.type || 'application/octet-stream';
        if (mime.startsWith('image/')) { blob = await verkleinern(file, 2400, 0.9); mime = 'image/jpeg'; }
        await DB.put('dateien', { id: DB.id('s'), besuchId: aktuell.arg, art: 'sdb', produkt, dateiname: file.name, blob, mime,
          erfasst: new Date().toISOString(), auswahl: true, driveId: null });
        toast('SDB gespeichert.'); return render();
      }
    } catch (err) { console.error(err); toast(err.message || String(err), 6000); }
    finally { ausB(); }
  });

  document.addEventListener('input', ev => {
    if (ev.target.id !== 'ksuche') return;
    sucheAuf.clear(); standorteZeigen();
  });

  document.addEventListener('submit', async ev => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(ev.target));
    if (ev.target.id === 'indForm') {
      const stamm = Object.fromEntries(IndImport.STAMM.map(f => [f.k, String(fd[f.k] || '').trim()]));
      let k;
      if (fd.kid) {   // Stammdaten bearbeiten (Feld heißt nicht „id“, sonst überdeckt es form.id)
        k = await DB.get('kunden', fd.kid); if (!k) return;
        if (!k.stammGeaendert && !k.stammBasis) k.stammBasis = stammVon(k);
        Object.assign(k, stamm, { stammGeaendert: true, stammKonflikt: null });
      } else {
        const name = sauber(fd.name), rest = { ...stamm, ...(fd.hauptId ? { hauptId: fd.hauptId, ...((await DB.get('kunden', fd.hauptId) || {}).svg ? { svg: true } : {}) } : {}) };
        if (!name) {
          if (!(await Pflicht.fragen('Kunde', [{ s: 'P', t: fd.hauptId ? 'Name des Standorts' : 'Firmenname', z: '#indForm [name=name]' }], { folge: 'Der Kunde wird ohne Namen gespeichert und bleibt nur in diesem Gerät. Der Ordner in Drive entsteht, sobald der Name eingetragen ist.' }))) return;
          k = await Pflicht.platzhalter(rest);
        } else k = indNeu(name, rest);
      }
      await DB.put('kunden', k);
      if (fd.kid) toast('Gespeichert. Wird beim nächsten Abgleich nach Drive übertragen.');
      location.hash = 'kunde/' + k.id;
    } else if (ev.target.getAttribute('id') === 'adrForm') {
      if (!navigator.onLine) { toast('Braucht Netz: Die Adressänderung wird in Drive für alle Geräte gespeichert.', 6000); return; }
      const k = await DB.get('kunden', fd.kid); if (!k) return;
      const m = k.myasiAdr || { anschrift: k.anschrift || '', ort: k.ort || '' };
      const wert = { anschrift: String(fd.anschrift || '').trim(), plz: String(fd.plz || '').trim(), ort: String(fd.ort || '').trim() };
      const ausB = Busy.an('Adresse wird gespeichert …');
      try {
        await Drive.signIn(true);
        if (wert.anschrift === m.anschrift && !wert.plz && wert.ort === m.ort) {   // wieder wie in myASI
          await Desktop.adresse(k.id, null);
          Object.assign(k, { anschrift: m.anschrift, ort: m.ort, plz: '', myasiAdr: m, adrAbw: null });
        } else {
          const am = new Date().toISOString();
          await Desktop.adresse(k.id, { ...wert, am, basis: m });
          Object.assign(k, wert, { myasiAdr: m, adrAbw: { am, neuInMyasi: false } });
        }
        await DB.put('kunden', k);
        toast('Adresse gespeichert (nur in der App, nicht in myASI).', 5000);
        location.hash = 'kunde/' + k.id;
      } catch (err) { toast(err.message || String(err), 6000); }
      finally { ausB(); }
    } else if (ev.target.id === 'setForm') {
      await DB.setting('clientId', (fd.clientId || '').trim());
      toast('Gespeichert.'); render();
    }
  });

  // ---------- App-Update ----------
  async function versionOnline() {
    try { return ((await (await fetch('js/config.js?t=' + Date.now(), { cache: 'no-store' })).text()).match(/appVersion:\s*'([^']+)'/) || [])[1] || ''; } catch (_) { return ''; }
  }
  // Kein neuer Service Worker, aber der Server meldet eine andere Version: gespeicherte App-Dateien sind veraltet, alle frisch holen.
  // Erst wenn alle da sind, wird ersetzt. Eigene Daten (Datenbank) bleiben unberührt.
  async function dateienErneuern() {
    const name = (await caches.keys()).find(k => /^mg-asi-\d/.test(k)); if (!name) return;
    const c = await caches.open(name), alt = await c.keys();
    const neu = await Promise.all(alt.map(async r => { const x = await fetch(r.url + (r.url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }); if (!x.ok) throw new Error(r.url + ' ' + x.status); return [r, x]; }));
    for (const [r, x] of neu) await c.put(r, x);
  }
  async function updateLaden(version, vorab = '') {
    toast(`${vorab}Version ${version || 'neu'} wird geladen …`, 15000);
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) {
      await reg.update().catch(() => {});
      const w = reg.installing || reg.waiting;
      if (w && w.state !== 'activated') await new Promise(res => { w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') res(); }); setTimeout(res, 30000); });
      if (w && w.state === 'redundant') { toast(`Version ${version || 'neu'} ist noch nicht vollständig ausgeliefert. Bitte in etwa 10 Minuten noch einmal versuchen.`, 9000); return; }
      if (!w) await dateienErneuern().catch(err => console.warn('Dateien erneuern', err));
    }
    location.reload();
  }

  // ---------- Abgleich mit Drive ----------
  // Knöpfe (Marco 22.12.2026, sparsam und übersichtlich):
  //   abgleichen()          „Alles abgleichen“: sämtliche Module hoch und herunter, Vorlagen, Infocenter, App-Version
  //   vorgangHochladen(nur) „Speichern & abgleichen“: nur dieser eine Vorgang
  // Selbsttätig (automatik): beim Öffnen, bei der Rückkehr in die App, bei wieder vorhandenem Netz und beim Wechsel in eine
  // Hauptansicht. Eine kleine Anfrage fragt, ob sich in Drive etwas geändert hat, höchstens alle PAUSE Minuten; geladen wird nur
  // der geänderte Bestand. Kein Takt, kein Anmeldefenster, keine Vorlagen, nichts während einer Bearbeitung.
  // Neue Module: in schritteListe() (hoch und herunter) und TEILE (Änderungsprüfung) eintragen, in Info.lokal() mit „modul“.
  const PAUSE = 5 * 60000;
  let syncLaeuft = false, prueft = null, geprueft = 0, versuch = 0, hochOffen = false, standNr = 0;

  // Anzeige rechts im Kopf: Stand, wartende Vorgänge, offline oder „Anmelden“
  async function updSync() {
    Desktop.claudeLinkZeigen().catch(err => console.warn('Link zu Claude', err));
    const nr = ++standNr, setze = (text, act, titel) => {
      if (nr !== standNr) return;
      $sync.textContent = text; $sync.title = titel; $sync.setAttribute('aria-label', titel);
      $sync.classList.toggle('stand', act !== 'anmelden'); $sync.disabled = !act; $sync.dataset.act = act || '';
    };
    document.getElementById('allesBtn').disabled = syncLaeuft;
    if (syncLaeuft || prueft) return setze(syncLaeuft ? 'Abgleich …' : 'prüft …', '', 'Abgleich mit Drive läuft');
    const wart = (await Info.lokal()).filter(x => x.stand === 'wartet').length;
    if (!navigator.onLine) return setze(wart ? `offline · ${wart}` : 'offline', 'zumInfo', `Kein Netz${wart ? `, ${wart} Vorgänge warten auf das Hochladen` : ''}`);
    if (!(await Drive.bereit())) return setze('Anmelden', 'anmelden', 'Bei Google anmelden, damit die App Drive prüfen kann');
    const pr = await Info.pruefen();
    if (pr.length) return setze(`${pr.length} prüfen`, 'zumInfo', `${pr.length} ${pr.length === 1 ? 'Eintrag wurde' : 'Einträge wurden'} auf zwei Geräten geändert, siehe Infocenter`);
    if (wart) return setze(`${wart} ${wart === 1 ? 'wartet' : 'warten'}`, 'zumInfo', `${wart} Vorgänge warten auf das Hochladen`);
    const z = ((await DB.setting('infoStand')) || {}).zeit, t = z && new Date(z);
    const kurz = !t ? 'kein Stand' : t.toDateString() === new Date().toDateString() ? 'Stand ' + uhr(t) : 'Stand ' + t.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    setze(kurz, 'zumInfo', t ? `Daten aus Drive, Stand ${t.toLocaleString('de-DE')}` : 'Noch nichts aus Drive geladen');
  }

  // ---------- Selbsttätig ----------
  // [Bestand, passende Dateinamen, laden]. eigene: auch vom Gerät selbst hochgeladene Dateien zählen (Liste zeigt den Stand in Drive)
  const inApp = async fn => fn(await Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId));
  const TEILE = [
    { name: 'Kunden', re: /^(kunden_asd|kunde)\.json$/, laden: async () => kundenAbgleich(await kundenIds(), await inApp(x => x)), nurGeaendert: true, fehlt: async () => !(await DB.all('kunden')).some(k => k.driveFolderId) },   // neues Gerät: gleich nach der Anmeldung laden
    { name: 'Kundenlogos', re: /^logo\.(png|jpe?g)$/i, laden: () => Logo.laden() },
    { name: 'Logos Dokumentenkopf', re: /^kopf_(svg|mg)\.png$/i, laden: () => inApp(Kopf.laden) },
    { name: 'Entfernte Einträge', re: /^ansicht\.json$/, laden: () => Desktop.ansichtLaden() },
    { name: 'Begehungen', re: /^Begehung_.*\.json$/, eigene: true, laden: () => Desktop.begehungenLaden(true) },
    { name: 'Betriebsanweisungen', re: /^BA_.*\.json$/, laden: () => BA.listeLaden(true) },
    { name: 'Betreuungsnachweise', re: /^betreuungsnachweise\.json$/, laden: () => inApp(Bn.uebersicht) },
    { name: 'Kundendokumente', re: /^kundendokumente\.json$/, laden: () => inApp(Kd.uebersicht) },
    { name: 'Gefahrstoffe', re: /^gefahrstoffe\.json$/, laden: () => inApp(Gef.uebersicht) },
    { name: 'ASA-Sitzungen', re: /^asa_sitzungen\.json$/, laden: () => inApp(Asa.uebersicht) },
    { name: 'Baustellen', re: /^Baustelle_.*\.json$/, laden: () => inApp(Bau.laden) },
    { name: 'Kalkulation SiGeKo', re: /^(kalkulation_sigeko\.json|briefbogen_.+\.docx)$/, laden: () => inApp(Unt.kalkAbgleich) },
    { name: 'Leistungen', re: /^leistungen\.json$/, laden: () => inApp(d => Lei.uebersicht(d)) },
    { name: 'Leistungskatalog', re: /^(leistungskatalog|leistungen_myasi)\.json$/, laden: () => inApp(Lei.stammLaden) },
    { name: 'GfB aus myASI', re: /^gfb_myasi\.json$/, laden: () => GfBM.laden(true), nurGeaendert: true },
    { name: 'Regal- und Leiterbestand', re: /^bestand\.json$/, laden: () => inApp(d => Bst.laden(d)) },
    { name: 'PSA', re: /^psa\.json$/, laden: () => inApp(Psa.uebersicht) },
    { name: 'Brandschutz', re: /^brandschutz\.json$/, laden: () => inApp(Bra.uebersicht) },
    { name: 'Workflow', re: /^workflow\.json$/, laden: () => inApp(Wf.laden) },
    { name: 'Fristen und Mängel', re: /^(fristen|Feststellungen_.*|(Regal|Leiter)pruefung_.*)\.json$/, eigene: true, laden: () => inApp(Fri.laden), fehlt: () => Fri.fehlt() },
    { name: 'Link zu Claude', re: /^claude_link\.json$/, laden: () => inApp(Desktop.claudeLinkLaden), nurGeaendert: true, fehlt: async () => Desktop.istDesk() && !(await DB.setting('claudeLink')) },
    { name: 'Anordnung der Kacheln', re: /^kachelordnung\.json$/, laden: () => inApp(Anordnen.abgleich), nurGeaendert: true, fehlt: () => Anordnen.fehlt() },
    { name: 'Andere Geräte', re: /^Geraet_.*\.json$/, laden: () => Info.geraeteLaden() }
  ];
  // Aufträge und Ergebnisse von Claude: Auftrag_*.json bzw. <auftrag-id>.json, also jede JSON-Datei ohne bekannten anderen Namen
  const ANDERE_JSON = /^(Feststellungen_|Fotoauswertung_|GfB-Paket_|Regalpruefung_|Leiterpruefung_|ASA-Sitzung_|PSA-Plan_|PSAgA-Pruefung_|Brandschutzbegehung_|Baustellenbegehung_|checklisten_katalog|gfb_checklisten|piktogramme|kunden_asd_|gef_wissen)/;
  TEILE.push({ name: 'Aufträge', eigene: true, trifft: n => /\.json$/.test(n) && !ANDERE_JSON.test(n) && !TEILE.some(t => t.re && t.re.test(n)), laden: () => Desktop.auftraegeLaden(true) });
  const trifft = (t, f) => !f.ordner && (t.eigene || !f.selbst) && (t.re ? t.re.test(f.name) : t.trifft(f.name));

  const EDITOR = ['besuch', 'cklwahl', 'bn', 'pr', 'bst', 'psa', 'psag', 'bra', 'kb', 'kd', 'gef', 'asa', 'lei', 'gfb', 'ba', 'dbeg', 'bau', 'baub', 'sige', 'asb', 'asp', 'vor', 'ufs', 'plp', 'unt', 'ang', 'wf'], FORMULAR = ['neuer-individual', 'ind-bearbeiten', 'ind-import', 'adr-bearbeiten', 'myasi'];
  const inBearbeitung = () => FORMULAR.includes(aktuell.name) || (EDITOR.includes(aktuell.name) && !!aktuell.arg && !aktuell.arg.startsWith('-')) || !!document.querySelector('.vg,.bstscan');
  // Liste neu zeichnen, aber keine angefangene Eingabe oder Suche verlieren
  let leiseUhr = null;
  function leiseZeichnen() {
    clearTimeout(leiseUhr);
    if (zeichenOffen || !unberuehrt(1000)) { leiseUhr = setTimeout(leiseZeichnen, 500); return; }
    if (inBearbeitung() || !(OBEN.includes(aktuell.name) || aktuell.name === 'kunde')) return;
    const a = document.activeElement;
    // Leere Kundenauswahl: neu zeichnen, auch wenn das Auswahlfeld noch den Fokus hat, solange nichts eingetippt ist
    if ($view.querySelector('.kundenleer') && ![...$view.querySelectorAll('input:not([type=checkbox]):not([type=radio]),textarea')].some(x => x.value)) return void render('leise');
    if ((a && a.matches('input,textarea,select')) || [...$view.querySelectorAll('input[type=search],select')].some(x => x.value && !['kdKunde', 'leiKunde'].includes(x.id))) return;
    render('leise');
  }

  // Abgelaufene Anmeldung selbst erneuern (nur mit „Angemeldet bleiben“). Die Seite lädt dabei neu, daher nur, wenn nichts in
  // Arbeit ist. Nach dem Öffnen einer Dateiauswahl oder Kamera 10 Minuten nicht, sonst ginge die Auswahl verloren.
  let dateiwahl = 0;
  document.addEventListener('click', ev => { if (ev.target.matches && ev.target.matches('input[type=file]')) dateiwahl = Date.now(); }, true);
  const ruht = () => navigator.onLine && document.visibilityState === 'visible' && !syncLaeuft && !prueft && !document.body.classList.contains('beschaeftigt') &&
    !inBearbeitung() && (OBEN.includes(aktuell.name) || aktuell.name === 'kunde') && Date.now() - dateiwahl > 10 * 60000 &&
    !(document.activeElement && document.activeElement.matches('input,textarea,select')) &&
    ![...$view.querySelectorAll('input[type=search],textarea')].some(x => x.value) && !$view.querySelector('dialog[open]');
  // Nicht mitten in der Bedienung, das sähe wie ein Hänger aus: erst nach 4 s ohne Berührung.
  let erneuernUhr = null;
  async function anmeldungErneuern() {
    clearTimeout(erneuernUhr);
    if (!ruht() || await Drive.bereit()) return false;
    if (!unberuehrt(4000)) { if (Drive.bleibt()) erneuernUhr = setTimeout(() => automatik('ruhe'), 4000); return false; }
    return Drive.weiterleiten({ darf: () => ruht() && unberuehrt(4000) });
  }

  // anlass: 'start' | 'zurueck' | 'netz' | 'angemeldet' | 'wechsel' | 'ruhe'
  async function automatik(anlass) {
    if (await anmeldungErneuern()) return;
    if (anlass !== 'wechsel') hochOffen = (await Info.lokal()).some(x => x.stand === 'wartet');
    if (!navigator.onLine || syncLaeuft || prueft || inBearbeitung() || !(await Drive.bereit())) return updSync();
    if (syncLaeuft || prueft) return;
    // Liegengebliebene abgeschlossene Vorgänge hochladen. Bei eingeschaltetem Datensparmodus nur über „Alles abgleichen“.
    if (hochOffen && !(navigator.connection && navigator.connection.saveData) && Date.now() - versuch > (anlass === 'angemeldet' ? 0 : PAUSE)) {
      const module = [...new Set((await Info.lokal()).filter(x => x.stand === 'wartet').map(x => x.modul))];
      if (module.length) { hochOffen = false; versuch = Date.now(); const r = await abgleichen({ nur: module, still: true }); if (r && !r.fehler) { versuch = 0; geprueft = 0; } }
    }
    hochOffen = false;
    if (syncLaeuft || prueft || !['start', 'angemeldet'].includes(anlass) && Date.now() - geprueft < PAUSE) return updSync();
    prueft = pruefen(); updSync();
    let neu = false;
    try { neu = await prueft; } catch (err) { console.warn('Prüfung', err); }
    finally { prueft = null; updSync(); }
    if (neu) leiseZeichnen();
  }
  // Nach „Fertig“ beim Anordnen: nur diese eine Datei. Ohne Netz oder Anmeldung holt es die nächste Prüfung nach (Anordnen.fehlt).
  async function kachelnTeilen() {
    if (!navigator.onLine || syncLaeuft || prueft || !(await Drive.bereit()) || syncLaeuft || prueft) return;
    Drive.hintergrund(true);
    prueft = inApp(Anordnen.abgleich); updSync();
    try { await prueft; } catch (err) { console.warn('Anordnung', err); }
    finally { prueft = null; Drive.hintergrund(false); updSync(); }
    Anordnen.fragen().catch(err => console.warn('Anordnung', err));
  }
  async function pruefen() {
    geprueft = Date.now();
    Drive.hintergrund(true);
    const fehler = [];
    let geladen = 0;
    try {
      const alt = await DB.setting('drivePunkt'), g = alt ? await Drive.aenderungen(alt) : null;
      const punkt = g ? g.punkt : await Drive.aenderungsPunkt();
      const teile = g ? TEILE.filter(t => g.dateien.some(f => trifft(t, f))) : TEILE.filter(t => !t.nurGeaendert);   // ohne gültigen Punkt einmal alle Listen
      for (const t of TEILE) if (t.fehlt && !teile.includes(t) && await t.fehlt()) teile.push(t);   // neues Gerät oder nach einem Update noch nie geladen
      teile.sort((a, b) => TEILE.indexOf(a) - TEILE.indexOf(b));   // Kunden zuerst, die anderen Listen ordnen danach zu
      for (const t of teile) {
        try { await t.laden(); geladen++; } catch (err) { console.warn(t.name, err); fehler.push(`${t.name}: ${err.message || err}`); }
      }
      if (!fehler.length && punkt !== alt) await DB.setting('drivePunkt', punkt);   // sonst beim nächsten Mal erneut
      try { await Info.melden(); } catch (err) { fehler.push(`Gerätestand: ${err.message || err}`); }
    } catch (err) { console.warn('Prüfung', err); fehler.push(err.message || String(err)); }
    finally { Drive.hintergrund(false); }
    await Info.standSetzen(fehler);
    return geladen > 0 || fehler.length > 0 || ['desk', 'start', 'info'].includes(aktuell.name);
  }
  window.addEventListener('online', () => automatik('netz'));
  window.addEventListener('offline', () => updSync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') automatik('zurueck'); });

  // ---------- Auf Knopfdruck ----------
  async function kundenIds() {
    const root = CONFIG.rootFolderId || await Drive.findFolder(CONFIG.rootFolder, 'root');
    if (!root) throw new Error(`Ordner „${CONFIG.rootFolder}“ nicht gefunden.`);
    const ids = { root, asd: await Drive.findFolder(CONFIG.asdFolder, root), ind: await Drive.findFolder(CONFIG.indFolder, root), svg: await Drive.findFolder(CONFIG.svgFolder, root) };
    if (!ids.asd || !ids.ind) throw new Error('ASD_Kunden oder Individual_Kunden fehlt unter myASI. Es wird nichts angelegt.');
    return ids;
  }
  // Anmeldung und Zielordner. still: nie ein Anmeldefenster öffnen
  async function abgleichStart(still = false) {
    if (!still) await Drive.signIn(true);
    if (prueft) await Promise.race([prueft.catch(() => {}), new Promise(r => setTimeout(r, 20000))]);   // laufende Prüfung abwarten
    Drive.hintergrund(still); Drive.cacheLeeren();
    const ids = await kundenIds();
    return { ids, appDir: await Drive.ensureFolder(CONFIG.appDataFolder, ids.root), ko: (k, sigeko) => sigeko && k.typ === 'asd' ? sigekoOrdner(k, ids, true) : kundenOrdner(k, ids, true) };
  }

  // [Name, Modul (nur Schritte, die hochladen), Funktion]. Eine zurückgegebene Zahl sind übertragene Dateien/Vorgänge.
  // Reihenfolge: Kunden zuerst (Ordner), dann hochladen, danach den Stand der anderen Geräte holen.
  const schritteListe = c => [
    ['Kunden', 'kunden', () => kundenAbgleich(c.ids, c.appDir)],
    ['Logos Dokumentenkopf', null, () => Kopf.laden(c.appDir)],
    ['Kundenlogos', 'logos', () => Logo.abgleich(c.ko)],
    ['Checklisten-Katalog', null, () => Ckl.katalog(true)],
    ['Begehungen hochladen', 'begehungen', () => besucheHochladen(c.ids)],
    ['Betreuungsnachweise', 'nachweise', () => Bn.abgleich(c.ko, c.appDir)],
    ['Vorlage Betreuungsnachweis', null, () => Bn.vorlageLaden(true)],
    ['Regal- und Leiterprüfungen', 'pruefungen', () => Pr.abgleich(c.ko, c.appDir)],
    ['Regal- und Leiterbestand', 'bestand', () => Bst.laden(c.appDir)],
    ['PSA', 'psa', () => Psa.abgleich(c.ko, c.appDir)],
    ['Brandschutz', 'brandschutz', () => Bra.abgleich(c.ko, c.appDir)],
    ['Kundendokumente', 'dokumente', () => Kd.abgleich(c.ko, c.appDir)],
    ['Vorlagen Kundendokumente', null, () => Kd.vorlagenLaden()],
    ['Gefahrstoffe', 'gefahrstoffe', () => Gef.abgleich(c.ko, c.appDir)],
    ['ASA-Sitzungen', 'sitzungen', () => Asa.abgleich(c.ko, c.appDir)],
    ['Baustellen', 'baustellen', () => Bau.abgleich(c.ko, c.appDir)],
    ['Kurzberichte', 'kurzberichte', () => Kb.abgleich()],
    ['Leistungen', 'leistungen', () => Lei.abgleich(c.appDir)],
    ['GfB-Vorlagen', null, () => GfB.schema(true)],
    ['GfB-Checklisten', 'gfb', () => GfB.abgleich(c.ko)],
    ['GfB aus myASI', null, () => GfBM.laden(true)],
    ['Betriebsanweisungen', null, () => BA.listeLaden(true)],
    ['Begehungen aus Drive', null, () => Desktop.begehungenLaden(true)],
    ['Workflow', 'workflow', () => Wf.abgleich(c.ko, c.appDir)],
    ['Fristen und Mängel', 'fristen', () => Fri.laden(c.appDir)],
    ['Aufträge', null, () => Desktop.auftraegeLaden(true)],
    ['Link zu Claude', null, () => Desktop.claudeLinkLaden(c.appDir)],
    ['Entfernte Einträge', null, () => Desktop.ansichtLaden()],
    ['Anordnung der Kacheln', null, () => Anordnen.abgleich(c.appDir)]
  ];

  // Ein Fehler in einem Schritt hält die übrigen nicht auf, wird am Ende aber genannt. Nach myASI wird nichts geschrieben.
  // nur: Module, deren Vorgänge hochgeladen werden (sonst alles); still: selbsttätig, ohne Anmeldefenster;
  // update: danach die App-Version prüfen und laden (nur Knopf „Alles abgleichen“)
  async function abgleichen({ nur = null, still = false, update = false } = {}) {
    if (syncLaeuft) { if (!still) toast('Abgleich läuft bereits.'); return; }
    if (!navigator.onLine) { if (!still) toast('Kein Netz. Abgleich später.'); return; }
    const titel = !nur ? 'Alles abgleichen' : still ? 'Wartende Vorgänge hochladen' : 'Kunden abgleichen', fehler = [];
    syncLaeuft = true; updSync();
    const aus = Busy.an(titel + ' …');
    let n = 0;
    try {
      const c = await abgleichStart(still);
      const punkt = nur ? null : await Drive.aenderungsPunkt();   // vor dem Laden merken, damit nichts dazwischen verloren geht
      const liste = schritteListe(c).filter(([, m]) => !nur || nur.includes(m));
      if (!nur) liste.push(['Infocenter', null, () => Info.abschluss(!fehler.length)]);
      for (let i = 0; i < liste.length; i++) {
        const [name, , fn] = liste[i];
        Busy.text(`${titel}: ${name} (${i + 1} von ${liste.length}) …`);
        try { const r = await fn(); if (typeof r === 'number') n += r; }
        catch (err) {
          console.error(name, err); fehler.push(`${name} (${err.message || err})`);
          if (i < liste.length - 1 && (!navigator.onLine || !Drive.angemeldet)) { fehler.push('Verbindung oder Anmeldung verloren, übrige Schritte nicht ausgeführt'); break; }
        }
      }
      if (fehler.length) { toast(`${nur ? titel + ': nicht vollständig' : 'Nicht vollständig abgeglichen'}. Fehler bei: ${fehler.join('; ')}.`, 12000); return { n, fehler: fehler.join('; ') }; }
      if (nur) { toast(still ? 'Wartende Vorgänge wurden nach Drive hochgeladen.' : `Kunden abgeglichen: ${n} Übertragung(en) nach Drive.`, 5000); return { n, fehler: null }; }
      await DB.setting('drivePunkt', punkt); geprueft = Date.now();
      await DB.setting('letzterAbgleich', new Date().toISOString());
      const offen = await Info.lokal(), ent = offen.filter(x => x.stand === 'entwurf').length, wart = offen.length - ent;
      const zusatz = (wart ? ` Achtung: ${wart} Vorgang/Vorgänge konnten nicht übertragen werden, siehe Infocenter.` : '') + (ent ? ` ${ent} Entwurf/Entwürfe noch nicht abgeschlossen, bleiben nur in diesem Gerät.` : '');
      let online = '';
      if (update) { Busy.text('Alles abgleichen: App-Version prüfen …'); online = await versionOnline(); }
      const neu = online && online !== CONFIG.appVersion;
      toast(`Alles abgeglichen: ${n} Übertragung(en) nach Drive.${zusatz}${neu ? ` Version ${online} ist verfügbar.` : ''}`, 7000);
      // Neue Version nur aus einer Hauptansicht laden, damit in Formularen nichts verloren geht
      const [v, a] = location.hash.slice(1).split('/');
      if (neu && (!v || (OBEN.includes(v) && !a))) await updateLaden(online, 'Alles abgeglichen. ');
      return { n, fehler: null };
    } catch (err) { console.error(err); fehler.push(err.message || String(err)); toast(fehler[0], 7000); return { n, fehler: fehler[0] }; }
    finally {
      try { if (fehler.length) await DB.setting('letzterFehler', { zeit: new Date().toISOString(), text: `${titel}: ${fehler.join('; ')}` }); else if (!nur) await DB.setting('letzterFehler', null); } catch (_) {}
      Drive.hintergrund(false);
      syncLaeuft = false; aus(); updSync(); if (still) leiseZeichnen(); else render();
      if (nur && !still) standMelden();   // selbsttätig folgt ohnehin die Prüfung
    }
  }

  // „Speichern & abgleichen“: überträgt ausschließlich diesen Vorgang. nur: { art: 'besuch' | 'nachweis' | 'pruefung' | 'dokument' | 'gefahrstoff' | 'sitzung' | 'leistung' | 'baustelle' | 'baubegehung' | 'logo' | 'bestand' | 'psa' | 'psabestand' | 'brand' | 'workflow' | 'kurz', id }
  // mitMeldung: Ergebnis als Hinweis zeigen (ohne Vorgang-Dialog aufgerufen)
  async function vorgangHochladen(nur, mitMeldung = false) {
    if (syncLaeuft) { if (mitMeldung) toast('Abgleich läuft bereits.'); return; }
    if (!navigator.onLine) { toast('Kein Netz. Abgleich später.'); return; }
    let fehler = null, n = 0;
    syncLaeuft = true; updSync(); const aus = Busy.an('Hochladen nach Drive: Anmeldung prüfen …');
    try {
      const c = await abgleichStart();
      if (nur.art === 'besuch') { const b = await DB.get('besuche', nur.id); if (b) n = await besuchHochladen(b, c.ids, 1, 1); }
      else if (nur.art === 'nachweis') n = await Bn.abgleich(c.ko, c.appDir, nur.id);
      else if (nur.art === 'pruefung') {
        n = await Pr.abgleich(c.ko, c.appDir, nur.id);
        try { await Bst.laden(c.appDir); } catch (err) { console.warn('Bestand', err); }   // Bestand aus dieser Prüfung; bleibt sonst als „wartet“ stehen
      }
      else if (nur.art === 'bestand') n = await Bst.laden(c.appDir);
      else if (nur.art === 'psa') n = await Psa.abgleich(c.ko, c.appDir, nur.id);
      else if (nur.art === 'psabestand') n = await Psa.uebersicht(c.appDir);
      else if (nur.art === 'brand') n = await Bra.abgleich(c.ko, c.appDir, nur.id);
      else if (nur.art === 'dokument') n = await Kd.abgleich(c.ko, c.appDir, nur.id);
      else if (nur.art === 'gefahrstoff') n = await Gef.abgleich(c.ko, c.appDir, nur.id);
      else if (nur.art === 'sitzung') n = await Asa.abgleich(c.ko, c.appDir, nur.id);
      else if (nur.art === 'baustelle' || nur.art === 'baubegehung') n = await Bau.abgleich(c.ko, c.appDir, nur);
      else if (nur.art === 'leistung') n = await Lei.abgleich(c.appDir, nur.id);
      else if (nur.art === 'logo') n = await Logo.abgleich(c.ko, nur.id);
      else if (nur.art === 'workflow') n = await Wf.abgleich(c.ko, c.appDir, nur.id);
      else if (nur.art === 'kurz') n = await Kb.abgleich(nur.id);
      if (['besuch', 'brand', 'baubegehung'].includes(nur.art)) n += await Kb.abgleich(Kb.schluessel(nur.art, nur.id));   // fertiger Kurzbericht zu dieser Begehung
      await DB.setting('letzterFehler', null);
      geprueft = 0;   // nächster Wechsel in eine Liste prüft einmal, damit der Vorgang dort steht
      if (mitMeldung) toast('In Drive gespeichert. Übertragen wurde nur dieser Vorgang.', 5000);
    } catch (err) { console.error(err); fehler = err.message || String(err); toast(fehler, 7000); await DB.setting('letzterFehler', { zeit: new Date().toISOString(), text: fehler }); }
    finally { syncLaeuft = false; aus(); updSync(); render(); if (!fehler) standMelden(); }
    return { n, fehler };
  }
  // Eigenen Gerätestand fürs Infocenter im Hintergrund melden (nur wenn er sich geändert hat)
  const standMelden = () => { if (navigator.onLine && Drive.angemeldet) Info.melden().catch(err => console.warn('Gerätestand', err)); };

  // Kunde aus diesem Gerät löschen, mit bereits übertragenen Besuchen. Nicht übertragene Besuche verhindern das Löschen.
  async function kundeLokalLoeschen(k) {
    const bs = await DB.byIndex('besuche', 'kunde', k.id);
    if (bs.some(b => b.status !== 'synchronisiert' || b.ckGeaendert) || await Kb.offen(k.id)) return false;
    for (const b of bs) {
      for (const d of await DB.byIndex('dateien', 'besuch', b.id)) await DB.del('dateien', d.id);
      await DB.del('besuche', b.id);
    }
    await Logo.lokalWeg(k.id);
    await DB.del('kunden', k.id);
    return true;
  }
  const geloeschtSet = (ans) => new Set(((ans && ans.ausgeblendet && ans.ausgeblendet.geloescht) || []).map(x => x.key));

  const svgOrdner = async ids => ids.svg || (ids.svg = await Drive.ensureFolder(CONFIG.svgFolder, ids.root));
  // Ordner eines ASD-Kunden für SiGeKo-Aufträge der SVG: eigener Ordner unter SVG_SiGeKo, nie unter ASD_Kunden
  async function sigekoOrdner(k, ids, anlegen) {
    const nr = sauber(k.nr), par = anlegen ? await svgOrdner(ids) : ids.svg; if (!par) return null;
    const f = (await Drive.list(`name contains '${Drive.esc(nr)}' and '${par}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`)).find(x => x.name.startsWith(nr + '_'));
    return f ? f.id : anlegen ? Drive.createFolder(`${nr}_${sauber(k.name)}`, par) : null;
  }
  async function kundenOrdner(k, ids, pruefen) {
    if (k.driveFolderId && pruefen && !(await Drive.aktiv(k.driveFolderId))) {
      k.driveFolderId = null; k.stammDriveId = null; if (k.typ === 'ind') k.stammGeaendert = true;
    }
    if (k.driveFolderId) return k.driveFolderId;
    if (k.offen) throw new Error(`Kunde steht noch nicht fest („${k.name}“), bitte beim Kunden festlegen`);
    let id = null;
    if (k.typ === 'asd') {
      const nr = sauber(k.nr);
      const treffer = await Drive.list(`name contains '${Drive.esc(nr)}' and '${ids.asd}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      const f = treffer.find(x => x.name.startsWith(nr + '_'));
      id = f ? f.id : null; k.driveFolderName = f ? f.name : `${nr}_${sauber(k.name)}`;
      if (!id) id = await Drive.createFolder(`${nr}_${sauber(k.name)}`, ids.asd);
    } else {
      let par = k.svg && !k.hauptId ? await svgOrdner(ids) : ids.ind;
      if (k.hauptId) {   // Standort: Ordner unter <Hauptkunde>/Standorte
        const h = await DB.get('kunden', k.hauptId);
        if (!h || !h.driveFolderId) throw new Error(`Hauptkunde von „${k.name}“ hat noch keinen Drive-Ordner.`);
        par = await Drive.ensureFolder('Standorte', h.driveFolderId);
      }
      id = await Drive.findFolder(sauber(k.name), par); k.driveFolderName = sauber(k.name);
      if (!id) id = await Drive.createFolder(sauber(k.name), par);
    }
    // Unterordner 000–200 nur bei Bedarf (wenn eine Datei dorthin gespeichert wird), Marco 16.12.
    k.driveFolderId = id; await DB.put('kunden', k);
    return id;
  }

  // ---------- Checkliste einer Begehung auf zwei Geräten (js/schutz.js) ----------
  // Am Desktop wird die Checkliste direkt in der Begehungsdatei geändert, am erfassenden Gerät in der eigenen Kopie.
  // b.ckBasis und b.jsonMod: Stand, der zuletzt in beiden gleich war
  const ckAus = j => Object.fromEntries((j.checkliste || []).flatMap(a => a.punkte).filter(p => p.antwort || p.notiz).map(p => [p.id, { w: p.antwort || '', n: p.notiz || '' }]));
  const ckName = p => { const q = CHECKLISTE.abschnitte.flatMap(a => a.punkte).find(x => x.id === p[0]); return q && `${q.q}${p[1] === 'n' ? ' (Notiz)' : ''}`; };
  async function ckZusammen(b) {
    const mod = (await Drive.meta(b.jsonId, 'id,modifiedTime')).modifiedTime;
    if (mod === b.jsonMod) return mod;
    const j = await Drive.readJson(b.jsonId);
    if (!b.jsonMod && !j.geaendert) return mod;   // vor diesem Schutz übertragen und am Desktop nicht geändert
    const r = Schutz.mischen(b.ckBasis, b.checkliste || {}, ckAus(j));
    if (r.konflikte.length) {
      b.konflikt = Schutz.merkbar(r.konflikte, ckName); await DB.put('besuche', b);
      throw new Error('Die Checkliste wurde auch auf einem anderen Gerät geändert. Bitte in der Begehung wählen, welche Angabe gilt');
    }
    b.checkliste = r.wert; b.konflikt = null;
    return mod;
  }
  // Am Desktop geänderte Checkliste in die Kopie dieses Geräts übernehmen, wenn hier nichts offen ist
  async function besuchStand(jsonId, j, mod) {
    if (!j.geaendert) return;
    const b = (await DB.all('besuche')).find(x => x.jsonId === jsonId);
    if (!b || b.status !== 'synchronisiert' || b.ckGeaendert || b.jsonMod === mod) return;
    await besuchAendern(x => { if (x.status !== 'synchronisiert' || x.ckGeaendert) return; x.checkliste = ckAus(j); x.ckBasis = ckAus(j); x.jsonMod = mod; x.docxId = (j.ablage && j.ablage.checklisteDocx) || x.docxId; }, false, b.id);
  }

  // Kennung der Begehung für alle Dateinamen: Uhrzeit des Beginns (HHMM), bei gleicher Uhrzeit HHMM-2, HHMM-3 …
  // So bekommen zwei Begehungen am selben Tag beim selben Kunden nie gleichnamige Fotos, Checklisten oder SDB.
  // Sie wird vor der ersten Datei vergeben und bleibt dann. Schon übertragene Begehungen ohne Kennung behalten ihre alten Namen.
  async function kennungVergeben(b, begDir) {
    const aus = `${b.datum}|${b.beginn || ''}`;
    if (b.jsonId || (b.kennung && b.kennungAus === aus)) return;
    const eigene = new Set([b.docxId, ...Object.values(b.cklDocx || {})].filter(Boolean));
    const belegt = new Set((await Drive.list(`'${Drive.esc(begDir)}' in parents and trashed=false`, 'files(id,name)')).filter(f => !eigene.has(f.id))
      .map(f => (f.name.match(/^(?:Begehung|Checkliste|Feststellungen|Fotoauswertung)_\d{4}-\d\d-\d\d_(.+)\.(?:json|docx)$/) || [])[1]).filter(Boolean));
    for (const x of await DB.all('besuche')) if (x.id !== b.id && x.kundeId === b.kundeId && x.datum === b.datum && x.kennung) belegt.add(x.kennung);
    const zeit = uhr(b.beginn).replace(':', '') || 'ohneZeit';
    let kz = zeit; for (let i = 2; belegt.has(kz); i++) kz = `${zeit}-${i}`;
    b.kennung = kz; b.kennungAus = aus; await DB.put('besuche', b);
  }

  // Einen abgeschlossenen Besuch nach Drive übertragen (Fotos, SDB, Checklisten, Word, JSON); liefert Anzahl Dateien
  async function besuchHochladen(b, ids, bNr, bAnz) {
    let n = 0;
    Busy.text(`Abgleich: Besuch ${bNr} von ${bAnz} übertragen …`);
    const k = await DB.get('kunden', b.kundeId);
    const stand = b.jsonId ? await ckZusammen(b) : null;
    const kid = await kundenOrdner(k, ids, true);
    const begDir = await Drive.ensureFolder(b.datum, await Drive.ensureFolder('040_Begehungen', kid));
    await kennungVergeben(b, begDir);
    const kz = b.kennung ? '_' + b.kennung : '';
    const dateien = await DB.byIndex('dateien', 'besuch', b.id);
    const fotos = dateien.filter(d => d.art === 'foto' && d.auswahl);
    if (fotos.length) {
      const bildDir = await Drive.ensureFolder(`${b.datum}_Begehung`, await Drive.ensureFolder('150_Bilder', kid));
      fotos.forEach(f => { f.driveParent = f.driveParent || bildDir; });
      let fNr = 0;
      for (const f of fotos) {
        fNr++;
        if (f.driveId) continue;
        Busy.text(`Abgleich: Besuch ${bNr} von ${bAnz}, Foto ${fNr} von ${fotos.length} …`);
        f.dateiname = `${b.datum}${kz}_${sauber(f.bereich)}_${String(f.nr).padStart(3, '0')}.jpg`;
        f.driveId = await Drive.upload(f.dateiname, 'image/jpeg', f.blob, bildDir); f.driveParent = bildDir; delete f.original;   // übertragen, unmarkierte Fassung wird nicht mehr gebraucht
        await DB.put('dateien', f); n++;
      }
    }
    const sdbs = dateien.filter(d => d.art === 'sdb');
    if (sdbs.length) {
      const gDir = await Drive.ensureFolder('100_Gefahrstoffe', kid);
      for (const s of sdbs) {
        if (s.driveId) continue;
        const ext = s.mime === 'application/pdf' ? 'pdf' : 'jpg';
        const sName = `SDB_${sauber(s.produkt || 'unbenannt')}_${b.datum}${kz}`;   // mehrere Seiten oder Blätter zum selben Produkt: _2, _3 …
        s.driveName = `${sName}.${ext}`;
        for (let i = 2; sdbs.some(x => x !== s && x.driveId && x.driveName === s.driveName); i++) s.driveName = `${sName}_${i}.${ext}`;
        s.driveId = await Drive.upload(s.driveName, s.mime, s.blob, gDir);
        await DB.put('dateien', s); n++;
      }
    }
    // Checklisten aus myASI: Original-Word befüllen (040 bzw. 050)
    const fotoNamen = Object.fromEntries(fotos.filter(f => f.dateiname).map(f => [f.id, f.dateiname]));
    const checklisten = await Ckl.abgleich(b, k, kid, begDir, fotoNamen);
    // Begehungsdatei (JSON) für Desktop und Claude
    const daten = {
      format: 'mg-asi-begehung/1', app: CONFIG.appVersion, checklisteVersion: CHECKLISTE.version,
      kunde: { typ: k.typ, nr: k.nr || null, myasiId: k.myasiId || null, name: k.name },
      datum: b.datum, beginn: b.beginn, ende: b.ende, ...(b.kennung ? { kennung: b.kennung } : {}), ...(b.wfId ? { workflow: b.wfId } : {}), anlass: b.anlass || '', teilnehmer: b.teilnehmer || '',
      bereiche: b.bereiche, checkliste: CHECKLISTE.abschnitte.map(a => ({ abschnitt: a.titel, punkte: a.punkte.map(p => ({ id: p.id, frage: p.q, typ: p.t, antwort: (b.checkliste[p.id] || {}).w || '', notiz: (b.checkliste[p.id] || {}).n || '' })) })),
      fotos: fotos.map(f => ({ datei: f.dateiname, bereich: f.bereich, nr: f.nr, aufgenommen: f.aufgenommen, driveId: f.driveId, ...(f.marken ? { markiert: true } : {}) })),
      feststellungen: Vof.daten(b, fotos), notizen: (b.notizen || '').trim(), kopf: Kopf.art(b.kopf),
      sdb: sdbs.map(s => ({ datei: s.driveName, produkt: s.produkt, driveId: s.driveId })),
      checklisten,
      status: 'erfasst', uebertragen: new Date().toISOString()
    };
    // Checkliste zusätzlich als Word-Datei neben der Begehungsdatei
    const hhmm = b.kennung || uhr(b.beginn).replace(':', '') || 'ohneZeit';
    b.docxId = await Drive.upload(`Checkliste_${b.datum}_${hhmm}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await Docx.checkliste(daten), begDir, b.docxId || undefined);
    const kPfad = await Dateien.kundenPfad(k);
    daten.ablage = {
      begehung: { pfad: `${kPfad}/040_Begehungen/${b.datum}`, ordnerId: begDir },
      fotos: fotos.length ? { pfad: `${kPfad}/150_Bilder/${b.datum}_Begehung`, ordnerId: fotos[0].driveParent || null } : null,
      sdb: sdbs.length ? { pfad: `${kPfad}/100_Gefahrstoffe` } : null,
      checklisteDocx: b.docxId, kundenordnerId: kid
    };
    b.ablage = daten.ablage;
    const name = `Begehung_${b.datum}_${hhmm}.json`;
    b.jsonId = await Drive.upload(name, 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), begDir, b.jsonId || undefined, stand);
    b.jsonMod = Drive.standNach(b.jsonId); b.ckBasis = Schutz.kopie(b.checkliste || {}); b.konflikt = null;
    b.status = 'synchronisiert'; b.syncAm = new Date().toISOString(); b.ckGeaendert = false;
    await DB.put('besuche', b); n++;
    return n;
  }

  // Alle abgeschlossenen oder nachträglich geänderten Besuche. Scheitert einer, werden die übrigen trotzdem übertragen.
  async function besucheHochladen(ids) {
    const besuche = (await DB.all('besuche')).filter(b => b.status === 'abgeschlossen' || (b.status === 'synchronisiert' && b.ckGeaendert)), fehler = [];
    let n = 0, i = 0;
    for (const b of besuche) {
      try { n += await besuchHochladen(b, ids, ++i, besuche.length); }
      catch (err) { console.error(err); fehler.push(`Begehung vom ${datumDE(b.datum)} ${uhr(b.beginn)}: ${err.message || err}`); if (!navigator.onLine) break; }
    }
    if (fehler.length) throw new Error(fehler.join('; '));
    return n;
  }

  // Modul Kunden: ASD-Kundenliste, Kundenordner, Individual-Kunden mit Standorten und Stammdaten, entfernte/gelöschte Kunden, Adressen
  async function kundenAbgleich(ids, appDir) {
    let n = 0;
    // Endgültig gelöschte Kunden (alle Geräte): nicht importieren, lokal entfernen
    const gelSync = geloeschtSet(await Desktop.ansichtLaden());
    for (const k of (await DB.all('kunden')).filter(k => gelSync.has(kSchl(k)))) await kundeLokalLoeschen(k);

    Busy.text('Abgleich: ASD-Kundenliste lesen …');
    // 1. ASD-Kundenliste aus Drive (nur lesen)
    const kf = await Drive.findFile(CONFIG.asdKundenDatei, appDir);
    const adrAend = (await Desktop.ansichtLaden()).adressen || {};
    if (kf) {
      const liste = await Drive.readJson(kf.id);
      const neu = liste.kunden || liste;
      const stand = liste.datenstand || liste.abgerufen || '';
      for (const x of neu) {
        const id = 'asd-' + x.nr;
        if (gelSync.has(id)) continue;
        const alt = await DB.get('kunden', id);
        await DB.put('kunden', { ...(alt || {}), id, typ: 'asd', nr: x.nr, myasiId: x.myasiId || x.id, name: x.name || (alt && alt.name) || x.nr, ansprechListe: x.ansprechListe || null, vertrag: x.vertrag || '', betreuungSeit: x.betreuungSeit || '', mitarbeiter: x.mitarbeiter || '', ort: x.ort || '', anschrift: x.anschrift || '', ansprech: x.ansprech || '', bereiche: x.bereiche || '', gruppe: x.betriebsgruppe || '', gesperrt: !!x.gesperrt,
          telefon: x.telefon || '', email: x.email || '', branche: x.branche || '', gfb: x.gfb || null, kontingent: x.kontingent || null, stand, nichtInListe: false, ...adrAnwenden(id, x, adrAend) });
      }
      // Kunden, die nicht mehr in der Liste stehen, nicht löschen (Begehungen könnten daran hängen), nur kennzeichnen.
      const nrs = new Set(neu.map(x => 'asd-' + x.nr));
      for (const k of (await DB.all('kunden')).filter(k => k.typ === 'asd' && !nrs.has(k.id) && !k.nichtInListe)) {
        k.nichtInListe = true; await DB.put('kunden', k);
      }
    }

    Busy.text('Abgleich: Kundenordner prüfen …');
    // 1a. Kundenordner für alle ASD-Kunden (Marco 16.12.): vorhandene Ordner <Nr>_<Name> zuordnen, fehlende anlegen, ohne Unterordner
    const asdOrdner = await Drive.list(`'${ids.asd}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const asdAktiv = new Set(asdOrdner.map(f => f.id));
    for (const k of (await DB.all('kunden')).filter(k => k.typ === 'asd' && !gelSync.has(kSchl(k)) && !k.nichtInListe && (!k.driveFolderId || !asdAktiv.has(k.driveFolderId)))) {
      const nr = sauber(k.nr);
      const f = asdOrdner.find(x => x.name.startsWith(nr + '_') || x.name === nr || x.name.startsWith(nr + ' '));
      if (f) { k.driveFolderId = f.id; k.driveFolderName = f.name; }
      else if (!k.name || k.name === k.nr) continue;   // ohne Firmennamen keinen Ordner anlegen
      else {
        k.driveFolderName = `${nr}_${sauber(k.name)}`;
        k.driveFolderId = await Drive.createFolder(k.driveFolderName, ids.asd);
        asdOrdner.push({ id: k.driveFolderId, name: k.driveFolderName }); n++;
      }
      await DB.put('kunden', k);
    }

    Busy.text('Abgleich: Individual-Kunden …');
    // 1b. Individual-Kunden geräteübergreifend: Ordner unter Individual_Kunden, Stammdaten in 000_Stammdaten/kunde.json
    const indOrdner = await Drive.list(`'${ids.ind}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    let lokal = (await DB.all('kunden')).filter(k => k.typ === 'ind');
    const svgAlle = ids.svg ? await Drive.list(`'${ids.svg}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`) : [], svgIds = new Set(svgAlle.map(f => f.id));
    const aktiveIds = new Set([...indOrdner, ...svgAlle].map(f => f.id));
    // Unter SVG_SiGeKo liegen auch Ordner für ASD-Kunden: nur Ordner mit eigener kunde.json sind SVG-Kunden
    for (const f of svgAlle) { const st = !lokal.some(x => x.driveFolderId === f.id) && await Drive.findFolder('000_Stammdaten', f.id); if (lokal.some(x => x.driveFolderId === f.id) || (st && await Drive.findFile('kunde.json', st))) indOrdner.push(f); }
    async function indImport(f, hauptId, svg = svgIds.has(f.id)) {
      if (gelSync.has('ind-ordner:' + f.id)) return null;
      let k = lokal.find(x => x.driveFolderId === f.id) || lokal.find(x => !x.driveFolderId && sauber(x.name) === f.name && !!x.svg === svg && (x.hauptId || null) === (hauptId || null));
      if (!k) { k = { id: 'ind-' + f.id, typ: 'ind', name: f.name, anschrift: '', ort: '', ansprech: '', ausDrive: true }; lokal.push(k); }
      k.driveFolderId = f.id;
      if (hauptId) k.hauptId = hauptId;
      if (svg) k.svg = true;
      // Stand aus Drive übernehmen; hier geänderte Felder bleiben, beide Seiten bei demselben Feld: Marco entscheidet beim Kunden
      const st = await Drive.findFolder('000_Stammdaten', f.id);
      const kj = st && await Drive.findFile('kunde.json', st);
      if (kj) {
        const d = stammVon(await Drive.readJson(kj.id)), r = k.stammGeaendert ? Schutz.mischen(k.stammBasis, stammVon(k), d) : { wert: d, konflikte: [] };
        k.stammKonflikt = r.konflikte.length ? Schutz.merkbar(r.konflikte, stammName) : null;
        if (!r.konflikte.length) Object.assign(k, r.wert, { stammBasis: d });
        Object.assign(k, { stammDriveId: kj.id, stammMod: kj.modifiedTime });
      }
      await DB.put('kunden', k);
      return k;
    }
    for (const f of indOrdner) {
      const h = await indImport(f, null);
      // Standorte: Unterordner „Standorte“ im Ordner des Hauptkunden
      const so = await Drive.findFolder('Standorte', f.id);
      if (so) for (const sf of await Drive.list(`'${so}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`)) {
        aktiveIds.add(sf.id);
        if (h) await indImport(sf, h.id, !!h.svg);
      }
    }
    // Individual-Kunden, deren Drive-Ordner nicht mehr da ist (Papierkorb/gelöscht): sichtbare Kunden neu anlegen,
    // in der App entfernte Kunden bleiben unverändert (kein Wiederanlegen).
    const ausKunden = new Set(((await Desktop.ansichtLaden()).ausgeblendet || {}).kunden || []);
    for (const k of (await DB.all('kunden')).filter(k => k.typ === 'ind' && k.driveFolderId && !aktiveIds.has(k.driveFolderId))) {
      if (ausKunden.has(kSchl(k))) continue;
      k.driveFolderId = null; k.stammDriveId = null; k.stammGeaendert = true; k.wiederAnlegen = true;
      await DB.put('kunden', k);
    }
    // Neu angelegte oder geänderte Individual-Kunden nach Drive: Ordner und 000_Stammdaten/kunde.json
    lokal = (await DB.all('kunden')).filter(k => k.typ === 'ind' && !k.offen && (!k.driveFolderId || k.stammGeaendert || !k.stammDriveId)).sort((a, b) => !!a.hauptId - !!b.hauptId);
    const strittig = lokal.filter(k => k.stammKonflikt);
    for (const k of lokal.filter(k => !k.stammKonflikt)) {
      const warNeu = !k.driveFolderId && !k.wiederAnlegen;
      const kid = await kundenOrdner(k, ids);
      const st = await Drive.ensureFolder('000_Stammdaten', kid);
      const hk = k.hauptId && await DB.get('kunden', k.hauptId);
      const daten = { format: 'mg-asi-kunde/1', typ: 'ind', ...(k.svg ? { svg: true } : {}), name: k.name, ...(hk ? { standortVon: hk.name, hauptOrdnerId: hk.driveFolderId } : {}), ...Object.fromEntries(IndImport.STAMM.map(f => [f.k, k[f.k] || ''])), geaendert: new Date().toISOString() };
      const alt = k.stammDriveId || ((await Drive.findFile('kunde.json', st)) || {}).id;
      try { k.stammDriveId = await Drive.upload('kunde.json', 'application/json', new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }), st, alt || undefined, k.stammDriveId ? k.stammMod : null); }
      catch (err) { if (err.konflikt) throw new Error(`Stammdaten ${k.name}: ${err.message}`); throw err; }
      k.stammBasis = stammVon(k); k.stammMod = Drive.standNach(k.stammDriveId);
      k.stammGeaendert = false; k.driveFolderId = kid; delete k.wiederAnlegen;
      await DB.put('kunden', k); n++;
      // Neu angelegter Kunde mit dem Namen eines früher entfernten Kunden: wieder sichtbar machen
      const ans = await DB.setting('ansicht');
      if (warNeu && ans && (ans.ausgeblendet.kunden || []).includes(kSchl(k))) await Desktop.ausblenden(kSchl(k), false, 'kunden');
    }
    if (strittig.length) throw new Error(`Stammdaten auf zwei Geräten verschieden geändert, bitte beim Kunden wählen: ${strittig.map(k => k.name).join(', ')}`);
    return n;
  }

  // ---------- Installation, Service Worker ----------
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEvt = ev; });
  window.addEventListener('appinstalled', () => { installEvt = null; toast('App installiert.'); });
  // Aktualisierung: neue Version wird beim Start geholt; sobald sie aktiv ist, lädt die Seite einmal neu.
  if ('serviceWorker' in navigator) {
    const hatteSW = !!navigator.serviceWorker.controller;
    let neuGeladen = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hatteSW || neuGeladen) return;
      neuGeladen = true; toast('Neue Version wird geladen …'); setTimeout(() => location.reload(), 600);
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(err => console.warn('SW', err));
  }

  render().then(() => {
    const r = Drive.rueckkehr;
    if (r && r.einrichten) toast(r.ok ? 'Angemeldet bleiben: ein.' : `Angemeldet bleiben wurde nicht eingeschaltet (${r.fehler}).`, 7000);
    automatik('start');
  });
})();
