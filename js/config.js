// Feste Programmeinstellungen. Keine Kundendaten, keine Schlüssel.
// Die OAuth-Client-ID ist kein Geheimnis (sie steht in jeder Web-App öffentlich). Ein Client-Secret wird nicht verwendet.
// Eine abweichende ID kann in der App unter „Einstellungen“ eingetragen werden.
const CONFIG = {
  appVersion: '0.6.116',
  lesezeichenStand: '0.6.11',
  gfbLesezeichenStand: '0.6.11',
  clientId: '120776164540-l46im83416396sk99e5bo814livlcokt.apps.googleusercontent.com',
  scope: 'https://www.googleapis.com/auth/drive',
  // Drive-Ordner myASI (liegt nicht direkt in „Meine Ablage“, daher per ID). Die ID allein gewährt keinen Zugriff.
  rootFolderId: '1-nTNlsE6kXqcRXMhxAP-k0L9aO7PuYrn',
  rootFolder: 'myASI',
  asdFolder: 'ASD_Kunden',
  indFolder: 'Individual_Kunden',
  svgFolder: 'SVG_SiGeKo',           // SiGeKo-Aufträge der SVG, getrennt von ASD_Kunden und Individual_Kunden (Marco 24.12.2026)
  appDataFolder: '_app',            // myASI/_app: Kundenliste aus myASI (von Claude bereitgestellt)
  asdKundenDatei: 'kunden_asd.json',
  claudeLinkDatei: 'claude_link.json',   // myASI/_app: Adresse des Projektchats {url}. Steht nicht hier, weil das Repository öffentlich ist.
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
// SVG-Kunden ohne ASD-Vertrag sind wie Individual-Kunden angelegt (typ 'ind'), aber mit svg: true und eigenem Ordner
const kundeArt = k => k.offen ? 'Kunde noch offen' : k.typ !== 'ind' ? `ASD-Kunde ${k.nr || ''}`.trim() : k.svg ? 'SVG-Kunde' : 'Individual-Kunde';
