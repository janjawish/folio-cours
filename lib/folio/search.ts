import MiniSearch from 'minisearch';
import { ancestry, type Library } from './types';
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
export function createIndex(db: Library) {
  const index = new MiniSearch({
    fields: [
      'title',
      'filename',
      'tags',
      'course',
      'subject',
      'semester',
      'text',
    ],
    storeFields: ['document_id', 'page', 'text'],
    processTerm: normalize,
    searchOptions: {
      prefix: true,
      combineWith: 'AND',
      boost: { title: 4, course: 3, tags: 2 },
    },
  });
  index.addAll(
    db.documents.flatMap((d) => {
      const { course, semester, subject } = ancestry(db, d.course_id);
      return (d.pages.length ? d.pages : [{ number: 1, text: '' }]).map(
        (p) => ({
          id: `${d.id}:${p.number}`,
          document_id: d.id,
          page: p.number,
          text: p.text,
          title: d.title,
          filename: d.filename,
          tags: d.tags.join(' '),
          course: course?.title ?? '',
          subject: subject?.name ?? '',
          semester: semester?.name ?? '',
        }),
      );
    }),
  );
  return index;
}
export function excerpt(text: string, query: string) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const at = Math.max(
    0,
    ...terms.map((t) => normalize(text).indexOf(t)).filter((n) => n >= 0),
  );
  const start = Math.max(0, at - 65);
  return (
    (start ? '…' : '') +
    text.slice(start, start + 230) +
    (text.length > start + 230 ? '…' : '')
  );
}
export function suggest(filename: string, db: Library, firstPage = '') {
  const text = normalize(filename + ' ' + firstPage.slice(0, 2500));
  const semesterMatch = text.match(/\b(?:s|semestre\s*)([1-9]\d?)\b/);
  const semester = semesterMatch ? `Semestre ${semesterMatch[1]}` : '';
  const words = text.split(/[^a-z0-9]+/).filter((x) => x.length > 2);
  const scores = db.subjects
    .map((s) => {
      const courses = db.courses.filter(
        (c) => ancestry(db, c.id).subject?.id === s.id,
      );
      const vocabulary = normalize(
        s.name + ' ' + courses.map((c) => c.title).join(' '),
      ).split(/[^a-z0-9]+/);
      return {
        subject: s,
        score: words.filter((w) => vocabulary.includes(w)).length,
      };
    })
    .sort((a, b) => b.score - a.score);
  const title = filename
    .replace(/\.[^.]+$/, '')
    .replace(/\b(?:S|Semestre\s*)\d+\s*[-_]?/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/^\s*[- ]+/, '')
    .trim();
  return {
    title,
    subject_id: scores[0]?.score ? scores[0].subject.id : '',
    semester,
    reason: scores[0]?.score
      ? 'Correspondance avec les noms de vos matières et cours.'
      : 'Titre extrait du nom du fichier. Classement à vérifier.',
  };
}
