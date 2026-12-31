// Service Worker: hält die App-Dateien im Gerät, damit die App ohne Netz startet.
// Bei jeder Änderung an App-Dateien VERSION erhöhen.
const VERSION = 'mg-asi-0.6.118';
const OCR_CACHE = 'mg-asi-ocr-1';   // Texterkennung (vendor/tesseract), wird von js/ocr.js befüllt und bleibt über Versionen erhalten
const PDF_CACHE = 'mg-asi-pdf-1';   // PDF-Leser (vendor/pdfjs), wird von js/gef_sdb.js befüllt und bleibt über Versionen erhalten
const DATEIEN = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/config.js', 'js/checklist.js',
  'js/db.js', 'js/drive.js', 'js/schutz.js', 'js/dik.js', 'js/foto.js', 'js/vof.js', 'js/vorgang.js', 'js/pflicht.js', 'js/docx.js', 'js/word.js', 'js/logo.js', 'js/kopf.js', 'js/pdf.js', 'js/desktop.js', 'js/ba.js', 'js/fst.js', 'js/myasi.js', 'js/dateien.js', 'js/busy.js', 'js/zip.js', 'js/gfb.js', 'js/ckl_parse.js', 'js/ckl.js', 'js/gfb_myasi.js', 'js/ind_import.js', 'js/bn.js', 'js/unterschrift.js', 'js/ocr.js', 'js/pr.js', 'js/bst.js', 'js/psag.js', 'js/psa.js', 'js/bra.js', 'js/kb.js', 'vendor/jsqr/jsQR.js', 'vendor/qrcode/qrcode.js', 'js/kd_pdf.js', 'vendor/pdf-lib/pdf-lib.min.js', 'js/aush.js', 'js/kd.js', 'js/gef_sdb.js', 'js/gef_xlsx.js', 'js/gef_ba.js', 'js/gef.js', 'js/asa.js', 'js/lei.js', 'js/sig.js', 'js/bau.js', 'js/bfoto.js', 'js/sige.js', 'js/fach.js', 'js/asb.js', 'js/asp.js', 'js/vor.js', 'js/ufs.js', 'js/plp.js', 'js/unt.js', 'js/ang.js', 'js/mpl.js', 'js/wf.js', 'js/fri.js', 'js/info.js', 'js/menue.js', 'js/anordnen.js', 'js/einst.js', 'js/myasi_lesen.js', 'js/myasi_gfb_lesen.js', 'js/app.js', 'img/wz_mg.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
// Dateien immer frisch vom Server holen (cache: 'reload'). Sonst nimmt der Browser bis zu 10 Minuten lang alte Dateien aus seinem
// Zwischenspeicher, und das Gerät bleibt trotz neuer Fassung dauerhaft auf dem alten Stand (so geschehen bei 0.6.42/0.6.43).
// Liefert der Server noch einen anderen Stand, wird abgebrochen; der nächste Start versucht es erneut.
async function installieren() {
  const c = await caches.open(VERSION);
  try {
    await c.addAll(DATEIEN.map(u => new Request(u, { cache: 'reload' })));
    const text = await (await c.match('js/config.js')).text();
    if (!text.includes(`appVersion: '${VERSION.replace('mg-asi-', '')}'`)) throw new Error('Neue Version noch nicht vollständig ausgeliefert');
  } catch (err) { await caches.delete(VERSION); throw err; }
}
self.addEventListener('install', ev => {
  ev.waitUntil(installieren().then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== OCR_CACHE && k !== PDF_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', ev => {
  const url = new URL(ev.request.url);
  if (ev.request.method !== 'GET' || url.origin !== location.origin) return; // Google-Aufrufe nie zwischenspeichern
  if (url.searchParams.has('t')) return;                                   // Versionsprüfung immer aus dem Netz
  ev.respondWith(caches.match(ev.request, { ignoreSearch: true }).then(r => r || fetch(ev.request)));
});
