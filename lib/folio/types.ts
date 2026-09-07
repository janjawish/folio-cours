export interface Owned {
  id: string;
  user_id: string;
}
export interface Subject extends Owned {
  name: string;
  color: number;
}
export interface Semester extends Owned {
  subject_id: string;
  name: string;
}
export interface Course extends Owned {
  semester_id: string;
  title: string;
  favorite: boolean;
  created_at: string;
}
export interface Page {
  number: number;
  text: string;
  image_id?: string;
  source: 'native' | 'ocr' | 'none';
}
export interface DocumentRecord extends Owned {
  course_id: string;
  title: string;
  filename: string;
  mime: string;
  size: number;
  created_at: string;
  tags: string[];
  favorite: boolean;
  original_ids: string[];
  pages: Page[];
  thumbnail?: string;
  status: 'pending' | 'ready' | 'error';
  error?: string;
}
export interface Library {
  version: 1;
  user_id: string;
  subjects: Subject[];
  semesters: Semester[];
  courses: Course[];
  documents: DocumentRecord[];
}
export const uid = () => crypto.randomUUID();
export const emptyLibrary = (user_id: string): Library => ({
  version: 1,
  user_id,
  subjects: [],
  semesters: [],
  courses: [],
  documents: [],
});
export function demoLibrary(user_id: string): Library {
  const db = emptyLibrary(user_id);
  [
    'Développement web',
    'Mathématiques',
    'Design & interfaces',
    'Culture numérique',
  ].forEach((name, color) => {
    const s = { id: uid(), user_id, name, color };
    db.subjects.push(s);
    const semester = {
      id: uid(),
      user_id,
      subject_id: s.id,
      name: 'Semestre 5',
    };
    db.semesters.push(semester);
    db.courses.push({
      id: uid(),
      user_id,
      semester_id: semester.id,
      title: [
        'PHP / MySQL',
        'Algèbre linéaire',
        'Les bases du design',
        'Histoire du numérique',
      ][color],
      favorite: color === 0,
      created_at: new Date(Date.now() - color * 86400000).toISOString(),
    });
  });
  return db;
}
export function ancestry(db: Library, course_id: string) {
  const course = db.courses.find((c) => c.id === course_id);
  const semester = db.semesters.find((s) => s.id === course?.semester_id);
  const subject = db.subjects.find((s) => s.id === semester?.subject_id);
  return { course, semester, subject };
}
export function removeEntity(
  db: Library,
  kind: 'subject' | 'semester' | 'course' | 'documents',
  ids: string[],
): Library {
  const subjectIds = kind === 'subject' ? ids : [];
  const semesterIds = db.semesters
    .filter(
      (s) =>
        subjectIds.includes(s.subject_id) ||
        (kind === 'semester' && ids.includes(s.id)),
    )
    .map((s) => s.id);
  const courseIds = db.courses
    .filter(
      (c) =>
        semesterIds.includes(c.semester_id) ||
        (kind === 'course' && ids.includes(c.id)),
    )
    .map((c) => c.id);
  return {
    ...db,
    subjects: db.subjects.filter((s) => !subjectIds.includes(s.id)),
    semesters: db.semesters.filter((s) => !semesterIds.includes(s.id)),
    courses: db.courses.filter((c) => !courseIds.includes(c.id)),
    documents: db.documents.filter(
      (d) =>
        !courseIds.includes(d.course_id) &&
        !(kind === 'documents' && ids.includes(d.id)),
    ),
  };
}
