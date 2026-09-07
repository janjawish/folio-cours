import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
await mkdir(new URL('../public/vendor/ocr/lang/', import.meta.url), {
  recursive: true,
});
for (const lang of ['fra', 'eng']) {
  const url = `https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/${lang}.traineddata`;
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`Language download failed: ${response.status}`);
  const data = new Uint8Array(await response.arrayBuffer());
  const { gzipSync } = await import('node:zlib');
  await writeFile(
    new URL(
      `../public/vendor/ocr/lang/${lang}.traineddata.gz`,
      import.meta.url,
    ),
    gzipSync(data),
  );
  console.log(
    lang,
    data.length,
    createHash('sha256').update(data).digest('hex'),
  );
}
