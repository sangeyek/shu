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

const PROVINCE_MAP: Record<string, string> = {
  guangdong: '广东', beijing: '北京', shanghai: '上海', zhejiang: '浙江',
  jiangsu: '江苏', shandong: '山东', sichuan: '四川', hubei: '湖北',
  henan: '河南', hunan: '湖南', hebei: '河北', shaanxi: '陕西',
  fujian: '福建', anhui: '安徽', chongqing: '重庆', liaoning: '辽宁',
  yunnan: '云南', jiangxi: '江西', guangxi: '广西', shanxi: '山西',
  'inner mongolia': '内蒙古', neimenggu: '内蒙古', guizhou: '贵州',
  xinjiang: '新疆', tianjin: '天津', heilongjiang: '黑龙江', jilin: '吉林',
  gansu: '甘肃', hainan: '海南', ningxia: '宁夏', qinghai: '青海',
  tibet: '西藏', xizang: '西藏', 'hong kong': '香港', macau: '澳门', taiwan: '台湾',
};

const CITY_EN_MAP: Record<string, string> = {
  beijing: '北京', shanghai: '上海', shenzhen: '深圳', guangzhou: '广州',
  hangzhou: '杭州', nanjing: '南京', suzhou: '苏州', chengdu: '成都',
  wuhan: '武汉', chongqing: '重庆', tianjin: '天津', xian: '西安',
  "xi'an": '西安', changsha: '长沙', zhengzhou: '郑州', jinan: '济南',
  qingdao: '青岛', xiamen: '厦门', fuzhou: '福州', hefei: '合肥',
  shenyang: '沈阳', dalian: '大连', kunming: '昆明', nanchang: '南昌',
  nanning: '南宁', taiyuan: '太原', harbin: '哈尔滨', changchun: '长春',
  dongguan: '东莞', foshan: '佛山', ningbo: '宁波', wuxi: '无锡',
  'hong kong': '香港', macau: '澳门', taipei: '台北',
};

function normalizeRegion(raw: string): string {
  if (!raw) return '未知地区';
  const clean = raw.trim().toLowerCase();
  for (const [k, v] of Object.entries(PROVINCE_MAP)) {
    if (clean === k || clean.includes(k)) return v;
  }
  return raw.replace(/省|市|壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区/g, '').trim() || raw;
}

function normalizeCity(raw: string): string {
  if (!raw) return '未知城市';
  const clean = raw.trim().toLowerCase();
  if (CITY_EN_MAP[clean]) return CITY_EN_MAP[clean];
  return raw.replace(/市$/g, '').trim() || raw;
}

function normalizeIsp(raw: string): string {
  if (!raw) return '未知网络';
  const low = raw.toLowerCase();
  if (low.includes('telecom') || low.includes('chinanet') || low.includes('电信')) return '中国电信';
  if (low.includes('unicom') || low.includes('cnc') || low.includes('联通')) return '中国联通';
  if (low.includes('mobile') || low.includes('cmcc') || low.includes('cmnet') || low.includes('移动')) return '中国移动';
  if (low.includes('aliyun') || low.includes('alibaba')) return '阿里云';
  if (low.includes('tencent')) return '腾讯云';
  if (low.includes('cernet') || low.includes('edu')) return '中国教育网';
  if (low.includes('tietong')) return '中国铁通';
  if (low.includes('broadnet') || low.includes('广电')) return '中国广电';
  return raw.length > 26 ? `${raw.slice(0, 24)}...` : raw;
}

async function resolveGeoByIp(ip: string, kv: any) {
  const isLocal = !ip || ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.');
  if (isLocal) return null;

  const cacheKey = `ip_geo_${ip}`;
  if (kv) {
    try {
      const cached = await kv.get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.region && parsed.city && parsed.geoSource !== 'fallback') return parsed;
      }
    } catch {}
  }

  let resolved: any = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?lang=zh-CN`, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const d = await res.json() as any;
      if (d && d.success !== false && (d.city || d.region || d.country)) {
        const cc = d.country_code || '';
        resolved = {
          country: d.country || (cc === 'CN' ? '中国' : cc),
          countryCode: cc,
          region: normalizeRegion(d.region || d.country || ''),
          city: normalizeCity(d.city || d.region || ''),
          lat: Number(d.latitude) || 0,
          lon: Number(d.longitude) || 0,
          isp: normalizeIsp(d.connection?.isp || d.connection?.org || ''),
          geoSource: 'ipwho.is',
        };
      }
    }
  } catch {}

  if (!resolved) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`https://api.ip.sb/geoip/${encodeURIComponent(ip)}`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const d = await res.json() as any;
        if (d && (d.city || d.region || d.country)) {
          const cc = d.country_code || '';
          resolved = {
            country: cc === 'CN' ? '中国' : (d.country || cc),
            countryCode: cc,
            region: normalizeRegion(d.region || d.country || ''),
            city: normalizeCity(d.city || d.region || ''),
            lat: Number(d.latitude) || 0,
            lon: Number(d.longitude) || 0,
            isp: normalizeIsp(d.isp || d.organization || d.asn_organization || ''),
            geoSource: 'ip.sb',
          };
        }
      }
    } catch {}
  }

  if (resolved && kv) {
    try { await kv.put(cacheKey, JSON.stringify(resolved), { expirationTtl: 604800 }); } catch {}
  }
  return resolved;
}

/** 从真实日志列表完全重算全部聚合统计指标 */
function rebuildStatsFromLogs(logs: any[]) {
  let qmPv = 0;
  let ziweiPv = 0;
  const uvIpSet: Record<string, string> = {};
  const daily: Record<string, { total: number; qm: number; ziwei: number }> = {};
  const provinceStats: Record<string, number> = {};
  const cityStats: Record<string, number> = {};
  const deviceStats = { Mobile: 0, Desktop: 0 };

  for (const log of logs) {
    if (log.platform === 'qm') qmPv += 1;
    else ziweiPv += 1;

    const ipKey = log.fullIp || log.ip;
    const datePart = (log.time || '').split(' ')[0].replace(/\//g, '-');
    if (ipKey && !uvIpSet[ipKey]) {
      uvIpSet[ipKey] = datePart || 'unknown';
    }

    if (datePart) {
      if (!daily[datePart]) daily[datePart] = { total: 0, qm: 0, ziwei: 0 };
      daily[datePart].total += 1;
      if (log.platform === 'qm') daily[datePart].qm += 1;
      else daily[datePart].ziwei += 1;
    }

    const cc = log.countryCode || '';
    const regionLabel = cc && !['CN', 'HK', 'MO', 'TW', 'LOCAL', 'UNKNOWN', ''].includes(cc)
      ? `${log.country}·${log.region}`
      : (log.region || '未知地区');
    provinceStats[regionLabel] = (provinceStats[regionLabel] || 0) + 1;

    const cityLabel = log.city || '未知城市';
    cityStats[cityLabel] = (cityStats[cityLabel] || 0) + 1;

    const dev = String(log.device || '');
    if (dev.startsWith('Mobile') || dev.startsWith('Tablet')) deviceStats.Mobile += 1;
    else deviceStats.Desktop += 1;
  }

  return {
    totalPv: logs.length,
    totalUv: Object.keys(uvIpSet).length,
    qmPv,
    ziweiPv,
    uvIpSet,
    daily,
    provinceStats,
    cityStats,
    deviceStats,
    lastUpdated: logs[0]?.time || '刚刚',
  };
}

/** 恢复并重新通过公网 IP 反查修复历史真实访客的所在地 */
async function recoverAndResolveHistoricalVisits(kv: any, currentV2: any) {
  let v1Data: any = null;
  try {
    const rawV1 = await kv.get('traffic_data');
    if (rawV1) v1Data = JSON.parse(rawV1);
  } catch {}

  const existingLogs: any[] = Array.isArray(currentV2?.recentLogs) ? [...currentV2.recentLogs] : [];
  const existingIds = new Set(existingLogs.map(l => l.id));

  // 1. 提取 v1 中真正的访客记录（严格排除以 seed_ 开头的测试模拟记录）
  const v1RealLogs: any[] = v1Data && Array.isArray(v1Data.recentLogs)
    ? v1Data.recentLogs.filter((l: any) => l && l.id && !String(l.id).startsWith('seed_'))
    : [];

  for (const log of v1RealLogs) {
    if (!existingIds.has(log.id)) {
      existingLogs.push(log);
      existingIds.add(log.id);
    }
  }

  // 2. 找出所有缺少真实 IP 解析（或此前落盘为假北京/无 geoSource）且存有 fullIp 的日志
  const ipsToResolve = new Set<string>();
  for (const log of existingLogs) {
    if (log.fullIp && (!log.geoSource || log.geoSource === 'fallback')) {
      ipsToResolve.add(log.fullIp);
    }
  }

  // 并发反查最多 25 个唯一历史 IP（避免超时）
  const geoMap: Record<string, any> = {};
  const uniqueIpList = Array.from(ipsToResolve).slice(0, 25);
  await Promise.all(uniqueIpList.map(async (ip) => {
    const res = await resolveGeoByIp(ip, kv);
    if (res) geoMap[ip] = res;
  }));

  // 3. 回填修正每条历史记录的归属地、经纬度和运营商
  for (const log of existingLogs) {
    if (log.fullIp && geoMap[log.fullIp]) {
      const g = geoMap[log.fullIp];
      log.country = g.country;
      log.countryCode = g.countryCode;
      log.region = g.region;
      log.city = g.city;
      log.lat = g.lat;
      log.lon = g.lon;
      log.isp = g.isp;
      log.geoSource = g.geoSource;
    }
  }

  // 按时间戳倒序排列并保留最近 200 条
  existingLogs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  const finalLogs = existingLogs.slice(0, 200);
  const rebuilt = rebuildStatsFromLogs(finalLogs);

  const nextV2 = {
    ...rebuilt,
    recentLogs: finalLogs,
    v1Migrated: true,
  };

  await kv.put('traffic_data_v2', JSON.stringify(nextV2));
  return nextV2;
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
      const context = getRequestContext() as any;
      kv = context?.env?.ARCHIVE_KV;
    } catch {}

    let data: any = null;
    if (kv) {
      try {
        const raw = await kv.get('traffic_data_v2');
        if (raw) data = JSON.parse(raw);
      } catch {}

      // 若还未对历史真实访问进行迁移和 IP 反查修复，自动执行一次修复！
      if (!data || !data.v1Migrated) {
        try {
          data = await recoverAndResolveHistoricalVisits(kv, data);
        } catch {}
      }
    }

    if (!data) {
      data = {
        totalPv: 0,
        totalUv: 0,
        qmPv: 0,
        ziweiPv: 0,
        daily: {},
        provinceStats: {},
        cityStats: {},
        deviceStats: { Mobile: 0, Desktop: 0 },
        recentLogs: [],
        lastUpdated: '等待首条真实访客访问...',
      };
    }

    const todayStr = new Date().toLocaleDateString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).replace(/\//g, '-');

    const todayStats = data.daily?.[todayStr] || { total: 0, qm: 0, ziwei: 0 };

    const totalRegionCount = Object.values(data.provinceStats || {}).reduce((s: number, v: any) => s + Number(v), 0) || 1;
    const sortedProvinces = Object.entries(data.provinceStats || {})
      .map(([name, count]) => ({
        name,
        count: Number(count),
        percentage: Math.round((Number(count) / totalRegionCount) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    const sortedCities = Object.entries(data.cityStats || {})
      .map(([name, count]) => ({ name, count: Number(count) }))
      .sort((a, b) => b.count - a.count);

    const chinaPointsMap: Record<string, { city: string; region: string; country: string; lat: number; lon: number; count: number; qmCount: number; ziweiCount: number }> = {};
    const overseasPointsMap: Record<string, { city: string; region: string; country: string; lat: number; lon: number; count: number; qmCount: number; ziweiCount: number }> = {};

    for (const log of (data.recentLogs || [])) {
      const lat = Number(log.lat) || 0;
      const lon = Number(log.lon) || 0;
      const inChinaBounds = lat >= 17.5 && lat <= 54.2 && lon >= 72.5 && lon <= 136;
      const c = log.city || '未知';
      const key = `${log.country || ''}_${log.region || ''}_${c}`;

      if (inChinaBounds) {
        if (!chinaPointsMap[key]) {
          chinaPointsMap[key] = {
            city: c,
            region: log.region || '中国',
            country: log.country || '中国',
            lat,
            lon,
            count: 0,
            qmCount: 0,
            ziweiCount: 0,
          };
        }
        chinaPointsMap[key].count += 1;
        if (log.platform === 'qm') chinaPointsMap[key].qmCount += 1;
        else chinaPointsMap[key].ziweiCount += 1;
      } else if (c !== 'Localhost' && c !== '未知城市') {
        if (!overseasPointsMap[key]) {
          overseasPointsMap[key] = {
            city: c,
            region: log.region || '',
            country: log.country || '海外',
            lat,
            lon,
            count: 0,
            qmCount: 0,
            ziweiCount: 0,
          };
        }
        overseasPointsMap[key].count += 1;
        if (log.platform === 'qm') overseasPointsMap[key].qmCount += 1;
        else overseasPointsMap[key].ziweiCount += 1;
      }
    }

    const cityPoints = Object.values(chinaPointsMap).sort((a, b) => b.count - a.count);
    const overseasPoints = Object.values(overseasPointsMap).sort((a, b) => b.count - a.count);

    const totalPv = data.totalPv || 0;
    return NextResponse.json({
      success: true,
      overview: {
        totalPv,
        totalUv: data.totalUv || 0,
        qmPv: data.qmPv || 0,
        ziweiPv: data.ziweiPv || 0,
        qmRatio: totalPv > 0 ? Math.round((data.qmPv / totalPv) * 100) : 50,
        ziweiRatio: totalPv > 0 ? Math.round((data.ziweiPv / totalPv) * 100) : 50,
        todayTotal: todayStats.total,
        todayQm: todayStats.qm,
        todayZiwei: todayStats.ziwei,
        deviceStats: data.deviceStats || { Mobile: 0, Desktop: 0 },
        lastUpdated: data.lastUpdated || '等待首条访客访问...',
      },
      sortedProvinces,
      sortedCities: sortedCities.slice(0, 15),
      cityPoints,
      overseasPoints,
      recentLogs: data.recentLogs || [],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '获取访问数据异常';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    const expectedToken = getRuntimeEnv('AUTH_TOKEN');
    if (!expectedToken || !authHeader || authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json({ error: '未授权或登录已过期' }, { status: 401 });
    }

    let kv: any = null;
    try {
      const context = getRequestContext() as any;
      kv = context?.env?.ARCHIVE_KV;
    } catch {}

    if (kv) {
      const raw = await kv.get('traffic_data_v2');
      const currentV2 = raw ? JSON.parse(raw) : null;
      await recoverAndResolveHistoricalVisits(kv, currentV2);
    }

    return NextResponse.json({ success: true, message: '已完成历史访客 IP 重新地理反查修复' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '修复异常';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    const expectedToken = getRuntimeEnv('AUTH_TOKEN');
    if (!expectedToken || !authHeader || authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json({ error: '未授权或登录已过期' }, { status: 401 });
    }

    let kv: any = null;
    try {
      const context = getRequestContext() as any;
      kv = context?.env?.ARCHIVE_KV;
    } catch {}

    if (kv) {
      // 清空同时保留 v1Migrated: true 避免立刻又把旧历史捞回来
      await kv.put('traffic_data_v2', JSON.stringify({
        totalPv: 0,
        totalUv: 0,
        qmPv: 0,
        ziweiPv: 0,
        daily: {},
        provinceStats: {},
        cityStats: {},
        deviceStats: { Mobile: 0, Desktop: 0 },
        recentLogs: [],
        lastUpdated: '已手动清零重置',
        v1Migrated: true,
      }));
    }

    return NextResponse.json({ success: true, message: '已清空流量记录' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '清空失败';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
