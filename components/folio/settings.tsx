'use client';
import { useState, useEffect, useRef } from 'react';
import {
  Download,
  Upload,
  HardDrive,
  Cloud,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { type Library } from '@/lib/folio/types';
import { exportBackup, importBackup } from '@/lib/folio/storage';
import {
  cloud,
  cloudInfo,
  uploadCloud,
  downloadCloud,
} from '@/lib/folio/cloud';
export function SettingsPanel({
  db,
  onRestore,
  onError,
  confirm,
}: {
  db: Library;
  onRestore: (d: Library) => void;
  onError: (s: string) => void;
  confirm: (title: string, body: string, action: () => Promise<void>) => void;
}) {
  const [usage, setUsage] = useState<StorageEstimate | null>(null),
    [persistent, setPersistent] = useState(false),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [user, setUser] = useState(''),
    [revision, setRevision] = useState<number | null>(null),
    [cloudDate, setCloudDate] = useState(''),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  async function refresh() {
    if (!cloud) return;
    try {
      const i = await cloudInfo();
      setUser(i.user.email || i.user.id);
      setRevision(i.revision ?? null);
      setCloudDate(i.updated_at || '');
    } catch {
      setUser('');
    }
  }
  useEffect(() => {
    void navigator.storage?.estimate().then(setUsage);
    void navigator.storage?.persisted().then(setPersistent);
    void refresh();
    const listener = cloud?.auth.onAuthStateChange(() => {
      setTimeout(() => void refresh(), 0);
    });
    return () => listener?.data.subscription.unsubscribe();
  }, []);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try {
      await fn();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <div className="eyebrow">VOS DONNÉES VOUS APPARTIENNENT</div>
      <h1 className="page-title">Paramètres & sauvegardes.</h1>
      <div className="settings-grid">
        <article>
          <HardDrive size={29} />
          <h2>Sur cet appareil</h2>
          <p>
            Vos fichiers sont conservés dans ce navigateur. Ils ne se
            synchronisent pas automatiquement avec vos autres appareils.
          </p>
          <p>
            <strong>
              {usage ? ((usage.usage || 0) / 1024 / 1024).toFixed(1) : '—'} Mo
            </strong>{' '}
            utilisés{' '}
            {usage?.quota
              ? `sur environ ${(usage.quota / 1024 / 1024 / 1024).toFixed(1)} Go disponibles`
              : ''}
          </p>
          <p className="hint">
            Une suppression des données du navigateur efface la bibliothèque.
            Conservez régulièrement une sauvegarde ZIP.
          </p>
          <div className="actions">
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await exportBackup(db);
                  setStatus(
                    'Sauvegarde préparée. Conservez le fichier ZIP dans un endroit sûr.',
                  );
                })
              }
            >
              <Download size={17} />
              Exporter la sauvegarde
            </button>
            <button disabled={busy} onClick={() => input.current?.click()}>
              <Upload size={17} />
              Restaurer un ZIP
            </button>
          </div>
          <input
            ref={input}
            type="file"
            accept=".zip"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f)
                confirm(
                  'Restaurer cette sauvegarde ?',
                  'La bibliothèque locale sera remplacée. Exportez-la d’abord si vous souhaitez la conserver.',
                  async () => {
                    await run(async () => {
                      const d = await importBackup(f);
                      onRestore(d);
                      setStatus('Sauvegarde restaurée.');
                    });
                  },
                );
            }}
          />
          <button
            disabled={persistent || busy}
            onClick={() =>
              void run(async () => {
                const granted = await navigator.storage?.persist();
                setPersistent(!!granted);
                setStatus(
                  granted
                    ? 'Stockage persistant accordé.'
                    : 'Le navigateur n’a pas accordé le stockage persistant. Les sauvegardes restent recommandées.',
                );
              })
            }
          >
            <ShieldCheck size={17} />
            {persistent
              ? 'Stockage persistant activé'
              : 'Demander le stockage persistant'}
          </button>
        </article>
        <article>
          <Cloud size={29} />
          <h2>Votre copie privée</h2>
          {!cloud ? (
            <>
              <p>
                Le mode local est actif. Pour retrouver les cours sur un autre
                appareil, configurez votre projet Supabase dans le fichier .env.
              </p>
              <p className="hint">
                La procédure, le schéma SQL et les règles de confidentialité
                sont fournis dans le README du projet.
              </p>
            </>
          ) : user ? (
            <>
              <p>
                Connecté : <strong>{user}</strong>
              </p>
              <p className="hint">
                {cloudDate
                  ? `Dernière copie : ${new Date(cloudDate).toLocaleString('fr-FR')} · version ${revision}`
                  : 'Aucune copie cloud enregistrée.'}
              </p>
              <p>
                Envoyez votre bibliothèque locale, puis récupérez-la sur votre
                autre appareil. Cette opération remplace la copie de
                destination.
              </p>
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    confirm(
                      'Envoyer la bibliothèque ?',
                      'Les fichiers et le texte indexé seront stockés dans votre espace Supabase privé. La copie cloud actuelle sera remplacée.',
                      async () => {
                        await run(async () => {
                          const r = await uploadCloud(db, revision, setStatus);
                          setRevision(r);
                          await refresh();
                          setStatus('Copie privée enregistrée.');
                        });
                      },
                    )
                  }
                >
                  <Upload size={17} />
                  Envoyer la copie
                </button>
                <button
                  disabled={busy || !revision}
                  onClick={() =>
                    confirm(
                      'Récupérer la copie cloud ?',
                      'Cette opération remplace la bibliothèque de ce navigateur. Exportez-la d’abord pour conserver des modifications locales.',
                      async () => {
                        await run(async () => {
                          onRestore(await downloadCloud(setStatus));
                          await refresh();
                          setStatus('Copie récupérée sur cet appareil.');
                        });
                      },
                    )
                  }
                >
                  <Download size={17} />
                  Récupérer
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const r = await cloud!.auth.signOut();
                      if (r.error) throw r.error;
                      setUser('');
                      setStatus(
                        'Déconnecté du cloud. La copie locale reste sur cet appareil.',
                      );
                    })
                  }
                >
                  <LogOut size={17} />
                  Déconnexion
                </button>
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const r = await cloud!.auth.signInWithPassword({
                    email,
                    password,
                  });
                  if (r.error) throw r.error;
                  setPassword('');
                  await refresh();
                });
              }}
            >
              <p>Connectez-vous au compte créé dans votre projet Supabase.</p>
              <label className="field">
                Adresse e-mail
                <input
                  required
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field">
                Mot de passe
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button className="primary" disabled={busy}>
                Se connecter
              </button>
            </form>
          )}
        </article>
        <article>
          <h2>Installer Folio</h2>
          <p>
            Sur ordinateur, utilisez l’icône d’installation du navigateur. Sur
            iPhone : Partager → Sur l’écran d’accueil. Sur Android : menu du
            navigateur → Installer l’application.
          </p>
          <p className="hint">
            Le premier chargement nécessite Internet. Les fichiers déjà importés
            restent disponibles hors connexion après la mise en cache de
            l’application.
          </p>
        </article>
        <article>
          <h2>Une bibliothèque sans génération</h2>
          <p>
            Recherche textuelle classique, extraction PDF et OCR local. Aucun
            chatbot, aucun résumé automatique, aucun appel à un LLM.
          </p>
          <p className="hint">
            Folio 1.0 · PDF, JPEG, PNG et WebP. DOCX et PPTX ne sont pas encore
            pris en charge.
          </p>
        </article>
      </div>
      {status && (
        <p role="status" className="notice">
          {status}
        </p>
      )}
    </section>
  );
}
