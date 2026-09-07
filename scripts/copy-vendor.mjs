import { cp, mkdir } from 'node:fs/promises';
const root = new URL('../public/vendor/', import.meta.url);
await mkdir(new URL('ocr/lang/', root), { recursive: true });
await cp(
  new URL(
    '../node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ),
  new URL('pdf.worker.min.mjs', root),
);
await cp(
  new URL('../node_modules/tesseract.js/dist/worker.min.js', import.meta.url),
  new URL('ocr/worker.min.js', root),
);
const { readdir } = await import('node:fs/promises');
for (const file of await readdir(
  new URL('../node_modules/tesseract.js-core/', import.meta.url),
))
  if (/\.(wasm|js)$/.test(file))
    await cp(
      new URL('../node_modules/tesseract.js-core/' + file, import.meta.url),
      new URL('ocr/' + file, root),
    );
console.log('PDF et moteur OCR copiés en local.');
for (const name of ['cmaps', 'standard_fonts', 'wasm', 'iccs'])
  await cp(
    new URL('../node_modules/pdfjs-dist/' + name, import.meta.url),
    new URL('pdf/' + name, root),
    { recursive: true },
  );
