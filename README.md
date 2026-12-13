# MG-ASI Begehung (PWA)

Offline-fähige Web-App für die mobile Erfassung von Begehungen: Kunde wählen (ASD aus myASI oder Individual-Kunde), Gesprächs-Checkliste, Fotos, Sicherheitsdatenblätter. Abgleich mit Google Drive, sobald Netz besteht.

- Keine Kundendaten, keine Schlüssel in diesem Repository. Kundendaten liegen nur im Gerät (IndexedDB) und in Google Drive.
- Die Google-OAuth-Client-ID wird in der App unter „Einstellungen“ eingetragen und nur im Gerät gespeichert. Ein Client-Secret wird nicht verwendet.
- Hosting: GitHub Pages, Branch `main`, Ordner `/`.
- Bei Änderungen an App-Dateien `VERSION` in `sw.js` erhöhen, damit Geräte die neue Fassung laden.
