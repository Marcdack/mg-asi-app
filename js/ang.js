// SiGeKo, Angebot für den Kunden (Marco 24.12.2026): entsteht aus der Kalkulation der Baustelle (js/unt.js), Ausgabe als Word, PDF auf Wunsch.
// Eingaben liegen in b.stamm (ang_…) und je Leistung in b.aufwand (text, wahl), abgelegte Angebote in b.angebote. Die App versendet nichts.
// Preise und Ansätze stehen nie im Code. Standardtexte sind je Auftragnehmer in den Kalkulationsansätzen und je Angebot änderbar.
const Ang = (() => {
  let api = null;
  const e = s => api.e(s), B = () => Bau.teile, U = () => Unt.teile, da = l => (l || []).filter(x => !x.weg), jetzt = () => new Date().toISOString(), str = x => String(x ?? '').trim();
  const heute = () => new Date().toLocaleDateString('sv-SE'), plusTage = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE'); };
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ORDNER = 'Angebot';
  const STAND = [['offen', 'offen'], ['angenommen', 'angenommen'], ['abgelehnt', 'abgelehnt']];
  // Schlüssel, Bezeichnung, Vorgabe. {Stundensatz} setzt den Satz des Angebots ein
  const TEXTE = [
    ['ein', 'Einleitung', 'vielen Dank für Ihre Anfrage. Für das oben genannte Bauvorhaben erhalten Sie folgendes Angebot.'],
    ['mehr', 'Zusätzliche Leistungen', 'Zusätzliche Begehungen, Bauzeitverlängerungen, weitere Gewerke und Planänderungen werden nach vorheriger Abstimmung nach Stunden mit {Stundensatz} je Stunde berechnet.'],
    ['mit', 'Mitwirkung des Auftraggebers', 'Der Auftraggeber stellt Unterlagen, Terminpläne und Ansprechpartner vollständig und rechtzeitig bereit, teilt Änderungen am Bauablauf umgehend mit und ermöglicht den Zugang zur Baustelle.'],
    ['grenze', 'Nicht enthalten', 'Nicht enthalten sind Bauleitung, Objektüberwachung und die Prüfung von Arbeitsmitteln. Die Verantwortung des Bauherrn und die Arbeitsschutzpflichten der Arbeitgeber bleiben unberührt (§ 3 Abs. 1a und § 5 Abs. 3 BaustellV).'],
    ['beding', 'Zahlung und Vertragsbedingungen', ''],
    ['schluss', 'Schlusssatz', 'Für Rückfragen stehen wir Ihnen gern zur Verfügung.']
  ];
  const BESCHREIBUNG = {
    sichten: 'Durchsicht der gelieferten Unterlagen zum Bauvorhaben', vor: 'Vorbereitung für die Unterschrift des Bauherrn und den Aushang auf der Baustelle',
    grund: 'Koordination der Arbeitsschutzmaßnahmen bei der Planung der Ausführung', sige: 'Erstellung für das Bauvorhaben auf Grundlage der gelieferten Unterlagen',
    ufs: 'Angaben zu Sicherheit und Gesundheitsschutz bei späteren Arbeiten am Bauwerk', ordnung: 'Regelungen für alle Firmen auf der Baustelle', anlauf: 'Abstimmung des Arbeitsschutzes vor Beginn der Arbeiten',
    beg: 'Begehung mit schriftlichem Protokoll und Fotos', bespr: 'Teilnahme an Besprechungen zum Bauablauf', fort: 'Anpassung bei erheblichen Änderungen in der Ausführung',
    asp: 'Plan für Arbeiten in kontaminierten Bereichen nach TRGS 524', asb: 'Prüfung der Unterlagen der Fachfirma und Koordination mit den anderen Gewerken',
    unterw: 'Einweisung in die Regelungen der Baustelle, ersetzt nicht die Unterweisung durch die Arbeitgeber', ende: 'Zusammenstellung und Übergabe an den Auftraggeber'
  };
  const posText = (p, c) => str(p.text) || [BESCHREIBUNG[p.key], str(((c.leistungen || {})[p.key] || {}).hinweis)].filter(Boolean).map(t => t.replace(/\.$/, '')).join('. ');
  const satzText = r => r.satz === null ? 'dem vereinbarten Satz' : `${U().eur(r.satz)}${r.klein ? '' : ' netto'}`;
  const text = (b, c, r, k) => (str(b.stamm['ang_' + k]) || str(c['ang_' + k]) || TEXTE.find(x => x[0] === k)[2]).replace(/\{Stundensatz\}/g, satzText(r));
  const angebote = b => da(b.angebote).sort((x, y) => String(y.erstellt).localeCompare(String(x.erstellt)));
  const empfaenger = (b, k) => str(b.stamm.ang_empf) || [k.name, k.anschrift, [k.plz, k.ort].filter(Boolean).join(' ')].filter(x => str(x)).join('\n');
  // Laufende Nummer über alle Baustellen: Jahr und dreistellige Zahl, je Angebot änderbar
  async function nummer(ausser) {
    const j = heute().slice(0, 4), l = (await DB.all('baustellen')).flatMap(b => b.angebote || []).filter(x => x.id !== ausser).map(x => new RegExp(`^${j}-(\\d+)$`).exec(x.nr)).filter(Boolean).map(m => Number(m[1]));
    return `${j}-${String(Math.max(0, ...l) + 1).padStart(3, '0')}`;
  }
  const vergeben = async (nr, ausser) => (await DB.all('baustellen')).some(b => (b.angebote || []).some(x => x.id !== ausser && x.nr === nr));

  // Inhalt des Angebots als reine Daten. Beim Ablegen gespeichert, damit das Dokument dem Stand beim Ablegen entspricht
  function inhalt(b, k, c, nr) {
    const { rechne, eur, de, firmaVon, firmaFelder, FORMEN, textPau, KLEIN } = U(), r = rechne(b, c), s = b.stamm, f = firmaVon(b, c), einzeln = r.g === 'pos', datum = heute();
    const zeile = x => {
      const m = x.p.modell || 'std', t = [posText(x.p, c), m === 'pau' && Number(x.mehr) ? `Einschließlich ${de(x.mehr)} Stunden Mehraufwand` : ''].filter(Boolean).join('. ');
      const menge = { std: x.std === null ? '' : `${de(x.std)} h`, stk: x.menge === null ? '' : `${de(x.menge)} ×`, pau: 'pauschal', mon: x.menge === null ? '' : `${de(x.menge)} Monate`, proz: `${str(x.p.preis)} % der Bausumme` }[m] || '';
      const preis = { auf: r.satz === null ? 'nach Aufwand' : `nach Aufwand, ${eur(r.satz)} je Stunde`, frei: 'kostenfrei', inkl: 'enthalten' }[m];
      return { titel: x.p.titel || 'Leistung', text: t, anzahl: x.menge ? `${de(x.menge)} ×` : '', menge: ['auf', 'frei', 'inkl'].includes(m) ? '' : menge, ep: x.ep === null || x.ep === undefined ? '' : eur(x.ep), gp: preis || (x.btr === null ? 'offen' : eur(x.btr)) };
    };
    const fest = r.l.filter(x => !x.p.wahl), fk = r.fahrt;
    return { nr, datum, gueltig: plusTage(datum, tage(b, c)), firma: s.kalkFirma || U().vorgabeFirma(b, c),
      an: { name: f.name || '', anschrift: f.anschrift || '', person: f.person || '', kontakt: f.kontakt || '', fuss: [f.name, f.anschrift, ...firmaFelder(f).filter(q => ['kontakt', 'register', 'leitung', 'aufsicht', 'ustId', 'haftung'].includes(q[0]) && str(f[q[0]])).map(q => q[0] === 'kontakt' ? f.kontakt : `${q[1].replace(/: Gericht und Nummer|, falls vorhanden|: Versicherer.*$/g, '').replace(/^Alle /, '')}: ${f[q[0]]}`)].filter(x => str(x)).join(' · ') },
      empf: empfaenger(b, k) + (anschriftFehlt(b, k) ? '\nAnschrift offen' : ''), anrede: str(s.ang_anrede) || 'Sehr geehrte Damen und Herren,', bau: [['Bauvorhaben', s.name || ''], ['Ort', B().adresse(b)], ['Bauherr', s.bauherr || ''], ['Ausführungszeit', s.beginn && s.ende ? `${api.datumDE(s.beginn)} bis ${api.datumDE(s.ende)}` : '']].filter(x => str(x[1])),
      einzeln, zeilen: fest.map(zeile), wahl: r.l.filter(x => x.p.wahl).map(zeile), gesamt: einzeln ? null : { menge: r.g === 'std' ? `${de(r.summe)} h` : r.g === 'mon' && r.zeit ? `${r.zeit.monate} Monate` : r.g === 'proz' ? `${str(s.kalkWert)} % der Bausumme` : 'pauschal', gp: r.hon === null ? 'offen' : eur(r.hon) },
      fahrt: fk.btr ? { text: fk.kurz, gp: eur(fk.btr) } : { text: fk.btr === 0 ? 'Fahrtkosten sind enthalten.' : 'noch nicht berechnet', gp: fk.btr === 0 ? '' : 'offen' }, summe: r.netto === null ? 'offen' : eur(r.netto), klein: r.klein, ust: r.ust ? `zuzüglich ${de(r.ust)} % Umsatzsteuer` : '', ustB: r.brutto === null ? '' : eur(Math.round((r.brutto - r.netto) * 100) / 100), brutto: r.brutto === null ? '' : eur(r.brutto), steuer: r.klein ? KLEIN : '', betrag: r.brutto ?? r.netto,
      abs: [['', [textPau(b, c, r), fk.btr ? '' : fk.btr === 0 ? 'Fahrtkosten sind in den Preisen enthalten.' : ''].filter(Boolean).join(' ')], ...['mehr', 'mit', 'grenze', 'beding'].map(q => [TEXTE.find(x => x[0] === q)[1], text(b, c, r, q)])].filter(x => x[1]),
      kopf: s.ang_kopf || '', unterlagen: da(b.unterlagen).map(x => x.name + (str(x.stand) ? `, Stand ${str(x.stand)}` : '')), ein: text(b, c, r, 'ein'), schluss: text(b, c, r, 'schluss') };
  }
  const anschriftFehlt = (b, k) => { const z = empfaenger(b, k).split('\n').filter(x => x.trim()); return z.length < 2 || !/\b\d{4,5}\b/.test(z.slice(1).join(' ')); };
  const tage = (b, c) => { const n = U().zahl(str(b.stamm.ang_tage) || str(c.ang_tage)); return n === null ? 30 : Math.round(n); };
  // Fehlende Pflichtangaben und Hinweise. Mit Lücken wird das Angebot als unvollständiger Entwurf abgelegt
  async function pruefen(b, k, c) {
    const { rechne, firmaVon, firmaFehlt } = U(), r = rechne(b, c), f = firmaVon(b, c), ka = '#unt/' + b.id, luecken = Bau.teile.luecken(b, true), hin = [], fehlt = (t, h, z) => luecken.push({ s: 'P', t, h, z }), nr = str(b.stamm.ang_nr);
    if (!r.l.some(x => !x.p.wahl)) fehlt('Mindestens eine Leistung', ka, '#untPos');
    const offen = r.l.filter(x => x.btr === null && (r.g === 'pos' || x.p.wahl)); for (const x of offen) fehlt(`${x.p.titel || 'Leistung ohne Bezeichnung'}: ${x.weg}`, ka, `[data-unta^="${x.p.id}."].pflicht, [data-unta^="${x.p.id}."]`);
    if (r.g !== 'pos' && r.hon === null) fehlt(`Gesamtpreis: ${r.hweg}`, ka, '#untSumme'); if (r.g === 'std' && r.stdOffen) fehlt('Stunden bei einer Leistung', ka, '[data-unta].pflicht');
    if (r.fahrt.btr === null) fehlt(`Fahrtkosten: ${r.fahrt.weg}`, ka, '[data-unts="entfernung"]');
    const fe = firmaFehlt(f).filter(x => x !== 'Umsatzsteuer' || !['19', 'k'].includes(b.stamm.kalkUst)); if (!f.name) fehlt('Auftragnehmer', ka, '[data-unts="kalkFirma"]'); else if (fe.length) fehlt(`Auftragnehmer ${f.name}: ${fe.join(', ')}`, '#unt/kalk', '[data-untc^="firmen."].pflicht');
    { if (anschriftFehlt(b, k)) fehlt('Anschrift des Auftraggebers', '#ang/' + b.id, '[data-unts="ang_empf"]'); }
    if (nr && await vergeben(nr)) hin.push({ t: `Angebotsnummer ${nr} ist schon vergeben, die App nimmt die nächste freie`, z: '[data-unts="ang_nr"]' });
    if (r.l.some(x => !str(x.p.titel))) hin.push('Eine Leistung hat keine Bezeichnung');
    if (Unt.annahmenOffen) { const n = await Unt.annahmenOffen(b); if (n) hin.push(`${n === 1 ? '1 Vorschlag' : n + ' Vorschläge'} aus den Kundenunterlagen noch nicht entschieden`); }
    if (!b.stamm.beginn || !b.stamm.ende) hin.push('Bauzeit nicht angegeben');
    return { luecken, hin };
  }

  // ---------- Word ----------
  const G = { linie: 'A6A6A6', kopf: 'D9D9D9', feld: 'F2F2F2' }, OHNE = { linie: 'none' };
  // Briefbogen: {{Inhalt}} steht in einem eigenen Absatz und wird durch das Angebot ersetzt, die übrigen Platzhalter durch Text (auch in Kopf- und Fußzeilen)
  async function aufBogen(bogen, xml, werte, bilder) {
    const { TEILE, parse, ser, absaetze, ersetzen } = Kd.werkzeug, W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', ein = await Zip.lesen(bogen); let da = false;
    for (const t of ein.filter(x => TEILE.test(x.name))) {
      const d = parse(t.data);
      for (const p of [...d.getElementsByTagNameNS(W, 'p')]) {
        const s = p.textContent.trim();
        if (s === '{{Inhalt}}') { const q = new DOMParser().parseFromString(`<w:body xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">${xml}</w:body>`, 'application/xml'); if (q.getElementsByTagName('parsererror').length) throw new Error('Angebot nicht lesbar'); for (const n of [...q.documentElement.childNodes]) p.before(d.importNode(n, true)); p.remove(); da = true; }
        // Mehrzeilige Anschrift: je Zeile ein Absatz im Format des Platzhalters
        else if (s === '{{Empfänger}}') { for (const z of werte['Empfänger'].split('\n')) { const n = p.cloneNode(true); p.before(n); for (const ts of absaetze({ getElementsByTagNameNS: (...a) => n.getElementsByTagNameNS(...a) })) ersetzen(ts, () => z); } p.remove(); }
      }
      for (const ts of absaetze(d)) ersetzen(ts, n => werte[n] ?? '');
      t.data = ser(d);
    }
    if (!da) throw new Error('Im Briefbogen fehlt der Platzhalter {{Inhalt}}');
    await Uf.medien(ein, bilder.map((b, i) => ({ ...b, datei: b.datei.replace('media/', 'media/angebot_') })));
    return Zip.schreiben(ein);
  }
  async function dokument(m, vorschau) {
    const bogen = (await Unt.boegen())[m.firma];
    const { par, run, txt, titel, tabelle } = Word, DD = Word.dokument(), { fertig } = DD, O = [], re = (t, o = {}) => ({ t, jc: 'right', ...o }), h = t => titel(t, { sz: 24, before: 180 });
    if (vorschau) O.push(txt('VORSCHAU, noch kein gültiges Angebot', { b: 1, c: 'C62F22', sz: 18, after: 120 }));
    else if (m.unvollst) O.push(txt('ENTWURF, unvollständig, noch kein gültiges Angebot. Mit „offen“ gekennzeichnete Angaben fehlen und sind in der Summe nicht enthalten.', { b: 1, c: 'C62F22', sz: 18, after: 120 }));
    if (!bogen) O.push(tabelle([5638, 4000], null, [[{ xml: txt([m.an.name, m.an.anschrift].filter(Boolean).join(' · '), { sz: 15, c: '595959', after: 100 }) + m.empf.split('\n').map(z => txt(z, { after: 0 })).join('') },
      { xml: [['Angebot Nr.', m.nr], ['Datum', api.datumDE(m.datum)], ['Gültig bis', api.datumDE(m.gueltig)], ['Ansprechpartner', m.an.person]].filter(x => x[1]).map(([a, t]) => par(run(a + ': ', { b: 1 }) + run(t), { after: 20 })).join('') }]], OHNE));
    O.push(par(run('Angebot Sicherheits- und Gesundheitsschutzkoordination', { b: 1, sz: 32 }), { before: bogen ? 240 : 480, after: 20 }), txt('Grundlage: § 3 Baustellenverordnung (BaustellV), RAB 30', { sz: 18, c: '595959', after: 120 }));
    O.push(tabelle([3000, 6638], null, m.bau.map(([a, t]) => [{ t: a, b: 1, fill: G.feld }, t]), G), txt(m.anrede, { before: 200, after: 100 }), txt(m.ein, { after: 100 }));
    const kopf = m.einzeln ? ['Nr.', 'Leistung', 'Menge', re('Einzelpreis'), re('Gesamt')] : ['Nr.', 'Leistung', 'Anzahl'], br = m.einzeln ? [600, 4538, 1500, 1500, 1500] : [600, 7738, 1300];
    // Summenblock und letzte Leistung bleiben auf einer Seite zusammen (keep)
    const leistung = (z, keep) => ({ xml: txt(z.titel, { b: 1, after: 0, keep }) + (z.text ? txt(z.text, { sz: 19, after: 0, keep }) : '') }), zeile = (z, i) => m.einzeln ? [String(i + 1), leistung(z, i === m.zeilen.length - 1), z.menge, ...(z.ep ? [re(z.ep), re(z.gp)] : [re(z.gp, { span: 2 })])] : [String(i + 1), leistung(z), z.anzahl];
    // Netto, Umsatzsteuer und Gesamtpreis stehen in einer Tabellenzeile: Google Docs trennt sie sonst beim PDF auf zwei Seiten (keepNext wird dort nicht beachtet)
    const ende = [[m.klein ? 'Endpreis' : 'Summe netto', m.summe, 1], ...(m.brutto ? [[m.ust, m.ustB], ['Gesamtpreis brutto', m.brutto, 1]] : [])], spalte = (i, jc) => ({ fill: G.feld, xml: ende.map((x, n) => txt(x[i], { b: x[2], jc, after: n < ende.length - 1 ? 50 : 0 })).join('') });
    const summen = [...[m.gesamt && [`Alle Leistungen, ${m.gesamt.menge}`, m.gesamt.gp], m.fahrt.gp && [`Fahrtkosten: ${m.fahrt.text}`, m.fahrt.gp]].filter(Boolean).map(([t, w]) => [{ t, keep: 1 }, re(w)]), [spalte(0), spalte(1, 'right')]];
    O.push(h('Leistungen'), tabelle(br, kopf, [...m.zeilen.map(zeile), ...(m.zeilen.length ? [] : [['', { t: 'Leistungen offen', b: 1 }, ...(m.einzeln ? ['', '', ''] : [''])]]), ...(m.einzeln ? summen.map(([a, w]) => [{ ...a, span: 4 }, w]) : [])], G));
    if (!m.einzeln) O.push(txt('', { after: 60 }), tabelle([7638, 2000], null, summen, G));
    if (m.steuer) O.push(txt(m.steuer, { before: 80 }));
    if (m.wahl.length) O.push(h('Wahlfreie Leistungen'), txt(`Nicht im Gesamtpreis enthalten. Bitte ankreuzen, was zusätzlich beauftragt wird.${m.brutto ? ' Preise netto zuzüglich Umsatzsteuer.' : ''}`), tabelle([600, 6038, 3000], ['', 'Leistung', re('Preis')], m.wahl.map(z => ['☐', leistung(z), re([z.ep && z.menge !== 'pauschal' ? `${z.menge.replace(/ ×$/, '')} × ${z.ep}` : '', z.gp].filter(Boolean).join(' = '))]), G));
    for (const [t, w] of m.abs) { if (t) O.push(h(t)); O.push(...w.split('\n').filter(z => z.trim()).map(z => txt(z, t ? {} : { before: 80 }))); }
    if (m.unterlagen.length) O.push(h('Grundlage der Kalkulation'), ...m.unterlagen.map(z => txt('• ' + z, { after: 0 })));
    // Eigene Unterschrift nur, wenn für dieses Angebot gewählt; Auftraggeber, wenn am Handy unterschrieben (siehe unterschrieben)
    const s1 = m.sifa && !vorschau ? await Uf.sifa(true) : null, s2 = m.sigK || null, zelle = async s => ({ xml: s ? par(await Uf.bild(DD, s, 'Unterschrift'), { before: 100, after: 40, keep: 1 }) : txt('', { after: 1000, keep: 1 }) }), unten = t => ({ xml: txt(t || 'Ort, Datum, Unterschrift', { sz: 18, after: 0 }) });
    O.push(txt(m.schluss, { before: 200, after: 160, keep: 1 }), tabelle([4819, 4819], [m.an.name || 'Auftragnehmer offen', 'Auftrag erteilt (Auftraggeber)'], [[await zelle(s1), await zelle(s2)], [unten(s1 && `${api.datumDE(m.datum)}, ${B().PERSON}`), unten(s2 && Uf.unter(s2, m.sigName, api.datumDE))]], G));
    if (bogen) return aufBogen(bogen.blob, O.join(''), { 'Empfänger': m.empf, Datum: api.datumDE(m.datum), Angebotsnummer: m.nr, 'Gültig bis': api.datumDE(m.gueltig), Ansprechpartner: m.an.person }, DD.bilder);
    return fertig(O, `${m.an.fuss} · Angebot ${m.nr}`, { sz: 21, kopf: [Kopf.art(m.kopf, 'ohne'), ''] });
  }
  // Eigene Unterschrift: bei privaten Aufträgen vorbelegt, bei der SVG nur auf Ansage (wer für die SVG unterschreiben darf, entscheidet die SVG)
  const mitSifa = b => b.stamm.ang_sifa ? b.stamm.ang_sifa === 'ja' : B().fuer(b) === 'privat';
  const dateiname = (m, b, end) => `Angebot_${B().san(m.nr)}_${B().san(b.stamm.name || '')}_${m.datum}.${end}`;

  // ---------- Ansicht ----------
  const views = { async ang(arg) { const b = arg && await DB.get('baustellen', arg); return b ? blatt(b) : '<p>Baustelle nicht im Gerät. „Alles abgleichen“ holt sie aus Drive.</p>'; } };
  async function blatt(b) {
    const bogen = await Unt.boegen(), c = await Unt.kalkB(b), k = await B().kundeVon(b) || b.kunde, { luecken, hin } = await pruefen(b, k, c), nr = str(b.stamm.ang_nr) || await nummer(), m = inhalt(b, k, c, nr), s = b.stamm, r = U().rechne(b, c), l = angebote(b);
    const z = (t, key, ph, rows) => `<label class="f"><span>${t}</span>${rows ? `<textarea rows="${rows}"${key === 'ang_empf' ? ` data-pf="P" data-pfleer="${luecken.some(x => /^Anschrift/.test(x.t)) ? 1 : 0}"` : ''} data-unts="${key}" placeholder="${e(ph)}">${e(s[key] || '')}</textarea>` : `<input type="text" data-unts="${key}" value="${e(s[key] || '')}" placeholder="${e(ph)}">`}</label>`;
    const drv = i => `https://drive.google.com/file/d/${encodeURIComponent(i)}/view`;
    return `<h2>Angebot</h2><p><a href="#unt/${e(b.id)}">Kalkulation: ${e(s.name || 'Baustelle ohne Bezeichnung')}</a></p><p class="mut">${e(b.kunde.name)} · ${e(kundeArt(b.kunde))} ${B().fuerBadge(b)}</p>
      <div class="card" id="angPruef"><b>${m.brutto ? `${m.summe} netto, ${m.brutto} brutto` : m.klein ? `${m.summe} Endpreis` : `${m.summe} netto`}</b><br><span class="mut">Auftragnehmer: ${e(m.an.name || 'noch keiner')} · ${bogen[m.firma] ? 'mit Briefbogen' : 'ohne Briefbogen, neutrale Gestaltung'}</span>
        ${luecken.length ? `<p><span class="badge warn">noch nicht vollständig</span></p><ul>${luecken.map(x => `<li>${e(x.t)}</li>`).join('')}</ul><p><a class="btn" href="#unt/${e(b.id)}">Kalkulation</a> <a class="btn" href="#unt/kalk">Auftragnehmer</a> <a class="btn" href="#bau/${e(b.id)}">Baustelle</a></p>` : '<p><span class="badge ok">vollständig</span></p>'}
        ${hin.length ? `<p class="mut">Hinweise: ${e(hin.map(x => x.t || x).join(', '))}.</p>` : ''}</div>
      <h3>Kopf</h3><div class="card">${z('Auftraggeber mit Anschrift', 'ang_empf', empfaenger({ stamm: {} }, k), 4)}${z('Anrede', 'ang_anrede', 'Sehr geehrte Damen und Herren,')}
        <div class="row"><div class="grow">${z('Angebotsnummer', 'ang_nr', nr)}</div><div class="grow">${z('Gültig, Tage ab Ausstellung', 'ang_tage', String(tage({ stamm: {} }, c)))}</div></div></div>
      <h3>Leistungen</h3>${r.l.map(x => `<div class="card"><b>${e(x.p.titel || 'ohne Bezeichnung')}</b> <span class="mut">${x.btr === null ? '' : e(x.weg)}</span>${x.btr === null ? ` <span class="badge warn">${e(x.weg)}</span>` : ''}
        <label class="f"><span>Im Angebot</span>${B().wahlHtml([['1', 'wahlfrei, nicht in der Summe']], x.p.wahl || '', `data-unta="${e(x.p.id)}.wahl"`, '', 'fester Bestandteil')}</label>
        <label class="f"><span>Beschreibung für den Kunden</span><textarea rows="2" data-unta="${e(x.p.id)}.text" placeholder="${e(posText({ key: x.p.key }, c))}">${e(x.p.text || '')}</textarea></label></div>`).join('') || '<p class="mut">Noch keine Leistung. Bitte zuerst kalkulieren.</p>'}
      <details class="card" id="angTexte"><summary><b>Texte</b> <span class="mut">nur für dieses Angebot ändern</span></summary>${TEXTE.map(([key, t, w]) => z(t, 'ang_' + key, str(c['ang_' + key]) || w, 3)).join('')}<p class="mut">Leere Felder folgen der grau angezeigten Vorgabe. Vorgaben je Auftragnehmer stehen in den <a href="#unt/kalk">Kalkulationsansätzen</a>.</p></details>
      <div class="card">${bogen[m.firma] ? '<p class="mut">Dokumentenkopf: Briefbogen des Auftragnehmers aus Drive.</p>' : Kopf.wahl(s.ang_kopf, 'data-unts="ang_kopf"', '', { std: 'ohne', arten: ['ohne', 'mg'], hinweis: 'Für diesen Auftragnehmer ist kein Briefbogen hinterlegt.' })}<label class="f"><span>Deine Unterschrift im Angebot</span>${B().wahlHtml([['ja', 'einsetzen'], ['nein', 'Feld frei lassen']], s.ang_sifa || '', 'data-unts="ang_sifa"', '', `wie üblich (${B().fuer(b) === 'privat' ? 'einsetzen' : 'Feld frei lassen, Auftrag der SVG'})`)}</label>${mitSifa(b) ? await Uf.sifaZeile() : ''}
        <p><button type="button" class="btn" data-act="angVorschau">Vorschau (Word) herunterladen</button> <button type="button" class="btn ye" data-act="angAblegen">Angebot ablegen &amp; abgleichen</button></p>
        <p class="mut">Ablage im Kundenordner unter ${B().ORDNER}/Baustelle/${ORDNER} als Word. Die App versendet nichts. Ist der Auftraggeber eine Privatperson, bitte Widerrufsbelehrung prüfen (§ 312g BGB), sie ist nicht enthalten.</p></div>
      <h3>Abgelegte Angebote (${l.length})</h3><div class="list card">${l.map(x => `<div class="lrow"><span class="grow">Nr. ${e(x.nr)} vom ${api.datumDE(x.datum)} ${Pflicht.badge(x)}<br><span class="mut">${x.betrag === null || x.betrag === undefined ? '' : U().eur(x.betrag)} · gültig bis ${api.datumDE(x.gueltig)}</span><br>${x.docxId ? `<a href="${drv(x.docxId)}" target="_blank" rel="noopener">Word ↗</a>${x.pdfId ? ` <a href="${drv(x.pdfId)}" target="_blank" rel="noopener">PDF ↗</a>` : ''} ${Pdf.knopf(x.docxId, x.pdfId)}` : '<span class="badge">wartet auf Abgleich</span>'}
        ${B().wahlHtml(STAND, x.stand || 'offen', `data-untang="${e(x.id)}.stand"`, '', null)}${auftragHtml(b, x)}</span>${Vorgang.wegKnopf('angWeg', x.id)}</div>`).join('') || '<span class="mut">noch keins</span>'}</div>`;
  }
  // Auftragserteilung am Handy: zusätzliche, unterschriebene Fassung neben dem Angebot, das Angebot selbst bleibt unverändert
  const auftragHtml = (b, x) => x.sigDocxId ? `<br><span class="badge ok">Auftrag am Handy unterschrieben ${x.sigAm ? api.datumDE(x.sigAm.slice(0, 10)) : ''}</span> <a href="https://drive.google.com/file/d/${e(x.sigPdfId || x.sigDocxId)}/view" target="_blank" rel="noopener">ansehen ↗</a> ${Pdf.knopf(x.sigDocxId, x.sigPdfId)}`
    : x.sig ? '<br><span class="badge">Auftrag unterschrieben, wartet auf Abgleich</span>' : x.docxId && x.m && x.stand !== 'abgelehnt' ? (x.m.unvollst ? '<br><span class="mut">Unvollständiger Entwurf, für eine Unterschrift bitte ergänzen und neu ablegen.</span>' : x.gueltig < heute() ? '<br><span class="mut">Gültigkeit abgelaufen, für eine Unterschrift bitte neu anbieten.</span>' : `<label class="f"><span>Name des Unterzeichners (Druckschrift)</span><input type="text" data-angname="${e(x.id)}"></label>${Uf.feld('ang', b.id + '~' + x.id, null, { wer: 'Auftraggeber' })}`) : '';
  async function aktion(t) {
    const act = t.dataset.act, x = t.dataset.id; if (!act || !act.startsWith('ang')) return false;
    const id = api.aktuell().arg, b = await DB.get('baustellen', id); if (!b) return true;
    const c = await Unt.kalkB(b), k = await B().kundeVon(b);
    if (act === 'angVorschau') { const m = inhalt(b, k || b.kunde, c, str(b.stamm.ang_nr) || await nummer()); api.speichern(await dokument(m, true), 'VORSCHAU_' + dateiname(m, b, 'docx')); api.toast('Vorschau wird heruntergeladen.'); return true; }
    if (act === 'angWeg') { const q = b.angebote.find(y => y.id === x); if (!Vorgang.entfernenOk({ was: `Angebot ${q.nr}`, imDrive: !!q.docxId, ueberall: true })) return true; await B().baustelle(id, y => { const z = y.angebote.find(w => w.id === x); z.weg = true; delete z.m; z.g = jetzt(); }); await api.render(); return true; }
    if (act !== 'angAblegen') return false;
    if (!k) { api.toast('Kunde ist nicht im Gerät. Bitte „Alles abgleichen“.', 6000); return true; }
    const { luecken, hin } = await pruefen(b, k, c), ok = await Pflicht.fragen('Angebot', luecken, { hin, kunde: k, folge: 'Das Angebot wird als unvollständiger Entwurf abgelegt, Fehlendes steht darin als „offen“. Für die Abgabe an den Kunden ergänzen und neu ablegen.' }); if (!ok) return true;
    await Vorgang.abschliessen({ was: 'Angebot', okSchonGefragt: ok === 'weiter', sync: () => api.sync({ art: 'baustelle', id }), render: api.render, toast: api.toast, angekommen: async () => !((await DB.get('baustellen', id)) || { offen: 1 }).offen,
      setzen: async () => {
        // Ein Angebot, das noch nicht in Drive ist (Abgleich fehlgeschlagen), wird ersetzt statt verdoppelt
        const pend = da(b.angebote).find(y => !y.docxId && !y.weg), fest0 = str(b.stamm.ang_nr), fest = fest0 && await vergeben(fest0) ? '' : fest0; await B().nameSetzen(id); const pfOffen = Pflicht.vermerk(luecken), m = inhalt(await DB.get('baustellen', id), k, c, fest || (pend && !pend.fest ? pend.nr : await nummer(pend && pend.id))), g = (m.sifa = mitSifa(b) && !pfOffen, m.unvollst = !!pfOffen, jetzt()), neu = { pfOffen, nr: m.nr, fest: !!fest, datum: m.datum, gueltig: m.gueltig, betrag: m.betrag, m, g };
        await B().baustelle(id, q => { const y = pend && q.angebote.find(z => z.id === pend.id); if (y) Object.assign(y, neu); else (q.angebote = q.angebote || []).push({ id: DB.id('an'), stand: 'offen', erstellt: g, ...neu }); if (fest0) { q.stamm = { ...q.stamm, ang_nr: '' }; q.stammG = g; } });
      } });
    await api.render(); return true;
  }
  // Aufruf aus Bau.abgleich vor dem Hochladen der Baustelle
  async function hochladen(b, kundenOrdner, appDir) {
    let n = 0; const id = b.id;
    for (const { id: aid } of da(b.angebote).filter(x => !x.docxId && x.m)) {
      const k = await B().kundeVon(b); if (!k) throw new Error('Kunde nicht im Gerät');
      const dir = await Drive.ensureFolder(ORDNER, await Drive.ensureFolder(B().san(`Baustelle_${b.stamm.name}`), await Drive.ensureFolder(B().ORDNER, await kundenOrdner(k, B().istSvg(b)))));
      let a = b.angebote.find(x => x.id === aid);
      if (await vergeben(a.nr, aid)) {   // Nummer inzwischen auf einem anderen Gerät vergeben
        if (a.fest) throw new Error(`Angebotsnummer ${a.nr} ist schon vergeben. Bitte Angebot entfernen und mit neuer Nummer ablegen.`);
        const nr = await nummer(aid); b = await B().baustelle(id, q => { const y = q.angebote.find(x => x.id === aid); y.nr = nr; y.m.nr = nr; y.g = jetzt(); }); a = b.angebote.find(x => x.id === aid);
      }
      Busy.text('Abgleich: Angebot erzeugen …');
      const docxId = await Drive.upload(dateiname(a.m, b, 'docx'), DOCX, await dokument(a.m), dir);
      b = await B().baustelle(id, q => { const y = q.angebote.find(x => x.id === aid); Object.assign(y, { docxId, ordnerId: dir, g: jetzt() }); }); n++;   // m bleibt: Grundlage der Fassung mit Unterschrift des Auftraggebers
    }
    for (const { id: aid } of da(b.angebote).filter(x => x.docxId && x.m && x.sig && !x.sigDocxId && !x.weg)) {
      const a = b.angebote.find(x => x.id === aid), m = { ...a.m, sigK: a.sig, sigName: a.sigName }, nm = end => dateiname(m, b, end).replace(/\.(\w+)$/, '_Auftrag.$1');
      Busy.text('Abgleich: unterschriebenen Auftrag erzeugen …');
      const sigDocxId = await Drive.upload(nm('docx'), DOCX, await dokument(m), a.ordnerId);
      b = await B().baustelle(id, q => { const y = q.angebote.find(x => x.id === aid); Object.assign(y, { sigDocxId, sigAm: a.sig.am, g: jetzt() }); delete y.m; delete y.sig; }); n++;
    }
    return n;
  }
  function init(a) {
    api = a; let name = '';
    Uf.quelle('ang', {
      async kopf(key) {
        const [bid, aid] = key.split('~'), b = await DB.get('baustellen', bid), x = b.angebote.find(y => y.id === aid); name = str((document.querySelector(`[data-angname="${aid}"]`) || {}).value);
        if (!name) { api.toast('Bitte zuerst den Namen des Unterzeichners eintragen.', 5000); return null; }
        return [`<b>Auftragserteilung</b> zum Angebot ${e(x.nr)} vom ${api.datumDE(x.datum)}<br><span>${e(b.stamm.name || '')} · ${x.betrag === null || x.betrag === undefined ? '' : U().eur(x.betrag)}${x.m.brutto ? ' netto, ' + e(x.m.brutto) + ' brutto' : ''}${x.m.wahl.length ? ' · ohne wahlfreie Leistungen' : ''}</span>`, `Unterschrift: ${e(name)}`];
      },
      async setzen(key, sig) { const [bid, aid] = key.split('~'); await B().baustelle(bid, q => { const y = q.angebote.find(z => z.id === aid); Object.assign(y, { sig, sigName: name, stand: 'angenommen', g: jetzt() }); }); if (navigator.onLine) await api.sync({ art: 'baustelle', id: bid }, true); }
    });
  }
  return { views, aktion, hochladen, angebote, TEXTE, init, _test: { inhalt, pruefen, dokument, nummer } };
})();
