// Google-Anmeldung (Google Identity Services, Token-Client) und Google-Drive-Zugriff (REST v3).
// Es gibt kein Client-Secret und keinen Refresh-Token. Das Zugriffstoken gilt etwa eine Stunde
// und liegt nur in diesem Gerät. „Angemeldet bleiben“ (Marco 29.12.2026) speichert kein Passwort und keinen Dauerschlüssel:
// Die App holt sich ein neues Zugriffstoken über eine kurze Weiterleitung zu Google, solange der Browser dort angemeldet ist.
const Drive = (() => {
  const API = 'https://www.googleapis.com/drive/v3';
  const UP = 'https://www.googleapis.com/upload/drive/v3';
  const FOLDER = 'application/vnd.google-apps.folder';
  let token = null, tokenExp = 0, client = null, gisLoaded = null;
  const cache = new Map(); // parentId/name -> folderId

  // ---------- Angemeldet bleiben (je Gerät) ----------
  // Google öffnet Anmeldefenster nur nach einem Klick. Selbsttätig geht nur der Weg über die ganze Seite: hin mit prompt=none
  // (ohne jede Anzeige), zurück mit dem Token hinter dem #. Voraussetzung: Die Adresse der App ist in der Google Cloud als
  // „Autorisierte Weiterleitungs-URI“ eingetragen. Eingeschaltet wird erst, wenn der erste Weg gelungen ist.
  const LS = {
    lesen(k) { try { return JSON.parse(localStorage.getItem('mgasi.' + k)); } catch (_) { return null; } },
    setzen(k, v) { try { if (v == null) localStorage.removeItem('mgasi.' + k); else localStorage.setItem('mgasi.' + k, JSON.stringify(v)); } catch (_) {} }
  };
  const rueckAdresse = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const bleibt = () => !!LS.lesen('bleiben');
  const bleibenAus = () => { LS.setzen('bleiben', null); LS.setzen('pause', null); };
  let rueckkehr = null;   // Ergebnis der Weiterleitung, wertet app.js beim Start aus
  (function rueckkehrLesen() {
    const weg = LS.lesen('weg');
    const p = new URLSearchParams(location.hash.slice(1)), antwort = p.has('state') && (p.has('access_token') || p.has('error'));
    if (!weg && !antwort) return;
    LS.setzen('weg', null);
    if (antwort) history.replaceState(null, '', location.pathname + ((weg && weg.hash) || '#start'));   // Token sofort aus der Adresse nehmen
    const passt = antwort && weg && p.get('state') === weg.state;
    if (passt && p.has('access_token')) {
      token = p.get('access_token'); tokenExp = Date.now() + (Number(p.get('expires_in')) || 3600) * 1000;
      LS.setzen('bleiben', true); LS.setzen('pause', null);
      rueckkehr = { ok: true, einrichten: weg.einrichten };
      DB.setting('googleToken', { token, exp: tokenExp }).then(kontoMerken).catch(err => console.warn('Anmeldung merken', err));
    } else {   // abgelehnt oder ohne Antwort zurück: nicht dauernd wiederholen, erst nach der nächsten Anmeldung per Knopf
      LS.setzen('pause', true);
      rueckkehr = { ok: false, einrichten: !!(weg && weg.einrichten), fehler: (passt && p.get('error')) || 'keine gültige Antwort' };
    }
  })();
  // Bringt der Browser die Seite über „Zurück“ aus dem Zwischenspeicher, sauber neu beginnen
  window.addEventListener('pageshow', ev => { if (ev.persisted && LS.lesen('weg')) location.reload(); });

  const googleErreichbar = () => Promise.race([
    fetch('https://accounts.google.com/gsi/client', { mode: 'no-cors', cache: 'no-store' }).then(() => true, () => false),
    new Promise(res => setTimeout(() => res(false), 4000))]);
  let letzterWeg = 0;
  // Verlässt die Seite. darf(): unmittelbar davor prüfen, ob nichts in Arbeit ist. Ergebnis false = nicht weitergeleitet.
  async function weiterleiten({ einrichten = false, darf = () => true } = {}) {
    if (!einrichten && (!bleibt() || LS.lesen('pause') || Date.now() - letzterWeg < 120000)) return false;
    letzterWeg = Date.now();
    const clientId = (await DB.setting('clientId')) || CONFIG.clientId, konto = await DB.setting('googleKonto');
    if (!clientId || (!einrichten && !konto) || !(await googleErreichbar())) return false;
    if (!darf()) { letzterWeg = 0; return false; }   // gerade in Benutzung: später erneut
    const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    LS.setzen('weg', { state, hash: location.hash, einrichten });
    location.replace('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: clientId, redirect_uri: rueckAdresse(), response_type: 'token', scope: CONFIG.scope, state,
      ...(einrichten ? {} : { prompt: 'none' }), ...(konto ? { login_hint: konto } : {}) }));
    return true;
  }
  async function kontoMerken() {
    if (await DB.setting('googleKonto')) return;
    try {
      const a = await (await fetch(`${API}/about?fields=user(emailAddress)`, { headers: { Authorization: 'Bearer ' + token } })).json();
      if (a.user && a.user.emailAddress) await DB.setting('googleKonto', a.user.emailAddress);
    } catch (_) {}
  }

  function loadGis() {
    if (gisLoaded) return gisLoaded;
    gisLoaded = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = res;
      s.onerror = () => { gisLoaded = null; rej(new Error('Google-Anmeldung nicht erreichbar (kein Netz?)')); };
      document.head.appendChild(s);
    });
    return gisLoaded;
  }

  // Das Token wird bis zum Ablauf (ca. 1 Std.) im Gerät gehalten, damit nicht jeder Abgleich eine Anmeldung auslöst.
  // Das Google-Konto merkt sich die App (login_hint), damit Google die Kontoauswahl überspringen kann.
  async function signIn(interactive = true) {
    if (token && Date.now() < tokenExp - 60000) return token;
    const gespeichert = await DB.setting('googleToken');
    if (gespeichert && Date.now() < gespeichert.exp - 60000) { token = gespeichert.token; tokenExp = gespeichert.exp; return token; }
    const clientId = (await DB.setting('clientId')) || CONFIG.clientId;
    if (!clientId) throw new Error('Keine Client-ID eingetragen (Einstellungen).');
    const konto = await DB.setting('googleKonto');
    await loadGis();
    const anfrage = new Promise((res, rej) => {
      client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: CONFIG.scope,
        ...(konto ? { login_hint: konto, hint: konto } : {}),
        callback: async (r) => {
          if (r.error) { rej(new Error('Anmeldung abgelehnt: ' + r.error)); return; }
          token = r.access_token;
          tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
          await DB.setting('googleToken', { token, exp: tokenExp });
          LS.setzen('pause', null);
          await kontoMerken();
          res(token);
        },
        error_callback: (e) => rej(new Error('Anmeldung abgebrochen: ' + (e && e.type || 'unbekannt')))
      });
      client.requestAccessToken({ prompt: interactive ? '' : 'none' });
    });
    // Stille Anmeldung (ohne Fenster) meldet sich bei Google manchmal nie zurück: nach 8 s aufgeben,
    // sonst bleibt die Arbeitsanzeige stehen.
    if (interactive) return anfrage;
    return Promise.race([anfrage, new Promise((_, rej) => setTimeout(() => rej(new Error('Stille Anmeldung ohne Antwort')), 8000))]);
  }

  // Gültige Anmeldung vorhanden? Fragt nie nach und öffnet kein Fenster.
  async function bereit() {
    if (token && Date.now() < tokenExp - 60000) return true;
    const g = await DB.setting('googleToken');
    if (!g || Date.now() >= g.exp - 60000) return false;
    token = g.token; tokenExp = g.exp; return true;
  }
  // Selbsttätiges Nachladen beim Öffnen: Läuft die Anmeldung ab, bricht es ab, statt ein Anmeldefenster zu öffnen.
  // Eine vom Nutzer ausgelöste Anmeldung (signIn von außen) hebt das auf.
  let nurStill = false;
  const hintergrund = an => { nurStill = an; };
  const anmelden = (interactive = true) => { if (interactive) nurStill = false; return signIn(interactive); };

  async function call(url, opts = {}, retry = true) {
    if (nurStill && !(await bereit())) throw new Error('Google-Anmeldung abgelaufen');
    const t = await signIn(true);
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401 && retry) { token = null; tokenExp = 0; await DB.setting('googleToken', null); return call(url, opts, false); }
    if (!r.ok) {
      let msg = r.status + ' ' + r.statusText;
      try { const j = await r.json(); msg += ': ' + (j.error && j.error.message || ''); } catch (_) {}
      throw new Error('Drive: ' + msg);
    }
    return r;
  }

  const esc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  async function list(q, fields = 'files(id,name,mimeType,modifiedTime)', orderBy) {
    let alle = [], pageToken = '';
    do {
      const p = { q, fields: 'nextPageToken,' + fields, pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' };
      if (orderBy) p.orderBy = orderBy;
      if (pageToken) p.pageToken = pageToken;
      const j = await (await call(API + '/files?' + new URLSearchParams(p))).json();
      alle = alle.concat(j.files || []); pageToken = j.nextPageToken || '';
    } while (pageToken && alle.length < 2000);
    return alle;
  }
  async function meta(fileId, fields = 'id,name,parents,mimeType,webViewLink') {
    return (await call(`${API}/files/${fileId}?fields=${fields}&supportsAllDrives=true`)).json();
  }
  // Google-Dokumente (Docs/Sheets/Slides) als PDF exportieren
  async function exportPdf(fileId) {
    return (await call(`${API}/files/${fileId}/export?mimeType=application/pdf`)).blob();
  }

  async function findFolder(name, parentId) {
    const key = parentId + '/' + name;
    if (cache.has(key)) return cache.get(key);
    const f = await list(`name='${esc(name)}' and '${esc(parentId)}' in parents and mimeType='${FOLDER}' and trashed=false`);
    if (f.length > 1) console.warn('Mehrere Ordner gleichen Namens', name, f);
    const id = f[0] ? f[0].id : null;
    if (id) cache.set(key, id);
    return id;
  }

  async function createFolder(name, parentId) {
    const r = await call(API + '/files?supportsAllDrives=true', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId] })
    });
    const id = (await r.json()).id;
    cache.set(parentId + '/' + name, id);
    return id;
  }

  async function ensureFolder(name, parentId) {
    return (await findFolder(name, parentId)) || createFolder(name, parentId);
  }

  async function findFile(name, parentId) {
    const f = await list(`name='${esc(name)}' and '${esc(parentId)}' in parents and trashed=false`);
    return f[0] || null;
  }

  // Legt eine Datei an oder ersetzt den Inhalt einer vorhandenen (fileId).
  // stand: Änderungszeit der gelesenen Fassung. Liegt in Drive inzwischen eine andere, wird nichts ersetzt (err.konflikt, js/schutz.js).
  // Word-Dateien tragen den Prüfwert ihres Inhalts. Passt er vor dem Ersetzen nicht mehr, wurde die Datei von Hand geändert:
  // Dann bleibt diese Fassung als Kopie daneben liegen.
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  async function upload(name, mime, blob, parentId, fileId, stand) {
    const angaben = fileId ? (name ? { name } : {}) : { name, parents: [parentId] }; let pdf = null;
    if (mime === DOCX) angaben.appProperties = { mgasiSha: [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('') };
    if (fileId && (stand || mime === DOCX)) {
      const da = await meta(fileId, 'id,name,modifiedTime,appProperties,sha256Checksum');
      if (stand && da.modifiedTime !== stand) throw standFehler();
      const sha = mime === DOCX && da.appProperties && da.appProperties.mgasiSha;
      if (sha && da.sha256Checksum && da.sha256Checksum !== sha) await handSichern(da);
      pdf = mime === DOCX && da.appProperties && da.appProperties.mgasiPdf;
    }
    const body = new FormData();
    body.append('metadata', new Blob([JSON.stringify(angaben)], { type: 'application/json' }));
    body.append('file', blob, name || 'datei');
    const url = fileId
      ? `${UP}/files/${fileId}?uploadType=multipart&supportsAllDrives=true&fields=id,modifiedTime`
      : `${UP}/files?uploadType=multipart&supportsAllDrives=true&fields=id,modifiedTime`;
    const r = await call(url, { method: fileId ? 'PATCH' : 'POST', body });
    const j = await r.json();
    selbst.set(j.id, j.modifiedTime);
    if (pdf) await Pdf.erneuern(j.id, pdf);   // zu diesem Word gibt es ein PDF: mit erneuern, damit es nicht veraltet
    return j.id;
  }
  // Vermerk an der Datei (unsichtbar): Word -> zugehöriges PDF
  async function vermerken(fileId, appProperties) {
    const j = await (await call(`${API}/files/${fileId}?fields=id,modifiedTime&supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties }) })).json();
    if (j.modifiedTime) selbst.set(j.id, j.modifiedTime);
  }

  const standFehler = () => Object.assign(new Error('Wurde gerade auf einem anderen Gerät geändert, bitte noch einmal versuchen'), { konflikt: true });
  async function handSichern(da) {
    const name = `${da.name.replace(/\.docx$/i, '')}_von_Hand_geaendert_${new Date().toLocaleString('sv-SE').slice(0, 16).replace(' ', '_').replace(':', '')}.docx`;
    await call(`${API}/files/${da.id}/copy?supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    await Schutz.hinweis(`Word-Datei „${da.name}“`, [`Die Datei war in Drive von Hand geändert. Die App hat sie neu erzeugt, deine Fassung liegt daneben als „${name}“`]);
  }

  // Gemeinsame Listen (eine JSON-Datei in _app für alle Geräte): lesen, ändern, zurückschreiben. Hat ein anderes Gerät dazwischen
  // geschrieben, läuft fn noch einmal auf dem neuen Stand. Zwischen Prüfung und Schreiben bleibt nur der Bruchteil einer Sekunde.
  let frisch = 0;   // beim erneuten Versuch die Änderungszeit direkt an der Datei lesen, die Dateisuche kann einige Sekunden nachhängen
  async function wiederholen(fn) {
    for (let i = 0; ; i++) {
      if (i) frisch++;
      try { return await fn(); }
      catch (err) { if (!err.konflikt || i >= 4) throw err; }
      finally { if (i) frisch--; }
      await new Promise(r => setTimeout(r, 300 * (i + 1) + Math.random() * 400));
    }
  }
  async function listeLesen(name, dir, leer) {
    const f = (await list(`name='${esc(name)}' and '${esc(dir)}' in parents and trashed=false`, 'files(id,modifiedTime)', 'modifiedTime desc'))[0];
    if (!f) return { l: leer, id: null, stand: null };
    const stand = frisch ? (await meta(f.id, 'id,modifiedTime')).modifiedTime : f.modifiedTime;   // vor dem Inhalt
    return { l: await readJson(f.id), id: f.id, stand };
  }
  const listeSchreiben = (name, dir, l, x) => upload(name, 'application/json', new Blob([JSON.stringify(l, null, 2)], { type: 'application/json' }), dir, x.id || undefined, x.stand);

  // Große Dateien (Pläne, Gutachten): fortsetzbarer Upload. Die einfache Übertragung ist laut Google nur bis 5 MB vorgesehen.
  async function uploadGross(name, mime, blob, parentId) {
    if (blob.size <= 5e6) return upload(name, mime, blob, parentId);
    const r = await call(`${UP}/files?uploadType=resumable&supportsAllDrives=true&fields=id,modifiedTime`, { method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime }, body: JSON.stringify({ name, parents: [parentId] }) });
    const ziel = r.headers.get('Location'); if (!ziel) throw new Error('Drive: Upload für große Datei nicht möglich');
    const j = await (await call(ziel, { method: 'PUT', headers: { 'Content-Type': mime }, body: blob })).json();
    selbst.set(j.id, j.modifiedTime);
    return j.id;
  }

  // ---------- Änderungsprüfung ----------
  // Eine einzige kleine Anfrage meldet, welche Dateien sich seit dem gemerkten Punkt geändert haben (Drive Changes API).
  // Von diesem Gerät selbst hochgeladene Stände sind mit „selbst“ gekennzeichnet.
  const selbst = new Map();
  async function aenderungsPunkt() { return (await (await call(`${API}/changes/startPageToken?supportsAllDrives=true`)).json()).startPageToken; }
  // liefert { punkt, dateien:[{id, name, ordner, selbst}] } oder null, wenn der Punkt nicht mehr gilt oder zu viel aufgelaufen ist
  async function aenderungen(punkt) {
    const dateien = [];
    for (let seite = 0; seite < 5; seite++) {
      const p = { pageToken: punkt, pageSize: '1000', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', fields: 'nextPageToken,newStartPageToken,changes(fileId,file(name,mimeType,modifiedTime))' };
      let j;
      try { j = await (await call(`${API}/changes?${new URLSearchParams(p)}`)).json(); }
      catch (err) { if (/Drive: (400|404|410)/.test(err.message)) return null; throw err; }
      for (const c of j.changes || []) if (c.file) dateien.push({ id: c.fileId, name: c.file.name || '', ordner: c.file.mimeType === FOLDER, selbst: !!c.file.modifiedTime && selbst.get(c.fileId) === c.file.modifiedTime });
      if (j.newStartPageToken) return { punkt: j.newStartPageToken, dateien };
      punkt = j.nextPageToken;
    }
    return null;
  }

  async function readJson(fileId) {
    return (await call(`${API}/files/${fileId}?alt=media&supportsAllDrives=true`)).json();
  }

  async function blob(fileId) {
    return (await call(`${API}/files/${fileId}?alt=media&supportsAllDrives=true`)).blob();
  }

  async function parents(fileId) {
    return ((await (await call(`${API}/files/${fileId}?fields=parents&supportsAllDrives=true`)).json()).parents || [])[0] || null;
  }
  // true, wenn die Datei/der Ordner existiert und nicht im Papierkorb liegt
  async function aktiv(fileId) {
    try {
      const r = await (await call(`${API}/files/${fileId}?fields=trashed&supportsAllDrives=true`)).json();
      return !r.trashed;
    } catch (e) { if (/404/.test(e.message)) return false; throw e; }
  }
  // PDF aus einer Word-Datei über eine vorübergehende Google-Docs-Kopie (Ordner tmpParent). Die Kopie wird danach
  // in den Papierkorb gelegt (nicht endgültig gelöscht); sie ist nur für die Umwandlung entstanden.
  async function pdfAusWord(fileId, tmpParent) {
    const r = await call(`${API}/files/${fileId}/copy?supportsAllDrives=true`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'tmp_pdf_' + Date.now(), mimeType: 'application/vnd.google-apps.document', parents: [tmpParent] })
    });
    const tmp = (await r.json()).id;
    try { return await exportPdf(tmp); }
    finally {
      try { await call(`${API}/files/${tmp}?supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }); }
      catch (err) { console.warn('Umwandlungskopie nicht in den Papierkorb gelegt', err); }
    }
  }
  function cacheLeeren() { cache.clear(); }
  return { bleibt, bleibenAus, weiterleiten, rueckAdresse, get rueckkehr() { return rueckkehr; }, aenderungsPunkt, aenderungen, signIn: anmelden, bereit, hintergrund, parents, aktiv, meta, exportPdf, pdfAusWord, vermerken, cacheLeeren, list, findFolder, createFolder, ensureFolder, findFile, upload, uploadGross, wiederholen, listeLesen, listeSchreiben, standNach: id => selbst.get(id), readJson, blob, esc,
    get angemeldet() { return !!token && Date.now() < tokenExp; } };
})();
