// Lesezeichen „myASI-GfB“. Läuft auf der geöffneten myASI-Seite (myasi.de, angemeldet).
// Es liest NUR (ausschließlich GET-Abfragen an https://api.myasi.de) die aktuellen Gefährdungsbeurteilungen
// der aktiven Kunden der Sifa 870 und speichert sie als JSON-Datei im Download-Ordner. Es schreibt nichts nach myASI.
// Umfang: 1 = geöffneter Kunde vollständig, 2 = alle Kunden nur Übersicht (GfB-Liste), 3 = alle Kunden vollständig.
// myASI beantwortet die Abfragen nacheinander (ca. 0,5 s je Abfrage), daher dauert 3 etwa eine Stunde.
// Die App baut daraus den Lesezeichen-Link (js/gfb_myasi.js). Diese Datei ist zum Nachlesen gedacht.
async function mgAsiGfbLesen() {
  const API = 'https://api.myasi.de', SIFA = 870;
  if (!/(^|\.)myasi\.de$/.test(location.hostname)) { alert('Bitte zuerst myASI öffnen und anmelden, dann das Lesezeichen klicken.'); return; }
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;top:12px;right:12px;z-index:99999;background:#06c;color:#fff;padding:12px 16px;font:14px sans-serif;border-radius:8px;box-shadow:0 2px 8px #0005';
  document.body.appendChild(box);
  const zeige = t => { box.textContent = 'MG-ASI GfB: ' + t; };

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
  const text = v => {
    if (v == null) return '';
    if (Array.isArray(v)) return v.map(text).filter(Boolean).join(', ');
    if (typeof v === 'object') return text(v.displayName ?? v.name ?? v.label ?? v.title ?? v.description ?? v.value ?? '') || [text(v.firstName), text(v.lastName)].filter(Boolean).join(' ');
    return String(v).trim();
  };
  const liste_ = x => (x && (x.data || x.items || x)) || [];
  const KAT = { 1: 'T', 2: 'O', 3: 'P', 4: 'S' };

  try {
    // Umfang: geöffneter Kunde (app_context) oder alle aktiven Kunden der Sifa 870
    let ctx = '';
    try { ctx = atob(sessionStorage.getItem('app_context') || ''); } catch (_) {}
    const wahl = prompt('Was soll gelesen werden?\n\n1 = nur der gerade geöffnete Kunde, vollständig (ca. 1 Minute)\n2 = alle Kunden, nur Übersicht der GfB (ca. 2 Minuten)\n3 = alle Kunden vollständig (ca. 1 Stunde, Seite offen lassen)', /^\d+$/.test(ctx) ? '1' : '2');
    if (wahl === null) { box.remove(); return; }
    if (!['1', '2', '3'].includes(wahl.trim())) throw new Error('Bitte 1, 2 oder 3 eingeben.');
    const nurEiner = wahl.trim() === '1', details = wahl.trim() !== '2';
    if (nurEiner && !/^\d+$/.test(ctx)) throw new Error('In myASI ist kein Kunde geöffnet. Erst den Kunden öffnen oder 2/3 wählen.');
    zeige('startet … (Lesezeichen-Stand 0.6.11)');
    let liste = [];
    if (nurEiner) {
      const d = await hole(`/customers/1.0/customers/${ctx}`);
      if (!d) throw new Error('Kunde ' + ctx + ' nicht gefunden.');
      liste = [d];
    } else {
      zeige('lese Kundenliste …');
      for (let offset = 0; offset < 2000; offset += 20) {
        const s = await hole(`/customers/1.0/customers?active=true&safetyEngineerIds=${SIFA}&offset=${offset}`);
        const d = liste_(s);
        liste = liste.concat(d);
        const gesamt = s && s.meta && s.meta.totalCount;
        if (!d.length || (gesamt != null && liste.length >= gesamt)) break;
      }
      if (liste.length > 300) throw new Error(liste.length + ' Kunden gefunden, das ist unplausibel viel. Abbruch, nichts gespeichert.');
    }

    let fertig = 0, anzGfb = 0;
    const kunden = [];
    async function eineGfb(kid, sc, ra) {
      const kopf = {
        raId: ra.id, scopeOfCareId: sc.id, bereich: text(sc.name) || text(sc.assessmentTypeNames), name: text(ra.standardStructureName),
        status: text(ra.riskAssessmentStatus), datum: ra.dateOfAssessment ? String(ra.dateOfAssessment).slice(0, 10) : '',
        checklistTemplateId: ra.checklistTemplateId || null, checklisteHochgeladen: !!ra.basisChecklistId,
        kurz: text(ra.shortDescription), taetigkeit: [text(ra.primaryEmployment), text(ra.secondaryEmployment)].filter(Boolean).join('; '),
        ziel: text(ra.occupationalHealthAndSafetyTarget), sonstiges: text(ra.miscellaneous), faktoren: null
      };
      if (!details) return kopf;
      const cats = await hole(`/customers/1.0/customers/${kid}/risk-assessment/${ra.id}/categorized-hazard-factors`) || [];
      const faktoren = [];
      const aktiv = cats.reduce((n, c) => n + (c.factors || []).filter(f => f.active).length, 0);
      for (const c of cats) for (const f of c.factors || []) {
        if (!f.active) continue;
        zeige(`${fertig} von ${liste.length} Kunden fertig · GfB „${kopf.name}“: Faktor ${faktoren.length + 1} von ${aktiv}`);
        const hz = liste_(await hole(`/customers/1.0/customers/${kid}/hazards?hazardFactorId=${f.id}`));
        const gef = await Promise.all(hz.map(async h => {
          const ms = liste_(await hole(`/customers/1.0/customers/${kid}/measures?hazardId=${h.id}`));
          return { text: text(h.text), ew: h.occurrenceProbability && h.occurrenceProbability.value, es: h.occurrenceImpact && h.occurrenceImpact.value,
            rpz: h.riskPriority && h.riskPriority.value, hb: !!h.actDemand,
            m: ms.map(m => ({ k: KAT[m.measureCategoryId] || String(m.measureCategoryId || ''), t: text(m.text), erl: m.done ?? null, am: m.doneOn ? String(m.doneOn).slice(0, 10) : '', plan: !!m.inActionPlan })) };
        }));
        faktoren.push({ nr: f.matrixCoordinates, kat: text(c.label), name: text(f.label), bewertet: !!f.evaluated, rpz: f.riskPriority && f.riskPriority.value, ampel: f.riskPriority && f.riskPriority.trafficLight || '', gef });
      }
      return { ...kopf, faktoren };
    }
    async function einKunde(c) {
      const kid = c.id;
      zeige(`${fertig} von ${liste.length} Kunden fertig · lese ${text(c.displayName) || kid} …`);
      const scopes = liste_(await hole(`/customers/1.0/customers/${kid}/scopes-of-care`));
      const gfb = [];
      for (const sc of scopes) {
        const ras = liste_(await hole(`/customers/1.0/customers/${kid}/scopes-of-care/${sc.id}/risk-assessments?active=true`));
        for (const ra of ras) { gfb.push(await eineGfb(kid, sc, ra)); anzGfb++; }
      }
      kunden.push({ myasiId: kid, nr: text(c.customerNumber), name: text(c.displayName) || [text(c.name1), text(c.name2)].filter(Boolean).join(' '), gfb });
      zeige(`${++fertig} von ${liste.length} Kunden, ${anzGfb} GfB …`);
    }
    for (let i = 0; i < liste.length; i += 3) await Promise.all(liste.slice(i, i + 3).map(einKunde));
    kunden.sort((a, b) => a.name.localeCompare(b.name, 'de'));

    const jetzt = new Date();
    const daten = { format: 'mg-asi-gfb-myasi/1', quelle: 'myASI, nur lesend (Lesezeichen myASI-GfB)', umfang: nurEiner ? 'kunde' : details ? 'alle' : 'uebersicht', datenstand: jetzt.toISOString().slice(0, 10), abgerufen: jetzt.toISOString(), anzahlKunden: kunden.length, anzahlGfb: anzGfb, lesezeichen: '0.6.11', kunden };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(daten)], { type: 'application/json' }));
    a.download = 'gfb_myasi_' + daten.datenstand + (nurEiner ? '_' + (kunden[0].nr || kunden[0].myasiId) : details ? '_alle' : '_uebersicht') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    zeige(`fertig: ${anzGfb} GfB von ${kunden.length} Kunden gespeichert (Download-Ordner). Lesezeichen-Stand 0.6.11.`);
    setTimeout(() => box.remove(), 8000);
  } catch (err) {
    box.style.background = '#b00';
    zeige('Fehler: ' + err.message);
    setTimeout(() => box.remove(), 15000);
  }
}
