import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';

async function forward(request: NextRequest) {
  const backend = new URL(process.env.REPAIR_API_ORIGIN ?? 'http://127.0.0.1:3001');
  const incoming = new URL(request.url);
  const source = request.headers.get('origin');
  const site = process.env.REPAIR_WEB_ORIGIN;
  if (request.method === 'POST' && source) {
    let trusted = false;
    try {
      const origin = new URL(source);
      trusted = site
        ? origin.origin === new URL(site).origin
        : origin.host === request.headers.get('host');
    } catch {
      // An invalid Origin cannot be a same-origin request.
    }
    if (!trusted) {
      return Response.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
    }
  }

  backend.pathname = incoming.pathname;
  backend.search = incoming.search;
  const headers = new Headers();
  for (const name of ['content-type', 'cookie']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (request.method === 'POST' && source) headers.set('origin', backend.origin);

  try {
    const options: RequestInit & { duplex: 'half' } = {
      method: request.method,
      body: request.body,
      duplex: 'half',
      headers,
      cache: 'no-store',
      redirect: 'manual',
      signal: request.signal,
    };
    const response = await fetch(backend, options);
    const outgoing = new Headers({ 'Cache-Control': 'no-store' });
    for (const name of ['content-type', 'x-content-type-options']) {
      const value = response.headers.get(name);
      if (value) outgoing.set(name, value);
    }
    for (const cookie of response.headers.getSetCookie()) outgoing.append('Set-Cookie', cookie);
    return new Response(response.body, { status: response.status, headers: outgoing });
  } catch {
    return Response.json({ error: 'Re-Pair backend unavailable. Start the backend and check its URL.' }, { status: 502 });
  }
}

export { forward as GET, forward as POST };
