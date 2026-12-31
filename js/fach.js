// SiGeKo: gemeinsamer Unterbau für Fachunterlagen je Baustelle (Asbest: js/asb.js, Arbeits- und Sicherheitsplan: js/asp.js).
// Eine Unterlage besteht aus Abschnitten mit Feldern und aus Teilen (z. B. Gefahrstoffe, Tätigkeiten). Alles steht in der Baustelle (js/bau.js):
//   b.fach[] = { id, typ, d: { Feld: Wert }, g }, b.fachteile[] = { id, fid, art, d, g }, b.fachstaende[] = { id, fid, nr, datum, anlass, g }
// Jeder Eintrag trägt seinen Zeitstempel, zwei Geräte überschreiben sich nicht. Ein Stand wird als Word (ENTWURF) abgelegt:
//   <Kundenordner>/040_Begehungen/Baustelle_<Name>/<Ordner der Unterlage>/<Datei>_<Bezeichnung>_<Datum>_Stand<n>_ENTWURF
const Fach = (() => {
  let api;
  const SYMBOL = { plp: 'haken', vor: 'fach', asp: 'warnung', asb: 'schloss', ufs: 'buch' };   // wie auf der Seite SiGeKo (js/sig.js)
  const TYPEN = {};   // typ → Beschreibung aus asb.js und asp.js
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const e = s => api.e(s);
  const jetzt = () => new Date().toISOString(), heute = () => new Date().toLocaleDateString('sv-SE');
  const da = l => (l || []).filter(x => !x.weg);
  const B = () => Bau.teile;
  const unterlagen = (b, typ) => da(b.fach).filter(f => !typ || f.typ === typ).sort((x, y) => String(x.erstellt).localeCompare(String(y.erstellt)));
  const teileVon = (b, f, art) => da(b.fachteile).filter(t => t.fid === f.id && t.art === art).sort((x, y) => String(x.erstellt).localeCompare(String(y.erstellt)));
  const staende = (b, f) => da(b.fachstaende).filter(s => s.fid === f.id).sort((x, y) => y.nr - x.nr);
  const naechsterStand = (b, fid, id) => 1 + Math.max(0, ...da(b.fachstaende).filter(s => s.fid === fid && s.id !== id).map(s => s.nr));
  // Abschnitte können Fotostellen haben: fotos: [[Kennung, Bezeichnung]] (js/bfoto.js)
  const geaendertSeit = (b, f) => { const s = staende(b, f)[0]; return !!s && [f.g, b.stammG, ...BFoto.geaendert(b, f.id), ...(b.fachteile || []).filter(t => t.fid === f.id).map(t => t.g), ...(b.firmen || []).map(x => x.g)].some(g => g && g > s.g0); };

  // Felder: { k, t, art, opt, ph, pflicht, sonst = Text im Dokument, wenn leer }. art: '' = mehrzeilig, z = Zeile, d = Datum, n = Zahl, w = Auswahl, m = Mehrfachauswahl, f = Firma, s = Nachweis (vorhanden, fehlt, entfällt, sonst opt) mit Notiz
  const NACHWEIS = [['ja', 'liegt vor'], ['fehlt', 'fehlt'], ['nv', 'nicht erforderlich']];
  // auto: Wert aus der Baustelle, solange das Feld leer ist
  const autoWert = (b, f) => f.auto && b ? String(f.auto(b) || '') : '';
  const leer = (d, f, b) => { const w = d[f.k]; if (autoWert(b, f)) return false; return Array.isArray(w) ? !w.length && !(d[f.k + '_n'] || '').trim() : ['w', 's'].includes(f.art) ? !w : Pflicht.fehlt(w); };
  function wert(b, d, f) {
    const w = d[f.k], n = (d[f.k + '_n'] || '').trim();
    if (f.art === 'm') return [...(w || []), n].filter(Boolean).join('\n');
    if (f.art === 's') return [(((f.opt || NACHWEIS).find(x => x[0] === w) || [])[1]) || '', n].filter(Boolean).join(', ');
    if (!String(w ?? '').trim()) return autoWert(b, f);
    if (f.art === 'd') return api.datumDE(w);
    if (f.art === 'f') return B().firmaName(b, w);
    if (f.art === 'w') return (f.opt.find(x => x[0] === w) || [])[1] || w;
    return String(w);
  }
  // Stufe eines Felds (js/pflicht.js): 'P', 'G', 'F' oder Funktion (Angaben, Baustelle), die sie liefert
  const stufe = (f, d, b) => (typeof f.pflicht === 'function' ? f.pflicht(d, b) : f.pflicht) || '';
  const jeDaten = (w, d) => typeof w === 'function' ? w(d) : w;   // Texte, die von den Angaben der Unterlage abhängen
  const zeigt = (f, d) => !f.wenn || f.wenn(d);
  function feldHtml(b, d, f, attr) {
    const w = d[f.k], st = stufe(f, d, b), pf = st ? ` data-pf="${st}"${autoWert(b, f) ? ' data-pfleer="0"' : ''}${f.nurRahmen ? ' data-pfo' : ''}` : '', a = `${attr(f.k)}${f.art === 'm' ? '' : pf}`, t = `<span>${e(f.t)}</span>`, zusatz = (ph, p2 = '') => `<input type="text"${p2} ${attr(f.k + '_n')} value="${e(d[f.k + '_n'] || '')}" placeholder="${e(ph)}">`;
    switch (f.art) {
      case 'z': case 'd': case 'n': return `<label class="f">${t}<input type="${{ z: 'text', d: 'date', n: 'number' }[f.art]}" ${f.art === 'n' ? 'min="0" inputmode="numeric"' : ''} ${a} value="${e(w ?? '')}" placeholder="${e(autoWert(b, f) || f.ph || '')}"></label>`;
      case 'w': return `<label class="f">${t}${B().wahlHtml(f.opt, w, a, '', 'bitte wählen')}</label>`;
      case 'f': return `<label class="f">${t}${B().wahlHtml(da(b.firmen).map(x => [x.id, x.name || 'Firma ohne Name']), w, a, '', da(b.firmen).length ? 'bitte wählen' : 'noch keine Firma angelegt')}</label>`;
      case 's': return `<div class="ck"><label class="f">${t}${B().wahlHtml(f.opt || NACHWEIS, w, a, '', f.opt ? 'nicht beurteilt' : 'offen')}</label>${zusatz(f.ph || 'Datum, Nummer oder Notiz', f.notizBei && f.notizBei === w ? ' data-pf="F" data-pfo' : '')}</div>`;
      case 'm': return `<div class="f"${pf}><span class="mut">${e(f.t)}</span>${f.opt.map(o => `<label class="chk"><input type="checkbox" data-fi="${e(a.replace(/"/g, '') + o)}" ${a} data-fw="${e(o)}" ${(w || []).includes(o) ? 'checked' : ''}> <span>${e(o)}</span></label>`).join('')}${zusatz('weitere')}</div>`;
      default: return `<label class="f">${t}<textarea rows="2" ${a} placeholder="${e(autoWert(b, f) || f.ph || '')}">${e(w || '')}</textarea></label>`;
    }
  }
  function pruefen(b, f) {
    // T.pruefen liefert Hinweise als Text und fehlende Angaben als { s, t, z }
    const T = TYPEN[f.typ], luecken = B().luecken(b, true), extra = T.pruefen(b, f, art => teileVon(b, f, art));
    const offen = (felder, d) => ['P', 'G', 'F'].map(s => [s, felder.filter(q => stufe(q, d, b) === s && zeigt(q, d) && leer(d, q, b))]).filter(x => x[1].length), namen = l => l.map(q => q.t).join(', ');
    for (const a of T.abschnitte) {
      if (a.teile) { const art = T.teile[a.teile], l = teileVon(b, f, a.teile);
        if (!l.length && art.pflicht) luecken.push({ s: art.pflicht, t: `${a.t}: noch kein Eintrag`, z: `[data-act="fachTeilNeu"][data-id="${a.teile}"]` });
        l.forEach((t, i) => { for (const [s, o] of offen(art.felder, t.d)) luecken.push({ s, t: `${a.t}, Nr. ${i + 1}: ${namen(o)}`, z: `[data-fat="${t.id}.${o[0].k}"]` }); }); continue; }
      for (const [s, o] of offen(a.felder, f.d)) luecken.push({ s, t: a.zaehlen ? `${a.t}: ${o.length} von ${a.felder.length} nicht beurteilt` : o.length === 1 && o[0].k === 'titel' ? 'Bezeichnung' : `${a.t}: ${namen(o)}`, z: `[data-fa="${o[0].k}"]` });
    }
    return { luecken: [...luecken, ...extra.filter(x => x.s)], hin: extra.filter(x => !x.s) };
  }

  // ---------- Ansichten ----------
  async function ansicht(typ, arg) {
    const T = TYPEN[typ]; if (!arg || arg.startsWith('-')) return liste(T, arg);
    const [bid, fid] = arg.split('~'), b = await DB.get('baustellen', bid); if (!b) return '<p>Baustelle nicht im Gerät. „Alles abgleichen“ holt sie aus Drive.</p>';
    const f = da(b.fach).find(x => x.id === fid); return f ? blatt(T, b, f) : `<p>Diese Unterlage gibt es nicht mehr. <a href="#bau/${e(bid)}">Zur Baustelle</a></p>`;
  }
  const zeile = (T, b, f) => { const s = staende(b, f)[0], m = T.marke(b, f); return `<div class="lrow"><a href="#${T.typ}/${e(b.id)}~${e(f.id)}"><span class="grow">${e(f.d.titel || 'ohne Bezeichnung')} ${Pflicht.badge(s)}<br><span class="mut">${e(b.stamm.name || 'ohne Bezeichnung')} · ${B().fuerBadge(b)} ${e(b.kunde.name)}${s ? ` · Stand ${s.nr} vom ${api.datumDE(s.datum)}` : ''}</span></span>${m ? `<span class="badge ${m[1] || ''}">${e(m[0])}</span>` : ''}</a></div>`; };
  async function liste(T, arg) {
    const aus = await Desktop.entfernt('baustellen'), l = (await DB.all('baustellen')).filter(b => !aus.has(b.id) && b.status !== 'beendet').sort((x, y) => (x.stamm.name || '').localeCompare(y.stamm.name || '', 'de'));
    const neu = () => `<div class="card"><label class="f"><span>Neu anlegen für Baustelle</span>${B().wahlHtml(l.map(b => [b.id, `${b.stamm.name || 'ohne Bezeichnung'} (${b.kunde.name})`]), '', 'id="fachBaustelle" data-pf="P"', '', l.length ? 'bitte wählen' : 'keine Baustelle angelegt')}</label>
        <p><button type="button" class="btn ye" data-act="fachNeu" data-id="${T.typ}">Anlegen</button> <a class="btn" href="#bau/-neu">Baustelle anlegen</a></p></div>`;
    return Menue.seite(T.typ, arg, T.name, [{ id: 'neu', symbol: 'plus', titel: 'Neu anlegen', klein: 'Baustelle wählen', haupt: 1, html: neu },
      ...B().nachAuftrag(l, t => t.flatMap(b => unterlagen(b, T.typ).map(f => zeile(T, b, f))).join(''), t => t.reduce((n, b) => n + unterlagen(b, T.typ).length, 0), 'angelegte Unterlagen'),
      { href: '#bau/-neu', symbol: 'helm', titel: 'Baustelle anlegen', klein: 'falls noch nicht vorhanden' }], `<p class="mut">${T.einleitung}</p>`);
  }
  const anzahl = b => Object.keys(TYPEN).reduce((n, t) => n + unterlagen(b, t).length, 0);
  // Block auf der Seite der Baustelle
  const block = b => { const l = Object.values(TYPEN).flatMap(T => unterlagen(b, T.typ).map(f => zeile(T, b, f)));
    return `<details class="card" id="bauFach"><summary><b>Unterlagen zur Baustelle (${l.length})</b></summary><div class="list">${l.join('') || '<span class="mut">noch nichts</span>'}</div>
      ${Menue.klein(Object.values(TYPEN).map(T => Menue.kachel(`data-act="fachNeu" data-id="${T.typ}~${e(b.id)}"`, SYMBOL[T.typ], T.kurz || T.name, 'neu anlegen')))}</details>`; };
  async function blatt(T, b, f) {
    const k = await B().kundeVon(b), fotos = await BFoto.ansicht(b), st = staende(b, f), hin = Pflicht.zeilen(pruefen(b, f)), fa = k2 => `data-fa="${e(k2)}"`;
    const teil = (t, art, i) => `<details class="card" id="ft_${e(t.id)}"><summary><b>${i + 1}. ${e(art.kopf(t.d) || 'ohne Bezeichnung')}</b>${Pflicht.sum('GF')}</summary>${Unt.herkunft(b, 't.' + t.id)}${art.felder.filter(q => zeigt(q, t.d)).map(q => feldHtml(b, t.d, q, k2 => `data-fat="${e(t.id)}.${e(k2)}"`)).join('')}
      <p><button type="button" class="btn" data-act="fachTeilKopie" data-id="${e(t.id)}">Kopieren</button> ${Vorgang.wegKnopf('fachTeilWeg', t.id)}</p></details>`;
    return `<h2>${T.name}</h2><p><a href="#bau/${e(b.id)}">${e(b.stamm.name || 'Baustelle ohne Bezeichnung')}</a></p><p class="mut">${e(b.kunde.name)} · ${e(kundeArt(b.kunde))} ${B().fuerBadge(b)}</p>
      <div class="card"><span class="badge ${b.offen ? '' : 'ok'}">${b.offen ? 'wartet auf Abgleich' : 'in Drive'}</span> ${st.length ? `<span class="badge">Stand ${st[0].nr} vom ${api.datumDE(st[0].datum)}</span>` : '<span class="badge">noch kein Stand ausgegeben</span>'} ${geaendertSeit(b, f) ? '<span class="badge warn">seitdem geändert</span>' : ''}
        <p class="mut">${T.rolle}</p></div>
      ${T.oben ? T.oben(b, f) : ''}
      ${T.abschnitte.map((a, i) => { if (!a.teile) return `<details class="card" id="fs_${T.typ}${i}" ${i ? '' : 'open'}><summary><b>${e(a.t)}</b>${Pflicht.sum('PGF')}</summary>${a.hin ? `<p class="mut">${jeDaten(a.hin, f.d)}</p>` : ''}${a.html ? a.html(b, f) : ''}${a.felder.filter(q => zeigt(q, f.d)).map(q => feldHtml(b, f.d, q, fa) + Unt.herkunft(b, `l.${f.id}.${q.k}`, f.d[q.k])).join('')}${fotos(f.id, a.fotos)}</details>`;
        const l = teileVon(b, f, a.teile), art = T.teile[a.teile]; return `<h3>${e(a.t)} (${l.length})</h3>${a.hin ? `<p class="mut">${a.hin}</p>` : ''}${l.map((t, j) => teil(t, art, j)).join('')}${!l.length && art.pflicht ? `<div class="f" data-pf="${art.pflicht}" data-pfleer="1"><span class="mut">Noch kein Eintrag</span></div>` : ''}<p><button type="button" class="btn" data-act="fachTeilNeu" data-id="${a.teile}">${art.neu}</button></p>`; }).join('')}
      <div class="card"><h3>Stand ausgeben</h3>${Kopf.wahl(f.d.kopf, 'data-fa="kopf"', '', { ...B().kopfOpt(b), std: kopfStd(T), ...(T.ohneKopf ? { hinweis: 'Absender der Vorankündigung ist der Bauherr oder der beauftragte Dritte, deshalb üblich ohne Kopf.' } : {}) })}${k ? await Logo.wahl(k, f.d.logo, 'data-fa="logo"', '') : '<div class="hint">Der Kunde ist nicht in diesem Gerät. Bitte „Alles abgleichen“.</div>'}
        ${hin.length ? `<details id="fachHin"><summary>${hin.length} Hinweise vor der Ausgabe</summary><ul>${hin.map(x => `<li>${e(x)}</li>`).join('')}</ul></details>` : ''}
        <label class="f"><span>Anlass (steht im Änderungsverzeichnis)</span><input type="text" data-fa="anlass" value="${e(f.d.anlass || '')}" placeholder="${st.length ? 'z. B. neuer Befund' : 'Erstfassung'}"></label>
        ${T.unterschrift ? '' : await Uf.sifaZeile()}${Uf.feldFrei('fach', b.id + '~' + f.id, f.d.sig, abdruck(b, f), f.d.sigName, 'data-fa="sigName"', { wer: T.unterschrift ? 'Bauherr oder beauftragter Dritter' : 'Auftraggeber' })}
        <p><button type="button" class="btn ye" data-act="fachStand">Neuen Stand speichern &amp; abgleichen</button> <button type="button" class="btn" data-act="fachWord">Vorschau (Word) herunterladen</button></p>
        <p class="mut">Hochgeladen wird nur diese Baustelle mit der Unterlage als Word (ENTWURF). Die App sendet nichts an Behörden oder Firmen. Frühere Stände bleiben erhalten.</p>
        ${st.length ? `<div class="list">${st.map(s => `<div class="lrow fremd"><span class="grow">Stand ${s.nr} · ${api.datumDE(s.datum)} ${Pflicht.badge(s)}<br><span class="mut">${e(s.anlass)}</span>${s.pdfFehler ? `<br><span class="badge warn">PDF nicht erzeugt</span> ${e(s.pdfFehler)}` : ''}</span>${s.docxId ? `<a class="btn" href="https://drive.google.com/file/d/${e(s.docxId)}/view" target="_blank" rel="noopener">Word</a> ${Pdf.knopf(s.docxId, s.pdfId)}${s.pdfId ? ` <a class="btn" href="https://drive.google.com/file/d/${e(s.pdfId)}/view" target="_blank" rel="noopener">PDF</a>` : ''}` : '<span class="badge">wartet auf Abgleich</span>'}</div>`).join('')}</div>` : ''}
        <p><button type="button" class="btn" data-act="fachSpeichern">Nur Zwischenstand abgleichen</button> ${T.sigeGef ? '<button type="button" class="btn" data-act="fachSige">In den SiGe-Plan übernehmen</button>' : ''} ${Vorgang.wegKnopf('fachWeg', f.id)}</p></div>`;
  }

  // Unterschrift Auftraggeber bzw. Dritter am Handy, gilt nur für den unterschriebenen Inhalt
  const abdruck = (b, f) => Uf.abdruck([Uf.ohneMeta(b.stamm), Uf.ohneMeta(f.d), da(b.fachteile).filter(t => t.fid === f.id && !t.weg).map(t => t.d), BFoto.von(b, f.id).map(x => x.id)]);
  // ---------- Eingaben ----------
  const hier = () => { const [bid, fid] = api.aktuell().arg.split('~'); return { bid, fid }; };
  async function eingabe(el) {
    if (!TYPEN[api.aktuell().name]) return;
    const { bid, fid } = hier(), d = el.dataset, g = jetzt(), teil = d.fat !== undefined, [tid, k] = teil ? d.fat.split('.') : ['', d.fa];
    await B().baustelle(bid, b => {
      const x = teil ? b.fachteile.find(q => q.id === tid) : b.fach.find(q => q.id === fid); if (!x) return;
      const alt = x.d[k]; x.d = { ...x.d, [k]: d.fw !== undefined ? [...(alt || []).filter(o => o !== d.fw), ...(el.checked ? [d.fw] : [])] : el.type === 'checkbox' ? el.checked : el.value }; x.g = g;
    });
  }
  const oeffnen = async id => { await api.render(); const el = document.getElementById('ft_' + id); if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); } };

  async function aktion(t) {
    const act = t.dataset.act, x = t.dataset.id; if (!act || !act.startsWith('fach')) return false;
    if (act === 'fachNeu') {
      const [typ, fest] = x.split('~'); let bid = fest || document.getElementById('fachBaustelle').value;
      if (!bid) {
        if (!await Pflicht.fragen(TYPEN[typ].name, [{ s: 'P', t: 'Baustelle', z: '#fachBaustelle' }], { folge: 'Die App legt eine neue Baustelle ohne Kunde und Bezeichnung an. Beides trägst du später ein, bis dahin bleibt alles als Entwurf in diesem Gerät.' })) return true;
        bid = (await B().neueBaustelle((await Pflicht.platzhalter({ svg: true })).id, 'svg')).id; await B().nameSetzen(bid);
      }
      const f = { id: DB.id('u'), typ, d: { titel: '', ...(TYPEN[typ].vorgabe ? TYPEN[typ].vorgabe(await DB.get('baustellen', bid)) : {}) }, erstellt: jetzt(), g: jetzt() }; await B().baustelle(bid, b => { (b.fach = b.fach || []).push(f); });
      location.hash = `#${typ}/${bid}~${f.id}`; return true;
    }
    const { bid, fid } = hier(), T = TYPEN[api.aktuell().name], b = await DB.get('baustellen', bid), f = b.fach.find(q => q.id === fid);
    const teilDazu = async (art, d) => { const n = { id: DB.id('t'), fid, art, d, erstellt: jetzt(), g: jetzt() }; await B().baustelle(bid, q => { (q.fachteile = q.fachteile || []).push(n); }); await oeffnen(n.id); };
    switch (act) {
      case 'fachTeilNeu': await teilDazu(x, {}); return true;
      case 'fachTeilKopie': { const q = b.fachteile.find(y => y.id === x); await teilDazu(q.art, JSON.parse(JSON.stringify(q.d))); return true; }
      case 'fachTeilWeg': if (!confirm('Eintrag entfernen?')) return true;
        await B().baustelle(bid, q => { const y = q.fachteile.find(z => z.id === x); y.weg = true; y.g = jetzt(); }); await api.render(); return true;
      case 'fachWeg': if (!Vorgang.entfernenOk({ was: `${T.name} „${f.d.titel || 'ohne Bezeichnung'}“`, imDrive: staende(b, f).length > 0, ueberall: true, zusatz: BFoto.von(b, fid).length ? `Auch ${BFoto.von(b, fid).length} Foto(s) dieser Unterlage werden entfernt.` : '' })) return true;
        await BFoto.unterlageWeg(bid, fid); await B().baustelle(bid, q => { const y = q.fach.find(z => z.id === fid); y.weg = true; y.g = jetzt(); }); location.hash = '#bau/' + bid; return true;
      case 'fachWord': api.speichern(await dokument(b, f, await B().kundeVon(b) || b.kunde, null), 'VORSCHAU_' + dateiname(T, f, { datum: heute(), nr: naechsterStand(b, fid) }, 'docx')); return true;
      case 'fachSige': {   // ein Arbeitsablauf je Unterlage, erneutes Übernehmen aktualisiert nur Zeitraum, Firma und Bereich.
        // Steht dieselbe Arbeit schon im Plan (gleiche Firma, gleicher Zeitraum), kommt die Gefährdung auf Wunsch dort dazu, sonst stünde sie doppelt im Plan
        const gid = 'gf_' + fid, drin = da(b.vorgaenge).find(v => v.gef.some(y => y.id === gid));
        if (drin) { api.toast(`Steht schon im SiGe-Plan bei „${drin.titel}“.`, 5000); location.hash = '#sige/' + bid; return true; }
        const passt = !da(b.vorgaenge).some(v => v.id === 'v_' + fid) && f.d.firmaId && f.d.von && f.d.bis && da(b.vorgaenge).find(v => !da(b.fach).some(y => 'v_' + y.id === v.id) && v.firmaId === f.d.firmaId && v.von && v.bis && v.von <= f.d.bis && f.d.von <= v.bis);
        if (passt && confirm(`Im SiGe-Plan steht schon „${passt.titel}“ derselben Firma im gleichen Zeitraum. Die Gefährdung dort ergänzen?\n\nAbbrechen: eigenen Arbeitsablauf anlegen.`)) {
          await B().baustelle(bid, q => { const v = q.vorgaenge.find(y => y.id === passt.id); v.gef.unshift({ id: gid, ueber: true, ...T.sigeGef, gr: jeDaten(T.sigeGef.gr, f.d) }); if (!v.anhang2) v.anhang2 = T.anhang2(f); v.g = jetzt(); });
          api.toast(`Im SiGe-Plan bei „${passt.titel}“ ergänzt.`); location.hash = '#sige/' + bid; return true;
        }
        const id = 'v_' + fid, alt = da(b.vorgaenge).find(v => v.id === id), kopf = { titel: f.d.titel || '', firmaId: f.d.firmaId || '', bereich: f.d.bereich || '', von: f.d.von || '', bis: f.d.bis || '', weg: false, g: jetzt() };
        await B().baustelle(bid, q => { q.vorgaenge = q.vorgaenge || []; const v = q.vorgaenge.find(y => y.id === id), gef = [{ id: DB.id('g'), ueber: true, ...T.sigeGef, gr: jeDaten(T.sigeGef.gr, f.d) }];
          if (v) Object.assign(v, kopf, alt ? {} : { gef }); else q.vorgaenge.push({ id, gewerk: '', anhang2: T.anhang2(f), gef, erstellt: jetzt(), ...kopf }); });
        api.toast(alt ? 'Im SiGe-Plan aktualisiert.' : 'Als Arbeitsablauf in den SiGe-Plan übernommen.'); location.hash = '#sige/' + bid; return true;
      }
      case 'fachSpeichern': case 'fachStand': return speichern(T, b, f, act === 'fachStand');
    }
    return false;
  }
  async function speichern(T, b, f, mitStand) {
    const k = await B().kundeVon(b), { luecken, hin } = pruefen(b, f), id = b.id; let ok = 'ok';
    if (mitStand) {
      if (!k) { api.toast('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.', 6000); return true; }
      if (await Logo.fehlt(f.d.logo, k)) return true;
      ok = await Pflicht.fragen(T.name, luecken, { hin, kunde: k, folge: 'Fehlendes steht im Dokument als „offen“ oder „nicht beurteilt“. Der Stand ist als unvollständig markiert, mit dem nächsten Stand ergänzt du ihn.' }); if (!ok) return true;
    } else if (k && k.offen) { api.toast('Im Gerät gespeichert. Nach Drive geht es, sobald der Kunde feststeht.', 5000); return true; }
    await Vorgang.abschliessen({ was: mitStand ? T.name : 'Zwischenstand', okSchonGefragt: ok === 'weiter', sync: () => api.sync({ art: 'baustelle', id }), render: api.render, toast: api.toast, angekommen: async () => !((await DB.get('baustellen', id)) || { offen: 1 }).offen,
      setzen: async () => { await B().nameSetzen(id); if (!mitStand) return; const pfOffen = Pflicht.vermerk(luecken); await B().baustelle(id, q => { const u = q.fach.find(y => y.id === f.id), pend = staende(q, u).find(s => !s.docxId), g = jetzt(), anlass = (u.d.anlass || '').trim() || (naechsterStand(q, u.id, pend && pend.id) > 1 ? 'Fortschreibung' : 'Erstfassung');
        const sig = Uf.gilt(u.d.sig, abdruck(q, u)), unter = { sig, sigName: sig ? u.d.sigName || '' : '' };
        if (pend) Object.assign(pend, { datum: heute(), anlass, g, g0: g, pfOffen, ...unter }); else (q.fachstaende = q.fachstaende || []).push({ id: DB.id('s'), fid: u.id, nr: naechsterStand(q, u.id), datum: heute(), anlass, g, g0: g, pfOffen, ...unter });
        u.d = { ...u.d, titel: (u.d.titel || '').trim() || Pflicht.ohneName(), anlass: '', sig: null }; u.g = g; }); } });
    return true;
  }

  // ---------- Dokument (Word) ----------
  const kopfStd = T => T.ohneKopf ? 'ohne' : 'svg';   // Vorankündigung: Absender ist der Bauherr
  const dateiname = (T, f, s, ext) => `${B().san(`${T.datei}_${f.d.titel || 'ohne Bezeichnung'}`)}_${s.datum}_Stand${s.nr}_ENTWURF.${ext}`;
  async function dokument(b, f, k, stand) {
    const T = TYPEN[f.typ], { par, run, txt, titel, tabelle } = Word, DD = Word.dokument(), { bild, masse, fertig } = DD, sigK = stand && stand.sig, CM = 360000, O = [], s = b.stamm, { adresse, PERSON } = B(), BR = T.quer ? 14570 : 9638, W1 = T.quer ? 4200 : 3400;
    const nr = stand ? stand.nr : naechsterStand(b, f.id), datum = stand ? stand.datum : heute();
    const kv = z => tabelle([W1, BR - W1], null, z.map(([a, c]) => [{ t: a, b: 1, fill: 'EEF3F3' }, c || { t: 'noch offen', b: 1 }]));
    if (f.d.logo && k.id) { const l = await Logo.bild(k); if (l) O.push(par(bild(l.blob, l.w, l.h, 4.5 * CM, 1.6 * CM, 'Kundenlogo'), { after: 40, jc: 'right' })); }
    O.push(par(run(T.docTitel, { b: 1, sz: 32 }), { after: 40 }), txt(f.d.titel || 'ohne Bezeichnung', { b: 1, sz: 24 }), txt(`${T.ohneKopf ? '' : s.name + ', '}Stand ${nr} vom ${api.datumDE(datum)}`, { sz: 22 }));
    O.push(txt(`ENTWURF, Stand ${new Date().toLocaleString('de-DE')}. Endfassung nach Prüfung durch den Verfasser.`, { c: 'C62F22', sz: 18, after: 100 }), txt(T.rolleDoc, { after: 120 }));
    const ctx = { b, f, kv, tabelle, txt, titel, BR, teile: art => teileVon(b, f, art), datum: api.datumDE };
    if (!T.ohneKopf) O.push(titel('Baustelle'), kv([['Baustelle', [s.name, adresse(b)].filter(Boolean).join('\n')], ['Bauherr', s.bauherr], ['Bauleitung', [s.bauleitung, s.bauleitungTel].filter(Boolean).join(', ')]]));
    for (const a of T.abschnitte) {
      if (a.teile) { const l = teileVon(b, f, a.teile); O.push(titel(a.t), l.length ? T.teile[a.teile].doc(l, ctx) : txt('Noch nicht ermittelt.')); continue; }
      if (a.zaehlen) { O.push(titel(a.t), tabelle([BR - 5000, 1800, 3200], ['Prüfpunkt', 'Beurteilung', 'Fundstelle, Notiz'], a.felder.map(q => { const w = (q.opt.find(x => x[0] === f.d[q.k]) || [])[1]; return [q.t, { t: w || 'nicht beurteilt', b: !w || f.d[q.k] === 'offen' }, f.d[q.k + '_n'] || '']; }))); continue; }
      const z = a.felder.filter(q => zeigt(q, f.d) && (stufe(q, f.d, b) || q.sonst || !leer(f.d, q, b) || (q.art === 's' && (f.d[q.k + '_n'] || '').trim()))).map(q => [q.t, wert(b, f.d, q) || q.sonst]);
      const fotos = await BFoto.dokument(b, f.id, a.fotos, BR, { bild, masse, pflicht: !!stand });
      if (z.length || a.doc || fotos.length) O.push(titel(a.t)); if (a.doc) O.push(...a.doc(ctx)); if (z.length) O.push(kv(z)); O.push(...fotos);
    }
    // Unterschrift eines Dritten steht direkt unter den Angaben, die er unterschreibt
    if (T.unterschrift && sigK) O.push(...await Uf.absaetze(DD, sigK, stand.sigName, T.unterschrift[0], api.datumDE));
    else if (T.unterschrift) O.push(titel(T.unterschrift[0]), par(run(' '), { after: 360, keep: 1 }), par(run('_'.repeat(60)), { after: 0, keep: 1 }), txt(T.unterschrift[1], { sz: 18 }));
    O.push(titel('Rechtsgrundlagen'), txt(jeDaten(T.quellen, f.d)));
    const alle = [...staende(b, f).filter(q => q.nr < nr).reverse(), { nr, datum, anlass: stand ? stand.anlass : 'Vorschau' }];
    O.push(titel('Änderungsverzeichnis'), Word.verzeichnis([1200, 2200, BR - 3400], ['Stand', 'Datum', 'Anlass'], alle.map(q => [String(q.nr), api.datumDE(q.datum), q.anlass])));
    if (T.unterschrift) return fertig(O, `${T.name}: ${f.d.titel || ''}, Stand ${nr} vom ${api.datumDE(datum)}`, { quer: T.quer, kopf: [Kopf.art(f.d.kopf, kopfStd(T)), `Baustellenkoordination (SiGeKo) | ${T.name}`] });
    const v = await DB.setting('bnVorlage'), sig = v && v.sifa ? await masse(v.sifa) : null;
    if (sigK) O.push(titel('Unterschriften'), await Uf.block(DD, [{ titel: 'Verfasser', sig: v.sifa, unter: `${api.datumDE(datum)}, ${PERSON}${s.rolle ? ', ' + s.rolle : ''}` }, { titel: 'Auftraggeber (Exemplar erhalten)', sig: sigK, unter: Uf.unter(sigK, stand.sigName, api.datumDE) }]));
    else O.push(titel('Unterschrift des Verfassers'), par(sig ? bild(v.sifa, sig.w, sig.h, 5 * CM, 1.3 * CM, 'Unterschrift') : run(' '), { after: 0, keep: 1 }), txt(`${api.datumDE(datum)}, ${PERSON}${s.rolle ? ', ' + s.rolle : ''}`));
    return fertig(O, `${T.name}: ${f.d.titel || ''}, Stand ${nr} vom ${api.datumDE(datum)}`, { quer: T.quer, kopf: [Kopf.art(f.d.kopf, kopfStd(T)), `Baustellenkoordination (SiGeKo) | ${T.name}`] });
  }

  // Ausstehende Stände einer Baustelle ablegen. Aufruf aus Bau.abgleich vor dem Hochladen der Baustelle.
  async function hochladen(b, kundenOrdner, appDir) {
    let n = 0;
    for (const { id: sid, fid } of da(b.fachstaende).filter(s => !s.docxId)) {
      const f = da(b.fach).find(x => x.id === fid); if (!f) continue;   // Unterlage inzwischen entfernt
      const T = TYPEN[f.typ], k = await B().kundeVon(b); if (!k) throw new Error('Kunde nicht im Gerät');
      const kid = await kundenOrdner(k, B().istSvg(b)), k2 = await DB.get('kunden', k.id);
      // Nummer inzwischen auf einem anderen Gerät vergeben: neu vergeben
      b = await B().baustelle(b.id, q => { const s = q.fachstaende.find(y => y.id === sid); if (da(q.fachstaende).some(y => y.id !== sid && y.fid === fid && y.nr === s.nr)) s.nr = naechsterStand(q, fid, sid); });
      const s = b.fachstaende.find(y => y.id === sid), { ORDNER, san } = B();
      const dir = await Drive.ensureFolder(T.ordner, await Drive.ensureFolder(san(`Baustelle_${b.stamm.name}`), await Drive.ensureFolder(ORDNER, kid)));
      Busy.text(`Abgleich: ${T.name} erzeugen …`);
      const docxId = await Drive.upload(dateiname(T, f, s, 'docx'), DOCX, await dokument(b, f, k2, s), dir);
      b = await B().baustelle(b.id, q => { Object.assign(q.fachstaende.find(y => y.id === sid), { docxId, ordnerId: dir, sigAm: s.sig ? s.sig.am : null, sig: null, g: jetzt() }); }); n++;
    }
    return n;
  }

  function init(a) {
    api = a;
    const holen = async key => { const [bid, fid] = key.split('~'), b = await DB.get('baustellen', bid); return { bid, fid, b, f: b.fach.find(q => q.id === fid) }; };
    Uf.quelle('fach', {
      async kopf(key) { const { b, f } = await holen(key), T = TYPEN[f.typ]; return [`<b>${e(T.name)}</b> · ${e(b.stamm.name || '')}<br><span>${e(f.d.titel || '')}${T.unterschrift ? '' : ', Bestätigung: Exemplar erhalten'}</span>`, `Unterschrift${f.d.sigName ? ': ' + e(f.d.sigName) : ''}`]; },
      async setzen(key, sig) { const { bid, fid } = await holen(key); await B().baustelle(bid, q => { const u = q.fach.find(y => y.id === fid); u.d = { ...u.d, sig: sig && { ...sig, ab: abdruck(q, u) } }; u.g = jetzt(); }); }
    });
    // Auswahl, Datum und Zahlen ändern Hinweise und Pflichten: neu zeichnen, Textfelder und Daten erst beim Verlassen
    const FELDER = '[data-fa],[data-fat]', warte = new WeakMap(); let lauf = Promise.resolve(), neu = false;
    const zeichnen = () => { neu = false; lauf.then(() => B().ruhigZeichnen()); };
    document.addEventListener('change', ev => {
      const el = ev.target; if (!el.matches || !el.matches(FELDER)) return;
      clearTimeout(warte.get(el)); lauf = eingabe(el).catch(err => api.toast(err.message || String(err), 6000));
      neu = true; if (el.matches('select,[type=checkbox]') || document.activeElement !== el) zeichnen();
    });
    document.addEventListener('focusout', ev => { if (neu && ev.target.matches && ev.target.matches(FELDER)) zeichnen(); });
    // Texte schon während der Eingabe sichern, damit nichts verloren geht
    document.addEventListener('input', ev => {
      const el = ev.target; if (!el.matches || !el.matches(FELDER) || !el.matches('input[type=text],textarea')) return;
      clearTimeout(warte.get(el)); warte.set(el, setTimeout(() => { if (el.isConnected) eingabe(el).catch(() => {}); }, 600));
    });
  }
  // Felder aller Fachunterlagen für die Auswertung der Kundenunterlagen (js/unt.js)
  const ARTEN = { '': 'Text', z: 'Text, eine Zeile', d: 'JJJJ-MM-TT', n: 'ganze Zahl', w: 'Schlüssel aus opt', m: 'Liste aus opt', f: 'Firmenname', s: 'Schlüssel aus opt, Begründung in hinweis' };
  const felder = l => l.map(q => ({ k: q.k, t: q.t, art: q.art || '', format: ARTEN[q.art || ''], ...(q.opt || q.art === 's' ? { opt: q.opt || NACHWEIS } : {}) }));
  const schema = () => Object.values(TYPEN).map(T => ({ typ: T.typ, name: T.name, felder: felder(T.abschnitte.flatMap(a => a.felder || [])), teile: Object.fromEntries(Object.entries(T.teile || {}).map(([k, a]) => [k, { name: (T.abschnitte.find(q => q.teile === k) || {}).t || k, felder: felder(a.felder) }])) }));
  // Unterlage mit fester Kennung anlegen, innerhalb von Bau.baustelle(id, fn)
  const anlegen = (b, typ, id) => { const f = { id, typ, d: { titel: '', ...(TYPEN[typ].vorgabe ? TYPEN[typ].vorgabe(b) : {}) }, erstellt: jetzt(), g: jetzt() }; f.d.titel = f.d.titel || b.stamm.name || ''; b.fach = (b.fach || []).filter(q => q.id !== id); b.fach.push(f); return f; };
  const typ = T => { TYPEN[T.typ] = T; return { views: { [T.typ]: arg => ansicht(T.typ, arg) } }; };
  return { anzahl, typ, init, aktion, hochladen, block, unterlagen, staende, anlegen, get schema() { return schema(); }, name: f => TYPEN[f.typ].name, typVon: (b, id) => { const f = da(b.fach).find(x => x.id === id); return f && TYPEN[f.typ]; }, gefahrstoff: b => unterlagen(b).filter(f => TYPEN[f.typ].sigeGef), _test: { pruefen, dokument, teileVon } };
})();
