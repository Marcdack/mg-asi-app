// Modul SiGeKo: Übersicht der Unterpunkte (#sig).
// Neuer Unterpunkt = neuer Eintrag in PUNKTE, symbol aus SYMBOL in js/menue.js.
const Sig = (() => {
  const PUNKTE = [
    { id: 'einl', name: 'Kundendaten einlesen', kurz: 'Dateien von der Festplatte wählen, Kunde und Baustelle dazu anlegen.', symbol: 'laden', href: '#unt/-neu' },
    { id: 'betr', name: 'Baustellen&shy;betreuung allgemein', kurz: 'Baustelle anlegen, begehen, Mängel verfolgen, Protokoll mit Fotos.', symbol: 'helm', href: '#bau' },
    { id: 'unt', name: 'Kundenunterlagen und Kalkulation', kurz: 'Unterlagen des Kunden auswerten lassen, Aufwand und Preis für ein Angebot ableiten.', symbol: 'brief', href: '#unt' },
    { id: 'plp', name: 'Prüfliste Planungsphase', kurz: 'Grundsätze des Arbeitsschutzes in Planung und Ausschreibung prüfen, nach RAB 33.', symbol: 'haken', href: '#plp' },
    { id: 'sige', name: 'SiGe-Plan', kurz: 'Sicherheits- und Gesundheitsschutzplan nach Baustellenverordnung und RAB 31.', symbol: 'blatt', href: '#sige' },
    { id: 'vor', name: 'Vorankündigung', kurz: 'Meldung an die Behörde nach Anhang I der Baustellenverordnung.', symbol: 'fach', href: '#vor' },
    { id: 'asp', name: 'Arbeits- und Sicherheitsplan', kurz: 'Arbeiten in kontaminierten Bereichen nach TRGS 524.', symbol: 'warnung', href: '#asp' },
    { id: 'asb', name: 'Asbest', kurz: 'Unterlagen zu Tätigkeiten mit Asbest nach TRGS 519.', symbol: 'schloss', href: '#asb' },
    { id: 'ufs', name: 'Unterlage für spätere Arbeiten', kurz: 'Wartung und Instandhaltung des Bauwerks sicher planen, Übergabe an den Bauherrn.', symbol: 'buch', href: '#ufs' }
  ];
  const views = {
    async sig() { return `<h2>SiGeKo</h2><div class="mkacheln breit">${PUNKTE.map(p => Menue.kachel(`href="${p.href}"`, p.symbol, p.name, p.kurz)).join('')}</div>`; }
  };
  return { views };
})();
