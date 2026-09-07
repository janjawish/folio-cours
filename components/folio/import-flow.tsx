'use client';
import { useState, useEffect, useRef } from 'react';
import {
  Plus,
  Upload,
  Camera,
  RotateCw,
  Trash2,
  ChevronUp,
  ChevronDown,
  Check as CheckIcon,
} from 'lucide-react';
import {
  type Library,
  type DocumentRecord,
  uid,
  ancestry,
} from '@/lib/folio/types';
import {
  ACCEPT,
  validateFile,
  extract,
  editImage,
  noEdit,
  toBlob,
  type ImageEdit,
  MAX_FILE_MB,
} from '@/lib/folio/processing';
import { suggest } from '@/lib/folio/search';
import { Choice, Check, Range } from './ui';
interface Draft {
  id: string;
  file: File;
  mime: string;
  edit: ImageEdit;
}
export function ImportFlow({
  db,
  scan,
  onSave,
  onCancel,
  initialCourse,
}: {
  db: Library;
  scan: boolean;
  onSave: (db: Library, files: { id: string; blob: Blob }[]) => Promise<void>;
  onCancel: () => void;
  initialCourse?: string;
}) {
  const context = ancestry(db, initialCourse || '');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [active, setActive] = useState('');
  const [preview, setPreview] = useState('');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(
    context.subject?.id || db.subjects[0]?.id || '',
  );
  const [semester, setSemester] = useState(
    context.semester?.name || 'Semestre 5',
  );
  const [course, setCourse] = useState(initialCourse || 'new');
  const [courseTitle, setCourseTitle] = useState('');
  const [tags, setTags] = useState('');
  const [ocr, setOcr] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const input = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    retake = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const page = drafts.find((d) => d.id === active);
  useEffect(() => {
    let disposed = false;
    let url = '';
    if (page?.mime.startsWith('image/'))
      void editImage(page.file, page.edit, 1100)
        .then(toBlob)
        .then((b) => {
          url = URL.createObjectURL(b);
          if (!disposed) setPreview(url);
        })
        .catch((e) => setError(e.message));
    else setPreview('');
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [page]);
  useEffect(() => () => abort.current?.abort(), []);
  async function add(list: FileList | File[] | null, replace = false) {
    if (!list) return;
    setError('');
    try {
      const next: Draft[] = [];
      for (const file of Array.from(list)) {
        const mime = await validateFile(file);
        if (scan && mime === 'application/pdf')
          throw new Error(
            'Le scanner accepte uniquement des images. Utilisez Importer pour un PDF.',
          );
        next.push({ id: uid(), file, mime, edit: { ...noEdit } });
      }
      if (!next.length) return;
      if (replace)
        setDrafts((ds) => ds.map((d) => (d.id === active ? next[0] : d)));
      else setDrafts((ds) => [...ds, ...next]);
      setActive(next[0].id);
      if (!drafts.length) {
        const s = suggest(next[0].file.name, db);
        setTitle(s.title);
        setCourseTitle(s.title);
        setReason(s.reason);
        if (s.subject_id) setSubject(s.subject_id);
        if (s.semester) setSemester(s.semester);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const edit = (patch: Partial<ImageEdit>) =>
    setDrafts((ds) =>
      ds.map((d) =>
        d.id === active ? { ...d, edit: { ...d.edit, ...patch } } : d,
      ),
    );
  const move = (id: string, delta: number) =>
    setDrafts((ds) => {
      const next = [...ds],
        i = next.findIndex((d) => d.id === id),
        j = i + delta;
      if (j < 0 || j >= next.length) return ds;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  async function save() {
    if (
      !drafts.length ||
      !title.trim() ||
      !subject ||
      !semester.trim() ||
      (course === 'new' && !courseTitle.trim())
    ) {
      setError(
        'Ajoutez un fichier et renseignez le titre, la matière, le semestre et le cours.',
      );
      return;
    }
    setBusy(true);
    setError('');
    abort.current = new AbortController();
    try {
      const next = structuredClone(db);
      let courseId = course;
      if (course === 'new') {
        let sem = next.semesters.find(
          (s) =>
            s.subject_id === subject &&
            s.name.toLowerCase() === semester.trim().toLowerCase(),
        );
        if (!sem) {
          sem = {
            id: uid(),
            user_id: db.user_id,
            subject_id: subject,
            name: semester.trim(),
          };
          next.semesters.push(sem);
        }
        courseId = uid();
        next.courses.unshift({
          id: courseId,
          user_id: db.user_id,
          semester_id: sem.id,
          title: courseTitle.trim(),
          favorite: false,
          created_at: new Date().toISOString(),
        });
      }
      const files: { id: string; blob: Blob }[] = [];
      const records: DocumentRecord[] = [];
      for (let i = 0; i < drafts.length; i++) {
        const d = drafts[i];
        abort.current.signal.throwIfAborted();
        setProgress(`Document ${i + 1} / ${drafts.length} · préparation`);
        const originalId = uid();
        files.push({ id: originalId, blob: d.file });
        const edited = d.mime.startsWith('image/')
          ? await toBlob(await editImage(d.file, d.edit))
          : d.file;
        const result = await extract(
          edited,
          d.mime,
          (s) => setProgress(`${i + 1}/${drafts.length} · ${s}`),
          ocr,
          abort.current.signal,
        );
        let imageId: string | undefined;
        if (d.mime.startsWith('image/')) {
          imageId = uid();
          files.push({ id: imageId, blob: edited });
        }
        records.push({
          id: uid(),
          user_id: db.user_id,
          course_id: courseId,
          title: scan
            ? title.trim()
            : drafts.length === 1
              ? title.trim()
              : d.file.name.replace(/\.[^.]+$/, ''),
          filename: d.file.name,
          mime: d.mime,
          size: d.file.size,
          created_at: new Date().toISOString(),
          tags: tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          favorite: false,
          original_ids: [originalId],
          pages: result.pages.map((p) => ({ ...p, image_id: imageId })),
          thumbnail: result.thumbnail,
          status: result.warnings.length ? 'error' : 'ready',
          error: result.warnings.join(' ') || undefined,
        });
      }
      if (scan) {
        const first = records[0];
        next.documents.unshift({
          ...first,
          mime: 'application/x-folio-scan',
          filename: title.trim() + '.zip',
          original_ids: records.flatMap((r) => r.original_ids),
          size: records.reduce((s, r) => s + r.size, 0),
          pages: records
            .flatMap((r) => r.pages)
            .map((p, i) => ({ ...p, number: i + 1 })),
          status: records.some((r) => r.status === 'error') ? 'error' : 'ready',
          error: records.find((r) => r.error)?.error,
        });
      } else next.documents.unshift(...records);
      abort.current.signal.throwIfAborted();
      setProgress('Enregistrement dans la bibliothèque…');
      await onSave(next, files);
    } catch (e) {
      setError(
        abort.current.signal.aborted
          ? 'Import annulé. Aucun document enregistré.'
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
      setProgress('');
    }
  }
  const courseOptions = db.courses
    .filter((c) => ancestry(db, c.id).subject?.id === subject)
    .map((c) => ({ id: c.id, name: c.title }));
  return (
    <section className="import-flow">
      <div className="section-head">
        <div>
          <div className="eyebrow">
            {scan
              ? '01 CAPTURER · 02 VÉRIFIER · 03 CLASSER'
              : 'PDF & IMAGES · ORIGINAUX CONSERVÉS'}
          </div>
          <h1 className="page-title">
            {scan
              ? 'Une page après l’autre.'
              : 'Faites de la place à vos cours.'}
          </h1>
        </div>
        <button onClick={onCancel} disabled={busy}>
          Fermer
        </button>
      </div>
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept={scan ? 'image/jpeg,image/png,image/webp' : ACCEPT}
        multiple
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={camera}
        className="sr-only"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={retake}
        className="sr-only"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          void add(e.target.files, true);
          e.target.value = '';
        }}
      />
      <div className="import-layout">
        <div>
          <div
            className="dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy) void add(Array.from(e.dataTransfer.files));
            }}
          >
            <Upload size={34} />
            <h2>
              {drafts.length
                ? 'Ajouter d’autres pages'
                : 'Vos documents commencent ici.'}
            </h2>
            <p>
              Déposez vos fichiers ou sélectionnez-les.
              <br />
              PDF, JPG, PNG, WebP · {MAX_FILE_MB} Mo par fichier
            </p>
            <div className="actions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <Plus size={18} />
                Choisir des fichiers
              </button>
              {scan && (
                <button disabled={busy} onClick={() => camera.current?.click()}>
                  <Camera size={18} />
                  Prendre une photo
                </button>
              )}
            </div>
          </div>
          <ol className="drafts">
            {drafts.map((d, i) => (
              <li key={d.id} className={d.id === active ? 'selected' : ''}>
                <button
                  className="draft-label"
                  disabled={busy}
                  onClick={() => setActive(d.id)}
                >
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  {d.file.name}
                </button>
                <button
                  aria-label={`Monter la page ${i + 1}`}
                  disabled={busy || i === 0}
                  onClick={() => move(d.id, -1)}
                >
                  <ChevronUp size={17} />
                </button>
                <button
                  aria-label={`Descendre la page ${i + 1}`}
                  disabled={busy || i === drafts.length - 1}
                  onClick={() => move(d.id, 1)}
                >
                  <ChevronDown size={17} />
                </button>
                <button
                  aria-label={`Supprimer la page ${i + 1}`}
                  disabled={busy}
                  onClick={() => {
                    setDrafts((ds) => ds.filter((x) => x.id !== d.id));
                    if (active === d.id)
                      setActive(drafts.find((x) => x.id !== d.id)?.id || '');
                  }}
                >
                  <Trash2 size={17} />
                </button>
              </li>
            ))}
          </ol>
          {page && preview && (
            <div className="scan-editor">
              <div className="scan-preview">
                <img src={preview} alt="Aperçu de la page après retouche" />
              </div>
              <div className="actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    edit({ rotation: (page.edit.rotation + 90) % 360 })
                  }
                >
                  <RotateCw size={18} />
                  Pivoter
                </button>
                {scan && (
                  <button
                    disabled={busy}
                    onClick={() => retake.current?.click()}
                  >
                    <Camera size={18} />
                    Reprendre
                  </button>
                )}
                <button disabled={busy} onClick={() => edit({ ...noEdit })}>
                  Réinitialiser
                </button>
              </div>
              <fieldset disabled={busy}>
                <legend>Recadrer les marges</legend>
                <div className="crop-grid">
                  {(['left', 'top', 'right', 'bottom'] as const).map(
                    (key, i) => (
                      <Range
                        key={key}
                        label={['Gauche', 'Haut', 'Droite', 'Bas'][i]}
                        value={page.edit[key]}
                        max={40}
                        onChange={(v) => edit({ [key]: v })}
                      />
                    ),
                  )}
                </div>
                <Check
                  checked={page.edit.contrast}
                  onChange={(v) => edit({ contrast: v })}
                >
                  Contraste renforcé, noir et blanc
                </Check>
              </fieldset>
            </div>
          )}
        </div>
        <aside className="classification">
          <div className="eyebrow">LE BON ENDROIT</div>
          <h2>Classer les documents</h2>
          {reason && <p className="hint">{reason}</p>}
          <fieldset disabled={busy}>
            <label className="field">
              <span>
                {scan ? 'Titre du document scanné' : 'Titre du document'}
              </span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={180}
              />
            </label>
            {db.subjects.length ? (
              <Choice
                label="Matière"
                value={subject}
                options={db.subjects.map((s) => ({ id: s.id, name: s.name }))}
                onChange={(v) => {
                  setSubject(v);
                  setCourse('new');
                }}
              />
            ) : (
              <p>Créez d’abord une matière dans la bibliothèque.</p>
            )}
            <Choice
              label="Cours"
              value={course}
              options={[
                { id: 'new', name: '+ Nouveau cours' },
                ...courseOptions,
              ]}
              onChange={setCourse}
            />
            {course === 'new' && (
              <>
                <label className="field">
                  <span>Nom du cours</span>
                  <input
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    maxLength={180}
                  />
                </label>
                <label className="field">
                  <span>Semestre</span>
                  <input
                    list="semester-names"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    maxLength={80}
                  />
                  <datalist id="semester-names">
                    {db.semesters
                      .filter((s) => s.subject_id === subject)
                      .map((s) => (
                        <option key={s.id}>{s.name}</option>
                      ))}
                  </datalist>
                </label>
              </>
            )}
            <label className="field">
              <span>Tags, séparés par une virgule</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="révisions, chapitre 1"
                maxLength={300}
              />
            </label>
            <Check checked={ocr} onChange={setOcr}>
              Reconnaître le texte des images (OCR local)
            </Check>
            <p className="hint">
              Le texte des PDF est extrait automatiquement. L’OCR peut prendre
              quelques minutes. Vos fichiers ne sont pas envoyés à un service de
              reconnaissance.
            </p>
          </fieldset>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {busy ? (
            <>
              <p role="status" className="progress-message">
                {progress}
              </p>
              <button onClick={() => abort.current?.abort()}>
                Annuler après la page en cours
              </button>
            </>
          ) : (
            <button
              className="primary full"
              onClick={() => void save()}
              disabled={!drafts.length}
            >
              <CheckIcon size={19} />
              Enregistrer{' '}
              {scan
                ? 'le document'
                : `${drafts.length} document${drafts.length > 1 ? 's' : ''}`}
            </button>
          )}
        </aside>
      </div>
    </section>
  );
}
