import { openDB } from 'idb';
import { demoLibrary, uid, type Library } from './types';
const database = () =>
  openDB('folio-v1', 1, {
    upgrade(db) {
      db.createObjectStore('meta');
      db.createObjectStore('files');
    },
  });
export async function loadLibrary(): Promise<Library> {
  const db = await database();
  const existing = (await db.get('meta', 'library')) as Library | undefined;
  if (existing) return existing;
  const library = demoLibrary(uid());
  await db.put('meta', library, 'library');
  return library;
}
export async function saveLibrary(
  library: Library,
  files: { id: string; blob: Blob }[] = [],
) {
  const db = await database();
  const tx = db.transaction(['meta', 'files'], 'readwrite');
  await tx.objectStore('meta').put(library, 'library');
  for (const file of files)
    await tx.objectStore('files').put(file.blob, file.id);
  await tx.done;
}
export async function getFile(id: string): Promise<Blob> {
  const blob = (await (await database()).get('files', id)) as Blob | undefined;
  if (!blob)
    throw new Error(
      'Le fichier est introuvable dans ce navigateur. Restaurez une sauvegarde.',
    );
  return blob;
}
export async function collectFiles(library: Library) {
  const ids = new Set(
    library.documents.flatMap((d) => [
      ...d.original_ids,
      ...d.pages.flatMap((p) => (p.image_id ? [p.image_id] : [])),
    ]),
  );
  return Promise.all(
    [...ids].map(async (id) => ({ id, blob: await getFile(id) })),
  );
}
export async function purgeUnused(library: Library) {
  const ids = new Set(
    library.documents.flatMap((d) => [
      ...d.original_ids,
      ...d.pages.flatMap((p) => (p.image_id ? [p.image_id] : [])),
    ]),
  );
  const db = await database();
  const tx = db.transaction('files', 'readwrite');
  for (const id of await tx.store.getAllKeys())
    if (typeof id !== 'string' || !ids.has(id)) await tx.store.delete(id);
  await tx.done;
}
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function exportBackup(library: Library) {
  const { zipSync, strToU8 } = await import('fflate');
  const files = await collectFiles(library);
  const entries: Record<string, Uint8Array> = {
    'library.json': strToU8(JSON.stringify(library)),
  };
  for (const f of files)
    entries['files/' + f.id] = new Uint8Array(await f.blob.arrayBuffer());
  download(
    new Blob([zipSync(entries, { level: 0 }) as BlobPart], {
      type: 'application/zip',
    }),
    `folio-sauvegarde-${new Date().toISOString().slice(0, 10)}.zip`,
  );
}
export async function importBackup(file: File): Promise<Library> {
  if (file.size > 500 * 1024 * 1024)
    throw new Error('Sauvegarde trop volumineuse (500 Mo maximum).');
  const { unzipSync, strFromU8 } = await import('fflate');
  let total = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      total += entry.originalSize;
      if (total > 1024 * 1024 * 1024 || entry.originalSize > 100 * 1024 * 1024)
        throw new Error('Sauvegarde décompressée trop volumineuse.');
      return true;
    },
  });
  if (!entries['library.json']) throw new Error('Sauvegarde Folio invalide.');
  const data = JSON.parse(strFromU8(entries['library.json']));
  assertLibrary(data);
  const files = data.documents.flatMap((d) => [
    ...d.original_ids,
    ...d.pages.flatMap((p) => (p.image_id ? [p.image_id] : [])),
  ]);
  const blobs = [...new Set(files)].map((id) => {
    if (!entries['files/' + id])
      throw new Error('Sauvegarde incomplète : fichier manquant.');
    return { id, blob: new Blob([entries['files/' + id] as BlobPart]) };
  });
  await saveLibrary(data, blobs);
  await purgeUnused(data);
  return data;
}
export function assertLibrary(data: unknown): asserts data is Library {
  const d = data as Library;
  if (
    !d ||
    d.version !== 1 ||
    typeof d.user_id !== 'string' ||
    !['subjects', 'semesters', 'courses', 'documents'].every((k) =>
      Array.isArray(d[k as keyof Library]),
    )
  )
    throw new Error('Format de bibliothèque invalide.');
  for (const item of [
    ...d.subjects,
    ...d.semesters,
    ...d.courses,
    ...d.documents,
  ])
    if (
      typeof item.id !== 'string' ||
      !/^[\w-]+$/.test(item.id) ||
      item.user_id !== d.user_id
    )
      throw new Error('Identifiant de bibliothèque invalide.');
  for (const s of d.subjects)
    if (typeof s.name !== 'string' || !Number.isInteger(s.color))
      throw new Error('Matière invalide.');
  for (const s of d.semesters)
    if (
      typeof s.name !== 'string' ||
      !d.subjects.some((x) => x.id === s.subject_id)
    )
      throw new Error('Semestre invalide.');
  for (const c of d.courses)
    if (
      typeof c.title !== 'string' ||
      !d.semesters.some((x) => x.id === c.semester_id)
    )
      throw new Error('Cours invalide.');
  for (const doc of d.documents) {
    if (
      typeof doc.title !== 'string' ||
      typeof doc.filename !== 'string' ||
      !Array.isArray(doc.pages) ||
      !Array.isArray(doc.tags) ||
      !doc.tags.every((t) => typeof t === 'string') ||
      !Array.isArray(doc.original_ids) ||
      !d.courses.some((c) => c.id === doc.course_id)
    )
      throw new Error('Document invalide.');
    for (const p of doc.pages)
      if (
        typeof p.text !== 'string' ||
        !Number.isInteger(p.number) ||
        p.number < 1
      )
        throw new Error('Page invalide.');
    for (const id of [
      ...doc.original_ids,
      ...doc.pages.flatMap((p) => (p.image_id ? [p.image_id] : [])),
    ])
      if (!/^[\w-]+$/.test(id)) throw new Error('Fichier invalide.');
  }
}
