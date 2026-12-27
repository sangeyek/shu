import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';

export const runtime = 'edge';

const WORLD_GEO_SOURCES = [
  'https://fastly.jsdelivr.net/gh/johan/world.geo.json@master/countries.geo.json',
  'https://cdn.jsdelivr.net/gh/johan/world.geo.json@master/countries.geo.json',
  'https://raw.githubusercontent.com/johan/world.geo.json/master/countries.geo.json',
];

const KV_CACHE_KEY = 'world_geojson_cache_v1';

export async function GET() {
  let kv: any = null;
  try {
    const context = getRequestContext() as any;
    kv = context?.env?.ARCHIVE_KV;
  } catch {}

  if (kv) {
    try {
      const cached = await kv.get(KV_CACHE_KEY);
      if (cached) {
        return new NextResponse(cached, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=604800, s-maxage=604800',
          },
        });
      }
    } catch {}
  }

  for (const url of WORLD_GEO_SOURCES) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'shu-analytics/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text.includes('"FeatureCollection"')) continue;

      if (kv) {
        try {
          await kv.put(KV_CACHE_KEY, text, { expirationTtl: 60 * 60 * 24 * 30 });
        } catch {}
      }

      return new NextResponse(text, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=604800, s-maxage=604800',
        },
      });
    } catch {
      // try next mirror
    }
  }

  return NextResponse.json({ error: '世界地图数据加载失败' }, { status: 502 });
}
