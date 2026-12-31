// Lokaler Speicher (IndexedDB). Alles wird zuerst im Gerät gespeichert.
const DB = (() => {
  let schreibstand = 0;            // zählt jeden Schreibvorgang, siehe gemerkt()
  const NAME = 'mg-asi', VERSION = 11;   // 2: Betreuungsnachweise (0.6.14), 3: Regal-/Leiterprüfungen (0.6.16), 4: Kundendokumente (0.6.34), 5: Gefahrstoffe (0.6.46), 6: Leistungen (0.6.54), 7: Baustellen (0.6.55), 8: ASA-Sitzungen (0.6.56), 9: PSA (0.6.87), 10: Brandschutz (0.6.88)
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = (ev) => {
        const d = r.result;
        if (ev.oldVersion < 1) {
        d.createObjectStore('settings');
        d.createObjectStore('kunden', { keyPath: 'id' });     // ASD (aus Drive) und Individual (lokal angelegt)
        const b = d.createObjectStore('besuche', { keyPath: 'id' });
        b.createIndex('kunde', 'kundeId');
        const f = d.createObjectStore('dateien', { keyPath: 'id' }); // Fotos und SDB, Blob im Datensatz
        f.createIndex('besuch', 'besuchId');
        }
        if (!d.objectStoreNames.contains('nachweise')) {   // Betreuungsnachweise mit Kundenunterschrift
          const n = d.createObjectStore('nachweise', { keyPath: 'id' });
          n.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('pruefungen')) {  // Regal- und Leiterprüfungen; Fotos in „dateien“ (art prfoto)
          const p = d.createObjectStore('pruefungen', { keyPath: 'id' });
          p.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('dokumente')) {   // Kundendokumente aus Vorlagen (Alarmplan usw.)
          const k = d.createObjectStore('dokumente', { keyPath: 'id' });
          k.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('gefahrstoffe')) { // Gefahrstoffverzeichnisse; Excel und SDB in „dateien“ (art gefexcel, gefsdb)
          const g = d.createObjectStore('gefahrstoffe', { keyPath: 'id' });
          g.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('sitzungen')) {   // ASA-Sitzungen (Einladung, Protokoll, Maßnahmen)
          const s = d.createObjectStore('sitzungen', { keyPath: 'id' });
          s.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('leistungen')) {   // Leistungen zur Abrechnung (nur ASD)
          const l = d.createObjectStore('leistungen', { keyPath: 'id' });
          l.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('baustellen')) d.createObjectStore('baustellen', { keyPath: 'id' });   // SiGeKo: Baustellen (Drive ist gemeinsamer Stand)
        if (!d.objectStoreNames.contains('baubegehungen')) {   // Baustellenbegehungen; Fotos in „dateien“ (art baufoto)
          const b = d.createObjectStore('baubegehungen', { keyPath: 'id' });
          b.createIndex('baustelle', 'baustelleId');
        }
        if (!d.objectStoreNames.contains('psa')) {   // PSA-Pläne und Prüfungen PSAgA (art); Fotos in „dateien“ (art psafoto)
          const p = d.createObjectStore('psa', { keyPath: 'id' });
          p.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('brand')) {   // Brandschutzbegehungen; Fotos in „dateien“ (art brfoto)
          const p = d.createObjectStore('brand', { keyPath: 'id' });
          p.createIndex('kunde', 'kundeId');
        }
        if (!d.objectStoreNames.contains('kurzberichte')) {   // Kurzberichte (js/kb.js), id = <art>~<Begehung>, PDF im Datensatz
          const p = d.createObjectStore('kurzberichte', { keyPath: 'id' });
          p.createIndex('kunde', 'kundeId');
        }
      };
      r.onblocked = () => console.warn('Datenbank-Aktualisierung wartet: App ist in einem anderen Fenster noch offen.');
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); location.reload(); }; res(r.result); };
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      if (mode !== 'readonly') schreibstand++;
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then(v => { out = v; });
      t.oncomplete = () => { if (mode !== 'readonly') schreibstand++; res(out); };
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  // Aufwendige Auswertung über viele Bestände kurz merken: gilt, bis dieses Fenster etwas speichert, höchstens 5 s (anderes Fenster).
  // Das Ergebnis ist gemeinsam, Aufrufer dürfen es nicht verändern.
  const merk = new Map();
  function gemerkt(name, fn) {
    const m = merk.get(name);
    if (m && m.stand === schreibstand && Date.now() - m.zeit < 5000) return m.wert;
    const neu = { stand: schreibstand, zeit: Date.now(), wert: fn() };
    merk.set(name, neu);
    neu.wert.catch(() => { if (merk.get(name) === neu) merk.delete(name); });
    return neu.wert;
  }
  return {
    gemerkt,
    get: (s, k) => tx(s, 'readonly', st => req(st.get(k))),
    all: (s) => tx(s, 'readonly', st => req(st.getAll())),
    byIndex: (s, i, v) => tx(s, 'readonly', st => req(st.index(i).getAll(v))),
    put: (s, v, k) => tx(s, 'readwrite', st => req(k === undefined ? st.put(v) : st.put(v, k))),
    del: (s, k) => tx(s, 'readwrite', st => req(st.delete(k))),
    async setting(k, v) { if (v === undefined) return this.get('settings', k); return this.put('settings', v, k); },
    id: (p) => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)
  };
})();
