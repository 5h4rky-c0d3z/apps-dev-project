'use client';

import { useEffect, useRef, useState } from 'react';
import { PublicPage } from './public-page';

type PublicRoute = { page: string; role: 'client' | 'provider' };

export function RepairApp() {
  const boot = useRef(false);
  const [publicRoute, setPublicRoute] = useState<PublicRoute | null>(null);

  useEffect(() => {
    if (boot.current) return;
    boot.current = true;
    import('@/lib/re-pair').then(({ startRePair }) =>
      startRePair((page: string | null, role: PublicRoute['role']) =>
        setPublicRoute(page === null ? null : { page, role })
      )
    ).catch(() => setPublicRoute({ page: 'load-error', role: 'client' }));
  }, []);

  return <>
    {publicRoute && <PublicPage key={publicRoute.page + '/' + publicRoute.role} {...publicRoute} />}
    <div id="app" />
    <div id="toast" role="status" aria-live="polite" />
  </>;
}
