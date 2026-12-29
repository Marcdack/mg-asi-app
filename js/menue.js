// Menüführung am Handy, „zuerst der Kunde“ (Marco 29.12.2026): Start mit Kundensuche, Kundenseite mit Aufgabenknöpfen, Seite „Mehr“.
// Am PC bleiben Zentrale, Seitenleiste und Kundenseite unverändert.
const Menue = (() => {
  const ZULETZT = 5, ZEIGE = 3;
  let api, suche = '';

  // Ansicht -> Punkt der unteren Leiste (nur Handy)
  const LEISTE = { start: 'start', kunden: 'kunden', kunde: 'kunden', 'neuer-individual': 'kunden', 'ind-import': 'kunden', 'ind-bearbeiten': 'kunden', 'adr-bearbeiten': 'kunden', myasi: 'kunden', dateien: 'kunden', fri: 'fri' };
  const leiste = name => LEISTE[name] || 'mehr';

  const zeile = (href, titel, klein = '', rechts = '') => `<a class="mz" href="${api.e(href)}"><span class="grow"><b>${titel}</b>${klein ? `<br><span class="mut">${klein}</span>` : ''}</span>${rechts || '<span class="mut" aria-hidden="true">›</span>'}</a>`;
  const liste = l => `<div class="card mliste">${l.join('')}</div>`;

  async function sichtbareKunden() {
    const aus = ((await DB.setting('ansicht')) || {}).ausgeblendet || {};
    const weg = new Set([...(aus.kunden || []), ...(aus.geloescht || []).map(x => x.key)]);
    return (await DB.all('kunden')).filter(k => !weg.has(api.kSchl(k))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  const kundeZeile = k => zeile('#kunde/' + encodeURIComponent(k.id), api.e(k.name), [kundeArt(k), k.ort].filter(Boolean).map(api.e).join(' · '));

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
    document.getElementById('sNormal').hidden = !!q; document.getElementById('sTreffer').hidden = !q;
    let n = 0;
    for (const g of document.querySelectorAll('#sTreffer [data-gruppe]')) {
      let m = 0;
      for (const z of g.querySelectorAll('[data-such]')) { z.hidden = !z.dataset.such.includes(q); if (!z.hidden) m++; }
      g.hidden = !m; n += m;
    }
    document.getElementById('sNichts').hidden = !!n;
  }

  const views = {
    async start() {
      const { e } = api, kunden = await sichtbareKunden(), nach = new Map(kunden.map(k => [k.id, k]));
      const zuletzt = ((await DB.setting('zuletztKunden')) || []).map(id => nach.get(id)).filter(Boolean).slice(0, ZEIGE);
      const ent = await entwuerfe(), dr = await Fri.dringend(), inf = await Info.kurz();
      const infText = [inf.wartet ? `${inf.wartet} ${inf.wartet === 1 ? 'wartet' : 'warten'} auf Abgleich` : '', inf.auftraege ? `${inf.auftraege} offene${inf.auftraege === 1 ? 'r Auftrag' : ' Aufträge'}` : '', inf.ergebnisse ? `${inf.ergebnisse} neue${inf.ergebnisse === 1 ? 's Ergebnis' : ' Ergebnisse'}` : ''].filter(Boolean).join(' · ') || 'nichts offen';
      const treffer = (titel, l) => `<div data-gruppe><h3 class="mg">${titel}</h3><div class="card mliste">${l.map(k => `<div data-such="${e([k.name, k.nr, k.ort, k.bereiche, k.hauptId && (nach.get(k.hauptId) || {}).name].filter(Boolean).join(' ').toLowerCase())}">${kundeZeile(k)}</div>`).join('')}</div></div>`;
      return `<h2>Zu welchem Kunden?</h2>
        ${!((await DB.setting('clientId')) || CONFIG.clientId) ? '<div class="hint">Noch keine Google-Client-ID eingetragen. Erfassen geht trotzdem, der Abgleich mit Drive erst danach. <a href="#einstellungen">Einstellungen</a></div>' : ''}
        <input type="search" id="ssuche" placeholder="Suchen: Name, Nummer, Ort" aria-label="Kunden suchen" autocomplete="off" value="${e(suche)}">
        <div id="sTreffer" hidden>${treffer('ASD-Kunden', kunden.filter(k => k.typ !== 'ind'))}${treffer('Individual- und SVG-Kunden', kunden.filter(k => k.typ === 'ind'))}<p class="mut" id="sNichts" hidden>Kein Kunde gefunden. Entfernte Kunden stehen unter „Alle Kunden“.</p></div>
        <div id="sNormal">
          ${zuletzt.length ? `<h3 class="mg">Zuletzt geöffnet</h3>${liste(zuletzt.map(kundeZeile))}` : ''}
          ${kunden.length ? '' : '<div class="hint" style="margin-top:12px">Noch keine Kunden im Gerät. „Alles“ oben rechts lädt sie aus Drive.</div>'}
          <div class="mzwei"><a class="btn" href="#kunden">Alle Kunden</a><a class="btn" href="#neuer-individual">+ Individual-Kunde</a></div>
          ${ent.length ? `<h3 class="mg">Weiterarbeiten</h3>${liste([...ent.slice(0, ZEIGE).map(x => entwurfZeile(x, true)), ent.length > ZEIGE ? zeile('#info/entwuerfe', `Alle ${ent.length} Entwürfe`) : ''])}` : ''}
          <h3 class="mg">Überblick</h3>${liste([
            zeile('#fri', 'Fristen und Mängel', dr ? '' : 'nichts dringend', dr ? `<span class="badge fr-d">${dr} dringend</span>` : ''),
            zeile('#info', 'Infocenter', infText, inf.klaerung ? `<span class="badge fr-d">${inf.klaerung} zu klären</span>` : '')])}
          ${await Info.standZeile()}
        </div>`;
    },

    async mehr() {
      const kunden = await DB.all('kunden');
      return `<h2>Mehr</h2>
        <h3 class="mg">Übersichten über alle Kunden</h3>${liste([
          zeile('#sig', 'SiGeKo', 'Baustellen, SiGe-Plan, Asbest, Angebot'), zeile('#gfb', 'GfB-Checklisten'), zeile('#pr', 'Regal- und Leiterprüfungen'),
          zeile('#kd', 'Kundendokumente', 'Alarmplan, Bestellungen u. a.'), zeile('#gef', 'Gefahrstoffe'), zeile('#asa', 'ASA-Sitzungen'), zeile('#lei', 'Leistung', 'Zeiten prüfen und freigeben')])}
        <h3 class="mg">Stand</h3>${liste([zeile('#besuche', 'Besuche', 'Begehungen in diesem Gerät und in Drive'), zeile('#info', 'Infocenter', 'Entwürfe, Abgleich, Aufträge, Geräte')])}
        <h3 class="mg">App</h3>${liste([zeile('#myasi', 'ASD-Kunden aus myASI aktualisieren'), zeile('#einstellungen', 'Einstellungen', 'Version ' + CONFIG.appVersion)])}
        <div class="card"><div class="mut">${kunden.filter(k => k.typ === 'asd').length} ASD-Kunden, ${kunden.filter(k => k.typ === 'ind').length} Individual- und SVG-Kunden im Gerät</div><div class="mut" id="speicher"></div></div>`;
    }
  };

  // Kundenseite am Handy, oberer Teil: Anrufen, Route, Aufgaben, offene Entwürfe dieses Kunden
  async function kundeKopf(k) {
    const { e } = api, id = encodeURIComponent(k.id), asd = k.typ === 'asd', route = api.navLink(k);
    const nummern = [...new Set([k.telefon, ...(k.ansprechListe || []).flatMap(p => [p.mobil, p.telefon])].filter(Boolean).map(x => String(x).trim()))];
    const anruf = nummern.length === 1 ? `<a class="btn" href="tel:${e(nummern[0].replace(/[^\d+]/g, ''))}">Anrufen</a>` : nummern.length ? '<button type="button" class="btn" data-act="abschnitt" data-ziel="kStamm">Anrufen</button>' : '';
    const weg = route ? `<a class="btn" href="${e(route)}" target="_blank" rel="noopener">Route</a>` : '';
    const direkt = (h, t) => `<a class="btn" href="#${h}">${t}</a>`, ab = (ziel, t) => `<button type="button" class="btn" data-act="abschnitt" data-ziel="${ziel}">${t}</button>`;
    const ent = (await entwuerfe()).filter(x => x.kundeId === k.id);
    return `<p class="mut mk">${[kundeArt(k), k.ort].filter(Boolean).map(e).join(' · ')}${k.gesperrt ? ' <span class="badge warn">in myASI gesperrt</span>' : ''}${k.nichtInListe ? ' <span class="badge warn">nicht mehr in der myASI-Kundenliste</span>' : ''}</p>
      ${anruf || weg ? `<div class="${anruf && weg ? 'mzwei' : 'mzwei eins'}">${anruf}${weg}</div>` : ''}
      <button type="button" class="btn ye mgross" data-act="neuerBesuch" data-id="${e(k.id)}">Neue Begehung</button>
      <div class="mdrei">${direkt('gfb/neu~' + id, 'GfB-<br>Checkliste')}${direkt(`pr/neu~${id}~regal`, 'Regal-<br>prüfung')}${direkt(`pr/neu~${id}~leiter`, 'Leiter-<br>prüfung')}
        ${ab('kGef', 'Gefahr-<br>stoffe')}${asd ? direkt('bn/neu~' + id, 'Betreuungs-<br>nachweis') : ''}${ab('kKd', 'Kunden-<br>dokumente')}
        ${direkt('asa/neu~' + id, 'ASA-<br>Sitzung')}${ab('kBau', 'Baustellen')}${asd ? direkt('lei/neu~' + id, 'Leistung') : ''}</div>
      ${ent.length ? `<h3 class="mg">Weiterarbeiten</h3>${liste(ent.map(x => entwurfZeile(x, false)))}` : ''}
      <h3 class="mg">Zu diesem Kunden</h3>`;
  }

  // Abschnitt der Kundenseite öffnen und hinblättern, umgebende Abschnitte mit
  function abschnitt(id) {
    const d = document.getElementById(id); if (!d) return;
    for (let x = d; x; x = x.parentElement && x.parentElement.closest('details')) x.open = true;
    d.scrollIntoView({ block: 'start' });
  }

  function init(a) {
    api = a;
    document.addEventListener('input', ev => { if (ev.target.id === 'ssuche') filtern(); });
  }
  function aktion(t) { if (t.dataset.act !== 'abschnitt') return false; abschnitt(t.dataset.ziel); return true; }
  return { init, views, aktion, leiste, gemerkt, kundeKopf, nachRender: filtern };
})();
