// Lesezeichen „myASI-Abgleich“. Läuft auf der geöffneten myASI-Seite (myasi.de, angemeldet).
// Es liest NUR (ausschließlich GET-Abfragen an https://api.myasi.de) die aktiven Kunden der Sifa 870
// und speichert das Ergebnis als JSON-Datei im Download-Ordner. Es schreibt nichts nach myASI.
// Die App baut daraus den Lesezeichen-Link (js/myasi.js). Diese Datei ist zum Nachlesen gedacht.
async function mgAsiLesen() {
  const API = 'https://api.myasi.de', SIFA = 870, LZ = '0.6.11';
  if (!/(^|\.)myasi\.de$/.test(location.hostname)) { alert('Bitte zuerst myASI öffnen und anmelden, dann das Lesezeichen klicken.'); return; }
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;top:12px;right:12px;z-index:99999;background:#0b5;color:#fff;padding:12px 16px;font:14px sans-serif;border-radius:8px;box-shadow:0 2px 8px #0005';
  document.body.appendChild(box);
  const zeige = t => { box.textContent = 'MG-ASI: ' + t; };

  // Nur GET. Token bei jeder Abfrage frisch aus sessionStorage, bei 401 einmal wiederholen.
  async function hole(pfad) {
    for (let v = 0; v < 2; v++) {
      const token = sessionStorage.getItem('access_token');
      if (!token) throw new Error('Nicht angemeldet (kein Token). Bitte in myASI anmelden.');
      const r = await fetch(API + pfad, { method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
      if (r.status === 401 && v === 0) { await new Promise(s => setTimeout(s, 1500)); continue; }
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(pfad + ': HTTP ' + r.status);
      return r.json();
    }
  }
  // Werte aus myASI können Text, Zahl, Liste oder Objekt sein (z. B. Anrede, Rolle, Branche): immer lesbaren Text bilden
  const text = v => {
    if (v == null) return '';
    if (Array.isArray(v)) return v.map(text).filter(Boolean).join(', ');
    if (typeof v === 'object') return text(v.displayName ?? v.name ?? v.label ?? v.title ?? v.description ?? v.shortName ?? v.value ?? v.code ?? '');
    return String(v).trim();
  };
  const datum = v => v ? String(v).slice(0, 10) : '';

  try {
    // 1. Liste der aktiven Kunden der Sifa 870 (seitenweise, 20 je Seite)
    zeige('lese Kundenliste …');
    let liste = [];
    for (let offset = 0; offset < 2000; offset += 20) {
      const s = await hole(`/customers/1.0/customers?active=true&safetyEngineerIds=${SIFA}&offset=${offset}`);
      const d = (s && (s.data || s.items || s)) || [];
      liste = liste.concat(d);
      const gesamt = s && s.meta && s.meta.totalCount;
      if (!d.length || (gesamt != null && liste.length >= gesamt)) break;
    }
    if (liste.length > 300) throw new Error(liste.length + ' Kunden gefunden, das ist unplausibel viel. Abbruch, nichts gespeichert.');

    // 2. Je Kunde Details (5 Kunden gleichzeitig)
    const kunden = [];
    let fertig = 0, schluessel = null;   // nur Feldnamen (keine Werte) des ersten Kunden, zur Kontrolle der Zuordnung
    async function einKunde(c) {
      const id = c.id;
      const [det, kp, kont, gfb, ber] = await Promise.all([
        hole(`/customers/1.0/customers/${id}`),
        hole(`/customers/1.0/customers/${id}/contact-persons`),
        hole(`/customers/1.0/customers/${id}/contingent`),
        hole(`/customers/1.0/customers/${id}/risk-assessment/latest`),
        hole(`/customers/1.0/customers/${id}/scopes-of-care`)
      ]);
      const k = Object.assign({}, c, det || {});
      if (!schluessel) schluessel = { liste: Object.keys(c), detail: Object.keys(det || {}), ansprech: Object.keys(((kp && (kp.data || kp)) || [])[0] || {}), kontingent: Object.keys(kont || {}), gfb: Object.keys((Array.isArray(gfb) ? gfb[0] : gfb) || {}), bereiche: Object.keys(((ber && (ber.data || ber)) || [])[0] || {}),
        objekte: Object.fromEntries(Object.entries(k).filter(([, v]) => v && typeof v === 'object').map(([n, v]) => [n, Object.keys(Array.isArray(v) ? v[0] || {} : v)])) };
      // Ansprechpartner: nur Name und Funktion, keine Geburtsdaten
      const ansprechListe = ((kp && (kp.data || kp)) || []).filter(p => !p.deactivatedAt)
        .map(p => ({ name: [text(p.salutation), text(p.firstName), text(p.lastName)].filter(Boolean).join(' '), funktion: [text(p.companyRole), text(p.svgRoles)].filter(Boolean).join(', '),
          telefon: text(p.telephoneNumber), mobil: text(p.mobileNumber), email: text(p.email) }));
      const bereicheListe = ((ber && (ber.data || ber)) || []).map(b => ({ name: text(b.name) || (b.assessmentTypeNames || []).join(', ') }));
      const gfbListe = (gfb && (gfb.data || gfb)) || [];
      const gfbArr = Array.isArray(gfbListe) ? gfbListe : [gfbListe];
      const bew = gfbArr.map(g => datum(g.dateOfAssessment)).filter(Boolean).sort();
      kunden.push({
        nr: text(k.customerNumber), myasiId: id, name: text(k.displayName) || [text(k.name1), text(k.name2), text(k.name3)].filter(Boolean).join(' '),
        ort: text(k.city || (k.address && k.address.city)),
        anschrift: [text(k.street || (k.address && k.address.street)), [text(k.postcode || (k.address && k.address.postcode)), text(k.city || (k.address && k.address.city))].filter(Boolean).join(' ')].filter(Boolean).join(', '),
        ansprech: ansprechListe.map(p => p.name).join('; '),
        bereiche: bereicheListe.map(b => b.name).join('; '),
        betriebsgruppe: text(k.businessGroup),
        gesperrt: !!k.locked,
        telefon: text(k.telephoneNumber), email: text(k.email),
        branche: text(k.industryBranch) || text(k.economicBranch),
        vertrag: text(k.contractTypes),
        betreuungSeit: datum(text(k.startDateAsd)),
        mitarbeiter: text(k.employees ?? k.numberEmployees),
        ansprechListe, bereicheListe,
        gfb: { anzahl: gfbArr.length, letzteBewertung: bew[bew.length - 1] || '', status: [...new Set(gfbArr.map(g => text(g.riskAssessmentStatus)).filter(Boolean))] },
        kontingent: kont ? { stdAS: kont.hourBudgetASD ?? null, jez: kont.annualOperatingTime ?? null, sperre: !!kont.lock, ueberziehungsantrag: kont.hoursOverdraftRequest ?? null } : null
      });
      zeige(`lese Kunden … ${++fertig} von ${liste.length}`);
    }
    for (let i = 0; i < liste.length; i += 5) await Promise.all(liste.slice(i, i + 5).map(einKunde));
    kunden.sort((a, b) => a.name.localeCompare(b.name, 'de'));

    // 3. Datei speichern (Download-Ordner)
    const jetzt = new Date();
    const daten = { format: 'mg-asi-kunden/2', quelle: 'myASI, nur lesend, aktive Kunden Sifa ' + SIFA + ' (Lesezeichen)', datenstand: jetzt.toISOString().slice(0, 10), abgerufen: jetzt.toISOString(), anzahl: kunden.length, lesezeichen: LZ, schluessel, kunden };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' }));
    a.download = 'kunden_asd_' + daten.datenstand + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    zeige(`fertig: ${kunden.length} Kunden gespeichert (Download-Ordner). Lesezeichen-Stand ${LZ}.`);
    setTimeout(() => box.remove(), 8000);
  } catch (err) {
    box.style.background = '#b00';
    zeige('Fehler: ' + err.message);
    setTimeout(() => box.remove(), 15000);
  }
}
