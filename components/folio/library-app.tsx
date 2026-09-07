'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Plus,
  Search,
  ScanLine,
  BookOpen,
  Star,
  LayoutGrid,
  List,
  Settings,
  ArrowLeft,
  Pencil,
  Trash2,
  Download,
  FolderInput,
  X,
  FileText,
  CloudOff,
} from 'lucide-react';
import {
  type Library,
  type Course,
  type DocumentRecord,
  type Subject,
  type Semester,
  ancestry,
  uid,
  removeEntity,
} from '@/lib/folio/types';
import { loadLibrary, saveLibrary, purgeUnused } from '@/lib/folio/storage';
import { createIndex, excerpt } from '@/lib/folio/search';
import { ImportFlow } from './import-flow';
import { Viewer, downloadOriginal } from './viewer';
import { SettingsPanel } from './settings';
import { Modal, Choice, Check } from './ui';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { toast, Toaster } from 'sonner';
type Route = {
  view:
    | 'library'
    | 'favorites'
    | 'settings'
    | 'import'
    | 'scan'
    | 'subject'
    | 'course'
    | 'document';
  id?: string;
  page?: number;
};
type Edit = {
  kind: 'subject' | 'semester' | 'course' | 'document' | 'move';
  id?: string;
  parent?: string;
};
const readRoute = (): Route => {
  const p = new URLSearchParams(location.hash.slice(1));
  const view = p.get('view') || 'library';
  return {
    view: [
      'library',
      'favorites',
      'settings',
      'import',
      'scan',
      'subject',
      'course',
      'document',
    ].includes(view)
      ? (view as Route['view'])
      : 'library',
    id: p.get('id') || undefined,
    page: Number(p.get('page')) || 1,
  };
};
export default function LibraryApp() {
  const [db, setDb] = useState<Library | null>(null),
    [route, setRoute] = useState<Route>({ view: 'library' }),
    [query, setQuery] = useState(''),
    [view, setView] = useState('grid'),
    [selected, setSelected] = useState<string[]>([]),
    [edit, setEdit] = useState<Edit | null>(null),
    [confirm, setConfirm] = useState<{
      title: string;
      body: string;
      action: () => Promise<void>;
    } | null>(null),
    [fatal, setFatal] = useState(''),
    [online, setOnline] = useState(true),
    [working, setWorking] = useState(false);
  const report = useCallback(
    (s: string) => toast.error(s, { duration: 6500 }),
    [],
  );
  useEffect(() => {
    void loadLibrary()
      .then(setDb)
      .catch((e) => setFatal(e.message));
    setRoute(readRoute());
    setView(localStorage.getItem('folio-view') || 'grid');
    setOnline(navigator.onLine);
    const hash = () => {
      setRoute(readRoute());
      setSelected([]);
    };
    const net = () => setOnline(navigator.onLine);
    window.addEventListener('hashchange', hash);
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    if ('serviceWorker' in navigator)
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => {
      window.removeEventListener('hashchange', hash);
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
    };
  }, []);
  function go(view: Route['view'], id?: string, page?: number) {
    setQuery('');
    setSelected([]);
    const p = new URLSearchParams({ view });
    if (id) p.set('id', id);
    if (page) p.set('page', String(page));
    location.hash = p.toString();
    setRoute({ view, id, page });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  async function commit(
    next: Library,
    files: { id: string; blob: Blob }[] = [],
  ) {
    await saveLibrary(next, files);
    setDb(next);
  }
  async function attempt(action: () => Promise<void>) {
    setWorking(true);
    try {
      await action();
    } catch (e) {
      report((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const index = useMemo(() => (db ? createIndex(db) : null), [db]);
  const results = useMemo(
    () => (query.trim() ? index?.search(query) || [] : []),
    [query, index],
  );
  if (!db)
    return (
      <main>
        <a className="brand" href="#view=library">
          folio◒
        </a>
        <h1 className="page-title">
          {fatal ? 'Stockage indisponible' : 'Ouverture de votre bibliothèque…'}
        </h1>
        {fatal && (
          <>
            <p role="alert">{fatal}</p>
            <p>
              Autorisez le stockage du site dans ce navigateur, puis rechargez
              la page.
            </p>
            <button onClick={() => location.reload()}>Réessayer</button>
          </>
        )}
      </main>
    );
  const subject = db.subjects.find((s) => s.id === route.id);
  const course = db.courses.find((c) => c.id === route.id);
  const doc = db.documents.find((d) => d.id === route.id);
  const ctx = ancestry(db, course?.id || '');
  const courseDocuments = (id: string) =>
    db.documents.filter((d) => d.course_id === id);
  const ask = (title: string, body: string, action: () => Promise<void>) =>
    setConfirm({ title, body, action });
  const remove = (
    kind: 'subject' | 'semester' | 'course' | 'documents',
    ids: string[],
  ) =>
    ask(
      'Supprimer de la bibliothèque ?',
      'Cette suppression retire les éléments sélectionnés et leurs documents. Exportez une sauvegarde si vous souhaitez les conserver.',
      async () => {
        const next = removeEntity(db, kind, ids);
        await commit(next);
        await purgeUnused(next);
        setSelected([]);
        if (kind !== 'documents') go('library');
        toast.success('Éléments supprimés.');
      },
    );
  const toggleCourse = (c: Course) =>
    void attempt(() =>
      commit({
        ...db,
        courses: db.courses.map((x) =>
          x.id === c.id ? { ...x, favorite: !x.favorite } : x,
        ),
      }),
    );
  const toggleDoc = (d: DocumentRecord) =>
    void attempt(() =>
      commit({
        ...db,
        documents: db.documents.map((x) =>
          x.id === d.id ? { ...x, favorite: !x.favorite } : x,
        ),
      }),
    );
  const changeView = (v: string) => {
    setView(v);
    localStorage.setItem('folio-view', v);
  };
  function CourseCard({ c }: { c: Course }) {
    const a = ancestry(db!, c.id);
    const docs = courseDocuments(c.id);
    return (
      <article className="course">
        <button
          className={'course-cover tone-' + (a.subject?.color || 0)}
          onClick={() => go('course', c.id)}
        >
          {docs[0]?.thumbnail ? (
            <img src={docs[0].thumbnail} alt="Première page du cours" />
          ) : (
            <>
              <BookOpen size={32} />
              <span>NOTES DE COURS</span>
              <strong>{c.title}</strong>
            </>
          )}
          <span className="cover-count">
            {docs.length} document{docs.length > 1 ? 's' : ''}
          </span>
        </button>
        <div className="course-info">
          <button className="text-button" onClick={() => go('course', c.id)}>
            <h3>{c.title}</h3>
          </button>
          <button
            className="icon-button"
            aria-label={
              c.favorite
                ? 'Retirer le cours des favoris'
                : 'Ajouter le cours aux favoris'
            }
            aria-pressed={c.favorite}
            disabled={working}
            onClick={() => toggleCourse(c)}
          >
            <Star size={18} fill={c.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
        <small>
          {a.subject?.name} · {a.semester?.name}
        </small>
      </article>
    );
  }
  function DocRow({
    d,
    page,
    match,
  }: {
    d: DocumentRecord;
    page?: number;
    match?: string;
  }) {
    const a = ancestry(db!, d.course_id);
    return (
      <article
        className={
          'document-row ' + (selected.includes(d.id) ? 'is-selected' : '')
        }
      >
        <Check
          checked={selected.includes(d.id)}
          onChange={(v) =>
            setSelected((ids) =>
              v ? [...ids, d.id] : ids.filter((id) => id !== d.id),
            )
          }
        >
          <span className="sr-only">Sélectionner {d.title}</span>
        </Check>
        <button
          className="doc-thumb"
          onClick={() => go('document', d.id, page)}
        >
          {d.thumbnail ? <img src={d.thumbnail} alt="" /> : <FileText />}
        </button>
        <div className="doc-text">
          <button
            className="text-button"
            onClick={() => go('document', d.id, page)}
          >
            <h3>{d.title}</h3>
          </button>
          <p>
            {a.subject?.name} / {a.course?.title}
          </p>
          <small>
            {d.mime === 'application/pdf'
              ? 'PDF'
              : d.mime === 'application/x-folio-scan'
                ? 'SCAN'
                : 'IMAGE'}{' '}
            · {d.pages.length} page{d.pages.length > 1 ? 's' : ''} ·{' '}
            {new Date(d.created_at).toLocaleDateString('fr-FR')}
            {page ? ` · Correspondance page ${page}` : ''}
          </small>
          {match && <p className="excerpt">{excerpt(match, query)}</p>}
          {d.tags.length > 0 && (
            <div className="tags">
              {d.tags.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          )}
          {d.status === 'error' && <p className="hint">OCR à relancer</p>}
        </div>
        <div className="doc-actions">
          <button
            aria-label={
              d.favorite
                ? 'Retirer le document des favoris'
                : 'Ajouter le document aux favoris'
            }
            aria-pressed={d.favorite}
            disabled={working}
            onClick={() => toggleDoc(d)}
          >
            <Star size={17} fill={d.favorite ? 'currentColor' : 'none'} />
          </button>
          <button
            aria-label={`Télécharger ${d.title}`}
            onClick={() =>
              void downloadOriginal(d).catch((e) => report(e.message))
            }
          >
            <Download size={17} />
          </button>
          <button
            aria-label={`Modifier ${d.title}`}
            onClick={() => setEdit({ kind: 'document', id: d.id })}
          >
            <Pencil size={17} />
          </button>
          <button
            aria-label={`Supprimer ${d.title}`}
            onClick={() => remove('documents', [d.id])}
          >
            <Trash2 size={17} />
          </button>
        </div>
      </article>
    );
  }
  const primaryActions = (
    <div className="intro-actions">
      <button className="primary" onClick={() => go('import', course?.id)}>
        <Plus size={20} />
        Importer des documents
      </button>
      <button onClick={() => go('scan', course?.id)}>
        <ScanLine size={20} />
        Scanner un cours
      </button>
    </div>
  );
  const selection = selected.length > 0 && (
    <div className="selection-bar">
      <span>
        {selected.length} document{selected.length > 1 ? 's' : ''} sélectionné
        {selected.length > 1 ? 's' : ''}
      </span>
      <button onClick={() => setEdit({ kind: 'move' })}>
        <FolderInput size={17} />
        Déplacer
      </button>
      <button
        onClick={() =>
          void attempt(async () => {
            for (const id of selected) {
              const d = db.documents.find((d) => d.id === id);
              if (d) await downloadOriginal(d);
            }
          })
        }
      >
        <Download size={17} />
        Télécharger
      </button>
      <button onClick={() => remove('documents', selected)}>
        <Trash2 size={17} />
        Supprimer
      </button>
      <button aria-label="Désélectionner" onClick={() => setSelected([])}>
        <X size={17} />
      </button>
    </div>
  );
  return (
    <>
      <Toaster position="bottom-right" richColors />
      <a href="#main-content" className="skip-link">
        Aller au contenu
      </a>
      <header className="masthead">
        <a className="brand" href="#view=library" onClick={() => setQuery('')}>
          folio<span>◒</span>
        </a>
        <nav aria-label="Navigation principale">
          <a
            className={route.view === 'library' ? 'active' : ''}
            href="#view=library"
            onClick={() => setQuery('')}
          >
            Bibliothèque
          </a>
          <a
            className={route.view === 'favorites' ? 'active' : ''}
            href="#view=favorites"
            onClick={() => setQuery('')}
          >
            Favoris
          </a>
        </nav>
        <a
          className="settings-link"
          href="#view=settings"
          onClick={() => setQuery('')}
          aria-label="Paramètres"
        >
          <Settings size={21} />
        </a>
        <span className="local">
          {online ? (
            '● Espace local'
          ) : (
            <>
              <CloudOff size={14} /> Hors connexion
            </>
          )}
        </span>
      </header>
      <main id="main-content">
        {route.view === 'import' || route.view === 'scan' ? (
          <ImportFlow
            key={route.view}
            db={db}
            scan={route.view === 'scan'}
            initialCourse={route.id}
            onCancel={() => go(course ? 'course' : 'library', course?.id)}
            onSave={async (next, files) => {
              await commit(next, files);
              toast.success('Documents enregistrés.');
              go('course', next.documents[0].course_id);
            }}
          />
        ) : route.view === 'settings' ? (
          <SettingsPanel
            db={db}
            onRestore={setDb}
            onError={report}
            confirm={ask}
          />
        ) : route.view === 'document' && doc ? (
          <Viewer
            key={doc.id}
            doc={doc}
            db={db}
            initialPage={route.page}
            onClose={() => go('course', doc.course_id)}
            onError={report}
            onUpdate={async (d) => {
              await commit({
                ...db,
                documents: db.documents.map((x) => (x.id === d.id ? d : x)),
              });
              toast.success('Indexation terminée.');
            }}
          />
        ) : (
          <>
            {route.view === 'library' ? (
              <>
                <div className="eyebrow">VOTRE COLLECTION PERSONNELLE / 01</div>
                <section className="intro">
                  <h1>
                    Les idées restent.
                    <br />
                    <em>Les cours aussi.</em>
                  </h1>
                  {primaryActions}
                </section>
              </>
            ) : (
              <>
                <button
                  className="back-link"
                  onClick={() =>
                    go(
                      route.view === 'course' ? 'subject' : 'library',
                      ctx.subject?.id,
                    )
                  }
                >
                  <ArrowLeft size={17} />
                  {route.view === 'course' ? ctx.subject?.name : 'Bibliothèque'}
                </button>
                <section className="intro">
                  <div>
                    <div className="eyebrow">
                      {route.view === 'favorites'
                        ? 'À GARDER SOUS LA MAIN'
                        : route.view === 'course'
                          ? ctx.semester?.name
                          : 'VOTRE COLLECTION'}
                    </div>
                    <h1 className="page-title">
                      {route.view === 'favorites'
                        ? 'Vos favoris.'
                        : subject?.name ||
                          course?.title ||
                          'Élément introuvable'}
                    </h1>
                  </div>
                  {primaryActions}
                </section>
              </>
            )}
            <div className="search">
              <Search size={22} />
              <input
                placeholder="Un cours, un mot, une idée à retrouver…"
                aria-label="Rechercher dans la bibliothèque"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelected([]);
                }}
              />
              <span>Dans tous vos documents</span>
              {query ? (
                <button
                  className="icon-button"
                  aria-label="Effacer la recherche"
                  onClick={() => setQuery('')}
                >
                  <X size={20} />
                </button>
              ) : (
                <ArrowUpRight size={23} />
              )}
            </div>
            {query.trim() ? (
              <section>
                <div className="section-head">
                  <h2>
                    Résultats pour « {query} » <sup>{results.length}</sup>
                  </h2>
                </div>
                {selection}
                {results.length ? (
                  results.map((r) => {
                    const d = db.documents.find((d) => d.id === r.document_id);
                    return d ? (
                      <DocRow key={r.id} d={d} page={r.page} match={r.text} />
                    ) : null;
                  })
                ) : (
                  <div className="empty">
                    <Search size={30} />
                    <h2>Aucune page trouvée.</h2>
                    <p>
                      Essayez un autre mot, une matière ou un nom de fichier.
                      Les cours vides n’ont pas encore de documents à
                      rechercher.
                    </p>
                  </div>
                )}
              </section>
            ) : (
              <>
                {route.view === 'library' && (
                  <section>
                    <div className="section-head">
                      <h2>
                        Vos matières{' '}
                        <sup>{String(db.subjects.length).padStart(2, '0')}</sup>
                      </h2>
                      <button onClick={() => setEdit({ kind: 'subject' })}>
                        <Plus size={18} />
                        Nouvelle matière
                      </button>
                    </div>
                    <div className="subjects">
                      {db.subjects.map((s, i) => (
                        <button
                          className={'subject tone-' + s.color}
                          key={s.id}
                          onClick={() => go('subject', s.id)}
                        >
                          <span className="subject-top">
                            {String(i + 1).padStart(2, '0')}
                            <ArrowUpRight size={21} />
                          </span>
                          <span className="subject-glyph" aria-hidden="true">
                            {['{ }', '∑', '◐', '⌘'][s.color]}
                          </span>
                          <strong>{s.name}</strong>
                          <small>
                            {
                              db.courses.filter(
                                (c) => ancestry(db, c.id).subject?.id === s.id,
                              ).length
                            }{' '}
                            cours ·{' '}
                            {
                              db.semesters.filter((x) => x.subject_id === s.id)
                                .length
                            }{' '}
                            semestre(s)
                          </small>
                        </button>
                      ))}
                    </div>
                    {!db.subjects.length && (
                      <p className="empty">
                        Créez une matière pour commencer votre bibliothèque.
                      </p>
                    )}
                  </section>
                )}
                {route.view === 'subject' && subject && (
                  <>
                    <div className="section-head">
                      <h2>Semestres & cours</h2>
                      <div className="actions">
                        <button
                          onClick={() =>
                            setEdit({ kind: 'subject', id: subject.id })
                          }
                        >
                          <Pencil size={16} />
                          Modifier
                        </button>
                        <button
                          onClick={() => remove('subject', [subject.id])}
                          aria-label="Supprimer la matière"
                        >
                          <Trash2 size={16} />
                        </button>
                        <button
                          onClick={() =>
                            setEdit({ kind: 'semester', parent: subject.id })
                          }
                        >
                          <Plus size={17} />
                          Semestre
                        </button>
                      </div>
                    </div>
                    {db.semesters
                      .filter((s) => s.subject_id === subject.id)
                      .map((s) => (
                        <section className="semester" key={s.id}>
                          <div className="section-head">
                            <h2>{s.name}</h2>
                            <div className="actions">
                              <button
                                aria-label={`Renommer ${s.name}`}
                                onClick={() =>
                                  setEdit({
                                    kind: 'semester',
                                    id: s.id,
                                    parent: subject.id,
                                  })
                                }
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                aria-label={`Supprimer ${s.name}`}
                                onClick={() => remove('semester', [s.id])}
                              >
                                <Trash2 size={16} />
                              </button>
                              <button
                                onClick={() =>
                                  setEdit({ kind: 'course', parent: s.id })
                                }
                              >
                                <Plus size={17} />
                                Nouveau cours
                              </button>
                            </div>
                          </div>
                          <div
                            className={
                              'course-grid ' +
                              (view === 'list' ? 'course-list' : '')
                            }
                          >
                            {db.courses
                              .filter((c) => c.semester_id === s.id)
                              .map((c) => (
                                <CourseCard key={c.id} c={c} />
                              ))}
                          </div>
                          {!db.courses.some((c) => c.semester_id === s.id) && (
                            <p className="empty">
                              Aucun cours dans ce semestre.
                            </p>
                          )}
                        </section>
                      ))}
                  </>
                )}
                {(route.view === 'library' || route.view === 'favorites') && (
                  <section>
                    <div className="section-head">
                      <h2>
                        {route.view === 'favorites'
                          ? 'Cours favoris'
                          : 'Derniers cours ajoutés'}
                      </h2>
                      <div className="view-toggle" aria-label="Affichage">
                        <button
                          className={view === 'grid' ? 'selected' : ''}
                          aria-label="Vue grille"
                          aria-pressed={view === 'grid'}
                          onClick={() => changeView('grid')}
                        >
                          <LayoutGrid size={19} />
                        </button>
                        <button
                          className={view === 'list' ? 'selected' : ''}
                          aria-label="Vue liste"
                          aria-pressed={view === 'list'}
                          onClick={() => changeView('list')}
                        >
                          <List size={19} />
                        </button>
                      </div>
                    </div>
                    <div
                      className={
                        'course-grid ' + (view === 'list' ? 'course-list' : '')
                      }
                    >
                      {db.courses
                        .filter((c) => route.view !== 'favorites' || c.favorite)
                        .slice()
                        .sort((a, b) =>
                          b.created_at.localeCompare(a.created_at),
                        )
                        .map((c) => (
                          <CourseCard c={c} key={c.id} />
                        ))}
                    </div>
                    {!db.documents.length && (
                      <p className="demo-note">
                        Les matières et cours de départ sont des exemples
                        modifiables. Importez vos premiers documents pour
                        remplir la bibliothèque.
                      </p>
                    )}
                  </section>
                )}
                {((route.view === 'course' && course) ||
                  route.view === 'favorites') && (
                  <section>
                    <div className="section-head">
                      <h2>
                        {route.view === 'favorites'
                          ? 'Documents favoris'
                          : `${courseDocuments(course!.id).length} document(s)`}
                      </h2>
                      {course && (
                        <div className="actions">
                          <button
                            onClick={() =>
                              setEdit({
                                kind: 'course',
                                id: course.id,
                                parent: course.semester_id,
                              })
                            }
                          >
                            <Pencil size={17} />
                            Modifier le cours
                          </button>
                          <button
                            aria-label="Supprimer le cours"
                            onClick={() => remove('course', [course.id])}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      )}
                    </div>
                    {selection}
                    {db.documents
                      .filter((d) =>
                        route.view === 'favorites'
                          ? d.favorite
                          : d.course_id === course?.id,
                      )
                      .map((d) => (
                        <DocRow key={d.id} d={d} />
                      ))}
                    {!db.documents.some((d) =>
                      route.view === 'favorites'
                        ? d.favorite
                        : d.course_id === course?.id,
                    ) && (
                      <div className="empty">
                        <BookOpen size={32} />
                        <h2>
                          {course
                            ? 'Ce cours attend ses premières pages.'
                            : 'Aucun document favori pour le moment.'}
                        </h2>
                        <p>
                          {course
                            ? 'Importez un PDF ou photographiez vos feuilles.'
                            : 'Utilisez l’étoile à côté d’un document pour le retrouver ici.'}
                        </p>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}
        <footer>
          FOLIO — UN PEU D’ORDRE, BEAUCOUP D’IDÉES.
          <span>Vos documents, à portée de main.</span>
        </footer>
      </main>
      {edit && (
        <Editor
          key={JSON.stringify(edit)}
          edit={edit}
          db={db}
          selected={selected}
          onClose={() => setEdit(null)}
          onSave={async (next) => {
            await commit(next);
            setEdit(null);
            setSelected([]);
            toast.success('Bibliothèque mise à jour.');
          }}
        />
      )}
      <AlertDialog
        open={!!confirm}
        onOpenChange={(v) => {
          if (!v && !working) setConfirm(null);
        }}
      >
        <AlertDialogContent className="folio-dialog">
          <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
          <AlertDialogDescription>{confirm?.body}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={working}
              onClick={() => {
                if (confirm)
                  void attempt(async () => {
                    await confirm.action();
                    setConfirm(null);
                  });
              }}
            >
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
function Editor({
  edit,
  db,
  selected,
  onClose,
  onSave,
}: {
  edit: Edit;
  db: Library;
  selected: string[];
  onClose: () => void;
  onSave: (d: Library) => Promise<void>;
}) {
  const existing: Subject | Semester | Course | DocumentRecord | undefined =
    edit.kind === 'subject'
      ? db.subjects.find((x) => x.id === edit.id)
      : edit.kind === 'semester'
        ? db.semesters.find((x) => x.id === edit.id)
        : edit.kind === 'course'
          ? db.courses.find((x) => x.id === edit.id)
          : db.documents.find((x) => x.id === edit.id);
  const [name, setName] = useState(
      existing ? ('name' in existing ? existing.name : existing.title) : '',
    ),
    [parent, setParent] = useState(
      edit.kind === 'document'
        ? (existing as DocumentRecord)?.course_id || ''
        : edit.kind === 'move'
          ? db.courses[0]?.id || ''
          : edit.parent || '',
    ),
    [color, setColor] = useState(
      String(
        edit.kind === 'subject'
          ? ((existing as Subject)?.color ?? db.subjects.length % 4)
          : 0,
      ),
    ),
    [tags, setTags] = useState(
      edit.kind === 'document'
        ? (existing as DocumentRecord)?.tags.join(', ') || ''
        : '',
    ),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit() {
    setError('');
    if (edit.kind !== 'move' && !name.trim()) {
      setError('Le nom ne peut pas être vide.');
      return;
    }
    setBusy(true);
    try {
      const next = structuredClone(db);
      const id = edit.id || uid();
      const user_id = db.user_id;
      if (edit.kind === 'subject') {
        const row = { id, user_id, name: name.trim(), color: Number(color) };
        next.subjects = edit.id
          ? next.subjects.map((x) => (x.id === id ? row : x))
          : [...next.subjects, row];
      }
      if (edit.kind === 'semester') {
        if (!parent) throw new Error('Sélectionnez une matière.');
        const row = { id, user_id, subject_id: parent, name: name.trim() };
        next.semesters = edit.id
          ? next.semesters.map((x) => (x.id === id ? row : x))
          : [...next.semesters, row];
      }
      if (edit.kind === 'course') {
        if (!parent) throw new Error('Sélectionnez un semestre.');
        const row = {
          id,
          user_id,
          semester_id: parent,
          title: name.trim(),
          favorite: (existing as Course)?.favorite || false,
          created_at:
            (existing as Course)?.created_at || new Date().toISOString(),
        };
        next.courses = edit.id
          ? next.courses.map((x) => (x.id === id ? row : x))
          : [row, ...next.courses];
      }
      if (edit.kind === 'document')
        next.documents = next.documents.map((d) =>
          d.id === id
            ? {
                ...d,
                title: name.trim(),
                course_id: parent,
                tags: [
                  ...new Set(
                    tags
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
                  ),
                ],
              }
            : d,
        );
      if (edit.kind === 'move') {
        if (!parent) throw new Error('Créez un cours de destination.');
        next.documents = next.documents.map((d) =>
          selected.includes(d.id) ? { ...d, course_id: parent } : d,
        );
      }
      await onSave(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const labels = {
    subject: 'la matière',
    semester: 'le semestre',
    course: 'le cours',
    document: 'le document',
    move: 'les documents',
  };
  return (
    <Modal
      title={
        (edit.kind === 'move'
          ? 'Déplacer '
          : edit.id
            ? 'Modifier '
            : 'Créer ') + labels[edit.kind]
      }
      onClose={() => !busy && onClose()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy}>
          {edit.kind !== 'move' && (
            <label className="field">
              <span>
                {edit.kind === 'subject' || edit.kind === 'semester'
                  ? 'Nom'
                  : 'Titre'}
              </span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={180}
              />
            </label>
          )}
          {edit.kind === 'subject' && (
            <Choice
              label="Couleur"
              value={color}
              onChange={setColor}
              options={['Citron', 'Olive', 'Eucalyptus', 'Sable'].map(
                (name, i) => ({ id: String(i), name }),
              )}
            />
          )}
          {edit.kind === 'semester' && (
            <Choice
              label="Matière"
              value={parent}
              onChange={setParent}
              options={db.subjects.map((s) => ({ id: s.id, name: s.name }))}
            />
          )}
          {edit.kind === 'course' && (
            <Choice
              label="Semestre"
              value={parent}
              onChange={setParent}
              options={db.semesters.map((s) => ({
                id: s.id,
                name: `${db.subjects.find((x) => x.id === s.subject_id)?.name} / ${s.name}`,
              }))}
            />
          )}
          {(edit.kind === 'document' || edit.kind === 'move') && (
            <Choice
              label="Cours de destination"
              value={parent}
              onChange={setParent}
              options={db.courses.map((c) => ({
                id: c.id,
                name: `${ancestry(db, c.id).subject?.name} / ${c.title}`,
              }))}
            />
          )}
          {edit.kind === 'document' && (
            <label className="field">
              <span>Tags séparés par une virgule</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                maxLength={300}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button type="submit" className="primary full">
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
