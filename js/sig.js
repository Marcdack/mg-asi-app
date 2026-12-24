// Modul SiGeKo: Übersicht der Unterpunkte (#sig).
// Neuer Unterpunkt = neuer Eintrag in PUNKTE. Fertige Punkte bekommen href, geplante plan: true.
const Sig = (() => {
  const PUNKTE = [
    { id: 'betr', name: 'Baustellenbetreuung allgemein', kurz: 'Baustelle anlegen, begehen, Mängel verfolgen, Protokoll mit Fotos.', c: '#b86e00', href: '#bau' },
    { id: 'unt', name: 'Kundenunterlagen und Kalkulation', kurz: 'Unterlagen des Kunden auswerten lassen, Aufwand und Preis für ein Angebot ableiten.', c: '#5b6fd0', href: '#unt' },
    { id: 'plp', name: 'Prüfliste Planungsphase', kurz: 'Grundsätze des Arbeitsschutzes in Planung und Ausschreibung prüfen, nach RAB 33.', c: '#2f6f4f', href: '#plp' },
    { id: 'sige', name: 'SiGe-Plan', kurz: 'Sicherheits- und Gesundheitsschutzplan nach Baustellenverordnung und RAB 31.', c: '#0d5c63', href: '#sige' },
    { id: 'vor', name: 'Vorankündigung', kurz: 'Meldung an die Behörde nach Anhang I der Baustellenverordnung.', c: '#3f6212', href: '#vor' },
    { id: 'asp', name: 'Arbeits- und Sicherheitsplan', kurz: 'Arbeiten in kontaminierten Bereichen nach TRGS 524.', c: '#a8480f', href: '#asp' },
    { id: 'asb', name: 'Asbest', kurz: 'Unterlagen zu Tätigkeiten mit Asbest nach TRGS 519.', c: '#7a3e9d', href: '#asb' },
    { id: 'ufs', name: 'Unterlage für spätere Arbeiten', kurz: 'Wartung und Instandhaltung des Bauwerks sicher planen, Übergabe an den Bauherrn.', c: '#1d4e89', href: '#ufs' }
  ];
  const views = {
    async sig() { return `<h2>SiGeKo</h2><div class="tiles dtiles">${PUNKTE.map(Desktop.kachel).join('')}</div>`; }
  };
  return { views };
})();
