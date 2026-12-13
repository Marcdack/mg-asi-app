// Gesprächs-Checkliste, ENTWURF Stand 13.12.2026, von Marco zu prüfen und anzupassen.
// Typen: text, zahl, datum, jnn (ja / nein / NV) mit Notiz.
const CHECKLISTE = {
  version: '2026-12-13-entwurf',
  abschnitte: [
    { id: 'unt', titel: 'Unternehmensdaten', punkte: [
      { id: 'firma', t: 'text', q: 'Firmenname laut Gespräch' },
      { id: 'anschrift', t: 'text', q: 'Anschrift Betriebsstätte' },
      { id: 'branche', t: 'text', q: 'Branche / Tätigkeit' },
      { id: 'unternehmer', t: 'text', q: 'Unternehmer / Geschäftsführung' },
      { id: 'ansprech', t: 'text', q: 'Ansprechpartner (Name, Funktion, Telefon)' },
      { id: 'ma_ges', t: 'zahl', q: 'Beschäftigte gesamt' },
      { id: 'ma_gew', t: 'zahl', q: 'davon gewerblich' },
      { id: 'ma_buero', t: 'zahl', q: 'davon Büro / Verwaltung' },
      { id: 'ma_jug', t: 'zahl', q: 'Jugendliche / Auszubildende' },
      { id: 'standorte', t: 'text', q: 'Weitere Standorte / Baustellen' }
    ]},
    { id: 'as', titel: 'Arbeitssicherheit', punkte: [
      { id: 'gfb', t: 'jnn', q: 'Gefährdungsbeurteilung vorhanden und aktuell' },
      { id: 'unterw', t: 'jnn', q: 'Unterweisungen durchgeführt und dokumentiert' },
      { id: 'ba', t: 'jnn', q: 'Betriebsanweisungen vorhanden' },
      { id: 'ersthelfer', t: 'zahl', q: 'Anzahl ausgebildeter Ersthelfer' },
      { id: 'eh_material', t: 'jnn', q: 'Erste-Hilfe-Material vollständig, Verbandbuch geführt' },
      { id: 'bsh', t: 'zahl', q: 'Anzahl Brandschutzhelfer' },
      { id: 'loescher', t: 'datum', q: 'Feuerlöscher zuletzt geprüft am' },
      { id: 'dguv3', t: 'datum', q: 'Prüfung elektrischer Betriebsmittel zuletzt am' },
      { id: 'leiter', t: 'datum', q: 'Leitern und Tritte zuletzt geprüft am' },
      { id: 'regal', t: 'datum', q: 'Regale zuletzt geprüft am' },
      { id: 'gefstoff', t: 'jnn', q: 'Gefahrstoffe im Einsatz' },
      { id: 'gsv', t: 'jnn', q: 'Gefahrstoffverzeichnis vorhanden' },
      { id: 'sdb', t: 'jnn', q: 'Sicherheitsdatenblätter aktuell vorhanden' },
      { id: 'psa', t: 'jnn', q: 'PSA ermittelt, bereitgestellt, Benutzung unterwiesen' },
      { id: 'unfaelle', t: 'zahl', q: 'Meldepflichtige Unfälle letzte 12 Monate' },
      { id: 'asa', t: 'jnn', q: 'ASA-Sitzungen finden statt (ab 21 Beschäftigten)' }
    ]},
    { id: 'bg', titel: 'Berufsgenossenschaft', punkte: [
      { id: 'bg_name', t: 'text', q: 'Zuständige BG' },
      { id: 'bg_nr', t: 'text', q: 'Mitgliedsnummer' },
      { id: 'bg_besuch', t: 'text', q: 'Letzter Besuch / Schreiben der BG, Auflagen' }
    ]},
    { id: 'ba_arzt', titel: 'Betriebsarzt', punkte: [
      { id: 'arzt', t: 'text', q: 'Betriebsarzt / arbeitsmedizinischer Dienst' },
      { id: 'vorsorge', t: 'jnn', q: 'Arbeitsmedizinische Vorsorge nach ArbMedVV organisiert' },
      { id: 'vorsorge_kartei', t: 'jnn', q: 'Vorsorgekartei geführt' }
    ]},
    { id: 'sonst', titel: 'Sonstiges', punkte: [
      { id: 'wuensche', t: 'text', q: 'Anliegen des Kunden' },
      { id: 'gfb_wann', t: 'text', q: 'GfB erstellen: jetzt oder später' },
      { id: 'gsv_anfrage', t: 'jnn', q: 'Gefahrstoffverzeichnis gewünscht' }
    ]}
  ]
};
