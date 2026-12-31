// Betreuungsnachweis (ASD-Vorlage „Bestätigung der Beratungs-/Betreuungstätigkeit im Sinne der §§ 3, 6 ASiG“), nur ASD-Kunden.
// Ablauf: aus dem Kundenstamm vorbefüllen, vor Ort ergänzen, Kunde unterschreibt mit dem Finger, Marcos hinterlegte Unterschrift
// wird eingesetzt. Beim Abgleich entsteht das Word (PDF auf Wunsch, js/pdf.js) in <Kundenordner>/020_Betreuungsnachweise/<Datum>/.
// Pflicht beim Erstbesuch (Marco 21.12.2026), bei weiteren Besuchen möglich. Die App versendet nichts und schreibt nie nach myASI.
// Vorlage und Unterschrift liegen in Drive myASI/_Module/05_Betreuungsnachweis/10_Vorlagen (nicht im öffentlichen Repo).
const Bn = (() => {
  let api;
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const PFAD = ['_Module', '05_Betreuungsnachweis', '10_Vorlagen'];
  const VORLAGE = 'Betreuungsnachweis_Vorlage.docx';
  const SIFA = 'Unterschrift_SiFa.png';
  const LISTE = 'betreuungsnachweise.json';
  const FORMAT = 'mg-asi-nachweise/1';
  const ORDNER = '020_Betreuungsnachweise';
  const FREI = '_____________________';

  // Kästchen der Vorlage (Namen in der Vorlage = k). ebene 1 = eingerückt.
  const KOPF = [{ k: 'st6', t: 'Sicherheitstechnik (§ 6 ASiG)' }, { k: 'am3', t: 'Arbeitsmedizin (§ 3 ASiG)' }];
  const SPALTEN = [{ k: 'kopf_st', t: 'Spalte Sicherheitstechnik' }, { k: 'kopf_gn', t: 'Spalte Gesprächsnotiz' }];
  const TAETIG = [
    { k: 'beratung', t: 'Beratung' }, { k: 'begehung', t: 'Betriebsbegehung' }, { k: 'gfb', t: 'Gefährdungsbeurteilung' },
    { k: 'unfall', t: 'Unfalluntersuchungen' }, { k: 'psa', t: 'Körperschutzmittel (technisch)' }, { k: 'schulung', t: 'Schulungen' },
    { k: 'sch_betr', t: 'Betriebliche Themen', e: 1 }, { k: 'sch_sibe', t: 'Sicherheitsbeauftragtenschulung', e: 1 }, { k: 'sch_ul', t: 'Themen gemäß Unterweisungsliste', e: 1 },
    { k: 'unterw', t: 'Sicherheitstechnische Unterweisung' },
    { k: 'uw_gefahr', t: 'Gefährdungen am Arbeitsplatz', e: 1 }, { k: 'uw_heben', t: 'Heben und Tragen', e: 1 }, { k: 'uw_verkehr', t: 'Verkehrssicherheit/Unfallschwerpunkt', e: 1 },
    { k: 'uw_sachkunde', t: 'Sachkunde und Betriebssicherheit', e: 1 }, { k: 'uw_unfall', t: 'Arbeitsunfallschwerpunkte', e: 1 }, { k: 'uw_sitzen', t: 'Sitzen und richtige Sitzeinstellungen', e: 1 },
    { k: 'uw_ueberfall', t: 'Verhalten bei Überfällen', e: 1 }, { k: 'uw_ul', t: 'Themen gemäß Unterweisungsliste', e: 1 }, { k: 'uw_frei', t: 'weiteres Thema', e: 1, frei: 'uw_frei' },
    { k: 'asa', t: 'Arbeitsschutzausschusssitzung (ASA)' }, { k: 'wirksam', t: 'Überprüfung von Maßnahmen auf ihre Wirksamkeit' },
    { k: 'frei1', t: 'weitere Tätigkeit', frei: 'frei1' }, { k: 'frei2', t: 'weitere Tätigkeit', frei: 'frei2' }
  ];
  const FELDER = [
    { k: 'asdNr', t: 'ASD-Nr.', bm: 'F_ASD_NR' }, { k: 'firma', t: 'Firma', bm: 'F_FIRMA' }, { k: 'strasse', t: 'Straße', bm: 'F_STRASSE' },
    { k: 'plzort', t: 'PLZ / Ort', bm: 'F_PLZORT' }, { k: 'telefon', t: 'Telefon', bm: 'F_TELEFON', typ: 'tel' }, { k: 'handy', t: 'Handy', bm: 'F_HANDY', typ: 'tel' },
    { k: 'email', t: 'E-Mail', bm: 'F_EMAIL', typ: 'email' }, { k: 'internet', t: 'Internet', bm: 'F_INTERNET' }, { k: 'gewerbe', t: 'Gewerbezweig', bm: 'F_GEWERBE' },
    { k: 'teilnehmer', t: 'Teilnehmer', bm: 'F_TEILNEHMER' }
  ];
  const STATUS = { entwurf: 'Entwurf', unterschrieben: 'unterschrieben, wartet auf Abgleich', synchronisiert: 'in Drive' };
  const e = s => api.e(s);
  const san = s => String(s || '').replace(/[\/\\:*?"<>|]/g, '_').trim();
  const hhmm = d => (d || new Date()).toTimeString().slice(0, 5);
  const platzhalterMail = m => /@svg-bremen\.de$/i.test(String(m || '').trim());

  // ---------- Vorlage und Unterschrift aus Drive (im Gerät zwischengespeichert, offline nutzbar) ----------
  async function vorlagenOrdner() {
    let id = CONFIG.rootFolderId;
    for (const n of PFAD) { id = await Drive.findFolder(n, id); if (!id) return null; }
    return id;
  }
  async function vorlageLaden(pruefen) {
    const c = await DB.setting('bnVorlage');
    if (c && !pruefen) return c;
    if (!navigator.onLine) return c || null;
    const dir = await vorlagenOrdner();
    if (!dir) return c || null;
    const fs = await Drive.list(`'${dir}' in parents and trashed=false`, 'files(id,name,modifiedTime)');
    const v = fs.find(f => f.name === VORLAGE), s = fs.find(f => f.name === SIFA);
    if (!v) return c || null;
    if (c && c.vId === v.id && c.vMod === v.modifiedTime && (!s || (c.sId === s.id && c.sMod === s.modifiedTime))) return c;
    const neu = { vId: v.id, vMod: v.modifiedTime, vorlage: await Drive.blob(v.id), geladen: new Date().toISOString() };
    if (s) Object.assign(neu, { sId: s.id, sMod: s.modifiedTime, sifa: await Drive.blob(s.id) });
    await DB.setting('bnVorlage', neu);
    return neu;
  }

  // ---------- Übersicht aller Nachweise (alle Geräte): myASI/_app/betreuungsnachweise.json ----------
  async function liste() { return (await DB.setting('bnListe')) || { format: FORMAT, eintraege: [], altbestand: [] }; }
  async function vorhanden(k) {
    const l = await liste(), lokal = await DB.byIndex('nachweise', 'kunde', k.id);
    const merk = (await DB.setting('bnAltNeu')) || [];
    return {
      lokal, drive: l.eintraege.filter(x => x.kunde === k.id && !lokal.some(n => n.id === x.id)),
      alt: l.altbestand.includes(k.id) || merk.includes(k.id)
    };
  }
  // true, wenn beim Kunden noch kein Betreuungsnachweis vorliegt und der Erstbesuch nicht schon vor der App war
  async function fehlt(k) {
    if (!k || k.typ !== 'asd') return false;
    const v = await vorhanden(k);
    return !v.alt && !v.drive.length && !v.lokal.some(n => n.status !== 'entwurf' && n.sig);
  }

  // ---------- Vorbefüllung ----------
  function adresse(k) {
    let strasse = String(k.anschrift || '').trim(), plzort = [k.plz, k.ort].filter(Boolean).join(' ');
    const m = strasse.match(/^(.*?),\s*(\d{5}\s+.+)$/);
    if (m) { strasse = m[1]; if (!k.plz) plzort = m[2]; }
    return { strasse, plzort };
  }
  async function neu(kundeId, besuchId) {
    const k = await DB.get('kunden', kundeId);
    if (!k || k.typ !== 'asd') throw new Error('Betreuungsnachweis gibt es nur für ASD-Kunden.');
    const b = besuchId ? await DB.get('besuche', besuchId) : null;
    const a = adresse(k);
    const erst = await fehlt(k);
    const n = {
      id: DB.id('bn'), kundeId, besuchId: besuchId || null, status: 'entwurf', erstbesuch: erst,
      datum: b ? b.datum : new Date().toLocaleDateString('sv-SE'), beginn: b && b.beginn ? hhmm(new Date(b.beginn)) : hhmm(),
      f: { asdNr: k.nr || '', firma: k.name || '', strasse: a.strasse, plzort: a.plzort, telefon: k.telefon || '', handy: '',
        email: platzhalterMail(k.email) ? '' : (k.email || ''), internet: '', gewerbe: k.branche || '', teilnehmer: b ? (b.teilnehmer || '') : '' },
      cb: { st6: true, kopf_st: true, beratung: true, begehung: !!b }, frei: {}, notiz: '', kundeName: '',
      hinweise: platzhalterMail(k.email) ? ['In myASI steht als Kunden-E-Mail die SVG-Adresse (Platzhalter). Nicht übernommen.'] : [],
      erstellt: new Date().toISOString()
    };
    await DB.put('nachweise', n);
    return n;
  }
  const luecken = n => [!(n.f.firma || '').trim() && { s: 'P', t: 'Firma', z: '[data-bnf="firma"]' },
    !TAETIG.some(x => n.cb[x.k]) && !(n.notiz || '').trim() && { s: 'P', t: 'Mindestens eine Tätigkeit oder eine Notiz', z: '#bnTaetig' },
    !n.sig && { s: 'P', t: 'Unterschrift des Kunden', z: '#bnSigFeld' }].filter(Boolean);
  const stand = n => n.status === 'unterschrieben' && !n.sig ? 'ohne Unterschrift, wartet auf Abgleich' : STATUS[n.status];
  // Was der Kunde unterschreibt. Ändert es sich danach, gilt die Unterschrift nicht mehr (wie js/unterschrift.js). Der Name zählt nicht dazu.
  const inhalt = n => JSON.stringify([n.datum, n.beginn, !!n.erstbesuch, n.f, Object.keys(n.cb).filter(k => n.cb[k]).sort(), n.frei, n.notiz]);
  // Änderungen nacheinander speichern (schnelle Eingaben würden sich sonst gegenseitig überschreiben)
  let kette = Promise.resolve();
  function aendern(id, fn) {
    const lauf = kette.then(async () => {
      const n = await DB.get('nachweise', id);
      if (!n) throw new Error('Betreuungsnachweis nicht gefunden.');
      const vorher = inhalt(n), sig = n.sig;
      fn(n); n.geaendert = new Date().toISOString();
      const weg = sig && n.sig === sig && n.status === 'entwurf' && inhalt(n) !== vorher;
      if (weg) { n.sig = null; n.sigAm = null; }
      await DB.put('nachweise', n);
      if (weg) { api.toast('Inhalt geändert: Die Unterschrift des Kunden wurde verworfen, bitte neu einholen.', 6000); setTimeout(() => api.render(), 0); }
      return n;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }

  // ---------- Ansichten ----------
  const views = {
    async bn(arg) {
      if (arg.startsWith('neu~')) {
        const [, kid, bid] = arg.split('~');
        const n = await neu(kid, bid);
        location.replace('#bn/' + n.id);
        return '<p class="mut">Wird angelegt …</p>';
      }
      const n = await DB.get('nachweise', arg);
      if (!n) return '<p>Betreuungsnachweis nicht gefunden.</p>';
      const k = await DB.get('kunden', n.kundeId) || {};
      const zu = n.status !== 'entwurf';
      const dis = zu ? 'disabled' : '';
      const v = await DB.setting('bnVorlage');
      const kontakte = (k.ansprechListe || []).filter(p => p.name);
      const cb = (x) => `<label class="chk" ${x.e ? 'style="margin-left:22px"' : ''}><input type="checkbox" data-bncb="${x.k}" ${n.cb[x.k] ? 'checked' : ''} ${dis}> ${e(x.t)}</label>
        ${x.frei ? `<input type="text" data-bnfrei="${x.frei}" value="${e(n.frei[x.frei] || '')}" placeholder="Bezeichnung" ${n.cb[x.k] ? '' : 'hidden'} ${dis} ${x.e ? 'style="margin-left:22px;width:calc(100% - 22px)"' : ''}>` : ''}`;
      const feld = x => `<label class="f"><span>${e(x.t)}</span><input ${x.k === 'firma' ? 'data-pf="P"' : ''} type="${x.typ || 'text'}" data-bnf="${x.k}" value="${e(n.f[x.k] || '')}" ${x.k === 'teilnehmer' && kontakte.length ? 'list="bnKontakte"' : ''} ${dis}></label>`;
      return `<h2>Betreuungsnachweis</h2>
        <p class="mut">${e(k.name || '')} · ASD-Kunde ${e(k.nr || '')}</p>
        <div class="card">
          <div class="row"><span class="badge ${n.status === 'synchronisiert' ? 'ok' : ''}">${stand(n)}</span>${Pflicht.badge(n)}${n.erstbesuch ? '<span class="badge">Erstbesuch</span>' : ''}</div>
          ${!v ? `<div class="hint">Die Vorlage ist noch nicht im Gerät. Mit Netz einmal „Vorlage laden“ drücken, danach geht alles auch offline.
            <br><button type="button" class="btn" data-act="bnVorlage" style="margin-top:6px">Vorlage laden</button></div>` : ''}
          ${(n.hinweise || []).map(h => `<div class="hint">${e(h)}</div>`).join('')}
          <div class="row" style="margin-top:10px">
            <label class="f grow"><span>Datum</span><input type="date" data-pf="P" data-bnd="datum" value="${e(n.datum)}" ${dis}></label>
            <label class="f grow"><span>Beginn</span><input type="time" data-bnd="beginn" value="${e(n.beginn || '')}" ${dis}></label>
          </div>
          <label class="chk"><input type="checkbox" data-bnd="erstbesuch" ${n.erstbesuch ? 'checked' : ''} ${dis}> Erstbesuch</label>
        </div>
        <h3>Kundendaten</h3>
        <div class="card">${FELDER.map(feld).join('')}
          ${kontakte.length ? `<datalist id="bnKontakte">${kontakte.map(p => `<option value="${e(p.name)}">${e(p.funktion || '')}</option>`).join('')}</datalist>
            <p class="mut">Teilnehmer: Vorschläge aus den Ansprechpartnern in myASI. Handy und E-Mail werden aus dem gewählten Ansprechpartner ergänzt, wenn die Felder leer sind.</p>` : ''}
          <p class="mut">Änderungen gelten nur für diesen Nachweis, der Kundenstamm und myASI bleiben unverändert.</p>
        </div>
        <h3>Tätigkeit</h3>
        <div class="card">${KOPF.map(cb).join('')}<hr>${SPALTEN.map(cb).join('')}<hr><div id="bnTaetig" ${zu || (n.notiz || '').trim() ? '' : 'data-pf="P"'}>${TAETIG.map(cb).join('')}</div></div>
        <h3>Gesprächsnotiz</h3>
        <div class="card"><textarea data-bnd="notiz" rows="7" ${dis} placeholder="Kurz halten: Die Vorlage hat Platz für etwa 15 Zeilen.">${e(n.notiz || '')}</textarea>
          <p class="mut" id="bnNotizInfo">${notizInfo(n.notiz)}</p></div>
        <h3>Unterschriften</h3>
        <div class="card">
          <p>SiFa: ${v && v.sifa ? 'hinterlegte Unterschrift wird eingesetzt.' : '<span class="badge warn">keine hinterlegte Unterschrift gefunden</span> (Drive: myASI/' + PFAD.join('/') + '/' + SIFA + ')'}</p>
          <label class="f"><span>Name des Unterzeichners (Kunde), in Druckschrift</span><input type="text" data-bnd="kundeName" value="${e(n.kundeName || '')}" ${dis}></label>
          ${n.sig ? `<p>Kunde: unterschrieben ${n.sigAm ? 'am ' + new Date(n.sigAm).toLocaleString('de-DE') : ''}</p><img class="bn-sig" data-bnsig="${e(n.id)}" alt="Unterschrift des Kunden">` : ''}
          ${n.status === 'entwurf' ? `${n.sig ? `<p><button type="button" class="btn" data-act="bnSig" data-id="${e(n.id)}">Unterschrift neu einholen</button> <button type="button" class="btn" data-act="bnSigWeg" data-id="${e(n.id)}">Unterschrift verwerfen</button></p>`
              : `<p id="bnSigFeld" data-pf="P" data-pfleer="1"><button type="button" class="btn ye" data-act="bnSig" data-id="${e(n.id)}">1. Kunde unterschreiben lassen</button></p>`}
            <p><button type="button" class="btn ${n.sig ? 'ye' : ''}" data-act="bnUnterschrift" data-id="${e(n.id)}">${n.sig ? '2. ' : ''}Speichern &amp; abgleichen</button></p>
            <p class="mut">Ablauf: zuerst die Unterschrift des Kunden einholen, danach „Speichern &amp; abgleichen“. Hochgeladen wird nur dieser Nachweis. Nach dem Speichern ist der Inhalt gesperrt; ändert sich vorher noch etwas, wird die Unterschrift verworfen und muss neu eingeholt werden.</p>`
            : `<p><button type="button" class="btn" data-act="bnOeffnen" data-id="${e(n.id)}">${n.sig ? 'Unterschrift verwerfen und bearbeiten' : 'Wieder bearbeiten'}</button></p>
              ${n.status === 'synchronisiert' ? `<p><button type="button" class="btn" data-act="bnNeu" data-id="${e(n.id)}">Word neu erzeugen (gleicher Inhalt, aktuelle Vorlage)</button></p>` : ''}`}
        </div>
        ${n.ablage ? `<div class="card"><p>Ablage: ${e(n.ablage.pfad)}</p>${n.driveId ? `<p><a class="btn" href="https://drive.google.com/file/d/${e(n.driveId)}/view" target="_blank" rel="noopener">Word in Drive</a> ${Pdf.knopf(n.driveId, n.pdfId)}${n.pdfId ? ` <a class="btn" href="https://drive.google.com/file/d/${e(n.pdfId)}/view" target="_blank" rel="noopener">PDF in Drive</a>` : ''}</p>` : ''}
          ${n.pdfFehler ? `<p><span class="badge warn">PDF nicht erzeugt</span> ${e(n.pdfFehler)}. Das Word ist in Drive.</p>` : ''}</div>` : ''}
        <p>
          <button type="button" class="btn" data-act="bnWord" data-id="${e(n.id)}" ${v ? '' : 'disabled'}>Word-Vorschau herunterladen</button>
          ${Vorgang.wegKnopf('bnLoeschen', n.id, 'Aus der App entfernen', 'style="margin-left:8px"')}
        </p>
        <p class="mut">Die App versendet nichts. Weitergabe an Kunde und BG Verkehr erst nach deiner Kontrolle der Datei in Drive.</p>`;
    }
  };
  function notizInfo(t) {
    const z = zeilen(t || '').length;
    return z ? `ca. ${z} Zeile(n) in der Vorlage${z > 15 ? ', <b>passt evtl. nicht mehr auf eine Seite</b>' : ''}.` : 'Leer: In der Vorlage bleiben die Schreiblinien stehen.';
  }
  // Notiz grob in Zeilen der Notizspalte (ca. 42 Zeichen) umrechnen, nur für die Platzanzeige
  function zeilen(t) {
    const out = [];
    String(t || '').replace(/\r/g, '').split('\n').forEach(abs => {
      let z = '';
      for (const w of abs.split(/\s+/).filter(Boolean)) {
        if ((z + ' ' + w).trim().length > 42 && z) { out.push(z); z = w; } else z = (z + ' ' + w).trim();
      }
      out.push(z);
    });
    while (out.length && !out[out.length - 1]) out.pop();
    return out;
  }

  // Abschnitt im Kundendetail (nur ASD)
  async function kundenBlock(k) {
    if (!k || k.typ !== 'asd') return '';
    const v = await vorhanden(k);
    const f = await fehlt(k);
    // Entfernte Nachweise fehlen nur in dieser Liste; für „Erstbesuch: fehlt“ zählen sie weiter
    const aus = await Desktop.entfernt('nachweise');
    v.lokal = v.lokal.filter(x => x.status !== 'synchronisiert' || !aus.has(x.id)); v.drive = v.drive.filter(x => !aus.has(x.id));
    const n = v.lokal.length + v.drive.length;
    return `<details class="card" id="kBn" ${f ? 'open' : ''}><summary class="btn"><b>Betreuungsnachweise (${n})</b>${f ? ' <span class="badge warn">Erstbesuch: fehlt</span>' : ''}</summary>
      ${f ? `<div class="hint">Für diesen Kunden liegt noch kein Betreuungsnachweis vor. Beim Erstbesuch ist er Pflicht.
        <br><button type="button" class="btn" data-act="bnAlt" data-id="${e(k.id)}" style="margin-top:6px">Erstbesuch war schon vor der App</button></div>` : ''}
      <div class="list card">${[...v.lokal.sort((a, b) => b.datum.localeCompare(a.datum)).map(x => `<div class="lrow"><a href="#bn/${e(x.id)}"><span class="grow">${api.datumDE(x.datum)} ${e(x.beginn || '')}${x.erstbesuch ? ' · Erstbesuch' : ''}</span><span class="badge ${x.status === 'synchronisiert' ? 'ok' : ''}">${STATUS[x.status]}</span></a>${Vorgang.wegKnopf('bnLoeschen', x.id)}</div>`),
        ...v.drive.map(x => `<div class="lrow"><a href="https://drive.google.com/file/d/${e(x.driveId)}/view" target="_blank" rel="noopener"><span class="grow">${api.datumDE(x.datum)} ${e(x.beginn || '')}${x.erstbesuch ? ' · Erstbesuch' : ''}</span><span class="badge ok">in Drive ↗</span></a>${Vorgang.wegKnopf('bnLoeschen', x.id)}</div>`)].join('') || '<span class="mut">keine</span>'}</div>
      <p><a class="btn pri" href="#bn/neu~${e(k.id)}">Neuer Betreuungsnachweis</a></p>
    </details>`;
  }
  // Hinweis in der Begehung (ASD-Kunde ohne Nachweis)
  async function besuchHinweis(b, k) {
    if (!k || k.typ !== 'asd') return '';
    const eigen = (await DB.byIndex('nachweise', 'kunde', k.id)).filter(n => n.besuchId === b.id);
    if (eigen.length) return `<div class="card"><b>Betreuungsnachweis zu diesem Besuch:</b> ${eigen.map(n => `<a href="#bn/${e(n.id)}">${stand(n)}</a> ${Pflicht.badge(n)}`).join(', ')}</div>`;
    const f = await fehlt(k);
    return `<div class="${f ? 'hint' : 'card'}">${f ? '<b>Erstbesuch:</b> Für diesen Kunden fehlt noch der Betreuungsnachweis (Pflicht).' : 'Betreuungsnachweis zu diesem Besuch (optional).'}
      <br><a class="btn ${f ? 'ye' : ''}" href="#bn/neu~${e(k.id)}~${e(b.id)}" style="margin-top:6px">Betreuungsnachweis ausfüllen</a></div>`;
  }

  // ---------- Unterschriftenfeld (Vollbild, Finger oder Stift) ----------
  function unterschreiben(n, k) {
    const taet = TAETIG.filter(x => n.cb[x.k]).map(x => x.frei ? (n.frei[x.frei] || x.t) : x.t);
    return pad(`<b>Bestätigung der Betreuungstätigkeit</b> · ${e(n.f.firma)} · ${api.datumDE(n.datum)} ${e(n.beginn || '')}<br>
        <span>${e(taet.join(', ') || 'keine Tätigkeit angekreuzt')}</span>`, `Unterschrift (Kunde)${n.kundeName ? ': ' + e(n.kundeName) : ''}`);
  }
  // Allgemeines Unterschriftenfeld (auch für Regal- und Leiterprüfung). kopf und linie sind bereits maskiertes HTML.
  function pad(kopf, linie) {
    return new Promise((fertig) => {
      const ov = document.createElement('div');
      ov.className = 'bn-pad';
      ov.innerHTML = `<div class="bn-pad-kopf">${kopf}</div>
        <canvas></canvas><div class="bn-pad-linie">${linie}</div>
        <div class="bn-pad-knoepfe"><button type="button" class="btn" data-x="ab">Abbrechen</button><button type="button" class="btn" data-x="neu">Löschen</button><button type="button" class="btn pri" data-x="ok">Übernehmen</button></div>`;
      document.body.appendChild(ov);
      const cv = ov.querySelector('canvas'), ctx = cv.getContext('2d');
      let striche = [], akt = null;
      const dpr = window.devicePixelRatio || 1;
      function groesse() {
        const r = cv.getBoundingClientRect();
        cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
        zeichnen();
      }
      function zeichnen() {
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.strokeStyle = '#14286e'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 2.6;
        for (const s of striche) { ctx.beginPath(); s.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); if (s.length === 1) ctx.lineTo(s[0].x + 0.1, s[0].y); ctx.stroke(); }
      }
      const pos = ev => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
      cv.addEventListener('pointerdown', ev => { ev.preventDefault(); cv.setPointerCapture(ev.pointerId); akt = [pos(ev)]; striche.push(akt); zeichnen(); });
      cv.addEventListener('pointermove', ev => { if (!akt) return; ev.preventDefault(); (ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev]).forEach(x => akt.push(pos(x))); zeichnen(); });
      const ende = () => { akt = null; };
      cv.addEventListener('pointerup', ende); cv.addEventListener('pointercancel', ende);
      window.addEventListener('resize', groesse);
      // Querformat versuchen (Android: nur im Vollbild möglich); scheitert still
      try { (document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen() : Promise.reject()).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {}); } catch (_) {}
      requestAnimationFrame(groesse);
      function schliessen(blob) {
        window.removeEventListener('resize', groesse);
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        ov.remove(); fertig(blob);
      }
      ov.addEventListener('click', async ev => {
        const x = ev.target.closest('[data-x]'); if (!x) return;
        if (x.dataset.x === 'ab') return schliessen(null);
        if (x.dataset.x === 'neu') { striche = []; zeichnen(); return; }
        const pkt = striche.flat();
        if (pkt.length < 8) { api.toast('Bitte zuerst unterschreiben.'); return; }
        schliessen(await alsPng(striche));
      });
    });
  }
  // Striche auf den benutzten Bereich zuschneiden, transparenter Hintergrund, höchstens 900 x 300 px
  async function alsPng(striche) {
    const p = striche.flat();
    const x0 = Math.min(...p.map(q => q.x)), x1 = Math.max(...p.map(q => q.x)), y0 = Math.min(...p.map(q => q.y)), y1 = Math.max(...p.map(q => q.y));
    const rand = 8, bw = x1 - x0 + 2 * rand, bh = y1 - y0 + 2 * rand;
    const f = Math.min(900 / bw, 300 / bh, 3);
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bw * f)); c.height = Math.max(1, Math.round(bh * f));
    const g = c.getContext('2d');
    g.scale(f, f); g.translate(rand - x0, rand - y0);
    g.strokeStyle = '#14286e'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 2.6;
    for (const s of striche) { g.beginPath(); s.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); if (s.length === 1) g.lineTo(s[0].x + 0.1, s[0].y); g.stroke(); }
    return new Promise(res => c.toBlob(res, 'image/png'));
  }

  // ---------- Word erzeugen ----------
  const kids = (el, name) => [...el.childNodes].filter(c => c.nodeType === 1 && c.namespaceURI === W && c.localName === name);
  function wertRun(doc, vorbild, text, fett) {
    const r = doc.createElementNS(W, 'w:r');
    const rpr = vorbild && (vorbild.localName === 'r' ? kids(vorbild, 'rPr')[0] : vorbild);
    const c = doc.createElementNS(W, 'w:rPr');
    if (rpr) for (const ch of [...rpr.childNodes]) if (ch.nodeType === 1 && !['b', 'bCs', 'u', 'i', 'iCs'].includes(ch.localName)) c.appendChild(ch.cloneNode(true));
    if (!kids(c, 'rFonts').length) {   // ohne Vorgabe sonst Times New Roman
      const f = doc.createElementNS(W, 'w:rFonts'); ['ascii', 'hAnsi', 'cs'].forEach(x => f.setAttributeNS(W, 'w:' + x, 'Arial')); c.insertBefore(f, c.firstChild);
    }
    if (fett) c.appendChild(doc.createElementNS(W, 'w:b'));
    r.appendChild(c);
    const t = doc.createElementNS(W, 'w:t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = text;
    r.appendChild(t);
    return r;
  }
  function marke(doc, name) {
    return [...doc.getElementsByTagNameNS(W, 'bookmarkStart')].find(b => b.getAttributeNS(W, 'name') === name) || null;
  }
  function vorbildFuer(bm) {
    let n = bm.previousSibling;
    while (n && !(n.nodeType === 1 && n.localName === 'r')) n = n.previousSibling;
    if (n) return n;
    n = bm.nextSibling;
    while (n && !(n.nodeType === 1 && n.localName === 'r')) n = n.nextSibling;
    if (n) return n;
    const ppr = bm.parentNode && kids(bm.parentNode, 'pPr')[0];
    return ppr ? kids(ppr, 'rPr')[0] || null : null;
  }
  function textEin(doc, name, text) {
    const bm = marke(doc, name);
    if (!bm) throw new Error(`Vorlage passt nicht: Textmarke ${name} fehlt.`);
    if (!text) return;
    const r = wertRun(doc, vorbildFuer(bm), text);
    bm.parentNode.insertBefore(r, bm.nextSibling);
  }
  // Text, den eine Textmarke umschließt (Unterstriche), durch den Wert ersetzen
  function bereichErsetzen(doc, name, text) {
    const bm = marke(doc, name);
    if (!bm) throw new Error(`Vorlage passt nicht: Textmarke ${name} fehlt.`);
    if (!text) return;
    const id = bm.getAttributeNS(W, 'id');
    let n = bm.nextSibling, erst = true;
    while (n && !(n.nodeType === 1 && n.localName === 'bookmarkEnd' && n.getAttributeNS(W, 'id') === id)) {
      if (n.nodeType === 1 && n.localName === 'r') for (const t of n.getElementsByTagNameNS(W, 't')) { t.textContent = erst ? text : ''; erst = false; }
      n = n.nextSibling;
    }
  }
  function notizEin(doc, text) {
    const bm = marke(doc, 'F_NOTIZ');
    if (!bm) throw new Error('Vorlage passt nicht: Textmarke F_NOTIZ fehlt.');
    const z = String(text || '').replace(/\r/g, '').split('\n');   // Word bricht selbst um, nur Absätze des Textes übernehmen
    while (z.length && !z[z.length - 1].trim()) z.pop();
    if (!z.length) return;
    const p = bm.parentNode;
    const ppr = kids(p, 'pPr')[0];
    if (ppr) {   // normaler Zeilenabstand statt Schreiblinien
      const sp = kids(ppr, 'spacing')[0] || ppr.appendChild(doc.createElementNS(W, 'w:spacing'));
      sp.setAttributeNS(W, 'w:line', '264'); sp.setAttributeNS(W, 'w:lineRule', 'auto'); sp.setAttributeNS(W, 'w:before', '0'); sp.setAttributeNS(W, 'w:after', '0');
    }
    const vorbild = kids(p, 'r')[0];
    kids(p, 'r').forEach(r => r.remove());
    kids(p, 'pPr').forEach(pp => kids(pp, 'tabs').forEach(t => t.remove()));
    // weitere Schreiblinien-Absätze in derselben Zelle entfernen (Vorlage ab 0.6.16)
    let tc = p.parentNode; while (tc && tc.localName !== 'tc') tc = tc.parentNode;
    if (tc) kids(tc, 'p').forEach(x => { if (x !== p && ![...x.getElementsByTagNameNS(W, 't')].some(t => t.textContent.trim())) x.remove(); });
    const end = [...p.childNodes].find(c => c.nodeType === 1 && c.localName === 'bookmarkEnd');
    z.forEach((zeile, i) => {
      if (i) { const br = doc.createElementNS(W, 'w:r'); br.appendChild(doc.createElementNS(W, 'w:br')); p.insertBefore(br, end || null); }
      p.insertBefore(wertRun(doc, vorbild, zeile), end || null);
    });
  }
  function kaestchen(doc, cb) {
    const namen = new Set();
    for (const ff of doc.getElementsByTagNameNS(W, 'ffData')) {
      const nm = kids(ff, 'name')[0], box = kids(ff, 'checkBox')[0];
      if (!nm || !box) continue;
      const k = nm.getAttributeNS(W, 'val'); namen.add(k);
      kids(box, 'checked').forEach(c => c.remove());
      kids(box, 'default').forEach(c => c.remove());
      const d = doc.createElementNS(W, 'w:default'); d.setAttributeNS(W, 'w:val', '0'); box.appendChild(d);
      if (cb[k]) { const c = doc.createElementNS(W, 'w:checked'); c.setAttributeNS(W, 'w:val', '1'); box.appendChild(c); }
    }
    const fehlen = [...KOPF, ...SPALTEN, ...TAETIG].map(x => x.k).filter(k => !namen.has(k));
    if (fehlen.length) throw new Error('Vorlage passt nicht: Kästchen fehlen (' + fehlen.join(', ') + ').');
  }
  // Textstück mit eingebetteter Grafik (inline), Maße in EMU; auch für die Unterschriften im ASA-Protokoll
  const bildRun = (name, relId, nr, cx, cy) => `<w:r xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${9000 + nr}" name="${name}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${9000 + nr}" name="${name}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  // Bild an der Textmarke
  function bildEin(doc, name, relId, nr, bw, bh, maxB, maxH) {
    const bm = marke(doc, name);
    if (!bm) throw new Error(`Vorlage passt nicht: Textmarke ${name} fehlt.`);
    const f = Math.min(maxB / bw, maxH / bh);
    const cx = Math.round(bw * f), cy = Math.round(bh * f);
    const xml = bildRun(name, relId, nr, cx, cy);
    const r = doc.importNode(new DOMParser().parseFromString(xml, 'application/xml').documentElement, true);
    bm.parentNode.insertBefore(r, bm.nextSibling);
  }
  async function bildMasse(blob) {
    const bmp = await createImageBitmap(blob);
    const m = { w: bmp.width, h: bmp.height }; if (bmp.close) bmp.close();
    return m;
  }
  const parse = (u8) => { const d = new DOMParser().parseFromString(new TextDecoder().decode(u8), 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('Vorlage nicht lesbar.'); return d; };
  const ser = (d) => { let x = new XMLSerializer().serializeToString(d); if (!x.startsWith('<?xml')) x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + x; return new TextEncoder().encode(x); };

  async function word(n, v) {
    if (!v || !v.vorlage) throw new Error('Vorlage fehlt im Gerät (mit Netz „Vorlage laden“).');
    const ein = await Zip.lesen(v.vorlage);
    const get = name => ein.find(x => x.name === name);
    const di = get('word/document.xml'), ri = get('word/_rels/document.xml.rels'), ci = get('[Content_Types].xml');
    if (!di || !ri || !ci) throw new Error('Vorlage ist keine vollständige Word-Datei.');
    const doc = parse(di.data), rels = parse(ri.data), ct = parse(ci.data);
    const tn = teilnehmerTeilen((n.f.teilnehmer || '').trim(), !!marke(doc, 'F_TEILNEHMER2'));
    FELDER.forEach(x => textEin(doc, x.bm, x.k === 'teilnehmer' ? tn[0] : (n.f[x.k] || '').trim()));
    if (tn[1]) textEin(doc, 'F_TEILNEHMER2', tn[1]);
    textEin(doc, 'F_DATUM', api.datumDE(n.datum));
    textEin(doc, 'F_BEGINN', n.beginn ? n.beginn + ' Uhr' : '');
    for (const k of ['uw_frei', 'frei1', 'frei2']) bereichErsetzen(doc, 'F_' + k.toUpperCase(), n.cb[k] ? (n.frei[k] || '').trim() : '');
    const cb = { ...n.cb, kopf_gn: n.cb.kopf_gn || !!(n.notiz || '').trim() };
    kaestchen(doc, cb);
    notizEin(doc, n.notiz);
    textEin(doc, 'F_KUNDE_NAME', (n.kundeName || '').trim());
    // Bilder: Unterschrift SiFa (hinterlegt) und Kunde
    const relRoot = rels.documentElement;
    const neueRel = (id, ziel) => { const r = rels.createElementNS(PR, 'Relationship'); r.setAttribute('Id', id); r.setAttribute('Type', R + '/image'); r.setAttribute('Target', ziel); relRoot.appendChild(r); };
    const bilder = [];
    if (v.sifa) bilder.push({ marke: 'SIG_SIFA', blob: v.sifa, datei: 'media/mgasi_sig_sifa.png', id: 'rIdMgasiSifa', nr: 1 });
    if (n.sig) bilder.push({ marke: 'SIG_KUNDE', blob: n.sig, datei: 'media/mgasi_sig_kunde.png', id: 'rIdMgasiKunde', nr: 2 });
    for (const b of bilder) {
      const m = await bildMasse(b.blob);
      bildEin(doc, b.marke, b.id, b.nr, m.w, m.h, 5.2 * 360000, 1.4 * 360000);
      neueRel(b.id, b.datei);
      ein.push({ name: 'word/' + b.datei, data: new Uint8Array(await b.blob.arrayBuffer()) });
    }
    if (bilder.length && ![...ct.documentElement.getElementsByTagNameNS(CT, 'Default')].some(d => (d.getAttribute('Extension') || '').toLowerCase() === 'png')) {
      const d = ct.createElementNS(CT, 'Default'); d.setAttribute('Extension', 'png'); d.setAttribute('ContentType', 'image/png'); ct.documentElement.insertBefore(d, ct.documentElement.firstChild);
    }
    di.data = ser(doc); ri.data = ser(rels); ci.data = ser(ct);
    return Zip.schreiben(ein);
  }
  // Teilnehmer im Kopf: passt eine Zeile nicht (ca. 44 Zeichen), Rest in die Zeile darunter (hinter die Mail-Zeile)
  function teilnehmerTeilen(t, zweiteZeile) {
    if (!zweiteZeile || t.length <= 44) return [t, ''];
    let i = Math.max(t.lastIndexOf(', ', 44), t.lastIndexOf(' ', 44));
    if (i < 15) i = 44;
    return [t.slice(0, i).replace(/,\s*$/, ''), t.slice(i).replace(/^[,\s]+/, '')];
  }
  const dateiname = n => `Betreuungsnachweis_${n.datum}_${(n.beginn || '0000').replace(':', '')}.docx`;

  // ---------- Abgleich (aus app.js sync) ----------
  async function abgleich(kundenOrdner, appDir, nurId) {
    let anzahl = 0;
    try { Busy.text('Abgleich: Vorlage Betreuungsnachweis prüfen …'); await vorlageLaden(true); } catch (err) { console.warn('Vorlage Betreuungsnachweis', err); }
    const offen = (await DB.all('nachweise')).filter(n => n.status === 'unterschrieben' && (!nurId || n.id === nurId));
    const v = await DB.setting('bnVorlage');
    const neuEintraege = [];
    let i = 0;
    for (const n of offen) {
      Busy.text(`Abgleich: Betreuungsnachweis ${++i} von ${offen.length} …`);
      if (!v) throw new Error('Betreuungsnachweis: Vorlage nicht gefunden (Drive myASI/' + PFAD.join('/') + ').');
      const k = await DB.get('kunden', n.kundeId);
      if (!k) continue;
      const kid = await kundenOrdner(k);
      const dir = await Drive.ensureFolder(n.datum, await Drive.ensureFolder(ORDNER, kid));
      const blob = await word(n, v);
      n.driveId = await Drive.upload(dateiname(n), DOCX, blob, dir, n.driveId || undefined);
      // PDF nur auf Wunsch (Marco 31.12.2026), nur ein schon vorhandenes PDF wird mit erneuert (js/pdf.js)
      if (n.pdfId) try {
        Busy.text(`Abgleich: Betreuungsnachweis ${i} von ${offen.length}, PDF erneuern …`);
        const pdf = await Drive.pdfAusWord(n.driveId, appDir || dir);
        n.pdfId = await Drive.upload(dateiname(n).replace(/\.docx$/, '.pdf'), 'application/pdf', pdf, dir, n.pdfId || undefined);
        n.pdfFehler = null;
      } catch (err) { console.warn('PDF', err); n.pdfFehler = err.message || String(err); }
      n.ablage = { pfad: `myASI/${CONFIG.asdFolder}/${k.driveFolderName || k.nr + '_' + san(k.name)}/${ORDNER}/${n.datum}/${dateiname(n)}`, ordnerId: dir };
      n.status = 'synchronisiert'; n.syncAm = new Date().toISOString();
      await DB.put('nachweise', n); anzahl++;
      if ((await Desktop.entfernt('nachweise')).has(n.id)) await Desktop.entfernen('nachweise', n.id, false);   // neu übertragen: wieder zeigen
      neuEintraege.push({ id: n.id, kunde: k.id, nr: k.nr, name: k.name, datum: n.datum, beginn: n.beginn, erstbesuch: !!n.erstbesuch, datei: dateiname(n), driveId: n.driveId, pdfId: n.pdfId || null, unterschriebenAm: n.sigAm || null, uebertragen: n.syncAm });
    }
    if (appDir) await uebersicht(appDir, neuEintraege);
    return anzahl;
  }
  // Gemeinsame Übersicht lesen, eigene Einträge und „Erstbesuch vor der App“ ergänzen, zurückschreiben
  const uebersicht = (appDir, neuEintraege = []) => Drive.wiederholen(() => uebersichtEinmal(appDir, neuEintraege));
  async function uebersichtEinmal(appDir, neuEintraege) {
    Busy.text('Abgleich: Übersicht Betreuungsnachweise …');
    const merk = (await DB.setting('bnAltNeu')) || [];
    const x0 = await Drive.listeLesen(LISTE, appDir, { format: FORMAT, eintraege: [], altbestand: [] }), l = x0.l;
    if (l.format !== FORMAT) throw new Error('Übersicht Betreuungsnachweise hat ein unbekanntes Format.');
    if (neuEintraege.length || merk.some(x => !l.altbestand.includes(x))) {
      const ids = new Set(neuEintraege.map(x => x.id));
      l.eintraege = [...l.eintraege.filter(x => !ids.has(x.id)), ...neuEintraege];
      l.altbestand = [...new Set([...l.altbestand, ...merk])];
      l.geaendert = new Date().toISOString();
      await Drive.listeSchreiben(LISTE, appDir, l, x0);
    }
    await DB.setting('bnAltNeu', []);
    await DB.setting('bnListe', l);
  }

  // ---------- Eingaben und Knöpfe ----------
  async function eingabe(el) {
    const id = api.aktuell().arg;
    if (el.dataset.bnf) {
      const k = el.dataset.bnf;
      const n = await aendern(id, x => { x.f[k] = el.value; });
      if (k === 'teilnehmer') {   // Kontaktdaten des gewählten Ansprechpartners ergänzen
        const kd = await DB.get('kunden', n.kundeId);
        const p = (kd && kd.ansprechListe || []).find(a => a.name === el.value.trim());
        if (p) {
          const neuF = {};
          if (!n.f.handy && p.mobil) neuF.handy = p.mobil;
          if (!n.f.email && p.email) neuF.email = p.email;
          if (!n.f.telefon && p.telefon) neuF.telefon = p.telefon;
          if (Object.keys(neuF).length) { await aendern(id, x => Object.assign(x.f, neuF)); api.render(); }
        }
      }
    } else if (el.dataset.bncb) {
      const k = el.dataset.bncb;
      await aendern(id, x => { x.cb[k] = el.checked; });
      const fr = document.querySelector(`[data-bnfrei="${k}"]`); if (fr) { fr.hidden = !el.checked; if (el.checked) fr.focus(); }
    } else if (el.dataset.bnfrei) {
      await aendern(id, x => { x.frei[el.dataset.bnfrei] = el.value; });
    } else if (el.dataset.bnd) {
      const k = el.dataset.bnd;
      if (k === 'datum' && !el.value) { api.toast('Ohne Datum geht es nicht, das bisherige bleibt.', 4000); api.render(); return; }
      await aendern(id, x => { x[k] = el.type === 'checkbox' ? el.checked : el.value; });
    }
  }
  async function aktion(t) {
    switch (t.dataset.act) {
      case 'bnVorlage': {
        if (!navigator.onLine) { api.toast('Braucht Netz.'); return true; }
        await Drive.signIn(true);
        const v = await vorlageLaden(true);
        api.toast(v ? 'Vorlage im Gerät gespeichert.' : 'Vorlage in Drive nicht gefunden (myASI/' + PFAD.join('/') + ').', 6000);
        api.render(); return true;
      }
      case 'bnUnterschrift': {
        const n = await DB.get('nachweise', t.dataset.id);
        if (!n || n.status !== 'entwurf') return true;
        const luecke = luecken(n), ok = await Pflicht.fragen('Betreuungsnachweis', luecke, { kunde: await DB.get('kunden', n.kundeId), folge: 'Die Felder bleiben in der Vorlage leer, das Unterschriftsfeld frei für die Unterschrift auf Papier. Der Nachweis bleibt als unvollständig markiert.' });
        if (!ok) return true;
        Busy.aus();
        if (ok !== 'weiter' && !Vorgang.okFrage('Betreuungsnachweis')) return true;
        const png = n.sig;
        await Vorgang.abschliessen({ was: 'Betreuungsnachweis', okSchonGefragt: true, sync: () => api.sync({ art: 'nachweis', id: n.id }), render: api.render, toast: api.toast,
          angekommen: async () => ((await DB.get('nachweise', n.id)) || {}).status === 'synchronisiert',
          setzen: () => aendern(n.id, x => { x.sig = x.sig || png || null; x.sigAm = x.sig ? x.sigAm || new Date().toISOString() : null; x.pfOffen = Pflicht.vermerk(luecke); x.status = 'unterschrieben'; }) });
        return true;
      }
      case 'bnSig': {   // Unterschrift als eigener Schritt vor dem Speichern (Marco 22.12.)
        const n = await DB.get('nachweise', t.dataset.id);
        if (!n || n.status !== 'entwurf') return true;
        if (!(await Pflicht.fragen('Betreuungsnachweis', luecken(n).filter(x => x.z !== '#bnSigFeld'), { folge: 'Die Felder bleiben in der Vorlage leer. Der Kunde unterschreibt den Nachweis dann so.' }))) return true;
        Busy.aus();
        const png = await unterschreiben(n, await DB.get('kunden', n.kundeId));
        if (!png) return true;
        await aendern(n.id, x => { x.sig = png; x.sigAm = new Date().toISOString(); });
        api.toast('Unterschrift übernommen. Jetzt „Speichern & abgleichen“.', 5000);
        api.render(); return true;
      }
      case 'bnSigWeg': {
        if (!confirm('Unterschrift des Kunden verwerfen?')) return true;
        await aendern(t.dataset.id, x => { x.sig = null; x.sigAm = null; });
        api.render(); return true;
      }
      case 'bnOeffnen': {
        const n = await DB.get('nachweise', t.dataset.id);
        const txt = !n.sig ? 'Nachweis wieder bearbeiten? Beim nächsten Speichern ersetzt die neue Fassung die Word-Datei in Drive.' : n.status === 'synchronisiert'
          ? 'Die Unterschrift des Kunden wird verworfen. Beim nächsten Abgleich ersetzt die neue Fassung die Word-Datei in Drive. Fortfahren?'
          : 'Die Unterschrift des Kunden wird verworfen. Fortfahren?';
        if (!confirm(txt)) return true;
        await aendern(n.id, x => { x.sig = null; x.sigAm = null; x.status = 'entwurf'; });
        api.render(); return true;
      }
      case 'bnWord': {
        const n = await DB.get('nachweise', t.dataset.id);
        const blob = await word(n, await DB.setting('bnVorlage'));
        api.speichern(blob, (n.status === 'entwurf' ? 'ENTWURF_' : '') + dateiname(n));
        return true;
      }
      case 'bnNeu': {   // Inhalt und Unterschrift bleiben, nur die Dateien werden mit der aktuellen Vorlage ersetzt
        await aendern(t.dataset.id, x => { if (x.status === 'synchronisiert') x.status = 'unterschrieben'; });
        if (navigator.onLine) await api.sync({ art: 'nachweis', id: t.dataset.id }, true);
        else { api.toast('Wird beim nächsten Abgleich mit der aktuellen Vorlage neu erzeugt.'); api.render(); }
        return true;
      }
      case 'bnLoeschen': {
        const id = t.dataset.id, n = await DB.get('nachweise', id), x = (await liste()).eintraege.find(y => y.id === id);
        if (!n && !x) { await api.render(); return true; }
        const imDrive = !!(x || n.driveId), offen = n && n.status !== 'synchronisiert';
        if (!Vorgang.entfernenOk({ was: `Betreuungsnachweis vom ${api.datumDE((n || x).datum)}`, imDrive, ueberall: true,
          zusatz: offen && n.sig ? 'Achtung: Die Unterschrift des Kunden geht verloren.' : offen && imDrive ? 'Noch nicht übertragene Änderungen gehen verloren.' : '' })) return true;
        const drive = imDrive ? await Desktop.entfernen('nachweise', id) : true;
        if (n) await DB.del('nachweise', id);
        api.toast('Aus der App entfernt.' + (drive ? '' : ' Für die anderen Geräte bitte noch abgleichen.'), 5000);
        if (n && api.aktuell().name === 'bn') location.hash = 'kunde/' + n.kundeId; else await api.render();
        return true;
      }
      case 'bnAlt': {
        if (!confirm('Erstbesuch für diesen Kunden als „vor der App erledigt“ markieren? Der Hinweis entfällt dann auf allen Geräten (nach dem Abgleich).')) return true;
        const m = (await DB.setting('bnAltNeu')) || [];
        if (!m.includes(t.dataset.id)) m.push(t.dataset.id);
        await DB.setting('bnAltNeu', m);
        api.render(); return true;
      }
    }
    return false;
  }
  function nachRender() {
    document.querySelectorAll('img[data-bnsig]').forEach(async img => {
      const n = await DB.get('nachweise', img.dataset.bnsig);
      if (n && n.sig) { const u = URL.createObjectURL(n.sig); img.src = u; img.onload = () => URL.revokeObjectURL(u); }
    });
  }
  function init(a) {
    api = a;
    document.addEventListener('change', ev => {
      const el = ev.target;
      if (el.matches && el.matches('[data-bnf],[data-bncb],[data-bnfrei],[data-bnd]')) eingabe(el).catch(err => api.toast(err.message || String(err), 6000));
    });
    document.addEventListener('input', ev => {
      if (ev.target.matches && ev.target.matches('textarea[data-bnd="notiz"]')) { const i = document.getElementById('bnNotizInfo'); if (i) i.innerHTML = notizInfo(ev.target.value); }
    });
  }
  return { views, aktion, init, nachRender, kundenBlock, besuchHinweis, fehlt, abgleich, uebersicht, vorlageLaden, word, pad, bildRun, _test: { zeilen, adresse } };
})();
