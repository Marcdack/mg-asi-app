# Texterkennung (offline)

Diese Dateien stammen unverändert aus npm. Die App nutzt sie, um Belastungsschilder direkt im Gerät per Texterkennung auszulesen.

- tesseract.js 5.1.1: `dist/tesseract.min.js`, `dist/worker.min.js`. Lizenz Apache-2.0, siehe LICENSE.txt und die zugehörigen *.LICENSE.txt
- tesseract.js-core 5.1.1: `tesseract-core-lstm.wasm.js`, `tesseract-core-simd-lstm.wasm.js`. Lizenz Apache-2.0
- Deutsche Sprachdaten `deu.traineddata.gz`: aus @tesseract.js-data/deu 1.0.0, Fassung 4.0.0_best_int. Lizenz Apache-2.0 (tessdata)

Die App lädt diese Dateien erst, wenn sie gebraucht werden, und legt sie im Gerät im Speicher `mg-asi-ocr-1` ab.
