// Texterkennung im Gerät (Tesseract.js, offline) für Belastungs- und Typenschilder von Regalen.
// Die Bibliothek (ca. 5 MB) wird erst bei Bedarf geladen und im Cache "mg-asi-ocr-1" gehalten,
// damit sie vor Ort ohne Netz funktioniert. Erkannte Werte sind immer nur Vorschläge.
const Ocr = (() => {
  const CACHE = 'mg-asi-ocr-1';
  const BASIS = 'vendor/tesseract/';
  // WebAssembly-SIMD-Erkennung (Byte-Folge aus wasm-feature-detect, Apache-2.0)
  const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
  const simd = () => { try { return WebAssembly.validate(SIMD); } catch (e) { return false; } };
  const kern = () => BASIS + (simd() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js');
  const dateien = () => [BASIS + 'tesseract.min.js', BASIS + 'worker.min.js', kern(), BASIS + 'deu.traineddata.gz'];
  const abs = p => new URL(p, location.href).href;

  async function bereit() {
    if (!('caches' in self)) return false;
    const c = await caches.open(CACHE);
    for (const d of dateien()) if (!(await c.match(abs(d)))) return false;
    return true;
  }
  let ladeLauf = null;
  // Lädt fehlende Dateien in den Cache. fortschritt(text) optional.
  function vorladen(fortschritt) {
    if (ladeLauf) return ladeLauf;
    ladeLauf = (async () => {
      if (!('caches' in self)) throw new Error('Dieser Browser kann die Texterkennung nicht offline speichern.');
      const c = await caches.open(CACHE), liste = dateien();
      let i = 0;
      for (const d of liste) {
        i++;
        if (await c.match(abs(d))) continue;
        if (fortschritt) fortschritt(`Texterkennung wird geladen (${i} von ${liste.length}) …`);
        const r = await fetch(abs(d), { cache: 'no-cache' });
        if (!r.ok) throw new Error(`Texterkennung: ${d} nicht ladbar (${r.status}).`);
        await c.put(abs(d), r);
      }
      return true;
    })().finally(() => { ladeLauf = null; });
    return ladeLauf;
  }
  function skript(src) {
    return new Promise((ok, nein) => {
      if (self.Tesseract) return ok();
      const s = document.createElement('script');
      s.src = src; s.onload = () => ok(); s.onerror = () => nein(new Error('Texterkennung konnte nicht gestartet werden.'));
      document.head.appendChild(s);
    });
  }
  // Bild vorbereiten: Graustufen, Kontrast strecken, lange Kante ca. 2000 px.
  async function vorbereiten(blob) {
    const bmp = await createImageBitmap(blob);
    const f = Math.min(2400 / Math.max(bmp.width, bmp.height), 2);
    const w = Math.round(bmp.width * f), h = Math.round(bmp.height * f);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0, w, h); bmp.close && bmp.close();
    const img = cx.getImageData(0, 0, w, h), d = img.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = g; hist[g]++; }
    // 1 %- und 99 %-Quantil als Grenzen für die Kontraststreckung
    const n = w * h; let s = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { s += hist[v]; if (s > n * 0.01) { lo = v; break; } }
    s = 0; for (let v = 255; v >= 0; v--) { s += hist[v]; if (s > n * 0.01) { hi = v; break; } }
    const k = hi > lo ? 255 / (hi - lo) : 1;
    for (let i = 0; i < d.length; i += 4) { const g = Math.max(0, Math.min(255, (d[i] - lo) * k)); d[i] = d[i + 1] = d[i + 2] = g; }
    cx.putImageData(img, 0, 0);
    return new Promise(ok => cv.toBlob(ok, 'image/png'));
  }
  // Erkennt den Text auf einem oder mehreren Bildern. Liefert { text, konfidenz }.
  async function lesen(blobs, fortschritt) {
    if (!Array.isArray(blobs)) blobs = [blobs];
    if (!(await bereit())) {
      if (!navigator.onLine) throw new Error('Die Texterkennung ist auf diesem Gerät noch nicht geladen. Bitte einmal mit Netz öffnen (Knopf „Texterkennung laden“).');
      await vorladen(fortschritt);
    }
    await skript(abs(BASIS + 'tesseract.min.js'));
    if (fortschritt) fortschritt('Texterkennung startet …');
    const worker = await self.Tesseract.createWorker('deu', 1, {
      workerPath: abs(BASIS + 'worker.min.js'), corePath: abs(kern()), langPath: abs(BASIS.replace(/\/$/, '')),
      workerBlobURL: false, cacheMethod: 'none', gzip: true,
      logger: m => { if (fortschritt && m.status === 'recognizing text') fortschritt(`Schild wird gelesen${blobs.length > 1 ? ` (Foto ${nr} von ${blobs.length})` : ''} … ${Math.round((m.progress || 0) * 100)} %`); }
    });
    let nr = 0;
    try {
      await worker.setParameters({ preserve_interword_spaces: '1' });
      const texte = [], konf = [];
      for (const b of blobs) {
        nr++;
        const r = await worker.recognize(await vorbereiten(b));
        texte.push((r.data.text || '').trim()); konf.push(r.data.confidence || 0);
      }
      return { text: texte.filter(Boolean).join('\n\n'), konfidenz: Math.round(Math.min(...konf)) };
    } finally { await worker.terminate(); }
  }

  // ---------- Auswertung des erkannten Texts ----------
  const HERSTELLER = ['SSI Schäfer', 'Schäfer', 'Mecalux', 'META', 'Stow', 'Kasten', 'BITO', 'Bito', 'Jungheinrich', 'Dexion', 'Nedcon', 'OHRA', 'Ohra', 'Linde',
    'Hofe', 'Kardex', 'Polypal', 'AR Racking', 'Esmena', 'Constructor', 'Gonvarri', 'Averys', 'Proville', 'Lagertechnik', 'Regalwerk', 'Hänel', 'Tegometall', 'Ulma'];
  // Typische Lesefehler in Zahlen korrigieren (O->0, l/I->1, S->5 nur zwischen Ziffern)
  function zahlenFix(t) {
    return t.replace(/ı/g, 'i').replace(/(?<=\d)[Oo](?=\d|\s*kg)/g, '0')
      .replace(/(\d{1,3}(?:\.\d{3})+)\s*[k4569][g9q]?(?=\s|$)/g, '$1 kg')   // „1.000 k9“, „1.000 49“: kg unscharf gelesen.replace(/(?<=\d)[lI|](?=\d)/g, '1').replace(/\bk[gq9]\b/gi, 'kg').replace(/(\d)\s*k[gq]\b/gi, '$1 kg');
  }
  // "1.000 kg", "1 000 kg", "2,5 t", "3200kg" -> kg als Zahl
  function mengeKg(s) {
    const m = s.match(/(\d{1,3}(?:[.\s']\d{3})+|\d+(?:[,.]\d+)?)\s*(kg|t)\b/i);
    if (!m) return null;
    let z = m[1];
    if (/^\d{1,3}([.\s']\d{3})+$/.test(z)) z = z.replace(/[.\s']/g, ''); else z = z.replace(',', '.');
    let v = parseFloat(z); if (!isFinite(v)) return null;
    if (m[2].toLowerCase() === 't') v *= 1000;
    return { kg: Math.round(v), roh: m[0] };
  }
  // Editierabstand für unscharf gelesene Schlüsselwörter („Fachlant“, „Feldiast“)
  function abstand(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // Fundstelle eines Schlüssels: erst exakt per Muster, sonst unscharf über Wörter ab 7 Zeichen (höchstens 2 Fehler)
  function finde(zeile, re, unscharf) {
    const m = zeile.match(re); if (m) return { index: m.index, laenge: m[0].length };
    if (!unscharf) return null;
    const wr = /[A-Za-zÄÖÜäöüß]{5,}/g; let w;
    while ((w = wr.exec(zeile))) {
      const t = w[0].toLowerCase();
      if (unscharf.some(u => Math.abs(u.length - t.length) <= 2 && abstand(u, t) <= (u.length >= 8 ? 2 : 1))) return { index: w.index, laenge: w[0].length };
    }
    return null;
  }
  // Wert hinter einem Schlüsselwort in derselben oder der nächsten Zeile
  function nachSchluessel(zeilen, re, wert, unscharf, nurZeile) {
    for (let i = 0; i < zeilen.length; i++) {
      const m = finde(zeilen[i], re, unscharf); if (!m) continue;
      const rest = zeilen[i].slice(m.index + m.laenge);
      const v = wert(rest) || (!nurZeile && i + 1 < zeilen.length ? wert(zeilen[i + 1]) : null);
      if (v) return { ...v, zeile: zeilen[i].trim() };
    }
    return null;
  }
  const textNach = s => { const t = s.replace(/^[\s:.\-=]+/, '').replace(/\s{2,}/g, ' ').trim(); return t.length >= 2 && /[A-Za-zÄÖÜäöü0-9]/.test(t) ? { wert: t.slice(0, 60) } : null; };
  // Liefert Vorschläge { feld: { wert, zeile } } für die Stammdaten der Regalanlage.
  function schild(text) {
    const zeilen = zahlenFix(text || '').split(/\r?\n/).map(z => z.trim()).filter(Boolean);
    const v = {};
    // "2 x 1.000 kg" (zwei Ladeeinheiten je Ebene) wird als Summe vorgeschlagen, der gelesene Text steht daneben
    const kg = rest => {
      const m = mengeKg(rest); if (!m) return null;
      const vor = rest.slice(0, rest.indexOf(m.roh)), x = vor.match(/(\d{1,2})\s*[x×*]\s*$/i);
      return x ? { wert: String(m.kg * parseInt(x[1], 10)), roh: x[0] + m.roh, hinweis: `${x[1]} × ${m.kg} kg` } : { wert: String(m.kg), roh: m.roh };
    };
    const fach = nachSchluessel(zeilen, /(fach|ebenen|boden|traversen|auflage)[\s-]*(last|belastung)|\b(je|pro)\s*(fachboden|fach|ebene|boden|traverse|traversenpaar|auflage)\b/i, kg, ['fachlast', 'fachbodenlast', 'ebenenlast', 'fachboden', 'traversenlast']);
    if (fach) v.fachlast = fach;
    const feld = nachSchluessel(zeilen, /feld[\s-]*(last|belastung)|\b(je|pro)\s*(regal)?feld\b|regalfeld/i, kg, ['feldlast', 'regalfeld', 'feldbelastung']);
    if (feld) v.feldlast = feld;
    const le = nachSchluessel(zeilen, /(ladeeinheit|palette|paletten|einzellast|ladung)/i, kg, ['ladeeinheit', 'palette', 'einzellast']);
    if (le && (!fach || le.zeile !== fach.zeile)) v.ladeeinheit = le;
    const her = nachSchluessel(zeilen, /(hersteller|fabrikat|lieferant|manufacturer)\b/i, textNach, ['hersteller', 'fabrikat'], true);
    if (her) {
      const h = HERSTELLER.find(x => her.wert.toLowerCase().includes(x.toLowerCase()));   // bekannte Schreibweise bevorzugen
      v.hersteller = h && h.length >= her.wert.length - 6 ? { ...her, wert: h } : her;
    } else {
      const z = zeilen.find(l => HERSTELLER.some(h => l.toLowerCase().includes(h.toLowerCase())));
      if (z) { const h = HERSTELLER.find(x => z.toLowerCase().includes(x.toLowerCase())); v.hersteller = { wert: h, zeile: z }; }
    }
    const typ = nachSchluessel(zeilen, /^\W*(regaltyp|regalsystem|typ|type|system|modell)\b\s*[:.]?/i, textNach, null, true);
    if (typ) v.typ = typ;
    const bj = nachSchluessel(zeilen, /(baujahr|herstelljahr|montagejahr|bj\.?|montage)\b/i, s => { const m = s.match(/\b(19[5-9]\d|20[0-4]\d)\b/); return m ? { wert: m[1] } : null; });
    const kom = nachSchluessel(zeilen, /(kommissions?|komm\.|auftrags?|projekt|serien|fabrik)[\s-]*(nr|nummer|no)?\.?\s*:?/i, s => { const m = s.match(/\b(?=[A-Z0-9\-\/.]*\d)[A-Z0-9][A-Z0-9\-\/.]{3,}/i); return m ? { wert: m[0] } : null; });
    if (bj || kom) v.baujahr = { wert: [bj && bj.wert, kom && ('Komm.-Nr. ' + kom.wert)].filter(Boolean).join(', '), zeile: [...new Set([bj && bj.zeile, kom && kom.zeile].filter(Boolean))].join(' | ') };
    return v;
  }
  return { bereit, vorladen, lesen, schild, _test: { mengeKg, zahlenFix } };
})();
