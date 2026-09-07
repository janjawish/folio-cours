import test from 'node:test';
import assert from 'node:assert/strict';
import { demoLibrary, ancestry, removeEntity, uid } from '../lib/folio/types';
import { createIndex, suggest } from '../lib/folio/search';
import { validateFile } from '../lib/folio/processing';
import { assertLibrary } from '../lib/folio/storage';
import { readFile } from 'node:fs/promises';
void test('classement heuristique S5 et matière existante', () => {
  const db = demoLibrary(uid());
  const s = suggest('S5 - PHP - PDO et MySQL.pdf', db);
  assert.equal(s.semester, 'Semestre 5');
  assert.equal(s.subject_id, db.subjects[0].id);
  assert.equal(s.title, 'PHP - PDO et MySQL');
});
void test('recherche sans accents et résultats à la page', () => {
  const db = demoLibrary(uid());
  db.documents.push({
    id: uid(),
    user_id: db.user_id,
    course_id: db.courses[0].id,
    title: 'PDO',
    filename: 'cours.pdf',
    mime: 'application/pdf',
    size: 10,
    created_at: new Date().toISOString(),
    tags: ['révisions'],
    favorite: false,
    original_ids: [uid()],
    pages: [
      { number: 1, text: 'Introduction', source: 'native' },
      {
        number: 2,
        text: 'Les requêtes préparées protègent les paramètres SQL.',
        source: 'native',
      },
    ],
    status: 'ready',
  });
  const index = createIndex(db);
  assert.equal(index.search('requetes preparees')[0].page, 2);
  assert.equal(
    index.search('développement')[0].document_id,
    db.documents[0].id,
  );
  assert.equal(index.search('revisions').length, 2);
});
void test('suppression en cascade limitée à une matière', () => {
  const db = demoLibrary(uid()),
    first = db.subjects[0].id;
  const next = removeEntity(db, 'subject', [first]);
  assert.equal(next.subjects.length, 3);
  assert.equal(next.semesters.length, 3);
  assert.equal(next.courses.length, 3);
  assert.ok(
    next.courses.every((c) => ancestry(next, c.id).subject?.id !== first),
  );
  assert.equal(db.subjects.length, 4);
});
void test('validation des signatures, taille et extension', async () => {
  const pdf = await readFile(
    new URL('./fixtures/S5 - PHP - PDO et MySQL.pdf', import.meta.url),
  );
  assert.equal(
    await validateFile(new File([pdf], 'cours.pdf')),
    'application/pdf',
  );
  await assert.rejects(
    validateFile(new File(['<script>evil</script>'], 'cours.pdf')),
  );
  await assert.rejects(validateFile(new File([pdf], 'cours.png')));
  await assert.rejects(validateFile(new File([], 'vide.pdf')));
});
void test('sauvegarde : refus des références orphelines et des propriétaires étrangers', () => {
  const db = demoLibrary(uid());
  assert.doesNotThrow(() => assertLibrary(db));
  db.courses[0].user_id = uid();
  assert.throws(() => assertLibrary(db));
  db.courses[0].user_id = db.user_id;
  db.courses[0].semester_id = 'absent';
  assert.throws(() => assertLibrary(db));
});
