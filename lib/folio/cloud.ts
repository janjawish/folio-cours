import { createClient } from '@supabase/supabase-js';
import { type Library } from './types';
import { assertLibrary, collectFiles, saveLibrary } from './storage';
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const cloud =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;
export async function cloudInfo() {
  if (!cloud) throw new Error('Supabase non configuré.');
  const {
    data: { user },
    error,
  } = await cloud.auth.getUser();
  if (error || !user)
    throw new Error('Connectez-vous pour accéder à votre bibliothèque cloud.');
  const result = await cloud
    .from('libraries')
    .select('revision,updated_at')
    .eq('user_id', user.id)
    .maybeSingle();
  if (result.error) throw result.error;
  return {
    user,
    revision: result.data?.revision as number | undefined,
    updated_at: result.data?.updated_at as string | undefined,
  };
}
export async function uploadCloud(
  db: Library,
  expectedRevision: number | null,
  onProgress: (s: string) => void,
) {
  if (!cloud) throw new Error('Supabase non configuré.');
  const { user } = await cloudInfo();
  const files = await collectFiles(db);
  const library = structuredClone(db);
  library.user_id = user.id;
  for (const entity of [
    ...library.subjects,
    ...library.semesters,
    ...library.courses,
    ...library.documents,
  ])
    entity.user_id = user.id;
  const generation = crypto.randomUUID();
  const uploaded: string[] = [];
  try {
    for (let i = 0; i < files.length; i++) {
      onProgress(`Copie sécurisée · ${i + 1}/${files.length}`);
      const f = files[i],
        path = `${user.id}/${generation}/${f.id}`;
      const r = await cloud.storage
        .from('documents')
        .upload(path, f.blob, {
          contentType: f.blob.type || 'application/octet-stream',
          upsert: false,
        });
      if (r.error) throw r.error;
      uploaded.push(path);
    }
    const { data, error } = await cloud.rpc('save_library', {
      payload: library,
      file_generation: generation,
      expected_revision: expectedRevision,
    });
    if (error) throw error;
    return data as number;
  } catch (e) {
    if (uploaded.length) await cloud.storage.from('documents').remove(uploaded);
    throw e;
  }
}
export async function downloadCloud(
  onProgress: (s: string) => void,
): Promise<Library> {
  if (!cloud) throw new Error('Supabase non configuré.');
  const { user } = await cloudInfo();
  const { data, error } = await cloud
    .from('libraries')
    .select('data,generation')
    .eq('user_id', user.id)
    .single();
  if (error) throw error;
  assertLibrary(data.data);
  const library = data.data;
  if (library.user_id !== user.id) throw new Error('Propriétaire invalide.');
  const ids = [
    ...new Set(
      library.documents.flatMap((d) => [
        ...d.original_ids,
        ...d.pages.flatMap((p) => (p.image_id ? [p.image_id] : [])),
      ]),
    ),
  ];
  const files = [];
  for (let i = 0; i < ids.length; i++) {
    onProgress(`Récupération · ${i + 1}/${ids.length}`);
    const r = await cloud.storage
      .from('documents')
      .download(`${user.id}/${data.generation}/${ids[i]}`);
    if (r.error) throw r.error;
    files.push({ id: ids[i], blob: r.data });
  }
  await saveLibrary(library, files);
  return library;
}
