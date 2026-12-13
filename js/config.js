// Feste Programmeinstellungen. Keine Kundendaten, keine Schlüssel.
// Die OAuth-Client-ID wird in der App unter „Einstellungen“ eingetragen und nur im Gerät gespeichert.
const CONFIG = {
  appVersion: '0.1.0',
  scope: 'https://www.googleapis.com/auth/drive',
  // Ordnernamen in „Meine Ablage“; die App sucht sie beim Abgleich, IDs stehen nicht im Code.
  rootFolder: 'myASI',
  asdFolder: 'ASD_Kunden',
  indFolder: 'Individual_Kunden',
  appDataFolder: '_app',            // myASI/_app: Kundenliste aus myASI (von Claude bereitgestellt)
  asdKundenDatei: 'kunden_asd.json',
  // Unterordner je Kunde (festgelegtes Schema)
  unterordner: [
    '000_Stammdaten', '010_Verträge_und_Bestellungen', '020_Betreuungsnachweise', '030_ASA-Sitzungen',
    '040_Begehungen', '050_Gefährdungsbeurteilungen', '060_Betriebsanweisungen', '070_Unterweisungen',
    '080_Brandschutz', '090_Gefahrgut', '100_Gefahrstoffe', '110_Beauftragte', '120_Unfallgeschehen',
    '130_Behörden_und_BG', '140_Schriftverkehr', '150_Bilder', '190_Aushänge_und_Infos', '199_Archiv',
    '200_Regal und Leiterprüfungen'
  ],
  foto: { maxKante: 2000, qualitaet: 0.85 }
};
