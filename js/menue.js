// Menüführung (Marco 29.12.2026): „zuerst der Kunde“, alle Menüs an Handy und PC als gleiche Kacheln (kachel, seite, kundeSeite).
// Am Handy: Start mit Kundensuche, breiter Kachel „Workflow“ (js/wf.js) und vier Kacheln, Seite „Mehr“ (dort SiGeKo; „Etikett scannen“ steht unter Regale und Leitern, Marco 31.12.2026). Am PC: Seite „Desktop“ (js/desktop.js) mit eigenem Aussehen, das so bleiben soll, dazu die Seitenleiste.
const Menue = (() => {
  const ZULETZT = 5, ZEIGE = 3;
  let api, suche = '', sucheIn = '';

  // Ansicht -> Punkt der unteren Leiste (nur Handy)
  const LEISTE = { start: 'start', wf: 'start', 'wf-neu': 'start', begneu: 'start', weiter: 'start', kunden: 'kunden', kunde: 'kunden', 'neuer-individual': 'kunden', 'ind-import': 'kunden', 'ind-bearbeiten': 'kunden', 'adr-bearbeiten': 'kunden', myasi: 'kunden', dateien: 'kunden', fri: 'fri' };
  const leiste = name => LEISTE[name] || 'mehr';

  const zeile = (href, titel, klein = '', rechts = '') => `<a class="mz" href="${api.e(href)}"><span class="grow"><b>${titel}</b>${klein ? `<br><span class="mut">${klein}</span>` : ''}</span>${rechts || '<span class="mut" aria-hidden="true">›</span>'}</a>`;
  const liste = l => `<div class="card mliste">${l.join('')}</div>`;

  async function sichtbareKunden() {
    const aus = ((await DB.setting('ansicht')) || {}).ausgeblendet || {};
    const weg = new Set([...(aus.kunden || []), ...(aus.geloescht || []).map(x => x.key)]);
    return (await DB.all('kunden')).filter(k => !weg.has(api.kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  const unterzeile = k => [kundeArt(k), k.ort].filter(Boolean).map(api.e).join(' · ');
  const kundeZeile = k => zeile('#kunde/' + encodeURIComponent(k.id), api.e(k.name), unterzeile(k));

  // Kacheln der Startseite (Marco 29.12.2026): Symbol, Titel, Anzahl
  const SYMBOL = {
    kal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', weg: '<circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="12" r="2.5"/><circle cx="6" cy="19" r="2.5"/><path d="M8.5 5H13q5 0 5 4.5M18 14.5Q18 19 13 19H8.5"/>',
    stapler: '<path d="M3 16V9h6l3 5v2M9 9V5h2M16 4v14h5"/><circle cx="5.5" cy="18" r="2"/><circle cx="11.5" cy="18" r="2"/>', zahnrad: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>', blitz: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>', firma: '<path d="M4 21V5h9v16M13 10h7v11M2 21h20M7 9h3M7 13h3M7 17h3M16 14h1M16 17h1"/>', person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"/>',
    liste: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', blatt: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>', regal: '<path d="M4 3v18M20 3v18M4 8h16M4 14h16M4 20h16M8 8V5h4v3M13 14v-3h4v3"/>',
    leiter: '<path d="M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8"/>', drucker: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/>', warnung: '<path d="M12 4l9 16H3zM12 10v5M12 17.5v.01"/>', gruppe: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.3.8 3.5 2.7 3.5 5.5"/>',
    flasche: '<path d="M9 3h6M10 3v6l-5 10q-1 2 1 2h12q2 0 1-2l-5-10V3M8 15h8"/>', buch: '<path d="M5 4h11q3 0 3 3v14H8q-3 0-3-3zM5 18q0-3 3-3h11"/>', regler: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    schloss: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', wolke: '<path d="M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.5 3.5 0 0 1 17 18z"/>', brief: '<path d="M3 6h18v12H3zM3 7l9 7 9-7"/>', frage: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .7-1 1.7M12 16.5v.01"/>', geraet: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
    mikro: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/>', schluessel: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3M13.5 9.5l2 2"/>', laden: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
    foto: '<path d="M4 8h4l1.5-3h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.5"/>', speicher: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.5v.1"/>', abgleich: '<path d="M5 10a7 7 0 0 1 12-4l2 2M19 4v4h-4M19 14a7 7 0 0 1-12 4l-2-2M5 20v-4h4"/>', korb: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5"/>', haken: '<path d="M4 6l1.5 1.5L8 5M4 12.5L5.5 14 8 11.5M4 19l1.5 1.5L8 18M11 6.5h9M11 13h9M11 19.5h9"/>',
    beg: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 11l2 2 4-4M8.5 17h7"/>', stift: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
    uhr: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', fach: '<path d="M4 6h16v12H4zM4 13h5l1 2h4l1-2h5"/>',
    euro: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5a4.5 4.5 0 1 0 0 7M7 11h6M7 13.5h6"/>', route: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.5"/>', telefon: '<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3q0 3-3 3C10 21 3 14 3 6q0-3 3-3z"/>', bild: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 5"/><path d="M15.5 9h.01"/>',
    feuer: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2.5 1.5-4 2.5-5 .3 1.6 1 2.4 2 3C10 8.5 10.5 5.5 12 3z"/>', schild: '<path d="M12 3l8 3v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6zM8.5 12l2.5 2.5 4.5-5"/>', gurt: '<path d="M8 3l4 6 4-6M12 9v5M6 14h12M8 14l-1 7M16 14l1 7M10 14v3h4v-3"/>',
    raster: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13v7M13 16.5h7"/>',
    helm: '<path d="M3 18h18M5 18v-3a7 7 0 0 1 14 0v3M10 8V5h4v3"/>', code: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h3v3H8zM13 13h3v3h-3zM14 8h2M8 14v2"/>'
  };
  const kachel = (ziel, symbol, titel, klein, marke = '', art = '') => { const t = ziel.startsWith('href') ? 'a' : ziel === 'label' ? 'label' : 'button type="button"'; return `<${t} class="mkachel ${art}" ${ziel}><svg viewBox="0 0 24 24" aria-hidden="true">${SYMBOL[symbol]}</svg>${marke}<b>${titel}</b>${klein ? `<small>${klein}</small>` : ''}</${t.split(' ')[0]}>`; };
  const kacheln = l => `<div class="mkacheln">${l.map(([h, s, t, k, m]) => kachel(`href="${h}"`, s, t, k, m)).join('')}</div>`;
  const zahl = (t, art = '') => t === '' ? '' : `<span class="badge ${art}">${t}</span>`;
  // Startseite eines Moduls als Kacheln (Marco 29.12.2026, Handy und PC). Bereich mit id: eigene Seite #<name>/-<id>, sonst Ziel in href oder act.
  // Der Strich unterscheidet Bereiche von Vorgängen (#gfb/<id>). marke: Anzahl oder [Text, Farbklasse], wenn: false blendet die Kachel aus.
  async function seite(name, arg, titel, bereiche, kopf = '') {
    const l = bereiche.filter(x => x.wenn !== false), b = l.find(x => x.id && '-' + x.id === arg);
    if (b) return `<h2>${b.titel}</h2>${await b.html()}`;
    return `<h2>${titel}</h2>${kopf}<div class="mkacheln">${l.map(x => kachel(x.act ? `data-act="${x.act}"` : `href="${x.href || `#${name}/-${x.id}`}"`, x.symbol, x.titel, x.klein || '', zahl(...[].concat(x.marke || '')), x.haupt ? 'haupt' : '')).join('')}</div>`;
  }
  // Seite „Kunde wählen“ in einem Modul: Suche und Kundenliste, ein Tipp öffnet href(k)
  // knopf: false, wenn die Seite „Kunde steht noch nicht fest“ selbst weiter oben zeigt
  async function kundeWaehlen(ansicht, href, art, knopf = true) {
    // Im Workflow steht der Kunde fest
    const fest = Wf.fest() && await DB.get('kunden', Wf.fest());
    if (fest && (!art || fest.typ === art)) { api.ersetzen(href(fest).slice(1)); return '<p class="mut">Wird geöffnet …</p>'; }
    sucheFuer(ansicht);
    const alle = (await DB.all('kunden')).filter(k => !art || k.typ === art), sicht = (await sichtbareKunden()).filter(k => !art || k.typ === art);
    return `${Vorgang.kundenLeer(sicht, alle)}${art === 'asd' || !knopf ? '' : spaeter(href({ id: 'KUNDEOFFEN' }))}${artKnoepfe(sicht)}${suchfeld()}<div id="sNormal"></div>${trefferListe(sicht, k => zeile(href(k), api.e(k.name), unterzeile(k)))}`;
  }
  // Kunde ist Pflicht, aber umgehbar: mit Platzhalter weiterarbeiten (js/pflicht.js)
  const spaeter = ziel => `<p><button type="button" class="btn" data-act="kundeSpaeter" data-ziel="${api.e(ziel)}">Kunde steht noch nicht fest</button></p>`;
  async function baustellenAktiv() {
    const weg = await Desktop.entfernt('baustellen');
    return (await DB.all('baustellen')).filter(b => b.status === 'aktiv' && !weg.has(b.id)).length;
  }

  // Suchbegriff gilt nur in der Ansicht, in der er eingegeben wurde
  const sucheFuer = ansicht => { if (sucheIn !== ansicht) { suche = ''; artWahl = ''; sucheIn = ansicht; } };
  // Umschalten zwischen ASD- und Individual-Kunden in der Kundenwahl (Marco 31.12.2026), nur wenn es beide gibt
  let artWahl = '';
  const artKnoepfe = l => !l.some(k => k.typ === 'ind') || !l.some(k => k.typ !== 'ind') ? '' : `<div class="seg martw" role="group" aria-label="Kundenart">${[['', 'Alle'], ['asd', 'ASD'], ['ind', 'Individual']].map(([v, t]) => `<button type="button" data-act="kundenArt" data-v="${v}" aria-pressed="${artWahl === v}">${t}</button>`).join('')}</div>`;
  // Kundensuche für Start und „Neue Begehung“; nurSuche: Liste erst beim Suchen zeigen
  const suchfeld = () => `<input type="search" id="ssuche" placeholder="Kunde suchen: Name, Nummer, Ort" aria-label="Kunden suchen" autocomplete="off" value="${api.e(suche)}">`;
  function trefferListe(kunden, zeileFn, nurSuche = false) {
    const nach = new Map(kunden.map(k => [k.id, k]));
    const such = k => [k.name, k.nr, k.ort, k.bereiche, k.hauptId && (nach.get(k.hauptId) || {}).name].filter(Boolean).join(' ').toLowerCase();
    const gruppe = (titel, l, art) => `<div data-gruppe="${art}"><h3 class="mg">${titel}</h3><div class="card mliste">${l.map(k => `<div data-such="${api.e(such(k))}">${zeileFn(k)}</div>`).join('')}</div></div>`;
    return `<div id="sTreffer" ${nurSuche ? 'data-nursuche hidden' : ''}>${gruppe('ASD-Kunden', kunden.filter(k => k.typ !== 'ind'), 'asd')}${gruppe('Individual- und SVG-Kunden', kunden.filter(k => k.typ === 'ind'), 'ind')}<p class="mut" id="sNichts" hidden>Kein Kunde gefunden. Entfernte Kunden stehen unter „Kunden“.</p></div>`;
  }

  // Suche über alle Kunden mit Inhalt darunter, der beim Suchen verschwindet (Seite „Kunden“)
  async function kundenSuche(ansicht, inhalt) {
    sucheFuer(ansicht);
    return `${suchfeld()}${trefferListe(await sichtbareKunden(), kundeZeile, true)}<div id="sNormal">${inhalt}</div>`;
  }

  // Beim Öffnen einer Kundenseite merken, nur in diesem Gerät. Die Suche ist damit erledigt.
  async function gemerkt(k) {
    suche = '';
    const l = (await DB.setting('zuletztKunden')) || [];
    if (l[0] !== k.id) await DB.setting('zuletztKunden', [k.id, ...l.filter(x => x !== k.id)].slice(0, ZULETZT));
  }

  const entwuerfe = async () => (await Info.lokal()).filter(x => x.stand === 'entwurf').sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
  const entwurfZeile = (x, mitKunde) => zeile(x.href, api.e(mitKunde ? x.kunde : x.art), [mitKunde ? x.art : '', x.datum ? api.datumDE(x.datum) : ''].filter(Boolean).map(api.e).join(' · '), '<span class="badge">Entwurf</span>');

  function filtern() {
    const feld = document.getElementById('ssuche'); if (!feld) return;
    suche = feld.value; const q = suche.toLowerCase().trim();
    const treffer = document.getElementById('sTreffer'), knoepfe = document.querySelectorAll('[data-act=kundenArt]'), art = knoepfe.length ? artWahl : '';
    knoepfe.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === art)));
    document.getElementById('sNormal').hidden = !!q || !!art; treffer.hidden = !q && treffer.dataset.nursuche !== undefined;
    let n = 0;
    for (const g of document.querySelectorAll('#sTreffer [data-gruppe]')) {
      let m = 0;
      for (const z of g.querySelectorAll('[data-such]')) { z.hidden = !z.dataset.such.includes(q) || (!!art && g.dataset.gruppe !== art); if (!z.hidden) m++; }
      g.hidden = !m; n += m;
    }
    const nichts = document.getElementById('sNichts'); nichts.hidden = !!n;
    nichts.textContent = `Kein ${art ? (art === 'asd' ? 'ASD-Kunde' : 'Individual-Kunde') : 'Kunde'} gefunden. ${art ? '„Alle“ zeigt auch die anderen. ' : ''}Entfernte Kunden stehen unter „Kunden“.`;
  }

  const views = {
    async start() {
      sucheFuer('start');
      const { e } = api, kunden = await sichtbareKunden(), nach = new Map(kunden.map(k => [k.id, k]));
      const zuletzt = ((await DB.setting('zuletztKunden')) || []).map(id => nach.get(id)).filter(Boolean);
      const ent = await entwuerfe(), dr = await Fri.dringend(), inf = await Info.kurz(), wf = (await Wf.laufend()).length;
      const neu = inf.klaerung ? zahl(inf.klaerung + ' klären', 'fr-d') : zahl(inf.ergebnisse || '');
      return `${!((await DB.setting('clientId')) || CONFIG.clientId) ? '<div class="hint">Noch keine Google-Client-ID eingetragen. Erfassen geht trotzdem, der Abgleich mit Drive erst danach. <a href="#einstellungen/anmeldung">Einstellungen</a></div>' : ''}
        ${suchfeld()}
        ${trefferListe(kunden, kundeZeile, true)}
        <div id="sNormal">
          ${zuletzt.length ? `<div class="mchips" aria-label="Zuletzt geöffnete Kunden">${zuletzt.map(k => `<a href="#kunde/${encodeURIComponent(k.id)}">${e(k.name)}</a>`).join('')}</div>` : ''}
          ${kunden.length ? '' : '<div class="hint" style="margin-top:12px">Noch keine Kunden im Gerät. „Alles“ oben rechts lädt sie aus Drive.</div>'}
          <div class="mkacheln">
            ${kachel('href="#wf"', 'weg', 'Workflow', 'Kunden von Termin bis Ablage führen', wf ? zahl(wf === 1 ? '1 läuft' : wf + ' laufen') : '', 'haupt breit')}
            ${kachel('href="#begneu"', 'beg', 'Neue Begehung', 'ohne Workflow')}
            ${kachel('href="#weiter"', 'stift', 'Weiter&shy;arbeiten', ent.length ? 'offene Entwürfe' : 'keine Entwürfe', zahl(ent.length || ''))}
            ${kachel('href="#fri"', 'uhr', 'Fristen und Mängel', dr ? 'was ist fällig' : 'nichts dringend', dr ? zahl(dr + ' dringend', 'fr-d') : '')}
            ${kachel('href="#info/claude"', 'fach', 'Rückmeldungen', 'Ergebnisse, Rückfragen', neu)}
          </div>
          ${await Info.standZeile()}
        </div>`;
    },

    // Kachel „Neue Begehung“: ein Tipp auf den Kunden startet sie. Läuft bei ihm schon eine, wird diese geöffnet.
    async begneu(id) {
      if (id) { const k = await DB.get('kunden', id); if (k) return `<h2>Neue Begehung</h2><div class="card"><p>${api.e(k.name)}: Die Begehung bleibt in diesem Gerät, bis der Kunde feststeht.</p><p><button type="button" class="btn ye" data-act="neuerBesuch" data-id="${api.e(k.id)}">Begehung starten</button></p></div>`; }
      if (Wf.fest()) { api.ersetzen(await Wf.begehungZiel()); return '<p class="mut">Wird geöffnet …</p>'; }
      sucheFuer('begneu');
      const kunden = await sichtbareKunden(), offen = new Map();
      for (const b of (await DB.all('besuche')).filter(b => b.status === 'erfassung').sort((a, b) => a.datum.localeCompare(b.datum))) offen.set(b.kundeId, b);
      const zeileBeg = k => {
        const b = offen.get(k.id); if (b) return zeile('#besuch/' + b.id, api.e(k.name), `Begehung vom ${api.datumDE(b.datum)} fortsetzen`, '<span class="badge">Entwurf</span>');
        return `<button type="button" class="mz" data-act="neuerBesuch" data-id="${api.e(k.id)}"><span class="grow"><b>${api.e(k.name)}</b><br><span class="mut">${unterzeile(k)}</span></span><span class="mut" aria-hidden="true">›</span></button>`;
      };
      const zuletzt = ((await DB.setting('zuletztKunden')) || []).map(id => kunden.find(k => k.id === id)).filter(Boolean).slice(0, ZEIGE);
      return `<h2>Neue Begehung</h2><p class="mut mk">Ein Tipp auf den Kunden startet die Begehung.</p>${spaeter('#begneu/KUNDEOFFEN')}${artKnoepfe(kunden)}
        ${suchfeld()}
        <div id="sNormal">${zuletzt.length ? `<h3 class="mg">Zuletzt geöffnet</h3>${liste(zuletzt.map(zeileBeg))}` : ''}</div>
        ${trefferListe(kunden, zeileBeg)}`;
    },

    async weiter() {
      const ent = await entwuerfe();
      return `<h2>Weiterarbeiten</h2>${ent.length ? liste(ent.map(x => entwurfZeile(x, true))) : '<p class="mut">Keine offenen Entwürfe in diesem Gerät.</p>'}
        <p><a class="btn" href="#info/entwuerfe">Entwürfe aller Geräte</a></p>`;
    },

    async mehr() {
      const kunden = await DB.all('kunden'), bst = await baustellenAktiv();
      return `<h2>Mehr</h2>
        <h3 class="mg">Übersichten über alle Kunden</h3>${kacheln(Desktop.module.map(([id, s, t, k]) => ['#' + id, s, t, k, id === 'sig' ? zahl(bst || '') : '']))}
        <h3 class="mg">Stand und App</h3>${kacheln([['#besuche', 'beg', 'Besuche', 'Gerät und Drive'], ['#info', 'fach', 'Infocenter', 'Entwürfe, Abgleich, Aufträge'], ['#myasi', 'laden', 'ASD-Kunden aktualisieren', 'aus myASI'], ['#einstellungen', 'regler', 'Einstellungen', 'Version ' + CONFIG.appVersion]])}
        <div class="card"><div class="mut">${kunden.filter(k => k.typ === 'asd').length} ASD-Kunden, ${kunden.filter(k => k.typ === 'ind').length} Individual- und SVG-Kunden im Gerät</div><div class="mut" id="speicher"></div></div>`;
    }
  };

  // Kachel, die einen Abschnitt derselben Seite darunter aufklappt (Kundenseite, Baustelle). um: zweiter Tipp klappt wieder zu.
  const auf = (ziel, symbol, titel, klein = '', marke = '', art = '', um = true) => kachel(`data-act="abschnitt" ${um ? 'data-um="1" aria-expanded="false" ' : ''}data-ziel="${ziel}"`, symbol, titel, klein, marke, art);
  const klein = l => `<div class="mkacheln klein">${l.filter(Boolean).join('')}</div>`;

  // Kundenseite an Handy und PC (Marco 29.12.2026): unter den Aufgaben dieselben Kacheln in derselben Reihenfolge für das Vorhandene.
  // Eine Kachel klappt ihren Abschnitt darunter auf, immer nur einen. Die Anzahl kommt aus der Überschrift des Abschnitts.
  async function kundeSeite(k, { stamm, beg, nBeg, gfb, standorte = '' }) {
    const block = (id, titel, inhalt) => `<details class="card" id="${id}"><summary class="btn"><b>${titel}</b></summary>${inhalt}</details>`;
    const kopf = h => h.slice(0, h.indexOf('</summary>')), anzahl = h => (kopf(h).match(/\((\d+)\)<\/b>/) || [])[1], ziel = h => h.match(/id="(\w+)"/)[1];
    const zu = h => h.replace(/^(<details class="card" id="\w+") open>/, '$1>');   // nichts klappt von selbst auf
    // Alle Abschnitte lesen nur, daher gleichzeitig laden: nacheinander dauerte die Kundenseite am Handy spürbar länger
    const [oben, friRoh, logo, ...teile] = await Promise.all([kundeKopf(k), Fri.kundenBlock(k), Logo.kundenBlock(k), gfb(), Pr.kundenBlock(k, 'regal'), Pr.kundenBlock(k, 'leiter'), ...[Psa, Bra, Gef, Bn, Kd, Asa, Bau, Lei].map(m => m.kundenBlock(k))]);
    const fri = zu(friRoh), st = block('kStamm', 'Stammdaten und Ansprechpartner', stamm);
    const dr = (kopf(fri).match(/(\d+) dringend/) || [])[1], bald = (kopf(fri).match(/(\d+) bald/) || [])[1];
    const logoFehlt = (kopf(logo).match(/\((.*?)\)<\/b>/) || [])[1] === 'keins';
    const begBlock = block('kBeg', `Begehungen (${nBeg})`, beg);
    const vor = [['haken', 'GfB'], ['regal', 'Regal&shy;prüfungen'], ['leiter', 'Leiter&shy;prüfungen'], ['schild', 'PSA'], ['feuer', 'Brandschutz'], ['flasche', 'Gefahr&shy;stoffe'],
      ['stift', 'Betreuungs&shy;nachweise'], ['blatt', 'Kunden&shy;dokumente'], ['gruppe', 'ASA-Sitzungen'], ['helm', 'Baustellen'], ['euro', 'Leistungen']].map((r, i) => [teile[i], ...r]).filter(x => x[0]).map(([h, ...r]) => [zu(h), ...r]);
    const vKachel = ([h, symbol, t]) => auf(ziel(h), symbol, t, '', /Erstbesuch: fehlt/.test(kopf(h)) ? zahl('fehlt', 'fr-d') : zahl(anzahl(h) || '', /badge warn/.test(kopf(h)) ? 'fr-d' : ''));
    return `${oben}
      ${klein([auf('kFri', 'uhr', 'Fristen und Mängel', dr ? 'dringend' : bald ? 'bald fällig' : 'nichts fällig', dr ? zahl(dr, 'fr-d') : zahl(bald || '')), auf('kStamm', 'person', 'Stamm&shy;daten', 'Kontakte'), auf('kLogo', 'bild', 'Logo', logoFehlt ? 'fehlt' : 'vorhanden'),
        standorte && auf('kStandorte', 'firma', 'Standorte', '', zahl(anzahl(standorte) || ''))])}
      <div class="mteile">${fri}${st}${logo}${standorte}</div>
      <h3 class="mg">Bisherige Vorgänge</h3>
      ${klein([auf('kBeg', 'beg', 'Begehungen', '', zahl(nBeg), 'voll'), ...vor.map(vKachel)])}
      <div class="mteile">${begBlock}${vor.map(x => x[0]).join('')}</div>`;
  }

  // Kundenseite, oberer Teil: Anrufen, Route, Aufgaben, offene Entwürfe dieses Kunden
  async function kundeKopf(k) {
    const { e } = api, id = encodeURIComponent(k.id), asd = k.typ === 'asd', route = api.navLink(k);
    const nummern = [...new Set([k.telefon, ...(k.ansprechListe || []).flatMap(p => [p.mobil, p.telefon])].filter(Boolean).map(x => String(x).trim()))];
    const anruf = nummern.length === 1 ? `<a class="btn" href="tel:${e(nummern[0].replace(/[^\d+]/g, ''))}">Anrufen</a>` : nummern.length ? '<button type="button" class="btn" data-act="abschnitt" data-ziel="kStamm">Anrufen</button>' : '';
    const weg = route ? `<a class="btn" href="${e(route)}" target="_blank" rel="noopener">Route</a>` : '';
    const direkt = (h, symbol, t) => kachel(`href="#${h}"`, symbol, t, ''), ab = (ziel, symbol, t) => auf(ziel, symbol, t, '', '', '', false);
    const ent = (await entwuerfe()).filter(x => x.kundeId === k.id), wf = (await Wf.laufend(k)).length;
    return `<p class="mut mk">${[kundeArt(k), k.ort].filter(Boolean).map(e).join(' · ')}${k.gesperrt ? ' <span class="badge warn">in myASI gesperrt</span>' : ''}${k.nichtInListe ? ' <span class="badge warn">nicht mehr in der myASI-Kundenliste</span>' : ''}</p>
      ${anruf || weg ? `<div class="${anruf && weg ? 'mzwei' : 'mzwei eins'}">${anruf}${weg}</div>` : ''}
      ${klein([kachel(`data-act="wfStart" data-id="${e(k.id)}"`, 'weg', 'Workflow', '', wf ? zahl('läuft') : '', 'haupt voll'), kachel(`data-act="neuerBesuch" data-id="${e(k.id)}"`, 'beg', 'Neue Begehung', '', '', 'haupt voll'),
        direkt('gfb/neu~' + id, 'haken', 'GfB-Checkliste'), direkt(`pr/neu~${id}~regal`, 'regal', 'Regal&shy;prüfung'), direkt(`pr/neu~${id}~leiter`, 'leiter', 'Leiter&shy;prüfung'),
        ab('kPsa', 'schild', 'PSA'), ab('kBra', 'feuer', 'Brandschutz'), ab('kGef', 'flasche', 'Gefahr&shy;stoffe'), asd && direkt('bn/neu~' + id, 'stift', 'Betreuungs&shy;nachweis'), ab('kKd', 'blatt', 'Kunden&shy;dokumente'),
        direkt('asa/neu~' + id, 'gruppe', 'ASA-Sitzung'), ab('kBau', 'helm', 'Baustellen'), asd && direkt('lei/neu~' + id, 'euro', 'Leistung')])}
      ${ent.length ? `<h3 class="mg">Weiterarbeiten</h3>${liste(ent.map(x => entwurfZeile(x, false)))}` : ''}
      <h3 class="mg">Zu diesem Kunden</h3>`;
  }

  // Abschnitt der Kundenseite oder Baustelle aufklappen und hinblättern, die anderen schließen. um: zweiter Tipp klappt wieder zu.
  function abschnitt(id, um) {
    const d = document.getElementById(id); if (!d) return;
    const oeffnen = !(um && d.open);
    document.querySelectorAll('.mteile>details').forEach(x => { x.open = x === d && oeffnen; });
    if (oeffnen) d.scrollIntoView({ block: 'start' });
  }
  const knoepfeZeichnen = () => document.querySelectorAll('[data-um]').forEach(b => { const d = document.getElementById(b.dataset.ziel); b.setAttribute('aria-expanded', String(!!d && d.open)); });

  function init(a) {
    api = a;
    document.addEventListener('input', ev => { if (ev.target.id === 'ssuche') filtern(); });
    document.addEventListener('toggle', ev => { if (ev.target.parentElement && ev.target.parentElement.matches('.mteile')) knoepfeZeichnen(); }, true);
  }
  function aktion(t) { if (t.dataset.act === 'kundenArt') { artWahl = t.dataset.v; filtern(); return true; } if (t.dataset.act !== 'abschnitt') return false; abschnitt(t.dataset.ziel, t.dataset.um); return true; }
  return { spaeter, init, views, aktion, leiste, symbol: s => SYMBOL[s], kachel, kacheln, klein, auf, zahl, seite, kundeWaehlen, kundenSuche, gemerkt, kundeSeite, sichtbareKunden, nachRender: filtern };
})();
