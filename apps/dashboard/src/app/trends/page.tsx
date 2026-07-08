'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TrendPublic } from '@prepromo/shared';
import { Nav } from '@/components/Nav';
import { discoverTrends, fetchTrends, getStoredAuth, runPipeline } from '@/lib/api';

export default function TrendsPage() {
  const router = useRouter();
  const [trends, setTrends] = useState<TrendPublic[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getStoredAuth()) {
      router.push('/login');
      return;
    }
    loadTrends();
  }, [router]);

  async function loadTrends() {
    try {
      const data = await fetchTrends();
      setTrends(data.trends);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trends');
    } finally {
      setLoading(false);
    }
  }

  async function handleRunPipeline() {
    setMessage('');
    setError('');
    try {
      const result = await runPipeline();
      setMessage(`Pipeline запущен (job: ${result.jobId}). Обновите страницу через минуту.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pipeline failed');
    }
  }

  async function handleDiscoverOnly() {
    setMessage('');
    setError('');
    try {
      const result = await discoverTrends();
      setMessage(`Поиск трендов запущен (job: ${result.jobId})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discover failed');
    }
  }

  return (
    <div className="container">
      <Nav />
      <h1>AI-тренды</h1>
      <p className="muted">Обнаруженные тренды из RSS-источников</p>

      <div className="actions" style={{ marginBottom: '1.5rem' }}>
        <button className="btn-primary" onClick={handleRunPipeline}>
          Запустить pipeline
        </button>
        <button onClick={handleDiscoverOnly} style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}>
          Только тренды
        </button>
        <button onClick={loadTrends} style={{ background: 'transparent', color: 'var(--muted)' }}>
          Обновить
        </button>
      </div>

      {message && <p style={{ color: 'var(--success)' }}>{message}</p>}
      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      {loading && <p>Загрузка...</p>}

      {trends.map((trend) => (
        <article key={trend.id} className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
            <h3 style={{ margin: 0 }}>{trend.headline}</h3>
            <span className="badge">score {trend.score}</span>
          </div>
          <p className="muted">
            {trend.sourceName} · {trend.status}
            {trend.sourceUrl && (
              <>
                {' '}
                ·{' '}
                <a href={trend.sourceUrl} target="_blank" rel="noreferrer">
                  источник
                </a>
              </>
            )}
          </p>
          {trend.scoreReason && <p>{trend.scoreReason}</p>}
        </article>
      ))}

      {!loading && trends.length === 0 && <p className="muted">Трендов пока нет.</p>}
    </div>
  );
}
