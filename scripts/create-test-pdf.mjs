import { writeFile } from 'node:fs/promises';
const texts = [
  'PHP et MySQL - Cours de demonstration',
  'Les requetes preparees protegent les parametres SQL.',
];
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
];
for (let i = 0; i < 2; i++) {
  objects.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R >> >> /Contents ${4 + i * 2} 0 R >>`,
  );
  const text = `BT /F1 18 Tf 50 760 Td (${texts[i]}) Tj ET`;
  objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
}
objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
let out = '%PDF-1.4\n';
const offsets = [0];
objects.forEach((o, i) => {
  offsets.push(out.length);
  out += `${i + 1} 0 obj\n${o}\nendobj\n`;
});
const start = out.length;
out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (const offset of offsets.slice(1))
  out += String(offset).padStart(10, '0') + ' 00000 n \n';
out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
await writeFile(
  new URL('../tests/fixtures/S5 - PHP - PDO et MySQL.pdf', import.meta.url),
  out,
);
