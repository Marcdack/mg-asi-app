// Gemeinsamer Abschluss für alle Module (Marco 22.12.2026): am Ende „Speichern und abschließen“,
// Rückfrage, ob alles in Ordnung ist, danach eine zweite Bestätigung direkt vor dem Abgleich nach Drive.
const Vorgang = (() => {
  // was: z. B. „Regalprüfung“; setzen(): speichert/schließt ab (false = abgebrochen); sync/render/toast aus app.js
  async function abschliessen({ was, setzen, sync, render, toast, okSchonGefragt }) {
    if (!okSchonGefragt && !okFrage(was)) return false;
    if (setzen && (await setzen()) === false) return false;
    if (navigator.onLine && Drive.angemeldet) {
      if (confirm('Gespeichert. Jetzt abgleichen und nach Drive hochladen?\n\nAbbrechen: später über „Alles abgleichen“.')) { sync(); return true; }
      toast('Gespeichert. Wird beim nächsten Abgleich übertragen.', 5000);
    } else toast('Gespeichert. Wird beim nächsten Abgleich mit Netz übertragen.', 5000);
    render();
    return true;
  }
  const okFrage = was => confirm(`${was} speichern und abschließen?\n\nIst alles in Ordnung?`);
  // Desktop-Module, die direkt in Drive speichern: eine Bestätigung vorher
  const bestaetigen = was => confirm(`${was} jetzt speichern und nach Drive hochladen?\n\nIst alles in Ordnung?`);
  return { abschliessen, okFrage, bestaetigen };
})();
