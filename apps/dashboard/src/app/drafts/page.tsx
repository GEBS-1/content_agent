'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ContentDraftPublic } from '@prepromo/shared';
import { Nav } from '@/components/Nav';
import {
  approveDraft,
  fetchDrafts,
  generateMedia,
  getStoredAuth,
  publishDraft,
  rejectDraft,
} from '@/lib/api';

function statusBadge(status: string) {
  const cls =
    status === 'PENDING_REVIEW'
      ? 'badge badge-pending'
      : status === 'APPROVED'
        ? 'badge badge-approved'
        : status === 'REJECTED'
          ? 'badge badge-rejected'
          : status === 'PUBLISHED'
            ? 'badge badge-approved'
            : 'badge';
  return <span className={cls}>{status}</span>;
}

export default function DraftsPage() {
  const router = useRouter();
  const [drafts, setDrafts] = useState<ContentDraftPublic[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getStoredAuth()) {
      router.push('/login');
      return;
    }
    loadDrafts();
  }, [router]);

  async function loadDrafts() {
    try {
      const data = await fetchDrafts();
      setDrafts(data.drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load drafts');
    } finally {
      setLoading(false);
    }
  }

  async function handleApprove(id: string) {
    setMessage('');
    await approveDraft(id);
    await loadDrafts();
  }

  async function handleReject(id: string) {
    setMessage('');
    const note = window.prompt('Причина отклонения (опционально):') ?? undefined;
    await rejectDraft(id, note);
    await loadDrafts();
  }

  async function handleGenerateMedia(id: string) {
    setMessage('');
    setError('');
    try {
      const result = await generateMedia(id);
      setMessage(`Генерация медиа запущена (job ${result.jobId}). Обновите через минуту.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media generation failed');
    }
  }

  async function handlePublish(id: string) {
    setMessage('');
    setError('');
    try {
      const result = await publishDraft(id);
      setMessage(`Публикация в VK запущена (job ${result.jobId}).`);
      setTimeout(loadDrafts, 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed');
    }
  }

  return (
    <div className="container">
      <Nav />
      <h1>Черновики</h1>
      <p className="muted">Ревью, медиа-промпты и публикация в VK</p>

      {loading && <p>Загрузка...</p>}
      {message && <p style={{ color: 'var(--success)' }}>{message}</p>}
      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}

      {drafts.map((draft) => (
        <article key={draft.id} className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
            <h2 style={{ margin: 0 }}>{draft.title}</h2>
            {statusBadge(draft.status)}
          </div>
          {draft.trend && (
            <p className="muted" style={{ marginTop: '0.5rem' }}>
              Тренд: {draft.trend.headline} ({draft.trend.sourceName}, score {draft.trend.score})
            </p>
          )}
          <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{draft.body}</p>

          {draft.mediaAssets && draft.mediaAssets.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <h3 style={{ margin: '0 0 0.5rem' }}>Медиа-промпты</h3>
              {draft.mediaAssets.map((m) => (
                <div key={m.id} className="muted" style={{ marginBottom: '0.75rem' }}>
                  <strong>{m.title}</strong> ({m.type})
                  <p style={{ margin: '0.25rem 0 0', whiteSpace: 'pre-wrap' }}>{m.prompt}</p>
                </div>
              ))}
            </div>
          )}

          {draft.publishedPost && (
            <p className="muted" style={{ marginTop: '0.5rem' }}>
              VK: {draft.publishedPost.status}
              {draft.publishedPost.vkPostId ? `, post #${draft.publishedPost.vkPostId}` : ''}
              {draft.publishedPost.error ? ` — ${draft.publishedPost.error}` : ''}
            </p>
          )}

          {draft.status === 'PENDING_REVIEW' && (
            <div className="actions">
              <button className="btn-success" onClick={() => handleApprove(draft.id)}>
                Одобрить
              </button>
              <button className="btn-danger" onClick={() => handleReject(draft.id)}>
                Отклонить
              </button>
            </div>
          )}

          {draft.status === 'APPROVED' && (
            <div className="actions">
              <button className="btn-primary" onClick={() => handleGenerateMedia(draft.id)}>
                Сгенерировать видео-промпты
              </button>
              <button
                onClick={() => handlePublish(draft.id)}
                style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
              >
                Опубликовать в VK
              </button>
            </div>
          )}
        </article>
      ))}

      {!loading && drafts.length === 0 && (
        <p className="muted">Черновиков пока нет. Запустите pipeline на странице трендов.</p>
      )}
    </div>
  );
}
