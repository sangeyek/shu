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

const CATEGORY_RULES: Array<{ category: string; regex: RegExp }> = [
  {
    category: '射覆',
    regex: /射覆|猜物|测物|藏物|盒中|猜一猜|盒子里|包里|手中何物|何物|猜字/,
  },
  {
    category: '寻人寻物',
    regex: /寻物|失物|找东西|走失|失踪|寻人|找人|被盗|被偷|遗失|不见了|钱包|宠物|猫|狗|丢失|证件|钥匙|丢了|落在|寻找/,
  },
  {
    category: '风水',
    regex: /风水|阳宅|阴宅|户型|祖坟|宅运|煞气|朝向|门向|床位|安床|买宅|房屋格局|选房|搬新家|建房|动土|入宅|办公室布局|办公桌|摆放/,
  },
  {
    category: '出行',
    regex: /出行|旅游|出差|出国|远行|搬家|迁居|交通|航班|签证|路途|迁移|航变|远门|去外地|平安到达|飞机|乘机/,
  },
  {
    category: '学业',
    regex: /学业|考试|高考|考研|成绩|录取|升学|考证|读书|中考|上岸|学校|专业|毕业|导师|保研|考学|论文|答辩|中榜|名校|成绩单|考公|考编/,
  },
  {
    category: '情感',
    regex: /感情|婚姻|对象|恋爱|桃花|正缘|分手|复合|离婚|老公|老婆|男友|女友|结婚|婆媳|复婚|小三|另一半|脱单|相亲|喜欢|姻缘|单身|配偶|夫妻|吵架|出轨|伴侣|异性缘|情感/,
  },
  {
    category: '事业',
    regex: /工作|事业|求职|换工作|跳槽|升职|面试|晋升|领导|单位|公司|体制|创业|同事|辞职|老板|行业|发展|上班|官禄|职业|岗位|前途|薪资|合伙人靠谱|转正|调动|项目|签约|仕途|职场/,
  },
  {
    category: '财富',
    regex: /财运|财富|投资|赚钱|破财|买房|卖房|生意|开店|合伙|回款|债务|借钱|盈亏|股票|基金|赔钱|首付|发财|财帛|收入|欠款|利润|偏财|正财|资金|亏损|理财|加薪|赔本|资产|流水|财气/,
  },
  {
    category: '健康',
    regex: /健康|生病|身体|病症|医院|手术|调理|疾厄|寿命|牙齿|头痛|胃|癌|体检|疼|痛|抑郁|睡眠|吃药|医|怀孕|胎儿|生子|康复|病危|病痛|失眠|病灶/,
  },
];

function matchCategoryText(text: string): string | null {
  const lower = (text || '').toLowerCase();
  if (!lower.trim()) return null;
  for (const rule of CATEGORY_RULES) {
    if (rule.regex.test(lower)) return rule.category;
  }
  return null;
}

/** 根据首次提问提炼言简意赅的奇门短标题（4~14字） */
function summarizeQimenTitle(raw?: string, fallbackCategory?: string): string {
  const text = (raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return fallbackCategory && fallbackCategory !== '其他' ? `${fallbackCategory}占问` : '奇门占问';

  const cleanClause = (s: string) =>
    s
      .replace(/^(请问|老师|大师|师傅|您好|你好|麻烦|帮我|帮忙|想问一下|想问|问一下|问下|想测一下|想测|测一下|测下|帮我看看|帮我看一下|帮我看|看看|看一下|看下|我想知道|想知道|能否|可否|关于|最近|我最近|目前|现在|就是|就是想|这个|那个)+/g, '')
      .replace(/^(看|测|问)(?=[\u4e00-\u9fa5]{2,})/g, '')
      .replace(/(怎么样|如何|好不好|行不行|能不能|可以吗|吗|呢|呀|啊|吧|嘛|一下|一点|一些|了|的)+$/g, '')
      .trim();

  const clauses = text
    .split(/[，,。！？?!；;\n]+/)
    .map(c => c.trim())
    .filter(Boolean);

  let title = cleanClause(clauses[0] || text);
  if (title.length < 4 && clauses.length > 1) {
    const second = cleanClause(clauses[1]);
    if (second) {
      title = title ? `${title}·${second}` : second;
    }
  }
  if (!title) title = text;
  if (title.length > 14) {
    title = `${title.slice(0, 14)}…`;
  }
  return title;
}

/** 从元数据 topic 中智能兜底提取分类 */
function detectCaseCategory(topic?: string, explicitCategory?: string): string {
  const explicit = (explicitCategory || '').trim();
  const VALID_CATEGORIES = ['健康', '事业', '情感', '财富', '射覆', '风水', '寻人寻物', '出行', '学业', '命格总览', '性格特质'];
  for (const cat of VALID_CATEGORIES) {
    if (explicit === cat || (explicit.includes(cat) && !explicit.includes('断事') && !explicit.includes('占断'))) {
      return cat;
    }
  }
  return matchCategoryText(topic || '') || '其他';
}

/** 逐轮分析历史案例的全部一问一答，返回各分类精确计数 */
function computeCategoryCountsFromMessages(params: {
  messages?: Array<{ role?: string; content?: string }>;
  topic?: string;
  isZiwei?: boolean;
}): { categoryCounts: Record<string, number>; primaryCategory: string; qaCount: number } {
  const msgs = params.messages || [];
  const counts: Record<string, number> = {};
  let pendingUserText = '';
  let turnIndex = 0;
  let lastCategory = '';
  let qaCount = 0;

  for (const m of msgs) {
    if (m.role === 'user') {
      pendingUserText = pendingUserText ? `${pendingUserText} ${m.content || ''}` : (m.content || '');
    } else if (m.role === 'assistant' && typeof m.content === 'string' && m.content.trim().length > 0) {
      const userText = pendingUserText.trim();
      let cat: string | null = null;
      if (params.isZiwei && /请生成命格总览|命格总览/.test(userText)) {
        cat = '命格总览';
      } else if (params.isZiwei && /请深度解析性格特质|性格特质|性格本源/.test(userText)) {
        cat = '性格特质';
      } else {
        cat =
          matchCategoryText(userText) ||
          (turnIndex === 0 ? matchCategoryText(params.topic || '') : null) ||
          (lastCategory && lastCategory !== '其他' ? lastCategory : null) ||
          matchCategoryText(m.content.slice(0, 600)) ||
          '其他';
      }
      counts[cat] = (counts[cat] || 0) + 1;
      lastCategory = cat;
      pendingUserText = '';
      turnIndex += 1;
      qaCount += 1;
    }
  }

  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const primaryCategory = entries.length > 0 ? entries[0][0] : '其他';
  return { categoryCounts: counts, primaryCategory, qaCount };
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    const expectedToken = getRuntimeEnv('AUTH_TOKEN');
    if (!expectedToken || !authHeader || authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json({ error: '未授权或登录已过期' }, { status: 401 });
    }

    let kv: any = null;
    try {
      const context = getRequestContext();
      kv = (context?.env as any)?.ARCHIVE_KV;
    } catch {}

    if (!kv) {
      return NextResponse.json({
        error: 'Cloudflare KV 命名空间未绑定或正在初始化'
      }, { status: 503 });
    }

    // 读取历史访问日志，仅用于给“早期未落盘归属地的历史问答记录”按时间+平台补全定位
    // （未产生提问的纯访问日志依然不计入统计）
    let visitLogs: any[] = [];
    try {
      const [rawV2, rawV1] = await Promise.all([
        kv.get('traffic_data_v2'),
        kv.get('traffic_data'),
      ]);
      const seen = new Set<string>();
      for (const raw of [rawV2, rawV1]) {
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        for (const l of parsed?.recentLogs || []) {
          if (!l || !l.id || String(l.id).startsWith('seed_') || seen.has(l.id)) continue;
          seen.add(l.id);
          visitLogs.push(l);
        }
      }
    } catch {}

    const findMatchedGeo = (type: 'qm' | 'ziwei', createdAt: number) => {
      if (!createdAt || visitLogs.length === 0) return null;
      let best: any = null;
      let bestScore = Infinity;
      const MAX_WINDOW_MS = 60 * 60 * 1000; // 1 小时内同平台最接近的访问记录
      for (const log of visitLogs) {
        if (log.platform !== type) continue;
        const ts = Number(log.timestamp) || 0;
        if (!ts) continue;
        const diff = createdAt - ts; // 正常情况是先访问(ts)后提问(createdAt)，diff >= 0
        const absDiff = Math.abs(diff);
        if (absDiff > MAX_WINDOW_MS) continue;
        const lat = Number(log.lat) || 0;
        const lon = Number(log.lon) || 0;
        if (!lat && !lon && !log.country && !log.city) continue;
        // 优先匹配提问前 1 小时内的访问，稍微惩罚发生在提问之后的记录
        const score = diff >= -60_000 ? absDiff : absDiff + 15 * 60 * 1000;
        if (score < bestScore) {
          bestScore = score;
          best = log;
        }
      }
      return best;
    };

    // 列出所有 case_ 开头的案例（包括 case_qm_ 和 case_）
    const listRes = await kv.list({ prefix: 'case_', limit: 1000 });
    let totalAccurate = 0;
    let totalInaccurate = 0;
    let totalRatedCases = 0;

    const records = (listRes.keys || []).map((k: any) => {
      const meta = k.metadata || {};
      const keyName: string = k.name || '';
      const isQm = meta.type === 'qm' || keyName.startsWith('case_qm_');
      const recType: 'qm' | 'ziwei' = isQm ? 'qm' : 'ziwei';
      const accurateCount = meta.accurateCount || 0;
      const inaccurateCount = meta.inaccurateCount || 0;
      let feedback = meta.feedback || 'none';
      if (feedback === 'none') {
        if (accurateCount > 0 && inaccurateCount === 0) feedback = 'accurate';
        else if (inaccurateCount > 0 && accurateCount === 0) feedback = 'inaccurate';
        else if (accurateCount > 0 && inaccurateCount > 0) feedback = 'mixed';
      }

      if (feedback !== 'none') totalRatedCases++;
      totalAccurate += accurateCount;
      totalInaccurate += inaccurateCount;

      const qaCount =
        typeof meta.qaCount === 'number' && meta.qaCount > 0
          ? meta.qaCount
          : Math.max(1, Math.floor((meta.topicCount || 2) / 2));

      let ip = meta.ip || '';
      let country = meta.country || '';
      let region = meta.region || '';
      let city = meta.city || '';
      let lat = typeof meta.lat === 'number' ? meta.lat : Number(meta.lat) || 0;
      let lon = typeof meta.lon === 'number' ? meta.lon : Number(meta.lon) || 0;
      let device = meta.device || '';

      // 历史记录无自带经纬度时，自动回溯匹配同平台、同时段的访客归属地
      if (!lat && !lon && !country && !city) {
        const matched = findMatchedGeo(recType, Number(meta.createdAt) || 0);
        if (matched) {
          ip = matched.ip || ip;
          country = matched.country || country;
          region = matched.region || region;
          city = matched.city || city;
          lat = Number(matched.lat) || 0;
          lon = Number(matched.lon) || 0;
          device = matched.device || device;
        }
      }

      const hasValidCategoryCounts =
        meta.categoryCounts &&
        typeof meta.categoryCounts === 'object' &&
        Object.keys(meta.categoryCounts).length > 0;
      const fallbackCategory = detectCaseCategory(meta.topic || (isQm ? meta.question : ''), meta.category);

      return {
        id: meta.id || keyName.replace(/^case_(qm_)?/, ''),
        key: keyName,
        type: recType,
        createdAt: meta.createdAt || 0,
        createdDate: meta.createdDate || '-',
        name: meta.name || '求测人',
        gender: meta.gender || '-',
        solarDate: meta.solarDate || '-',
        lunarDate: meta.lunarDate || '-',
        wuxingJu: meta.wuxingJu || '-',
        topic: isQm
          ? summarizeQimenTitle(meta.topic || meta.question, fallbackCategory)
          : !meta.topic || String(meta.topic).startsWith('紫微全案')
            ? '紫微命盘全案测算'
            : meta.topic,
        category: fallbackCategory,
        categoryCounts: hasValidCategoryCounts ? meta.categoryCounts : null,
        topicCount: meta.topicCount || 0,
        qaCount,
        ip,
        country,
        region,
        city,
        lat,
        lon,
        device,
      };
    }).sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0));

    // 对尚未写入逐轮 categoryCounts 的历史记录，自动按每轮问答重新分析归类并懒回写 metadata
    const needBackfill = records.filter((r: any) => !r.categoryCounts).slice(0, 30);
    if (needBackfill.length > 0) {
      await Promise.all(
        needBackfill.map(async (rec: any) => {
          try {
            const raw = await kv.get(rec.key);
            if (!raw) {
              rec.categoryCounts = { [rec.category || '其他']: rec.qaCount };
              return;
            }
            const full = JSON.parse(raw);
            const analyzed = computeCategoryCountsFromMessages({
              messages: full.messages || [],
              topic: full.topic || rec.topic,
              isZiwei: rec.type === 'ziwei',
            });
            if (analyzed.qaCount > 0) {
              rec.categoryCounts = analyzed.categoryCounts;
              rec.category = analyzed.primaryCategory;
              rec.qaCount = analyzed.qaCount;
              // 懒回写到 KV metadata，下次列表加载秒级命中
              const updatedMeta = {
                id: rec.id,
                key: rec.key,
                type: rec.type,
                createdAt: rec.createdAt,
                createdDate: rec.createdDate,
                name: (rec.name || '求测人').slice(0, 40),
                gender: rec.gender,
                solarDate: rec.solarDate,
                lunarDate: rec.lunarDate,
                wuxingJu: rec.wuxingJu,
                topic: (rec.topic || '').slice(0, 80),
                category: rec.category,
                categoryCounts: rec.categoryCounts,
                topicCount: rec.topicCount,
                qaCount: rec.qaCount,
                ip: rec.ip || '',
                country: rec.country || '',
                region: rec.region || '',
                city: rec.city || '',
                lat: rec.lat || 0,
                lon: rec.lon || 0,
                device: rec.device || '',
              };
              full.category = rec.category;
              full.categoryCounts = rec.categoryCounts;
              full.qaCount = rec.qaCount;
              await kv.put(rec.key, JSON.stringify(full), { metadata: updatedMeta });
            } else {
              rec.categoryCounts = { [rec.category || '其他']: rec.qaCount };
            }
          } catch {
            rec.categoryCounts = { [rec.category || '其他']: rec.qaCount };
          }
        })
      );
    }

    // 兜底确保每条记录都有合法的 categoryCounts
    for (const rec of records) {
      if (!rec.categoryCounts) {
        rec.categoryCounts = { [rec.category || '其他']: rec.qaCount };
      }
    }

    const totalRatings = totalAccurate + totalInaccurate;
    const accuracyRate = totalRatings > 0 ? Math.round((totalAccurate / totalRatings) * 100) : 0;

    // 获取并聚合在线预测调用统计 (stats_prediction_usage)
    let usageData: any = null;
    try {
      const usageRaw = await kv.get('stats_prediction_usage');
      if (usageRaw) usageData = JSON.parse(usageRaw);
    } catch {}

    const todayStr = new Date().toLocaleDateString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).replace(/\//g, '-');

    // 统计已归档案例中的问答交互轮次作为历史基准底数
    const archivedZiweiTurns = records
      .filter((r: any) => r.type === 'ziwei')
      .reduce((sum: number, r: any) => sum + Math.max(1, r.topicCount || 0), 0);
    const archivedQmTurns = records
      .filter((r: any) => r.type === 'qm')
      .reduce((sum: number, r: any) => sum + Math.max(1, r.topicCount || 0), 0);

    const qmPredictions = Math.max(usageData?.qm?.total || 0, archivedQmTurns);
    const ziweiPredictions = Math.max(usageData?.ziwei?.total || 0, archivedZiweiTurns);
    const totalPredictions = qmPredictions + ziweiPredictions;

    const todayQm = usageData?.qm?.daily?.[todayStr] || 0;
    const todayZiwei = usageData?.ziwei?.daily?.[todayStr] || 0;
    const todayTotal = todayQm + todayZiwei;

    const qmRatio = totalPredictions > 0 ? Math.round((qmPredictions / totalPredictions) * 100) : 50;
    const ziweiRatio = totalPredictions > 0 ? 100 - qmRatio : 50;

    const usageStats = {
      totalPredictions,
      qmPredictions,
      ziweiPredictions,
      qmRatio,
      ziweiRatio,
      todayTotal,
      todayQm,
      todayZiwei,
      lastUpdated: usageData?.lastUpdated || new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      daily: usageData?.daily || {},
    };

    return NextResponse.json({
      records,
      total: records.length,
      ziweiCount: records.filter((r: any) => r.type === 'ziwei').length,
      qmCount: records.filter((r: any) => r.type === 'qm').length,
      stats: {
        totalRatedCases,
        totalAccurate,
        totalInaccurate,
        accuracyRate,
      },
      usageStats,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '获取案例异常';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
