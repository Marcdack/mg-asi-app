// Regal- und Leiterbestand je Kunde mit freiwilligen QR-Etiketten (Marco 29.12.2026). Für ASD- und Individual-Kunden.
// Der Bestand füllt sich beim Abschluss jeder Regal-/Leiterprüfung von selbst und ist Vorlage für die nächste. Alles funktioniert
// ohne Etikett. Wer Etiketten nutzt: fortlaufende Nummern auf Vorrat als PDF (A4-Bogen oder Etikettendrucker), vor Ort zuordnen.
// Im QR-Code steht nur die Nummer (MG-00001), keine Kundendaten.
// Gemeinsamer Stand: myASI/_app/bestand.json (mg-asi-bestand/1), eintraege { e: { naechste }, b|<id>: Stück }.
//   Stück: { kunde, art: 'leiter' | 'regal', nr, etikett, d: Stammdaten, bis: 'JJJJ-MM', letzte: { datum, erg }, weg: '' | 'aus' | 'weg', g }
//   Je Eintrag gilt der neueste Zeitstempel g. Noch nicht Übertragenes steht im Gerät in bstNeu.
const Bst = (() => {
  let api;
  const LISTE = 'bestand.json', FORMAT = 'mg-asi-bestand/1';
  const ART = { leiter: 'Leiter', regal: 'Regal' }, ARTEN = { leiter: 'Leitern und Tritte', regal: 'Regale' };
  const e = s => api.e(s), jetzt = () => new Date().toISOString();
  const monatDE = ym => ym ? ym.split('-').reverse().join('/') : '';

  // ---------- Etikettnummer ----------
  const nummer = n => 'MG-' + String(n).padStart(5, '0');
  const ausQr = s => /^MG-\d{5}$/.test(String(s).trim()) ? s.trim() : '';
  const ausHand = s => { const m = String(s || '').trim().match(/^(?:MG)?[\s-]*(\d{1,5})$/i); return m && +m[1] ? nummer(+m[1]) : ''; };

  // ---------- Gemeinsamer Stand ----------
  async function eintraege() {
    const l = await DB.setting('bstListe'), out = { ...((l && l.eintraege) || {}) };
    for (const [k, x] of Object.entries((await DB.setting('bstNeu')) || {})) if (!out[k] || out[k].g < x.g) out[k] = x;
    return out;
  }
  // Alle Stücke mit ihrem Schlüssel id, auch ausgesonderte
  const alle = async () => Object.entries(await eintraege()).filter(([k, x]) => k.startsWith('b|') && x.weg !== 'weg').map(([k, x]) => ({ id: k.slice(2), ...x }));
  let kette = Promise.resolve();
  const reihe = fn => { const l = kette.then(fn); kette = l.catch(() => {}); return l; };
  // fn(eintraege) liefert { id: neuer Wert }; Lesen und Schreiben nacheinander, damit schnelle Eingaben sich nicht überholen
  const aendern = fn => reihe(async () => {
    const neu = await fn(await eintraege()), alt = (await DB.setting('bstNeu')) || {}, g = jetzt();
    for (const [id, x] of Object.entries(neu)) { const { id: _, ...rest } = x; alt['b|' + id] = { ...rest, g }; }
    await DB.setting('bstNeu', alt);
  });
  // Ein nur in diesem Gerät angelegter Individual-Kunde hat noch keinen geräteübergreifenden Schlüssel: Eintrag wartet, bis er in Drive ist
  async function uebertragbar() {
    const kunden = new Map((await DB.all('kunden')).map(k => [k.id, k])), out = [];
    for (const [key, x] of Object.entries((await DB.setting('bstNeu')) || {})) {
      const k = kunden.get(x.kundeId);
      if (k && k.typ === 'ind' && !k.driveFolderId) continue;
      const { kundeId, ...rest } = x;
      out.push({ key, g: x.g, wert: { ...rest, kunde: k ? api.kSchl(k) : x.kunde } });
    }
    return out;
  }
  const offenAnzahl = async () => (await uebertragbar()).length;
  // vorher(eintraege): Änderung am frisch gelesenen Stand, liefert true, wenn hochgeladen werden muss
  const laden = (appDir, vorher) => reihe(async () => {
    const neu = await uebertragbar();
    const { l, n } = await Schutz.eintraege({ datei: LISTE, format: FORMAT, appDir, neu, vorher, basis: await DB.setting('bstListe'), was: (key, x) => `Bestand: ${x.d ? name(x) : key}`, href: '#bst' });
    await DB.setting('bstListe', l);
    const rest = (await DB.setting('bstNeu')) || {};
    for (const x of neu) if (rest[x.key] && rest[x.key].g === x.g) delete rest[x.key];
    await DB.setting('bstNeu', rest);
    return n;
  });

  // ---------- Auskunft für andere Module ----------
  const istVon = (x, k) => x.kunde === api.kSchl(k) || x.kunde === k.id || x.kundeId === k.id;
  const sortiert = l => l.sort((a, b) => (a.nr || a.d.bereich || '').localeCompare(b.nr || b.d.bereich || '', 'de', { numeric: true }) || a.id.localeCompare(b.id));
  const von = (liste, k, art) => sortiert(liste.filter(x => istVon(x, k) && !x.weg && (!art || x.art === art)));
  const fuerKunde = async (k, art) => von(await alle(), k, art);
  const name = x => x.art === 'regal' ? [x.d.bereich || 'Regal ohne Bereich', x.d.art].filter(Boolean).join(', ') : [`Leiter ${x.nr || 'ohne Nr.'}`, wort(x.d.art)].filter(Boolean).join(', ');
  const wort = a => (Pr.felder.leiterArten.find(y => y[0] === a) || [, ''])[1];
  const letzteText = x => x.letzte ? `zuletzt geprüft ${api.datumDE(x.letzte.datum)}: ${x.letzte.erg}` : 'noch nicht geprüft';
  const belegt = async (etikett, ausser) => (await alle()).find(x => x.etikett === etikett && !x.weg && x.id !== ausser) || null;
  const kundeZu = async x => (await DB.all('kunden')).find(k => istVon(x, k)) || null;

  // ---------- Übernahme aus einer Prüfung ----------
  const klein = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const zeilen = p => p.teil === 'regal' ? p.anlagen : p.leitern;
  const leerZeile = (p, z) => !z.bid && !Object.values(z.punkte).some(v => v.w) && !z.etikett && (p.teil === 'regal' ? !Object.values(z.stamm).some(Boolean) : !z.nr && !z.art && !z.standort && !z.typ && !z.erg);
  // Ergänzt in den Zeilen der Prüfung die Bestandskennung (bid) und liefert die Einträge. Ohne Kennung gilt bei Leitern dieselbe
  // Nummer, bei Regalen derselbe Bereich mit derselben Regalart als dasselbe Stück; sonst entsteht ein neues.
  function ausPruefung(p, k, bestand) {
    const mein = bestand.filter(x => istVon(x, k) && x.art === p.teil), nachId = new Map(mein.map(x => [x.id, x])), neu = {};
    const vergeben = new Set(zeilen(p).map(z => z.bid).filter(Boolean));
    for (const z of zeilen(p)) {
      if (leerZeile(p, z)) continue;
      const regal = p.teil === 'regal';
      if (!z.bid) {
        const g = mein.find(x => !x.weg && !vergeben.has(x.id) && (regal ? klein(z.stamm.bereich) && klein(x.d.bereich) === klein(z.stamm.bereich) && klein(x.d.art) === klein(z.stamm.art) : klein(z.nr) && klein(x.nr) === klein(z.nr)));
        z.bid = g ? g.id : DB.id('b'); vergeben.add(z.bid);
      }
      const alt = nachId.get(z.bid), geprueft = regal ? Object.values(z.punkte).some(v => v.w && v.w !== 'ng') : !!z.erg;
      if (alt && alt.letzte && alt.letzte.datum > p.datum) continue;   // ältere Prüfung überschreibt nichts Neueres
      const x = { ...(alt || { art: p.teil, bis: '', letzte: null, weg: '' }), kunde: api.kSchl(k), kundeId: k.id, etikett: z.etikett !== undefined ? z.etikett : (alt && alt.etikett) || '' };
      if (regal) Object.assign(x, { nr: '', d: { ...z.stamm } });
      else Object.assign(x, { nr: z.nr || '', d: { art: z.art, werkstoff: z.werkstoff, standort: z.standort, typ: z.typ, norm: z.norm } });
      if (geprueft) {
        const aus = !regal && z.erg === 'aus';
        x.letzte = { datum: p.datum, erg: Pr.ergebnis(p, z) }; x.weg = aus ? 'aus' : '';
        x.bis = aus ? '' : regal ? (z.plakette.an && z.plakette.bis) || Pr.monatPlus(p.datum, 12) : z.bis || '';
      }
      neu[z.bid] = x;
    }
    return neu;
  }
  const uebernehmen = (p, k) => aendern(async ein => ausPruefung(p, k, Object.entries(ein).filter(([s]) => s.startsWith('b|')).map(([s, x]) => ({ id: s.slice(2), ...x }))));
  // Stücke des Bestands, die in dieser Prüfung noch nicht vorkommen
  async function offenIn(p, k) { const da = new Set(zeilen(p).map(z => z.bid)); return (await fuerKunde(k, p.teil)).filter(x => !da.has(x.id)); }

  // Karte in der laufenden Prüfung
  async function karte(p, k) {
    const l = await offenIn(p, k), n = (await fuerKunde(k, p.teil)).length;
    return `<details class="card" id="prBestand" ${l.length ? 'open' : ''}><summary><b>Aus dem Bestand</b> <span class="mut">${n ? `${n - l.length} von ${n} in dieser Prüfung` : 'noch leer, füllt sich beim Abschluss von selbst'}</span></summary>
      ${l.length > 1 ? `<p><button type="button" class="btn" data-act="prBestand" data-bid="">Alle ${l.length} übernehmen</button></p>` : ''}
      <div class="list">${l.map(x => `<div class="lrow"><span class="grow bstz">${e(name(x))}${x.d.standort ? ', ' + e(x.d.standort) : ''}<br><span class="mut">${[x.etikett, letzteText(x)].filter(Boolean).map(e).join(' · ')}</span></span><button type="button" class="btn" data-act="prBestand" data-bid="${e(x.id)}">prüfen</button></div>`).join('')}</div>
      <p><button type="button" class="btn" data-act="prScan">Etikett scannen</button> <span class="mut">nur nötig, wenn du mit Etiketten arbeitest</span></p></details>`;
  }
  // Etikett einer Zeile in der Prüfung, freiwillig
  const etikettZeile = (z, pfad, dis) => dis && !z.etikett ? '' : `<div class="row bstet">${z.etikett ? `<span class="badge">${e(z.etikett)}</span>${dis ? '' : `<button type="button" class="btn" data-act="prEtikettWeg" data-pfad="${pfad}">Etikett lösen</button>`}`
    : `<button type="button" class="btn" data-act="prEtikett" data-pfad="${pfad}">Etikett zuordnen</button><span class="mut">freiwillig</span>`}${z.vor ? `<span class="mut">${e(z.vor)}</span>` : ''}</div>`;

  // ---------- Scannen ----------
  let leser = null;
  const skript = (src, da) => da() ? Promise.resolve() : new Promise((ok, nein) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); nein(new Error('Programmteil nicht geladen (einmal mit Netz öffnen).')); };
    document.head.appendChild(s);
  });
  // Kamera öffnen; liefert die Etikettnummer oder null. Nummer lässt sich immer auch eintippen.
  function scannen() {
    Busy.aus();
    return new Promise(fertig => {
      let strom = null, zu = false, uhr = 0;
      const ov = document.createElement('div'); ov.className = 'fv bstscan';
      ov.innerHTML = `<div class="fv-kopf"><span class="fv-t">Etikett in den Rahmen halten</span><button type="button" class="btn" data-s="ab">Schließen</button></div>
        <div class="fv-bild"><video playsinline muted></video><div class="bstrahmen"></div><p class="bstinfo">Kamera wird geöffnet …</p></div>
        <div class="fv-fuss"><button type="button" class="btn" data-s="licht" hidden>Licht</button><input type="text" placeholder="oder Nummer, z. B. 12" aria-label="Etikettnummer" autocomplete="off"><button type="button" class="btn" data-s="ok">OK</button></div>`;
      const video = ov.querySelector('video'), info = ov.querySelector('.bstinfo'), feld = ov.querySelector('input'), licht = ov.querySelector('[data-s=licht]');
      const ende = wert => { if (zu) return; zu = true; clearTimeout(uhr); if (strom) strom.getTracks().forEach(t => t.stop()); window.removeEventListener('hashchange', weg); ov.remove(); fertig(wert); };
      const weg = () => ende(null);
      const hand = () => { const n = ausHand(feld.value); if (n) ende(n); else api.toast('Bitte die Nummer vom Etikett eintragen, z. B. MG-00012 oder 12.'); };
      window.addEventListener('hashchange', weg);
      feld.addEventListener('keydown', ev => { if (ev.key === 'Enter') hand(); });
      ov.addEventListener('click', async ev => {
        const b = ev.target.closest('[data-s]'); if (!b) return;
        ev.stopPropagation();
        if (b.dataset.s === 'ab') return ende(null);
        if (b.dataset.s === 'ok') return hand();
        const an = b.getAttribute('aria-pressed') !== 'true';
        try { await strom.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: an }] }); b.setAttribute('aria-pressed', an); } catch (_) { b.hidden = true; }
      });
      document.body.appendChild(ov);
      const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      const bild = () => {
        if (zu) return;
        if (video.readyState >= 2 && video.videoWidth) {
          // Mittleres Quadrat, passend zum Rahmen; 640 Bildpunkte genügen und halten das Lesen schnell
          const q = Math.round(Math.min(video.videoWidth, video.videoHeight) * 0.9); c.width = c.height = Math.min(640, q);
          x.drawImage(video, (video.videoWidth - q) / 2, (video.videoHeight - q) / 2, q, q, 0, 0, c.width, c.height);
          const r = leser(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
          if (r && r.data) { const n = ausQr(r.data); if (n) { if (navigator.vibrate) navigator.vibrate(80); return ende(n); } info.hidden = false; info.textContent = 'Das ist kein Etikett dieser App.'; }
        }
        uhr = setTimeout(bild, 120);
      };
      (async () => {
        try {
          await skript('vendor/jsqr/jsQR.js', () => window.jsQR); leser = window.jsQR;
          if (!navigator.mediaDevices) throw new Error('keine Kamera');
          strom = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
          if (zu) return strom.getTracks().forEach(t => t.stop());
          video.srcObject = strom; await video.play(); info.hidden = true;
          const spur = strom.getVideoTracks()[0]; licht.hidden = !(spur.getCapabilities && spur.getCapabilities().torch);
          bild();
        } catch (err) {
          if (zu) return;
          console.warn('Kamera', err); info.hidden = false;
          info.textContent = err.name === 'NotAllowedError' ? 'Die Kamera ist für die App gesperrt. In den Berechtigungen des Browsers erlauben oder die Nummer unten eintragen.' : 'Keine Kamera verfügbar. Nummer unten eintragen.';
        }
      })();
    });
  }

  // ---------- Etiketten als PDF ----------
  // Maße in mm: b/h Etikett, sp/ze Spalten/Zeilen, l/o Rand links/oben, dx/dy Abstand von Etikett zu Etikett
  const FORMATE = {
    a48: { t: 'A4-Bogen, 48 Etiketten 45,7 x 21,2 mm (z. B. Avery Zweckform L4778, L6009)', b: 45.7, h: 21.2, sp: 4, ze: 12, l: 9.85, o: 21.3, dx: 48.2, dy: 21.2 },
    a24: { t: 'A4-Bogen, 24 Etiketten 63,5 x 33,9 mm (z. B. Avery Zweckform L4773)', b: 63.5, h: 33.9, sp: 3, ze: 8, l: 7.25, o: 12.9, dx: 66, dy: 33.9 },
    eigen: { t: 'A4-Bogen mit eigenen Maßen' },
    rolle: { t: 'Etikettendrucker (Rolle), eigene Größe' }
  };
  const MASSE = { eigen: [['b', 'Breite'], ['h', 'Höhe'], ['sp', 'Spalten'], ['ze', 'Zeilen'], ['l', 'Rand links'], ['o', 'Rand oben'], ['dx', 'Abstand waagerecht'], ['dy', 'Abstand senkrecht']], rolle: [['b', 'Breite'], ['h', 'Höhe']] };
  const DRUCK = { format: 'a48', start: 1, anzahl: 48, x: 0, y: 0, text: '', eigen: { ...FORMATE.a48, t: undefined }, rolle: { b: 62, h: 29 } };
  const druckwahl = async () => ({ ...DRUCK, ...((await DB.setting('bstDruck')) || {}) });
  const masse = w => w.format === 'rolle' ? { ...w.rolle, sp: 1, ze: 1, l: 0, o: 0, dx: 0, dy: 0 } : w.format === 'eigen' ? w.eigen : FORMATE[w.format];
  const MM = 72 / 25.4;
  function pruefeMasse(m, rolle) {
    if (!['b', 'h'].every(k => m[k] >= 12 && m[k] <= 210)) return 'Breite und Höhe müssen zwischen 12 und 210 mm liegen.';
    if (rolle) return '';
    if (!(Number.isInteger(m.sp) && Number.isInteger(m.ze) && m.sp > 0 && m.ze > 0)) return 'Spalten und Zeilen als ganze Zahl eintragen.';
    if (![m.l, m.o, m.dx, m.dy].every(v => v >= 0)) return 'Ränder und Abstände eintragen.';
    if ((m.sp > 1 && m.dx < m.b) || (m.ze > 1 && m.dy < m.h)) return 'Der Abstand von Etikett zu Etikett ist kleiner als das Etikett.';
    return m.l + (m.sp - 1) * m.dx + m.b > 210.5 || m.o + (m.ze - 1) * m.dy + m.h > 297.5 ? 'Die Etiketten passen mit diesen Maßen nicht auf A4.' : '';
  }
  // nummern: Liste der Etiketten; rahmen: Umrisse für den Probedruck auf Normalpapier
  async function pdf(nummern, w, rahmen = false) {
    await skript('vendor/pdf-lib/pdf-lib.min.js', () => window.PDFLib); await skript('vendor/qrcode/qrcode.js', () => window.qrcode);
    const P = window.PDFLib, m = masse(w), rolle = w.format === 'rolle', doc = await P.PDFDocument.create();
    const fett = await doc.embedFont(P.StandardFonts.HelveticaBold), normal = await doc.embedFont(P.StandardFonts.Helvetica), schwarz = P.rgb(0, 0, 0);
    try { normal.encodeText(w.text || ''); } catch (_) { throw new Error('Die Zusatzzeile enthält Zeichen, die nicht gedruckt werden können.'); }
    const [sb, sh] = rolle ? [m.b * MM, m.h * MM] : [210 * MM, 297 * MM], jeSeite = m.sp * m.ze;
    let platz = rolle ? 0 : w.start - 1, seite = null;
    for (const nr of nummern) {
      if (!seite || rolle || platz >= jeSeite) { seite = doc.addPage([sb, sh]); if (platz >= jeSeite) platz = 0; }
      const x0 = (m.l + (platz % m.sp) * m.dx + w.x) * MM, oben = sh - (m.o + Math.floor(platz / m.sp) * m.dy + w.y) * MM, b = m.b * MM, h = m.h * MM;
      if (!rolle) platz++;
      if (rahmen) seite.drawRectangle({ x: x0, y: oben - h, width: b, height: h, borderColor: P.rgb(.6, .6, .6), borderWidth: .4 });
      const q = qrcode(1, 'H'); q.addData(nr, 'Alphanumeric'); q.make();
      const n = q.getModuleCount(), rand = 1.2 * MM, kante = Math.min(h - 2 * rand, b * .48), z = kante / (n + 4);   // 2 Module Ruhezone im Feld, Rest durch Etikettrand
      let pfad = '';
      for (let r = 0; r < n; r++) for (let s = 0; s < n; s++) if (q.isDark(r, s)) { let k = 1; while (s + k < n && q.isDark(r, s + k)) k++; pfad += `M${s} ${r}h${k}v1h${-k}z`; s += k; }
      seite.drawSvgPath(pfad, { x: x0 + rand + 2 * z, y: oben - (h - kante) / 2 - 2 * z, scale: z, color: schwarz });
      const tx = x0 + rand + kante + 1 * MM, tb = x0 + b - rand - tx, gross = (f, t, max) => Math.min(max, tb / f.widthOfTextAtSize(t, 1));
      const g = gross(fett, nr, h * .3), k = Math.min(g * .62, 9), zeilen = [['Inventar-Nr.', normal, gross(normal, 'Inventar-Nr.', k)], [nr, fett, g], ...(w.text ? [[w.text, normal, gross(normal, w.text, k)]] : [])];
      let y = oben - (h - zeilen.reduce((a, t) => a + t[2] * 1.25, 0)) / 2;
      for (const [t, f, gr] of zeilen) { y -= gr; seite.drawText(t, { x: tx, y, size: gr, font: f, color: schwarz }); y -= gr * .25; }
    }
    return new Blob([await doc.save()], { type: 'application/pdf' });
  }
  const folge = (von, n) => Array.from({ length: n }, (_, i) => nummer(von + i));

  // ---------- Ansichten ----------
  const zeileHtml = x => `<a href="#bst/e~${e(x.id)}"><span class="grow">${e(name(x))}${x.etikett ? ` <span class="badge">${e(x.etikett)}</span>` : ''}<br><span class="mut">${[x.d.standort, letzteText(x), x.bis && !x.weg ? 'nächste ' + monatDE(x.bis) : ''].filter(Boolean).map(e).join(' · ')}</span></span></a>`;
  const hochKnopf = async () => (await offenAnzahl()) ? '<p><button type="button" class="btn" data-act="bstHoch">Speichern &amp; abgleichen</button> <span class="mut">Änderungen am Bestand sind im Gerät gespeichert. Ohne Knopf gehen sie beim nächsten Abgleich mit.</span></p>' : '';

  async function uebersicht(arg) {
    if (arg === '-kunden' && Wf.fest()) return kundeSeite(Wf.fest());
    const l = await alle(), kunden = (await DB.all('kunden')).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const z = kunden.map(k => [k, von(l, k)]).filter(([, s]) => s.length);
    const zeileK = (k, s) => { const bis = s.map(x => x.bis).filter(Boolean).sort()[0], n = a => s.filter(x => x.art === a).length;
      return `<a href="#bst/k~${e(encodeURIComponent(k.id))}"><span class="grow">${e(k.name)}<br><span class="mut">${[n('regal') ? `${n('regal')} Regal(e)` : '', n('leiter') ? `${n('leiter')} Leiter(n)` : '', bis ? 'nächste Prüfung ' + monatDE(bis) : ''].filter(Boolean).join(' · ')}</span></span></a>`; };
    const liste = () => `<div class="list card">${z.map(([k, s]) => zeileK(k, s)).join('') || '<span class="mut">Noch kein Bestand. Er entsteht beim Abschluss einer Regal- oder Leiterprüfung oder von Hand auf der Kundenseite.</span>'}</div>`;
    return Menue.seite('bst', arg, 'Regal- und Leiterbestand', [{ act: 'bstFinden', symbol: 'code', titel: 'Etikett scannen', klein: 'Regal oder Leiter öffnen', haupt: 1 },
      { id: 'kunden', symbol: 'fach', titel: 'Bestand je Kunde', klein: 'Regale und Leitern', marke: z.length, html: liste },
      { href: '#bst/druck', symbol: 'drucker', titel: 'Etiketten drucken', klein: 'freiwillig' }], `${await hochKnopf()}<p class="mut">Etiketten sind freiwillig. Bestand und Prüfung funktionieren auch ohne.</p>`);
  }
  async function kundeSeite(kid) {
    const k = await DB.get('kunden', kid); if (!k) return '<p>Kunde nicht gefunden.</p>';
    const l = (await alle()).filter(x => istVon(x, k)), id = encodeURIComponent(k.id), weg = sortiert(l.filter(x => x.weg));
    const alt = (await DB.byIndex('pruefungen', 'kunde', k.id)).filter(p => p.status !== 'erfassung' && zeilen(p).some(z => !z.bid && !leerZeile(p, z))).sort((a, b) => a.datum.localeCompare(b.datum));
    return `<h2>Regal- und Leiterbestand</h2><p><a href="#kunde/${e(id)}">${e(k.name)}</a> <span class="mut">${e(kundeArt(k))}</span></p>
      ${await hochKnopf()}
      ${['regal', 'leiter'].map(a => { const s = von(l, k, a); return `<h3>${ARTEN[a]} (${s.length})</h3><div class="list card">${s.map(zeileHtml).join('') || '<span class="mut">keine erfasst</span>'}</div>
        <p class="row"><a class="btn" href="#bst/e~${DB.id('b')}~${e(id)}~${a}">+ ${ART[a]} von Hand</a><a class="btn" href="#pr/neu~${e(id)}~${a}">Neue ${a === 'regal' ? 'Regalprüfung' : 'Leiterprüfung'}</a></p>`; }).join('')}
      <p><button type="button" class="btn" data-act="bstFinden">Etikett scannen</button></p>
      ${alt.length ? `<div class="card"><b>Aus früheren Prüfungen übernehmen</b><p class="mut">Prüfungen in diesem Gerät, deren Stücke noch nicht im Bestand stehen. Testprüfungen bitte auslassen.</p><div class="list">${alt.map(p => `<div class="lrow"><span class="grow bstz">${p.teil === 'regal' ? 'Regalprüfung' : 'Leiterprüfung'} ${api.datumDE(p.datum)}</span><button type="button" class="btn" data-act="bstAlt" data-id="${e(p.id)}">übernehmen</button></div>`).join('')}</div></div>` : ''}
      ${weg.length ? `<details class="card" id="bstAus"><summary class="btn"><b>Ausgesondert (${weg.length})</b></summary><div class="list">${weg.map(zeileHtml).join('')}</div></details>` : ''}`;
  }
  // Ein Stück. Neu: #bst/e~<id>~<kunde>~<art>, der Eintrag entsteht mit der ersten Eingabe.
  async function eintragSeite(id, kid, art) {
    const x = (await alle()).find(y => y.id === id) || (kid && ART[art] ? { id, art, nr: '', etikett: '', d: {}, bis: '', letzte: null, weg: '', neu: true } : null);
    if (!x) return '<p>Eintrag nicht gefunden.</p>';
    const k = kid && x.neu ? await DB.get('kunden', kid) : await kundeZu(x);
    const felder = x.art === 'regal' ? Pr.felder.regal : [{ k: 'nr', t: 'Nr. beim Kunden' }, { k: 'art', t: 'Art', opt: Pr.felder.leiterArten }, { k: 'werkstoff', t: 'Werkstoff', opt: Pr.felder.werkstoff }, { k: 'standort', t: 'Standort' }, { k: 'typ', t: 'Hersteller, Typ, Sprossen/Stufen' }, { k: 'norm', t: 'Normkennzeichnung (EN 131 / EN 14183)', opt: Pr.felder.norm }];
    const wert = f => f.k === 'nr' ? x.nr : x.d[f.k] || '';
    return `<h2>${x.neu ? (x.art === 'regal' ? 'Neues Regal' : 'Neue Leiter') : e(name(x))}</h2>
      <p>${k ? `<a href="#bst/k~${e(encodeURIComponent(k.id))}">${e(k.name)}</a>` : '<span class="mut">Kunde nicht in diesem Gerät</span>'}${x.weg ? ' <span class="badge warn">ausgesondert</span>' : ''}</p>
      <div class="card">${felder.map(f => `<label class="f"><span>${e(f.t)}</span>${f.opt ? `<select data-bstf="${f.k}"><option value=""></option>${f.opt.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${e(v)}" ${wert(f) === v ? 'selected' : ''}>${e(t)}</option>`; }).join('')}</select>` : `<input type="text" data-bstf="${f.k}" value="${e(wert(f))}" ${f.num ? 'inputmode="numeric"' : ''}>`}</label>`).join('')}
        <label class="f"><span>Nächste Prüfung (Monat/Jahr)</span><input type="month" data-bstf="bis" value="${e(x.bis || '')}"></label>
        <p class="mut">${e(letzteText(x))}</p></div>
      <div class="card"><b>Etikett</b> <span class="mut">freiwillig</span><p class="row">${x.etikett ? `<span class="badge">${e(x.etikett)}</span><button type="button" class="btn" data-act="bstEtikettWeg">Etikett lösen</button>` : '<button type="button" class="btn" data-act="bstEtikett">Etikett zuordnen</button>'}</p></div>
      <p><button type="button" class="btn" data-act="bstHoch">Speichern &amp; abgleichen</button></p>
      ${x.neu ? '<p class="mut">Der Eintrag wird mit der ersten Eingabe angelegt.</p>' : `<p class="row"><button type="button" class="btn" data-act="bstAus" data-an="${x.weg ? '' : 'aus'}">${x.weg ? 'Wieder in Benutzung' : 'Aussondern'}</button>${Vorgang.wegKnopf('bstWeg', x.id, 'Aus dem Bestand entfernen')}</p>`}`;
  }
  async function druckSeite() {
    const w = await druckwahl(), m = masse(w), rolle = w.format === 'rolle', ein = await eintraege(), n = (ein.e && ein.e.naechste) || 1;
    const zahl = (k, t, v, gr = '') => `<label class="f"><span>${t}</span><input type="text" inputmode="decimal" ${['start', 'anzahl'].includes(k) ? 'data-pf="P"' : ''} data-bstd="${k}" ${gr ? `data-gr="${gr}"` : ''} value="${e(String(v).replace('.', ','))}"></label>`;
    return `<h2>Etiketten drucken</h2>
      <div class="hint">Fortlaufende Nummern auf Vorrat. Vor Ort scannst du ein Etikett und ordnest es einem Regal oder einer Leiter zu. Im QR-Code steht nur die Nummer. Das Etikett ist keine Prüfplakette.</div>
      <div class="hint" id="bstKauf"><b>Welche Etiketten kaufen?</b><br>Nimm den Laserdrucker mit <a href="https://www.avery-zweckform.com/produkt/wetterfeste-etiketten-l4778-20" target="_blank" rel="noopener">Avery Zweckform L4778</a>. Das ist wasserfeste Folie mit 48 Etiketten je Bogen und in der App schon voreingestellt. Kaufe nicht die Ausführung „REV“, die ist wieder ablösbar. Mach zuerst den Probedruck auf Normalpapier.</div>
      <div class="card"><label class="f"><span>Format</span><select data-bstd="format">${Object.entries(FORMATE).map(([k, f]) => `<option value="${k}" ${k === w.format ? 'selected' : ''}>${e(f.t)}</option>`).join('')}</select></label>
        ${MASSE[w.format] ? `<div class="bstmasse">${MASSE[w.format].map(([k, t]) => zahl(k, t + (['sp', 'ze'].includes(k) ? '' : ' (mm)'), m[k], w.format)).join('')}</div>` : ''}
        <label class="f"><span>Zusatzzeile auf dem Etikett (freiwillig, z. B. Telefon)</span><input type="text" maxlength="40" data-bstd="text" value="${e(w.text)}"></label>
        ${rolle ? '' : `<div class="bstmasse">${zahl('start', `Erstes freies Etikett auf dem Bogen (1 bis ${m.sp * m.ze})`, w.start)}${zahl('x', 'Korrektur nach rechts (mm)', w.x)}${zahl('y', 'Korrektur nach unten (mm)', w.y)}</div>`}
        <p><button type="button" class="btn" data-act="bstProbe">${rolle ? 'Probeetikett' : 'Probedruck auf Normalpapier'} (PDF)</button></p>
        <p class="mut">Beim Drucken „Tatsächliche Größe“ bzw. 100 % wählen, nicht „An Seite anpassen“.${rolle ? ' Im Druckertreiber dieselbe Etikettengröße einstellen.' : ' Den Probedruck gegen das Licht auf den Bogen legen. Passt der Versatz nicht, oben korrigieren.'}</p></div>
      <div class="card"><h3>Neue Etiketten</h3><p>Nächste freie Nummer: <b>${nummer(n)}</b></p>
        ${zahl('anzahl', 'Anzahl', w.anzahl)}
        <button type="button" class="btn" data-act="bstDruck">Etiketten erzeugen (PDF)</button>
        <p class="mut">Braucht Netz: Die Nummern werden in Drive vergeben, damit kein Gerät dieselbe Nummer noch einmal druckt.</p></div>
      ${n > 1 ? `<div class="card"><h3>Nachdruck</h3><div class="bstmasse"><label class="f"><span>von Nummer</span><input type="text" id="bstVon" inputmode="numeric" placeholder="z. B. 12"></label><label class="f"><span>bis Nummer</span><input type="text" id="bstBis" inputmode="numeric" placeholder="leer = nur eine"></label></div>
        <button type="button" class="btn" data-act="bstNach">Nachdruck erzeugen (PDF)</button></div>` : ''}`;
  }
  const views = {
    async bst(arg) {
      if (!arg || arg.startsWith('-')) return uebersicht(arg);
      const [a, id, kid, art] = arg.split('~');
      return a === 'druck' ? druckSeite() : a === 'k' ? kundeSeite(id) : eintragSeite(id, kid, art);
    }
  };
  // Verweis im Abschnitt „Regal- und Leiterprüfungen“ der Kundenseite
  async function knopf(k, art) { return `<a class="btn" href="#bst/k~${e(encodeURIComponent(k.id))}">Bestand (${(await fuerKunde(k, art)).length})</a>`; }
  async function menueText() { const n = (await alle()).filter(x => !x.weg).length; return n ? `${n} Stück im Bestand, Etikett scannen` : ''; }

  // ---------- Knöpfe und Eingaben ----------
  const offenesStueck = () => api.aktuell().arg.split('~');
  // Offenes Stück ändern, beim ersten Mal anlegen
  async function stueckAendern(fn) {
    const [, id, kid, art] = offenesStueck(), k = kid ? await DB.get('kunden', kid) : null;
    await aendern(ein => {
      const alt = ein['b|' + id]; if (!alt && !k) throw new Error('Eintrag nicht gefunden.');
      const x = alt ? { ...alt, d: { ...alt.d } } : { kunde: api.kSchl(k), kundeId: k.id, art, nr: '', etikett: '', d: {}, bis: '', letzte: null, weg: '' };
      fn(x); return { [id]: x };
    });
  }
  const appDir = async () => { await Drive.signIn(true); return Drive.ensureFolder(CONFIG.appDataFolder, CONFIG.rootFolderId); };
  // Zugeordnetes Etikett darf nur an einem Stück kleben; sagt, wo es schon hängt
  async function frei(etikett, ausser, nurHier) {   // nurHier: PSAgA-Bestand schon geprüft
    if (!nurHier && !(await Psag.frei(etikett, null, true))) return false;
    const x = await belegt(etikett, ausser); if (!x) return true;
    const k = await kundeZu(x); await Vorgang.meldung('Etikett schon vergeben', `${etikett} gehört zu ${name(x)}${k ? ' bei ' + k.name : ''}. Dort zuerst lösen, wenn es umgeklebt wurde.`);
    return false;
  }
  async function aktion(t) {
    const id = t.dataset.id;
    switch (t.dataset.act) {
      case 'bstFinden': {
        const n = await scannen(); if (!n) return true;
        const x = await belegt(n);
        const pg = x ? null : await Psag.belegt(n);
        if (x) location.hash = 'bst/e~' + x.id;
        else if (pg) location.hash = 'psag/e~' + pg.id;
        else await Vorgang.meldung('Noch nicht zugeordnet', `${n} gehört zu keinem Regal, keiner Leiter und keiner PSA gegen Absturz im Bestand. Zuordnen: in der laufenden Prüfung oder im Bestand des Kunden beim Stück „Etikett zuordnen“ tippen.`);
        return true;
      }
      case 'bstHoch': await api.sync({ art: 'bestand' }, true); return true;
      case 'bstEtikett': {
        const n = await scannen(); if (!n || !(await frei(n, offenesStueck()[1]))) return true;
        await stueckAendern(x => { x.etikett = n; }); api.toast(`${n} zugeordnet.`); await api.render(); return true;
      }
      case 'bstEtikettWeg': await stueckAendern(x => { x.etikett = ''; }); await api.render(); return true;
      case 'bstAus': {
        Busy.aus(); if (t.dataset.an && !confirm('Als ausgesondert eintragen?\n\nDas Stück erscheint nicht mehr in neuen Prüfungen und Fristen. Ein Etikett wird frei.')) return true;
        await stueckAendern(x => { x.weg = t.dataset.an; if (x.weg) x.etikett = ''; }); await api.render(); return true;
      }
      case 'bstWeg': {
        const x = (await alle()).find(y => y.id === id); if (!x) return true;
        Busy.aus(); if (!confirm(`${name(x)} aus dem Bestand entfernen?\n\nGilt für alle Geräte. Prüfungen und Dateien in Drive bleiben erhalten.`)) return true;
        const k = await kundeZu(x);
        await aendern(ein => ({ [id]: { ...ein['b|' + id], weg: 'weg', etikett: '' } }));
        api.toast('Aus dem Bestand entfernt.'); location.hash = k ? 'bst/k~' + encodeURIComponent(k.id) : 'bst'; return true;
      }
      case 'bstAlt': { const n = await Pr.inBestand(id); api.toast(`${n} Stück in den Bestand übernommen.`); await api.render(); return true; }
      case 'bstProbe': case 'bstDruck': case 'bstNach': {
        const w = await druckwahl(), m = masse(w), rolle = w.format === 'rolle', je = m.sp * m.ze, fehler = pruefeMasse(m, rolle);
        if (fehler) { api.toast(fehler, 6000); return true; }
        {   // fehlende oder unmögliche Angaben: „Zum Feld“ oder mit 1 weiter
          const start = !rolle && !(w.start >= 1 && w.start <= je), anz = t.dataset.act === 'bstDruck' && !(Number.isInteger(w.anzahl) && w.anzahl >= 1 && w.anzahl <= 500);
          if (!(await Pflicht.fragen('Etiketten', [start && { s: 'P', t: `Erstes freies Etikett (1 bis ${je})`, z: '[data-bstd="start"]' }, anz && { s: 'P', t: 'Anzahl (1 bis 500)', z: '[data-bstd="anzahl"]' }], { folge: [start && 'Der Druck beginnt beim ersten Etikett des Bogens.', anz && 'Es wird ein Etikett erzeugt.'].filter(Boolean).join(' ') }))) return true;
          if (start) w.start = 1; if (anz) w.anzahl = 1;
        }
        if (t.dataset.act === 'bstProbe') { api.speichern(await pdf(folge(0, rolle ? 1 : je), { ...w, start: 1 }, true), 'Etiketten_Probedruck.pdf'); return true; }
        const ein = await eintraege(), naechste = (ein.e && ein.e.naechste) || 1;
        let von, n;
        if (t.dataset.act === 'bstNach') {
          const z = i => +(ausHand(document.getElementById(i).value).slice(3)), a = z('bstVon'), b = document.getElementById('bstBis').value.trim() ? z('bstBis') : a;
          if (!a || !b || b < a || b >= naechste) { api.toast(`Bitte vergebene Nummern von 1 bis ${naechste - 1} eintragen.`, 5000); return true; }
          von = a; n = b - a + 1;
        } else {
          n = w.anzahl;
          if (!navigator.onLine) { api.toast('Neue Nummern brauchen Netz.', 5000); return true; }
          await pdf([nummer(0)], w);   // Zusatzzeile und Programmteile prüfen, bevor Nummern verbraucht werden
          await laden(await appDir(), l => { von = (l.e && l.e.naechste) || 1; if (von + n > 99999) throw new Error('Nummernkreis erschöpft.'); l.e = { ...(l.e || {}), naechste: von + n, g: jetzt() }; return true; });
        }
        const name = n > 1 ? `Etiketten_${nummer(von)}_bis_${nummer(von + n - 1)}.pdf` : `Etikett_${nummer(von)}.pdf`;
        api.speichern(await pdf(folge(von, n), w), name);
        // Der angefangene Bogen geht beim nächsten Druck dort weiter
        if (!rolle) await DB.setting('bstDruck', { ...w, start: (w.start - 1 + n) % je + 1 });
        api.toast(`${name} erzeugt.`, 5000); await api.render(); return true;
      }
    }
    return false;
  }
  async function eingabe(el) {
    if (el.dataset.bstf) {
      const f = el.dataset.bstf, v = el.value.trim();
      if (el.type === 'month' && !v && el.validity.badInput) return;
      const neu = !!offenesStueck()[2] && !(await eintraege())['b|' + offenesStueck()[1]];
      await stueckAendern(x => { if (f === 'nr' || f === 'bis') x[f] = v; else x.d[f] = v; });
      if (neu) api.toast('Im Bestand angelegt.');
      return;
    }
    const w = await druckwahl(), { bstd: k, gr } = el.dataset, v = k === 'format' ? el.value : k === 'text' ? el.value.trim() : parseFloat(el.value.replace(',', '.'));
    if (typeof v === 'number' && Number.isNaN(v)) { api.toast('Bitte eine Zahl eintragen.'); return api.render(); }
    await DB.setting('bstDruck', gr ? { ...w, [gr]: { ...w[gr], [k]: v } } : { ...w, [k]: v, ...(k === 'format' ? { start: 1 } : {}) });
    if (k === 'format' || gr) await api.render();
  }
  function init(a) {
    api = a;
    document.addEventListener('change', ev => { if (ev.target.matches && ev.target.matches('[data-bstf],[data-bstd]')) eingabe(ev.target).catch(err => { console.error(err); api.toast(err.message || String(err), 6000); }); });
  }
  return { init, views, aktion, laden, offenAnzahl, alle, von, fuerKunde, belegt, frei, name, letzteText, leerZeile, uebernehmen, offenIn, karte, etikettZeile, scannen, knopf, menueText, _test: { pdf, FORMATE, ausHand, ausQr, pruefeMasse } };
})();
