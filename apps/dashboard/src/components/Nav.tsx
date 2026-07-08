'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { clearStoredAuth } from '@/lib/api';

export function Nav() {
  const router = useRouter();

  function logout() {
    clearStoredAuth();
    router.push('/login');
  }

  return (
    <nav className="nav">
      <strong>PREPROMO AI</strong>
      <Link href="/drafts">Черновики</Link>
      <Link href="/trends">Тренды</Link>
      <button onClick={logout} style={{ marginLeft: 'auto', background: 'transparent', color: 'var(--muted)' }}>
        Выйти
      </button>
    </nav>
  );
}
