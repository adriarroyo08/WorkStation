import { describe, expect, it } from 'vitest';
import { cloudSource, RateLimitError } from './cloud-source';

function fakeFetch() {
  const upserts: unknown[][] = [];
  const f = (async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as { p_rows?: unknown[] };
    if (url.endsWith('/api_upsert')) upserts.push(body.p_rows!);
    return new Response(url.endsWith('/api_records') ? '[]' : '1', { status: 200 });
  }) as unknown as typeof fetch;
  return { f, upserts };
}

describe('cloudSource.save', () => {
  it('trocea las escrituras grandes por debajo del tope de filas de api_upsert', async () => {
    const { f, upserts } = fakeFetch();
    const src = cloudSource({ url: 'https://x.supabase.co', anonKey: 'a', apiKey: 'ws_x', fetch: f });
    const data = await src.load();
    for (let i = 0; i < 2300; i++) data.workouts.push({ id: `w${i}`, name: 'x', startedAt: '2026-11-01T10:00:00Z', exercises: [] });
    await src.save(data);
    expect(upserts.every((rows) => rows.length <= 1000)).toBe(true);
    expect(upserts.flat()).toHaveLength(2300);
  });
});

const mk = (f: typeof fetch) => cloudSource({ url: 'https://x.supabase.co/', anonKey: 'a', apiKey: 'ws_x', fetch: f });
const row = (i: number) => ({ collection: 'workouts', id: `w${i}`, doc: { id: `w${i}`, name: 'x', startedAt: '2026-11-01T10:00:00Z', exercises: [] }, deleted: false, updated_at: `2026-11-01T10:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z`, client_updated_at: 1 });

describe('cloudSource.load', () => {
  it('pagina con más de 1000 filas pidiendo desde el último updated_at', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => row(i));
    const sinces: (string | undefined)[] = [];
    const f = (async (_u: string, init: { body: string }) => {
      const { p_since } = JSON.parse(init.body) as { p_since?: string };
      sinces.push(p_since);
      const start = p_since ? all.findIndex((r) => r.updated_at === p_since) + 1 : 0;
      return new Response(JSON.stringify(all.slice(start, start + 1000)), { status: 200 });
    }) as unknown as typeof fetch;
    const data = await mk(f).load();
    expect(sinces).toEqual([undefined, all[999].updated_at, all[1999].updated_at]);
    expect(data.workouts).toHaveLength(2300);
  });
});

describe('cloudSource errores', () => {
  it('lanza RateLimitError con retry-after en un 429', async () => {
    const f = (async () => new Response(JSON.stringify({ message: 'cuota superada' }), { status: 429, headers: { 'retry-after': '42' } })) as unknown as typeof fetch;
    const err = await mk(f).load().catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retryAfter).toBe(42);
    expect(err.message).toContain('cuota superada');
  });

  it('usa 60 s si el 429 no trae retry-after válido', async () => {
    const f = (async () => new Response('{}', { status: 429 })) as unknown as typeof fetch;
    expect((await mk(f).load().catch((e) => e)).retryAfter).toBe(60);
  });

  it('muestra el texto plano cuando el cuerpo de error no es JSON', async () => {
    const f = (async () => new Response('Bad Gateway', { status: 502 })) as unknown as typeof fetch;
    await expect(mk(f).load()).rejects.toThrow('Workstation cloud: Bad Gateway');
  });

  it('si save() falla a medias conserva base y reenvía todo en el reintento', async () => {
    let fail = true;
    let calls = 0;
    const sent: unknown[][] = [];
    const f = (async (url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { p_rows?: unknown[] };
      if (url.endsWith('/api_upsert')) {
        calls++;
        if (fail && calls === 2) return new Response('boom', { status: 500 });
        sent.push(body.p_rows!);
      }
      return new Response(url.endsWith('/api_records') ? '[]' : '1', { status: 200 });
    }) as unknown as typeof fetch;
    const src = mk(f);
    const data = await src.load();
    for (let i = 0; i < 700; i++) data.workouts.push({ id: `w${i}`, name: 'x', startedAt: '2026-11-01T10:00:00Z', exercises: [] });
    await expect(src.save(data)).rejects.toThrow('boom');
    fail = false;
    sent.length = 0;
    await src.save(data);
    expect(sent.flat()).toHaveLength(700);
  });
});
