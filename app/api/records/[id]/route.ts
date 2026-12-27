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

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authHeader = req.headers.get('Authorization');
    const expectedToken = getRuntimeEnv('AUTH_TOKEN');
    if (!expectedToken || !authHeader || authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const { id } = await params;
    // 兼容 key 格式
    const key = id.startsWith('case_') ? id : `case_${id}`;

    let kv: any = null;
    try {
      const context = getRequestContext();
      kv = (context?.env as any)?.ARCHIVE_KV;
    } catch {}

    if (!kv) {
      return NextResponse.json({ error: 'KV 未绑定' }, { status: 503 });
    }

    let dataStr = await kv.get(key);
    // 若未能命中，尝试带 qm_ 前缀查找
    if (!dataStr && !key.includes('qm_')) {
      dataStr = await kv.get(`case_qm_${id}`);
    }

    if (!dataStr) {
      return NextResponse.json({ error: '未找到该案例记录' }, { status: 404 });
    }

    const record = JSON.parse(dataStr);
    return NextResponse.json({ record });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '获取详情异常';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authHeader = req.headers.get('Authorization');
    const expectedToken = getRuntimeEnv('AUTH_TOKEN');
    if (!expectedToken || !authHeader || authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const { id } = await params;
    const key = id.startsWith('case_') ? id : `case_${id}`;

    let kv: any = null;
    try {
      const context = getRequestContext();
      kv = (context?.env as any)?.ARCHIVE_KV;
    } catch {}

    if (!kv) {
      return NextResponse.json({ error: 'KV 未绑定' }, { status: 503 });
    }

    await kv.delete(key);
    // 顺便尝试删除 qm 对应 key
    if (!key.includes('qm_')) {
      await kv.delete(`case_qm_${id}`);
    }

    return NextResponse.json({ success: true, message: '案例已删除' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '删除失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authHeader = req.headers.get('Authorization');
    const expectedToken = getRuntimeEnv('AUTH_TOKEN');
    if (!expectedToken || !authHeader || authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const { name, notes, feedback, messages, category } = body;

    let targetKey = id.startsWith('case_') ? id : `case_${id}`;

    let kv: any = null;
    try {
      const context = getRequestContext();
      kv = (context?.env as any)?.ARCHIVE_KV;
    } catch {}

    if (!kv) {
      return NextResponse.json({ error: 'KV 未绑定' }, { status: 503 });
    }

    let dataStr = await kv.get(targetKey);
    if (!dataStr && !targetKey.includes('qm_')) {
      const qmKey = `case_qm_${id}`;
      const qmDataStr = await kv.get(qmKey);
      if (qmDataStr) {
        dataStr = qmDataStr;
        targetKey = qmKey;
      }
    }

    if (!dataStr) {
      return NextResponse.json({ error: '未找到案例记录' }, { status: 404 });
    }

    const record = JSON.parse(dataStr);
    const nowIso = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

    if (typeof name === 'string') {
      const cleanedName = name.trim().slice(0, 40) || '求测人';
      record.name = cleanedName;
      if (record.chart?.input) {
        record.chart.input.name = cleanedName;
      }
      if (record.chart?.birthInfo) {
        record.chart.birthInfo.name = cleanedName;
      }
    }
    if (messages !== undefined) {
      record.messages = messages;
    }
    if (category !== undefined) {
      record.category = category;
    }
    if (notes !== undefined) {
      record.notes = notes;
      record.notesUpdatedAt = nowIso;
    }
    if (feedback !== undefined) {
      record.feedback = feedback;
    }

    const qaCount =
      typeof record.qaCount === 'number' && record.qaCount > 0
        ? record.qaCount
        : Math.max(
            1,
            (record.messages || []).filter((m: any) => m.role === 'assistant' && (m.content || '').trim()).length ||
              Math.floor((record.topicCount || 2) / 2)
          );

    // 重新构造 metadata 保证列表与地图定位同步
    const updatedMeta = {
      id: record.id,
      key: targetKey,
      type: record.type,
      createdAt: record.createdAt,
      createdDate: record.createdDate,
      name: (record.name || '求测人').slice(0, 40),
      gender: record.gender,
      solarDate: record.solarDate,
      lunarDate: record.lunarDate,
      wuxingJu: record.wuxingJu,
      topic: (record.topic || '').slice(0, 80),
      category: record.category,
      ...(record.categoryCounts ? { categoryCounts: record.categoryCounts } : {}),
      topicCount: record.topicCount,
      qaCount,
      ip: record.ip || '',
      country: record.country || '',
      region: record.region || '',
      city: record.city || '',
      lat: typeof record.lat === 'number' ? record.lat : Number(record.lat) || 0,
      lon: typeof record.lon === 'number' ? record.lon : Number(record.lon) || 0,
      device: record.device || '',
    };

    await kv.put(targetKey, JSON.stringify(record), {
      metadata: updatedMeta,
    });

    return NextResponse.json({
      success: true,
      message: '记录已保存',
      record,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '保存批注失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
