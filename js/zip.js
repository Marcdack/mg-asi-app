// Minimales ZIP-Lesen und -Schreiben im Browser (für Word-Dateien .docx), ohne fremde Bibliothek.
// Lesen: Einträge „gespeichert“ (0) und „deflate“ (8) über DecompressionStream('deflate-raw').
// Schreiben: Einträge „deflate“ über CompressionStream('deflate-raw'), bereits gepackte Bilder ohne Kompression.
// Kein ZIP64 (Word-Dateien bleiben weit unter 4 GB).
const Zip = (() => {
  const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  async function strom(u8, Stream, art) {
    const s = new Blob([u8]).stream().pipeThrough(new Stream(art));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  // Liefert [{name, data:Uint8Array}] in der Reihenfolge des Archivs
  async function lesen(blob) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const dv = new DataView(buf.buffer);
    let eo = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
    if (eo < 0) throw new Error('Keine gültige Word-Datei (ZIP-Verzeichnis fehlt).');
    const anzahl = dv.getUint16(eo + 10, true);
    let p = dv.getUint32(eo + 16, true);
    const td = new TextDecoder();
    const out = [];
    for (let i = 0; i < anzahl; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP-Verzeichnis beschädigt.');
      const methode = dv.getUint16(p + 10, true), gr = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), kl = dv.getUint16(p + 32, true);
      const lo = dv.getUint32(p + 42, true);
      const name = td.decode(buf.subarray(p + 46, p + 46 + nl));
      const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      const roh = buf.subarray(start, start + gr);
      let data;
      if (methode === 0) data = roh.slice();
      else if (methode === 8) data = await strom(roh, DecompressionStream, 'deflate-raw');
      else throw new Error('ZIP-Kompression ' + methode + ' wird nicht unterstützt.');
      out.push({ name, data });
      p += 46 + nl + el + kl;
    }
    return out;
  }

  async function schreiben(eintraege) {
    const te = new TextEncoder();
    const teile = [], zentral = [];
    let off = 0;
    for (const e of eintraege) {
      const nb = te.encode(e.name);
      const roh = typeof e.data === 'string' ? te.encode(e.data) : e.data;
      const packen = !/\.(png|jpe?g|gif|emf|wmf)$/i.test(e.name) && roh.length > 64;
      const daten = packen ? await strom(roh, CompressionStream, 'deflate-raw') : roh;
      const c = crc32(roh);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, packen ? 8 : 0, true);
      lh.setUint32(14, c, true); lh.setUint32(18, daten.length, true); lh.setUint32(22, roh.length, true); lh.setUint16(26, nb.length, true);
      teile.push(lh.buffer, nb, daten);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, packen ? 8 : 0, true);
      ch.setUint32(16, c, true); ch.setUint32(20, daten.length, true); ch.setUint32(24, roh.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
      zentral.push(ch.buffer, nb);
      off += 30 + nb.length + daten.length;
    }
    const gz = zentral.reduce((a, b) => a + b.byteLength, 0);
    const eo = new DataView(new ArrayBuffer(22));
    eo.setUint32(0, 0x06054b50, true); eo.setUint16(8, eintraege.length, true); eo.setUint16(10, eintraege.length, true);
    eo.setUint32(12, gz, true); eo.setUint32(16, off, true);
    return new Blob([...teile, ...zentral, eo.buffer], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  return { lesen, schreiben, crc32 };
})();
