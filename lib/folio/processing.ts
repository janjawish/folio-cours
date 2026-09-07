import { type Page } from './types';
export const MAX_FILE_MB = Number(import.meta.env?.VITE_MAX_FILE_MB || 30);
export const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp';
export async function validateFile(file: File) {
  if (!file.size || file.size > MAX_FILE_MB * 1024 * 1024)
    throw new Error(
      `${file.name} : taille autorisée de 1 octet à ${MAX_FILE_MB} Mo.`,
    );
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const header = String.fromCharCode(...b);
  const mime = header.startsWith('%PDF-')
    ? 'application/pdf'
    : b[0] === 255 && b[1] === 216 && b[2] === 255
      ? 'image/jpeg'
      : b[0] === 137 && header.slice(1, 4) === 'PNG'
        ? 'image/png'
        : header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP'
          ? 'image/webp'
          : '';
  const extensions: Record<string, RegExp> = {
    'application/pdf': /\.pdf$/i,
    'image/jpeg': /\.jpe?g$/i,
    'image/png': /\.png$/i,
    'image/webp': /\.webp$/i,
  };
  if (!mime || !extensions[mime].test(file.name))
    throw new Error(
      `${file.name} : seuls les vrais fichiers PDF, JPEG, PNG et WebP sont acceptés.`,
    );
  return mime;
}
export async function pdfEngine() {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  return pdf;
}
export async function renderPdf(blob: Blob, number: number, width = 1400) {
  const pdf = await pdfEngine();
  const task = pdf.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    cMapUrl: '/vendor/pdf/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/vendor/pdf/standard_fonts/',
    wasmUrl: '/vendor/pdf/wasm/',
  });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(number);
    const natural = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / natural.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({
      canvas,
      canvasContext: canvas.getContext('2d')!,
      viewport,
    }).promise;
    return canvas;
  } finally {
    await task.destroy();
  }
}
export function toBlob(canvas: HTMLCanvasElement, quality = 0.9) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error('Échec de conversion de l’image.')),
      'image/jpeg',
      quality,
    ),
  );
}
export interface ImageEdit {
  rotation: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  contrast: boolean;
}
export const noEdit: ImageEdit = {
  rotation: 0,
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
  contrast: false,
};
export async function editImage(
  blob: Blob,
  edit: ImageEdit = noEdit,
  maxEdge = 2400,
) {
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width * bitmap.height > 65000000)
      throw new Error('Image trop grande (65 mégapixels maximum).');
    const sw = bitmap.width * (1 - (edit.left + edit.right) / 100),
      sh = bitmap.height * (1 - (edit.top + edit.bottom) / 100);
    const ratio = Math.min(1, maxEdge / Math.max(sw, sh));
    const w = Math.round(sw * ratio),
      h = Math.round(sh * ratio);
    const quarter = edit.rotation % 180 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = quarter ? h : w;
    canvas.height = quarter ? w : h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((edit.rotation * Math.PI) / 180);
    ctx.filter = edit.contrast
      ? 'grayscale(1) contrast(1.35) brightness(1.06)'
      : 'none';
    ctx.drawImage(
      bitmap,
      (bitmap.width * edit.left) / 100,
      (bitmap.height * edit.top) / 100,
      sw,
      sh,
      -w / 2,
      -h / 2,
      w,
      h,
    );
    return canvas;
  } finally {
    bitmap.close();
  }
}
export async function extract(
  file: Blob,
  mime: string,
  onProgress: (s: string) => void,
  ocr = true,
  signal?: AbortSignal,
): Promise<{ pages: Page[]; thumbnail: string; warnings: string[] }> {
  let worker:
    | Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>
    | undefined;
  const warnings: string[] = [];
  const recognize = async (image: Blob) => {
    if (!ocr) return '';
    try {
      signal?.throwIfAborted();
      if (!worker) {
        const t = await import('tesseract.js');
        worker = await t.createWorker('fra+eng', 1, {
          workerPath: '/vendor/ocr/worker.min.js',
          corePath: '/vendor/ocr',
          langPath: '/vendor/ocr/lang',
          logger: (m) => {
            if (m.status === 'recognizing text')
              onProgress(
                `Reconnaissance du texte · ${Math.round(m.progress * 100)} %`,
              );
          },
        });
      }
      return (await worker.recognize(image)).data.text;
    } catch (e) {
      if (signal?.aborted) throw e;
      warnings.push(
        'OCR indisponible. Vous pourrez relancer l’indexation depuis le document.',
      );
      return '';
    }
  };
  try {
    if (mime !== 'application/pdf') {
      const canvas = await editImage(file);
      const image = await toBlob(canvas);
      const text = await recognize(image);
      const thumb = document.createElement('canvas');
      thumb.width = 360;
      thumb.height = (canvas.height * 360) / canvas.width;
      thumb
        .getContext('2d')!
        .drawImage(canvas, 0, 0, thumb.width, thumb.height);
      return {
        pages: [{ number: 1, text, source: text ? 'ocr' : 'none' }],
        thumbnail: thumb.toDataURL('image/jpeg', 0.75),
        warnings,
      };
    }
    const pdf = await pdfEngine();
    const task = pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      cMapUrl: '/vendor/pdf/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/vendor/pdf/standard_fonts/',
      wasmUrl: '/vendor/pdf/wasm/',
    });
    const doc = await task.promise;
    try {
      const pages: Page[] = [];
      let thumbnail = '';
      if (doc.numPages > 600)
        throw new Error(
          'Ce PDF dépasse la limite de 600 pages. Divisez-le avant l’import.',
        );
      for (let n = 1; n <= doc.numPages; n++) {
        signal?.throwIfAborted();
        onProgress(`Lecture du PDF · page ${n} / ${doc.numPages}`);
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        let text = content.items
          .map((item) =>
            'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '',
          )
          .join('');
        let source: Page['source'] =
          text.trim().length > 15 ? 'native' : 'none';
        if (n === 1 || (source === 'none' && ocr)) {
          const viewport = page.getViewport({
            scale: Math.min(2.2, 2200 / page.getViewport({ scale: 1 }).width),
          });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({
            canvas,
            canvasContext: canvas.getContext('2d')!,
            viewport,
          }).promise;
          if (n === 1) {
            const thumb = document.createElement('canvas');
            thumb.width = 360;
            thumb.height = (360 * canvas.height) / canvas.width;
            thumb
              .getContext('2d')!
              .drawImage(canvas, 0, 0, thumb.width, thumb.height);
            thumbnail = thumb.toDataURL('image/jpeg', 0.75);
          }
          if (source === 'none' && ocr) {
            text = await recognize(await toBlob(canvas));
            source = text ? 'ocr' : 'none';
          }
          canvas.width = 0;
          canvas.height = 0;
        }
        pages.push({ number: n, text, source });
        page.cleanup();
      }
      return { pages, thumbnail, warnings };
    } finally {
      await task.destroy();
    }
  } finally {
    await worker?.terminate();
  }
}
