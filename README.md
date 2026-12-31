# MG-ASI Begehung (PWA)

Offline-fähige Web-App für die mobile Erfassung von Begehungen: Kunde wählen (ASD aus myASI oder Individual-Kunde), Gesprächs-Checkliste, Fotos, Sicherheitsdatenblätter. Abgleich mit Google Drive, sobald Netz besteht.

- Keine Kundendaten, keine Schlüssel in diesem Repository. Kundendaten liegen nur im Gerät (IndexedDB) und in Google Drive.
- Die Google-OAuth-Client-ID steht in `js/config.js`. Sie ist kein Geheimnis; ein Client-Secret wird nicht verwendet und darf nie ins Repository.
- Hosting: GitHub Pages, Branch `main`, Ordner `/`.
- Bei Änderungen an App-Dateien `VERSION` in `sw.js` erhöhen, damit Geräte die neue Fassung laden.

## Urheberrecht

© 2026 Marco Guddack. Alle Rechte vorbehalten. Nutzung, Vervielfältigung und Weitergabe nur mit schriftlicher Zustimmung. Einzelheiten und Hinweise zu Inhalten Dritter: [LICENSE.md](LICENSE.md).
