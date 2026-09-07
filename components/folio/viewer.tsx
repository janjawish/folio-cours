'use client';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Search,
  RotateCw,
} from 'lucide-react';
import { type DocumentRecord, type Library, ancestry } from '@/lib/folio/types';
import { getFile, download } from '@/lib/folio/storage';
import { renderPdf, toBlob, extract } from '@/lib/folio/processing';
import { normalize } from '@/lib/folio/search';
export async function downloadOriginal(doc: DocumentRecord) {
  if (
    doc.original_ids.length === 1 &&
    doc.mime !== 'application/x-folio-scan'
  ) {
    download(await getFile(doc.original_ids[0]), doc.filename);
    return;
  }
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < doc.original_ids.length; i++) {
    const b = await getFile(doc.original_ids[i]);
    const head = new Uint8Array(await b.slice(0, 12).arrayBuffer());
    const ext = head[0] === 137 ? 'png' : head[0] === 82 ? 'webp' : 'jpg';
    files[`page-${String(i + 1).padStart(3, '0')}.${ext}`] = new Uint8Array(
      await b.arrayBuffer(),
    );
  }
  download(
    new Blob([zipSync(files, { level: 0 }) as BlobPart], {
      type: 'application/zip',
    }),
    doc.title + '-originaux.zip',
  );
}
export function Viewer({
  doc,
  db,
  initialPage = 1,
  onClose,
  onUpdate,
  onError,
}: {
  doc: DocumentRecord;
  db: Library;
  initialPage?: number;
  onClose: () => void;
  onUpdate: (d: DocumentRecord) => Promise<void>;
  onError: (s: string) => void;
}) {
  const [page, setPage] = useState(
      Math.min(initialPage, Math.max(1, doc.pages.length)),
    ),
    [zoom, setZoom] = useState(100),
    [url, setUrl] = useState(''),
    [loading, setLoading] = useState(false),
    [query, setQuery] = useState(''),
    [progress, setProgress] = useState(''),
    [busy, setBusy] = useState(false);
  const { course, subject, semester } = ancestry(db, doc.course_id);
  const current = doc.pages[page - 1];
  useEffect(() => {
    let disposed = false;
    let objectUrl = '';
    setLoading(true);
    setUrl('');
    (async () => {
      const blob = await getFile(current?.image_id || doc.original_ids[0]);
      const rendered =
        doc.mime === 'application/pdf'
          ? await toBlob(await renderPdf(blob, page, 1600))
          : blob;
      objectUrl = URL.createObjectURL(rendered);
      if (!disposed) setUrl(objectUrl);
    })()
      .catch((e) => !disposed && onError(e.message))
      .finally(() => !disposed && setLoading(false));
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc.id, page, current?.image_id, doc.mime, doc.original_ids, onError]);
  const hits = query.trim()
    ? doc.pages.filter((p) => normalize(p.text).includes(normalize(query)))
    : [];
  async function reindex() {
    setBusy(true);
    try {
      let next: DocumentRecord;
      if (doc.mime === 'application/x-folio-scan') {
        const pages = [];
        let error = '';
        for (const p of doc.pages) {
          const r = await extract(
            await getFile(p.image_id!),
            'image/jpeg',
            setProgress,
            true,
          );
          pages.push({
            ...p,
            text: r.pages[0].text,
            source: r.pages[0].source,
          });
          error = r.warnings.join(' ') || error;
        }
        next = {
          ...doc,
          pages,
          status: error ? 'error' : 'ready',
          error: error || undefined,
        };
      } else {
        const r = await extract(
          await getFile(doc.original_ids[0]),
          doc.mime,
          setProgress,
          true,
        );
        next = {
          ...doc,
          pages: r.pages.map((p, i) => ({
            ...p,
            image_id: doc.pages[i]?.image_id,
          })),
          thumbnail: r.thumbnail,
          status: r.warnings.length ? 'error' : 'ready',
          error: r.warnings.join(' ') || undefined,
        };
      }
      await onUpdate(next);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
      setProgress('');
    }
  }
  return (
    <section className="viewer">
      <div className="viewer-heading">
        <button onClick={onClose}>
          <ArrowLeft size={18} />
          Retour au cours
        </button>
        <div>
          <span className="eyebrow">
            {subject?.name} / {semester?.name}
          </span>
          <h1 className="page-title">{doc.title}</h1>
          <p>
            {course?.title} · {doc.pages.length} page
            {doc.pages.length > 1 ? 's' : ''} ·{' '}
            {new Date(doc.created_at).toLocaleDateString('fr-FR')}
          </p>
        </div>
        <button
          className="primary"
          onClick={() =>
            void downloadOriginal(doc).catch((e) => onError(e.message))
          }
        >
          <Download size={18} />
          Original{doc.original_ids.length > 1 ? ' (ZIP)' : ''}
        </button>
      </div>
      <div className="viewer-toolbar">
        <div className="actions">
          <button
            aria-label="Page précédente"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <label className="page-number">
            <span className="sr-only">Page</span>
            <input
              type="number"
              min={1}
              max={doc.pages.length}
              value={page}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (n >= 1 && n <= doc.pages.length) setPage(n);
              }}
            />{' '}
            / {doc.pages.length}
          </label>
          <button
            aria-label="Page suivante"
            disabled={page >= doc.pages.length}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight size={18} />
          </button>
          <button
            aria-label="Réduire"
            disabled={zoom <= 50}
            onClick={() => setZoom((z) => z - 25)}
          >
            <Minus size={17} />
          </button>
          <span>{zoom}%</span>
          <button
            aria-label="Agrandir"
            disabled={zoom >= 250}
            onClick={() => setZoom((z) => z + 25)}
          >
            <Plus size={17} />
          </button>
        </div>
        <label className="viewer-search">
          <Search size={18} />
          <input
            aria-label="Rechercher dans le document"
            placeholder="Dans ce document…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {query && (
        <div className="hits" aria-live="polite">
          {hits.length
            ? hits.map((p) => (
                <button key={p.number} onClick={() => setPage(p.number)}>
                  Page {p.number}
                </button>
              ))
            : 'Aucune correspondance dans le texte indexé.'}
        </div>
      )}
      <div className="viewer-layout">
        <aside className="page-rail" aria-label="Navigation des pages">
          {doc.pages.map((p) => (
            <button
              key={p.number}
              className={page === p.number ? 'selected' : ''}
              onClick={() => setPage(p.number)}
            >
              Page {p.number}
              <small>
                {p.source === 'native'
                  ? 'Texte PDF'
                  : p.source === 'ocr'
                    ? 'OCR'
                    : 'Sans texte'}
              </small>
            </button>
          ))}
        </aside>
        <div className="page-stage">
          {loading ? (
            <p role="status">Chargement de la page…</p>
          ) : (
            url && (
              <img
                style={{ width: zoom + '%', maxWidth: 'none' }}
                src={url}
                alt={`${doc.title}, page ${page}`}
              />
            )
          )}
        </div>
      </div>
      <details className="text-details">
        <summary>Texte de la page {page}</summary>
        <pre>
          {current?.text ||
            'Aucun texte indexé sur cette page. Vous pouvez relancer l’OCR.'}
        </pre>
      </details>
      <div className="section-head">
        <p className="hint">
          {doc.error ||
            'Le texte est extrait localement. Les erreurs de reconnaissance restent possibles.'}
        </p>
        <button disabled={busy} onClick={() => void reindex()}>
          <RotateCw size={16} />
          Relancer l’indexation
        </button>
      </div>
      {busy && <p role="status">{progress}</p>}
    </section>
  );
}
