import { NextRequest, NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';

export const runtime = 'edge';

function getRuntimeEnv(name: string): string {
  try {
    const ctx = getRequestContext();
    const val = (ctx?.env as Record<string, string | undefined> | undefined)?.[name];
    if (val) return val.trim();
  } catch {}
  return (process.env[name] || '').trim();
}
const KEY_NAMES = [
  'GEMINI_API_KEY_1',
  'GEMINI_API_KEY_2',
  'GEMINI_API_KEY_3',
  'GEMINI_API_KEY_4',
];

async function probeKey(name: string, rawVal: string | undefined) {
  const val = (rawVal || '').trim();
  if (!val) {
    return { name, present: false, kind: 'missing', ok: false, status: 0, message: '未配置' };
  }

  const isProxy = val.startsWith('sk-');
  const kind = isProxy ? 'proxy(sk-)' : 'google(official)';
  const masked = val.length > 10 ? `${val.slice(0, 6)}...${val.slice(-4)}` : '***';

  if (isProxy) {
    return {
      name,
      present: true,
      kind,
      masked,
      ok: null,
      status: 0,
      message: '中转兜底 Key（sk- 开头），未向 Google 探测',
    };
  }

  const modelUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:countTokens?key=${encodeURIComponent(val)}`;
  try {
    const res = await fetch(modelUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'ping' }] }],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      return { name, present: true, kind, masked, ok: true, status: res.status, message: '可用（正常）' };
    }

    let errMsg = `HTTP ${res.status}`;
    try {
      const data: any = await res.json();
      errMsg = data?.error?.message || data?.error?.status || errMsg;
    } catch {}

    return {
      name,
      present: true,
      kind,
      masked,
      ok: false,
      status: res.status,
      message: errMsg.slice(0, 180),
    };
  } catch (err: unknown) {
    return {
      name,
      present: true,
      kind,
      masked,
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('Authorization');
  const expectedToken = getRuntimeEnv('AUTH_TOKEN');
    if (!expectedToken || !authHeader || authHeader !== `Bearer ${expectedToken}`) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }

  let cfEnv: Record<string, string | undefined> = {};
  try {
    const context = getRequestContext();
    cfEnv = (context?.env as Record<string, string | undefined>) || {};
  } catch {}

  const results = await Promise.all(
    KEY_NAMES.map(name => probeKey(name, cfEnv[name] ?? process.env[name]))
  );

  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    results,
  });
}
