'use client';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { downloadCaseHtml } from '@/lib/exportHtml';
import CaseChartPreview from '@/components/CaseChartPreview';
import {
  WorldCountryPath,
  geojsonToWorldPaths,
  normalizeCountryName,
  projectWorldLatLon,
} from '@/lib/worldGeo';

interface CaseSummary {
  id: string;
  key: string;
  type: 'ziwei' | 'qm';
  createdAt: number;
  createdDate: string;
  name: string;
  gender: string;
  solarDate: string;
  lunarDate: string;
  wuxingJu: string;
  topic: string;
  category: string;
  categoryCounts?: Record<string, number>;
  topicCount: number;
  qaCount: number;
  ip?: string;
  country?: string;
  region?: string;
  city?: string;
  lat?: number;
  lon?: number;
  device?: string;
}

interface MapPoint {
  key: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  qaCount: number;
  qmQa: number;
  ziweiQa: number;
  sessions: number;
}

interface MapTransform {
  scale: number;
  tx: number;
  ty: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 8;
const SVG_W = 1000;
const SVG_H = 500;

function clampTransform(scale: number, tx: number, ty: number): MapTransform {
  const s = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
  const minTx = SVG_W - SVG_W * s;
  const minTy = SVG_H - SVG_H * s;
  return {
    scale: s,
    tx: Math.max(minTx, Math.min(0, tx)),
    ty: Math.max(minTy, Math.min(0, ty)),
  };
}

function getHeatFill(count: number, maxCount: number, isHovered: boolean): string {
  if (isHovered) return '#e9d5c0';
  if (count <= 0) return '#f3ede1';
  const ratio = count / Math.max(1, maxCount);
  if (ratio <= 0.25) return '#f5e1d7';
  if (ratio <= 0.5) return '#ebc2b2';
  if (ratio <= 0.75) return '#df9e89';
  return '#cf7a63';
}

function formatLocation(rec: { country?: string; region?: string; city?: string }): string {
  const parts: string[] = [];
  if (rec.country) parts.push(rec.country);
  if (rec.region && rec.region !== rec.country) parts.push(rec.region);
  if (rec.city && rec.city !== rec.region && rec.city !== rec.country) parts.push(rec.city);
  return parts.join(' · ');
}

function toShanghaiDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find(p => p.type === 'year')?.value || '2026';
  const m = parts.find(p => p.type === 'month')?.value || '01';
  const d = parts.find(p => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function getRecordShanghaiDateKey(createdAt: number, createdDate: string): string {
  if (createdAt && Number.isFinite(createdAt)) {
    return toShanghaiDateKey(new Date(createdAt));
  }
  const m = (createdDate || '').match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  return '';
}

function getTodayShanghaiPrefix(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const y = parts.find(p => p.type === 'year')?.value || '';
  const m = parts.find(p => p.type === 'month')?.value || '';
  const d = parts.find(p => p.type === 'day')?.value || '';
  return `${y}/${m}/${d}`;
}

function isSameShanghaiDay(createdAt: number, createdDate: string, todayPrefix: string): boolean {
  if (createdAt && Number.isFinite(createdAt)) {
    const recParts = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(new Date(createdAt));
    const y = recParts.find(p => p.type === 'year')?.value || '';
    const m = recParts.find(p => p.type === 'month')?.value || '';
    const d = recParts.find(p => p.type === 'day')?.value || '';
    return `${y}/${m}/${d}` === todayPrefix;
  }
  return (createdDate || '').startsWith(todayPrefix);
}

function cleanCaseUserContent(raw: string): string {
  if (raw.startsWith('求测问题：【')) {
    const match = raw.match(/求测问题：【(.*?)】/);
    if (match && match[1]) return `占问事项：${match[1]}`;
  }
  if (raw.includes('请生成命格总览')) return '【命格总览】请大师为我深度解读命盘先天格局与命运总览。';
  if (raw.includes('请深度分析感情婚姻运')) return '【感情婚姻】请大师深入剖析我的正缘桃花与感情走势。';
  if (raw.includes('请深度分析事业运')) return '【事业格局】请大师为我指点职场发展、平台与事业晋升。';
  if (raw.includes('请深度分析财运')) return '【财运推演】请大师为我分析正偏财源、理财与进财时机。';
  if (raw.includes('请分析健康运势')) return '【健康提示】请大师结合疾厄宫与星曜为我分析健康隐患与调理。';
  if (raw.includes('请深度解析性格特质')) return '【性格本源】请大师解析我的心性本质与潜能特质。';
  if (raw.includes('【全案推演】')) return '【全案总览】请大师为我进行阴盘奇门全案深度推演。';
  if (raw.includes('【推算应期】')) return '【推算应期】请大师专门推算此事的准确应期与转折时间节点。';
  if (raw.includes('【破局良策】')) return '【化解破局】请针对盘面中的四害，为我指点化解趋吉之法。';
  return raw;
}

export default function ShuUnifiedDashboardPage() {
  const [token, setToken] = useState<string | null>(null);
  const [usernameInput, setUsernameInput] = useState('sanye');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // 数据状态（仅统计有真实提问与回答的记录，纯访问未提问不计数）
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<CaseSummary[]>([]);

  // 世界地图状态（可缩放、可拖动）
  const [mapPlatform, setMapPlatform] = useState<'all' | 'qm' | 'ziwei'>('all');
  const [worldCountries, setWorldCountries] = useState<WorldCountryPath[]>([]);
  const [worldMapLoading, setWorldMapLoading] = useState(false);
  const [mapTransform, setMapTransform] = useState<MapTransform>({ scale: 1, tx: 0, ty: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; tx: number; ty: number } | null>(null);
  const mapSvgRef = useRef<SVGSVGElement | null>(null);
  const mapViewportRef = useRef<HTMLDivElement | null>(null);

  const [hoveredPoint, setHoveredPoint] = useState<MapPoint | null>(null);
  const [hoveredCountry, setHoveredCountry] = useState<{ name: string; count: number } | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  // 明细表格筛选状态
  const [listPlatform, setListPlatform] = useState<'all' | 'ziwei' | 'qm'>('all');
  const [listCategory, setListCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // 问答详情抽屉
  const [selectedCase, setSelectedCase] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [mobileDrawerTab, setMobileDrawerTab] = useState<'chart' | 'chat'>('chart');

  // 编辑求测人姓名状态（支持列表行内编辑 & 详情抽屉编辑）
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState('');
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    const savedToken = sessionStorage.getItem('shu_admin_token');
    if (savedToken) setToken(savedToken);
  }, []);

  const fetchAllData = useCallback(async (authToken: string) => {
    setLoading(true);
    try {
      const recRes = await fetch('/api/records', {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      if (recRes.status === 401) {
        sessionStorage.removeItem('shu_admin_token');
        setToken(null);
        return;
      }

      if (recRes.ok) {
        const recData = await recRes.json();
        const normalized: CaseSummary[] = (recData.records || []).map((r: any) => ({
          ...r,
          qaCount:
            typeof r.qaCount === 'number' && r.qaCount > 0
              ? r.qaCount
              : Math.max(1, Math.floor((r.topicCount || 2) / 2)),
        }));
        setRecords(normalized);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) fetchAllData(token);
  }, [token, fetchAllData]);

  // 加载世界矢量地图
  useEffect(() => {
    if (!token || worldCountries.length > 0) return;
    let cancelled = false;

    const loadWorldMap = async () => {
      try {
        const cached = localStorage.getItem('shu_world_paths_v1');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            if (!cancelled) setWorldCountries(parsed);
            return;
          }
        }
      } catch {}

      setWorldMapLoading(true);
      try {
        const res = await fetch('/api/world-geo');
        if (!res.ok) return;
        const geojson = await res.json();
        const paths = geojsonToWorldPaths(geojson);
        if (!cancelled && paths.length > 0) {
          setWorldCountries(paths);
          try {
            localStorage.setItem('shu_world_paths_v1', JSON.stringify(paths));
          } catch {}
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setWorldMapLoading(false);
      }
    };

    loadWorldMap();
    return () => {
      cancelled = true;
    };
  }, [token, worldCountries.length]);

  // 滚轮缩放（围绕鼠标指针位置缩放，阻止页面滚动）
  useEffect(() => {
    const viewport = mapViewportRef.current;
    if (!viewport) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const svg = mapSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const mouseSvgX = ((e.clientX - rect.left) / rect.width) * SVG_W;
      const mouseSvgY = ((e.clientY - rect.top) / rect.height) * SVG_H;
      const factor = e.deltaY < 0 ? 1.25 : 0.8;

      setMapTransform(prev => {
        const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        const nextTx = mouseSvgX - (mouseSvgX - prev.tx) * ratio;
        const nextTy = mouseSvgY - (mouseSvgY - prev.ty) * ratio;
        return clampTransform(nextScale, nextTx, nextTy);
      });
    };

    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [token, worldCountries.length]);

  const zoomByCenter = (factor: number) => {
    setMapTransform(prev => {
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      const cx = SVG_W / 2;
      const cy = SVG_H / 2;
      const nextTx = cx - (cx - prev.tx) * ratio;
      const nextTy = cy - (cy - prev.ty) * ratio;
      return clampTransform(nextScale, nextTx, nextTy);
    });
  };

  const resetMapZoom = () => {
    setMapTransform({ scale: 1, tx: 0, ty: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    setIsDragging(true);
    setHoveredPoint(null);
    setHoveredCountry(null);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      tx: mapTransform.tx,
      ty: mapTransform.ty,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const start = dragStartRef.current;
    const svg = mapSvgRef.current;
    if (!isDragging || !start || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxSvg = ((e.clientX - start.clientX) / rect.width) * SVG_W;
    const dySvg = ((e.clientY - start.clientY) / rect.height) * SVG_H;
    const nextTx = start.tx + dxSvg;
    const nextTy = start.ty + dySvg;

    setMapTransform(prev => clampTransform(prev.scale, nextTx, nextTy));
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isDragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError('');
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput, password: passwordInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '登录失败');
      sessionStorage.setItem('shu_admin_token', data.token);
      setToken(data.token);
    } catch (err: unknown) {
      setLoginError(err instanceof Error ? err.message : '登录错误');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('shu_admin_token');
    setToken(null);
    setRecords([]);
    setSelectedCase(null);
  };

  const handleViewDetail = async (id: string) => {
    if (!token) return;
    setMobileDrawerTab('chart');
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/records/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '读取详情失败');
      setSelectedCase(data.record);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '读取详情失败');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDeleteRecord = async (id: string, name: string) => {
    if (!token) return;
    if (!window.confirm(`确定要彻底删除【${name}】的问答记录吗？`)) return;
    try {
      const res = await fetch(`/api/records/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('删除失败');
      setRecords(prev => prev.filter(r => r.id !== id));
      if (selectedCase?.id === id) setSelectedCase(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '删除出错');
    }
  };

  const startEditName = (id: string, currentName: string) => {
    setEditingNameId(id);
    setEditingNameValue(currentName || '');
  };

  const cancelEditName = () => {
    setEditingNameId(null);
    setEditingNameValue('');
  };

  const handleSaveName = async (id: string) => {
    if (!token || savingName) return;
    const nextName = editingNameValue.trim() || '求测人';
    setSavingName(true);
    try {
      const res = await fetch(`/api/records/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: nextName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '保存失败');
      setRecords(prev => prev.map(r => (r.id === id ? { ...r, name: nextName } : r)));
      if (selectedCase?.id === id) {
        setSelectedCase((prev: any) => {
          if (!prev) return prev;
          const updated = { ...prev, name: nextName };
          if (updated.chart?.input) {
            updated.chart = { ...updated.chart, input: { ...updated.chart.input, name: nextName } };
          }
          if (updated.chart?.birthInfo) {
            updated.chart = { ...updated.chart, birthInfo: { ...updated.chart.birthInfo, name: nextName } };
          }
          return updated;
        });
      }
      setEditingNameId(null);
      setEditingNameValue('');
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : '保存求测人失败');
    } finally {
      setSavingName(false);
    }
  };

  // ════════════ 统一统计引擎（严格按“一问一答 = 1 次”聚合） ════════════
  const stats = useMemo(() => {
    const todayPrefix = getTodayShanghaiPrefix();
    let totalQa = 0;
    let qmQa = 0;
    let ziweiQa = 0;
    let todayQa = 0;
    let maleQa = 0;
    let femaleQa = 0;
    let maleSessions = 0;
    let femaleSessions = 0;
    const categoryMap = new Map<string, { name: string; qaCount: number; sessions: number }>();

    // 构建滚动近 30 天（含今天）每日趋势序列
    const dailyMap = new Map<string, { key: string; label: string; total: number; qm: number; ziwei: number }>();
    const nowMs = Date.now();
    for (let i = 29; i >= 0; i--) {
      const dt = new Date(nowMs - i * 86400_000);
      const key = toShanghaiDateKey(dt);
      const label = key.slice(5).replace('-', '/');
      if (!dailyMap.has(key)) {
        dailyMap.set(key, { key, label, total: 0, qm: 0, ziwei: 0 });
      }
    }

    for (const r of records) {
      const q = Math.max(1, r.qaCount || 1);
      totalQa += q;
      if (r.type === 'qm') qmQa += q;
      else ziweiQa += q;

      if (isSameShanghaiDay(r.createdAt, r.createdDate, todayPrefix)) {
        todayQa += q;
      }

      const dayKey = getRecordShanghaiDateKey(r.createdAt, r.createdDate);
      const dayBucket = dailyMap.get(dayKey);
      if (dayBucket) {
        dayBucket.total += q;
        if (r.type === 'qm') dayBucket.qm += q;
        else dayBucket.ziwei += q;
      }

      if (r.gender === '女' || r.gender === 'female') {
        femaleQa += q;
        femaleSessions += 1;
      } else if (r.gender === '男' || r.gender === 'male') {
        maleQa += q;
        maleSessions += 1;
      }

      const countsObj =
        r.categoryCounts && Object.keys(r.categoryCounts).length > 0
          ? r.categoryCounts
          : { [(r.category || '其他').trim() || '其他']: q };
      for (const [rawCat, rawCnt] of Object.entries(countsObj)) {
        const cat = rawCat.trim() || '其他';
        const cnt = Math.max(0, Number(rawCnt) || 0);
        if (cnt <= 0) continue;
        const cur = categoryMap.get(cat) || { name: cat, qaCount: 0, sessions: 0 };
        cur.qaCount += cnt;
        cur.sessions += 1;
        categoryMap.set(cat, cur);
      }
    }

    const qmRatio = totalQa > 0 ? Math.round((qmQa / totalQa) * 100) : 0;
    const ziweiRatio = totalQa > 0 ? 100 - qmRatio : 0;

    const knownGenderQa = maleQa + femaleQa;
    const maleRatio = knownGenderQa > 0 ? Math.round((maleQa / knownGenderQa) * 100) : 0;
    const femaleRatio = knownGenderQa > 0 ? 100 - maleRatio : 0;

    const categories = Array.from(categoryMap.values())
      .sort((a, b) => b.qaCount - a.qaCount)
      .map(c => ({
        ...c,
        percentage: totalQa > 0 ? Math.round((c.qaCount / totalQa) * 100) : 0,
      }));

    const dailySeries = Array.from(dailyMap.values());
    const dailyMax = Math.max(1, ...dailySeries.map(d => d.total));

    return {
      totalQa,
      qmQa,
      ziweiQa,
      todayQa,
      qmRatio,
      ziweiRatio,
      maleQa,
      femaleQa,
      maleSessions,
      femaleSessions,
      maleRatio,
      femaleRatio,
      categories,
      dailySeries,
      dailyMax,
    };
  }, [records]);

  // ════════════ 世界地图打点与国家热度（仅基于有效问答记录） ════════════
  const mapGeoData = useMemo(() => {
    const pointMap = new Map<string, MapPoint>();
    const countryMap = new Map<string, number>();
    const regionRankMap = new Map<string, number>();
    let maxCountryCount = 0;
    let geoTotalQa = 0;

    for (const r of records) {
      if (mapPlatform !== 'all' && r.type !== mapPlatform) continue;
      const q = Math.max(1, r.qaCount || 1);

      const countryRaw = (r.country || '').trim();
      const regionRaw = (r.region || '').trim();
      const cityRaw = (r.city || '').trim();
      const lat = Number(r.lat);
      const lon = Number(r.lon);

      if (countryRaw) {
        const normCountry = normalizeCountryName(countryRaw);
        if (normCountry) {
          const next = (countryMap.get(normCountry) || 0) + q;
          countryMap.set(normCountry, next);
          if (next > maxCountryCount) maxCountryCount = next;
        }
      }

      const rankLabel =
        countryRaw === '中国' || countryRaw === 'China'
          ? regionRaw || cityRaw || '中国'
          : [countryRaw, regionRaw || cityRaw].filter(Boolean).join(' · ');

      if (rankLabel) {
        regionRankMap.set(rankLabel, (regionRankMap.get(rankLabel) || 0) + q);
        geoTotalQa += q;
      }

      if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
        const key = `${countryRaw}_${regionRaw}_${cityRaw || `${lat.toFixed(1)},${lon.toFixed(1)}`}`;
        const existing = pointMap.get(key) || {
          key,
          country: countryRaw,
          region: regionRaw,
          city: cityRaw || regionRaw || countryRaw || '未知',
          lat,
          lon,
          qaCount: 0,
          qmQa: 0,
          ziweiQa: 0,
          sessions: 0,
        };
        existing.qaCount += q;
        if (r.type === 'qm') existing.qmQa += q;
        else existing.ziweiQa += q;
        existing.sessions += 1;
        pointMap.set(key, existing);
      }
    }

    const regionRanking = Array.from(regionRankMap.entries())
      .map(([name, count]) => ({
        name,
        count,
        percentage: geoTotalQa > 0 ? Math.round((count / geoTotalQa) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      points: Array.from(pointMap.values()),
      countryMap,
      maxCountryCount,
      regionRanking,
    };
  }, [records, mapPlatform]);

  // ════════════ 合并明细表过滤 ════════════
  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (listPlatform !== 'all' && r.type !== listPlatform) return false;
      if (listCategory !== 'all') {
        const hasInCounts =
          r.categoryCounts && Object.keys(r.categoryCounts).length > 0
            ? (Number(r.categoryCounts[listCategory]) || 0) > 0
            : (r.category || '其他') === listCategory;
        if (!hasInCounts) return false;
      }
      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      const allCatsText = r.categoryCounts ? Object.keys(r.categoryCounts).join(' ') : '';
      return (
        (r.name || '').toLowerCase().includes(term) ||
        (r.topic || '').toLowerCase().includes(term) ||
        (r.category || '').toLowerCase().includes(term) ||
        allCatsText.toLowerCase().includes(term) ||
        (r.wuxingJu || '').toLowerCase().includes(term) ||
        (r.createdDate || '').toLowerCase().includes(term) ||
        (r.country || '').toLowerCase().includes(term) ||
        (r.region || '').toLowerCase().includes(term) ||
        (r.city || '').toLowerCase().includes(term) ||
        (r.ip || '').toLowerCase().includes(term)
      );
    });
  }, [records, listPlatform, listCategory, searchTerm]);

  const filteredTotalQa = useMemo(
    () => filteredRecords.reduce((sum, r) => sum + Math.max(1, r.qaCount || 1), 0),
    [filteredRecords]
  );

  // ════════════ 未登录界面 ════════════
  if (!token) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#f8f7f4',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
        }}
      >
        <form
          onSubmit={handleLogin}
          style={{
            width: '100%',
            maxWidth: '380px',
            background: '#ffffff',
            border: '1px solid #e6dfd3',
            borderRadius: '14px',
            padding: '32px 28px',
            boxShadow: '0 8px 28px rgba(0,0,0,0.06)',
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ fontSize: '32px', marginBottom: '6px' }}>☯</div>
            <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#1a1918' }}>
              术 · 全网问答统计总台
            </h1>
            <div style={{ fontSize: '12px', color: '#8c8275', marginTop: '4px' }}>
              紫微斗数 · 阴盘奇门 统一统计与问答明细
            </div>
          </div>

          <div style={{ marginBottom: '14px' }}>
            <label style={{ display: 'block', fontSize: '12px', color: '#554f47', marginBottom: '6px', fontWeight: 600 }}>
              管理员账号
            </label>
            <input
              type="text"
              value={usernameInput}
              onChange={e => setUsernameInput(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid #d4cbbe',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
              required
            />
          </div>

          <div style={{ marginBottom: '18px' }}>
            <label style={{ display: 'block', fontSize: '12px', color: '#554f47', marginBottom: '6px', fontWeight: 600 }}>
              管理员密码
            </label>
            <input
              type="password"
              value={passwordInput}
              onChange={e => setPasswordInput(e.target.value)}
              placeholder="请输入密码"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid #d4cbbe',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
              required
            />
          </div>

          {loginError && (
            <div style={{ color: '#cf1322', fontSize: '12px', marginBottom: '12px', textAlign: 'center' }}>
              {loginError}
            </div>
          )}

          <button
            type="submit"
            disabled={loggingIn}
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '8px',
              border: 'none',
              background: '#8b3a2b',
              color: '#fff',
              fontSize: '14px',
              fontWeight: 600,
              cursor: loggingIn ? 'wait' : 'pointer',
            }}
          >
            {loggingIn ? '验证中...' : '登录总台'}
          </button>
        </form>
      </div>
    );
  }

  const invScale = 1 / Math.pow(mapTransform.scale, 0.72);

  return (
    <div style={{ minHeight: '100vh', background: '#f8f7f4', color: '#1a1918', paddingBottom: '48px' }}>
      {/* 顶部栏 */}
      <header
        className="shu-header"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'rgba(255,255,255,0.95)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid #e6dfd3',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '22px' }}>☯</span>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 700, color: '#1a1918' }}>术 · 全网问答统计总台</div>
            <div style={{ fontSize: '11px', color: '#8c8275' }}>
              统一口径：一问一答计 1 次 ｜ 仅访问未提问不计数
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            onClick={() => token && fetchAllData(token)}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              border: '1px solid #d4cbbe',
              background: '#fff',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            🔄 {loading ? '刷新中...' : '刷新数据'}
          </button>
          <a
            href="https://zw.sanyek.net"
            target="_blank"
            rel="noreferrer"
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid #d3adf7',
              background: '#f9f0ff',
              color: '#722ed1',
              fontSize: '12px',
              textDecoration: 'none',
              fontWeight: 600,
            }}
          >
            🔮 紫微前台
          </a>
          <a
            href="https://qm.sanyek.net"
            target="_blank"
            rel="noreferrer"
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid #ffa39e',
              background: '#fff1f0',
              color: '#cf1322',
              fontSize: '12px',
              textDecoration: 'none',
              fontWeight: 600,
            }}
          >
            🧭 奇门前台
          </a>
          <button
            onClick={handleLogout}
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid #e6dfd3',
              background: '#faf9f5',
              color: '#8c8275',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            退出
          </button>
        </div>
      </header>

      <main className="shu-main">
        {/* ════════════ 1. 顶部双栏统计（与下方地图 + 分类卡片严格对齐） ════════════ */}
        <div
          className="shu-grid-2col"
          style={{
            marginBottom: '18px',
          }}
        >
          {/* 左上：左右分栏（左窄：总量与平台占比；右宽：近30天每日趋势折线图） */}
          <div
            className="shu-volume-card"
            style={{
              background: '#fff',
              padding: '15px 18px',
              borderRadius: '10px',
              border: '1px solid #e6dfd3',
            }}
          >
            {/* 左半边：上文字 + 下比例条 */}
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '13px', color: '#554f47', fontWeight: 700 }}>📊 问答总量</span>
                  <span style={{ fontSize: '10.5px', background: '#fbf0ee', color: '#8b3a2b', padding: '1px 7px', borderRadius: '10px', fontWeight: 600 }}>
                    今日 +{stats.todayQa}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '8px' }}>
                  <span style={{ fontSize: '30px', fontWeight: 800, color: '#1a1918', lineHeight: 1 }}>
                    {stats.totalQa}
                  </span>
                  <span style={{ fontSize: '12px', color: '#8c8275' }}>次问答</span>
                </div>
                <div style={{ fontSize: '11px', color: '#9c9388', marginTop: '3px' }}>
                  共 {records.length} 组有效对话
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', marginBottom: '5px' }}>
                  <span style={{ color: '#cf1322', fontWeight: 600 }}>
                    🔴 奇门 {stats.qmQa} ({stats.qmRatio}%)
                  </span>
                  <span style={{ color: '#722ed1', fontWeight: 600 }}>
                    🟣 紫微 {stats.ziweiQa} ({stats.ziweiRatio}%)
                  </span>
                </div>
                <div style={{ height: '7px', background: '#f2ece1', borderRadius: '4px', overflow: 'hidden', display: 'flex' }}>
                  <div style={{ width: `${stats.qmRatio}%`, background: '#cf1322', transition: 'width 0.3s ease' }} />
                  <div style={{ width: `${stats.ziweiRatio}%`, background: '#722ed1', transition: 'width 0.3s ease' }} />
                </div>
              </div>
            </div>

            {/* 右半边：近 30 天每日问答趋势折线图 */}
            <div className="shu-trend-pane">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '6px' }}>
                <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#6d665e' }}>
                  📈 近 30 天每日趋势
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '10.5px', color: '#8c8275' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ width: '9px', height: '2.5px', background: '#8b3a2b', display: 'inline-block', borderRadius: '2px' }} />
                    总计
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ width: '9px', height: '2px', background: '#cf1322', display: 'inline-block', borderRadius: '2px' }} />
                    奇门
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ width: '9px', height: '2px', background: '#722ed1', display: 'inline-block', borderRadius: '2px' }} />
                    紫微
                  </span>
                </div>
              </div>

              {(() => {
                const W = 520;
                const H = 108;
                const padL = 26;
                const padR = 12;
                const padT = 10;
                const padB = 20;
                const plotW = W - padL - padR;
                const plotH = H - padT - padB;
                const n = Math.max(1, stats.dailySeries.length);
                const maxVal = stats.dailyMax;
                const getX = (i: number) => padL + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
                const getY = (v: number) => padT + plotH - (v / maxVal) * plotH;

                const totalPts = stats.dailySeries.map((d, i) => `${getX(i).toFixed(1)},${getY(d.total).toFixed(1)}`).join(' ');
                const qmPts = stats.dailySeries.map((d, i) => `${getX(i).toFixed(1)},${getY(d.qm).toFixed(1)}`).join(' ');
                const ziweiPts = stats.dailySeries.map((d, i) => `${getX(i).toFixed(1)},${getY(d.ziwei).toFixed(1)}`).join(' ');
                const areaPath =
                  stats.dailySeries.length > 0
                    ? `M ${getX(0).toFixed(1)},${(padT + plotH).toFixed(1)} ` +
                      stats.dailySeries.map((d, i) => `L ${getX(i).toFixed(1)},${getY(d.total).toFixed(1)}`).join(' ') +
                      ` L ${getX(n - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
                    : '';

                const hoveredDay = hoveredDayIdx !== null ? stats.dailySeries[hoveredDayIdx] : null;
                const midTick = maxVal >= 2 ? Math.round(maxVal / 2) : null;

                return (
                  <div style={{ position: 'relative' }}>
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      style={{ width: '100%', height: '108px', display: 'block', overflow: 'visible' }}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                    >
                      <defs>
                        <linearGradient id="shuTrendFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#8b3a2b" stopOpacity="0.16" />
                          <stop offset="100%" stopColor="#8b3a2b" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>

                      {/* 水平网格线 & Y轴刻度 */}
                      {[0, ...(midTick ? [midTick] : []), maxVal].map((tickVal, idx) => {
                        const y = getY(tickVal);
                        return (
                          <g key={idx}>
                            <line
                              x1={padL}
                              y1={y}
                              x2={W - padR}
                              y2={y}
                              stroke={tickVal === 0 ? '#e6dfd3' : '#f0ebe1'}
                              strokeWidth="1"
                              strokeDasharray={tickVal === 0 ? undefined : '3 3'}
                            />
                            <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#9c9388">
                              {tickVal}
                            </text>
                          </g>
                        );
                      })}

                      {/* 总计面积填充与折线 */}
                      {areaPath && <path d={areaPath} fill="url(#shuTrendFill)" />}
                      <polyline fill="none" stroke="#cf1322" strokeWidth="1.25" strokeOpacity="0.7" strokeLinejoin="round" points={qmPts} />
                      <polyline fill="none" stroke="#722ed1" strokeWidth="1.25" strokeOpacity="0.7" strokeLinejoin="round" points={ziweiPts} />
                      <polyline fill="none" stroke="#8b3a2b" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={totalPts} />

                      {/* 有数据的日期小圆点 */}
                      {stats.dailySeries.map((d, i) =>
                        d.total > 0 ? (
                          <circle key={d.key} cx={getX(i)} cy={getY(d.total)} r="2.4" fill="#8b3a2b" stroke="#fff" strokeWidth="1" />
                        ) : null
                      )}

                      {/* 悬停高亮竖线与圆点 */}
                      {hoveredDayIdx !== null && hoveredDay && (
                        <g>
                          <line
                            x1={getX(hoveredDayIdx)}
                            y1={padT}
                            x2={getX(hoveredDayIdx)}
                            y2={padT + plotH}
                            stroke="#8b3a2b"
                            strokeWidth="1"
                            strokeDasharray="3 2"
                            strokeOpacity="0.6"
                          />
                          <circle cx={getX(hoveredDayIdx)} cy={getY(hoveredDay.total)} r="4" fill="#8b3a2b" stroke="#fff" strokeWidth="1.5" />
                        </g>
                      )}

                      {/* X轴日期标签（每5天 + 今天） */}
                      {stats.dailySeries.map((d, i) =>
                        i % 5 === 0 || i === n - 1 ? (
                          <text key={d.key} x={getX(i)} y={H - 4} textAnchor="middle" fontSize="9" fill="#8c8275">
                            {d.label}
                          </text>
                        ) : null
                      )}

                      {/* 隐形悬停感应条 */}
                      {stats.dailySeries.map((d, i) => {
                        const stepW = plotW / Math.max(1, n - 1);
                        return (
                          <rect
                            key={`hit_${d.key}`}
                            x={getX(i) - stepW / 2}
                            y={padT}
                            width={stepW}
                            height={plotH}
                            fill="transparent"
                            style={{ cursor: 'crosshair' }}
                            onMouseEnter={() => setHoveredDayIdx(i)}
                          />
                        );
                      })}
                    </svg>

                    {/* 悬停当日数据浮窗 */}
                    {hoveredDay && hoveredDayIdx !== null && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '0px',
                          left: hoveredDayIdx > 18 ? 'auto' : `${Math.min(68, Math.max(4, (hoveredDayIdx / 29) * 100))}%`,
                          right: hoveredDayIdx > 18 ? `${Math.min(68, Math.max(4, ((29 - hoveredDayIdx) / 29) * 100))}%` : 'auto',
                          background: 'rgba(26, 25, 24, 0.92)',
                          color: '#fff',
                          padding: '6px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          pointerEvents: 'none',
                          boxShadow: '0 4px 12px rgba(0,0,0,0.16)',
                          whiteSpace: 'nowrap',
                          zIndex: 12,
                        }}
                      >
                        <div style={{ fontWeight: 700, marginBottom: '2px' }}>{hoveredDay.key}</div>
                        <div>总计：<strong>{hoveredDay.total}</strong> 次</div>
                        <div style={{ color: '#ff7875' }}>🔴 奇门：{hoveredDay.qm} 次</div>
                        <div style={{ color: '#d3adf7' }}>🟣 紫微：{hoveredDay.ziwei} 次</div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* 右上：求测人性别分布（无冗余比例条，双卡片精致排版） */}
          <div style={{ background: '#fff', padding: '15px 18px', borderRadius: '10px', border: '1px solid #e6dfd3', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', color: '#554f47', fontWeight: 700 }}>👤 求测人性别分布</span>
              <span style={{ fontSize: '10.5px', color: '#9c9388' }}>按问答次数统计</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', flex: 1 }}>
              {/* 男卡片 */}
              <div
                style={{
                  background: 'linear-gradient(145deg, #f5f9ff 0%, #ebf4ff 100%)',
                  border: '1px solid #cce3ff',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 700, color: '#0958d9' }}>
                    <span style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#1677ff', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px' }}>
                      ♂
                    </span>
                    男
                  </span>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#0958d9', background: 'rgba(22,119,255,0.12)', padding: '2px 7px', borderRadius: '10px' }}>
                    {stats.maleRatio}%
                  </span>
                </div>
                <div style={{ marginTop: '8px' }}>
                  <div style={{ fontSize: '26px', fontWeight: 800, color: '#003eb3', lineHeight: 1.1 }}>
                    {stats.maleQa} <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#4096ff' }}>次</span>
                  </div>
                  <div style={{ fontSize: '11px', color: '#597ef7', marginTop: '3px' }}>
                    {stats.maleSessions} 组对话
                  </div>
                </div>
              </div>

              {/* 女卡片 */}
              <div
                style={{
                  background: 'linear-gradient(145deg, #fff5f9 0%, #ffebf3 100%)',
                  border: '1px solid #ffadd2',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 700, color: '#c41d7f' }}>
                    <span style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#eb2f96', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px' }}>
                      ♀
                    </span>
                    女
                  </span>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#c41d7f', background: 'rgba(235,47,150,0.12)', padding: '2px 7px', borderRadius: '10px' }}>
                    {stats.femaleRatio}%
                  </span>
                </div>
                <div style={{ marginTop: '8px' }}>
                  <div style={{ fontSize: '26px', fontWeight: 800, color: '#9e1068', lineHeight: 1.1 }}>
                    {stats.femaleQa} <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#f759ab' }}>次</span>
                  </div>
                  <div style={{ fontSize: '11px', color: '#eb2f96', marginTop: '3px' }}>
                    {stats.femaleSessions} 组对话
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ════════════ 2. 全球问答分布地图（左） + 占问分类统计（右） ════════════ */}
        <div
          className="shu-grid-2col"
          style={{
            marginBottom: '20px',
          }}
        >
          {/* 左侧：可缩放可拖动世界地图 */}
          <div style={{ background: '#fff', borderRadius: '10px', border: '1px solid #e6dfd3', padding: '16px 18px', position: 'relative' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: '#1a1918' }}>
                  🌍 全球问答分布地图
                </h2>
                <div style={{ fontSize: '11px', color: '#8c8275', marginTop: '2px' }}>
                  支持鼠标滚轮缩放与按住拖动 ｜ 仅展示已产生有效问答的访客定位
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  onClick={() => setMapPlatform('all')}
                  style={{
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: mapPlatform === 'all' ? '1px solid #8b3a2b' : '1px solid #e6dfd3',
                    background: mapPlatform === 'all' ? '#8b3a2b' : '#fff',
                    color: mapPlatform === 'all' ? '#fff' : '#6d665e',
                  }}
                >
                  全部
                </button>
                <button
                  onClick={() => setMapPlatform('qm')}
                  style={{
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: mapPlatform === 'qm' ? '1px solid #cf1322' : '1px solid #e6dfd3',
                    background: mapPlatform === 'qm' ? '#fff1f0' : '#fff',
                    color: '#cf1322',
                  }}
                >
                  🔴 奇门
                </button>
                <button
                  onClick={() => setMapPlatform('ziwei')}
                  style={{
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: mapPlatform === 'ziwei' ? '1px solid #722ed1' : '1px solid #e6dfd3',
                    background: mapPlatform === 'ziwei' ? '#f9f0ff' : '#fff',
                    color: '#722ed1',
                  }}
                >
                  🟣 紫微
                </button>
              </div>
            </div>

            <div
              ref={mapViewportRef}
              className="shu-map-viewport"
              style={{
                position: 'relative',
                background: '#faf9f5',
                borderRadius: '8px',
                border: '1px solid #ebd9c8',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                userSelect: 'none',
                touchAction: 'none',
              }}
            >
              {/* 浮动缩放控制栏 */}
              <div
                style={{
                  position: 'absolute',
                  top: '10px',
                  right: '10px',
                  zIndex: 10,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'rgba(255,255,255,0.92)',
                  backdropFilter: 'blur(6px)',
                  border: '1px solid #e6dfd3',
                  borderRadius: '8px',
                  padding: '4px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                }}
              >
                <span style={{ fontSize: '11px', color: '#6d665e', padding: '0 6px', fontWeight: 600 }}>
                  {mapTransform.scale.toFixed(1)}x
                </span>
                <button
                  onClick={() => zoomByCenter(1.4)}
                  title="放大"
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '5px',
                    border: '1px solid #e6dfd3',
                    background: '#fff',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    color: '#1a1918',
                  }}
                >
                  +
                </button>
                <button
                  onClick={() => zoomByCenter(1 / 1.4)}
                  title="缩小"
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '5px',
                    border: '1px solid #e6dfd3',
                    background: '#fff',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    color: '#1a1918',
                  }}
                >
                  −
                </button>
                <button
                  onClick={resetMapZoom}
                  title="重置视图"
                  style={{
                    height: '26px',
                    padding: '0 8px',
                    borderRadius: '5px',
                    border: '1px solid #e6dfd3',
                    background: '#faf9f5',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    color: '#554f47',
                  }}
                >
                  重置
                </button>
              </div>

              {worldMapLoading && worldCountries.length === 0 ? (
                <div style={{ color: '#8c8275', fontSize: '13px', padding: '80px 0' }}>🌍 正在加载全球矢量地图...</div>
              ) : (
                <svg
                  ref={mapSvgRef}
                  viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{
                    width: '100%',
                    height: 'auto',
                    maxHeight: '460px',
                    display: 'block',
                    cursor: isDragging ? 'grabbing' : 'grab',
                  }}
                >
                  <g transform={`translate(${mapTransform.tx}, ${mapTransform.ty}) scale(${mapTransform.scale})`}>
                    {/* 经纬网格 */}
                    <g stroke="#ede6db" strokeWidth={0.9 * invScale} strokeDasharray={`${3 * invScale} ${3 * invScale}`}>
                      <line x1="200" y1="0" x2="200" y2="500" />
                      <line x1="400" y1="0" x2="400" y2="500" />
                      <line x1="500" y1="0" x2="500" y2="500" />
                      <line x1="600" y1="0" x2="600" y2="500" />
                      <line x1="800" y1="0" x2="800" y2="500" />
                      <line x1="0" y1="100" x2="1000" y2="100" />
                      <line x1="0" y1="200" x2="1000" y2="200" />
                      <line x1="0" y1="296" x2="1000" y2="296" />
                      <line x1="0" y1="400" x2="1000" y2="400" />
                    </g>

                    {/* 国家矢量多边形 */}
                    <g>
                      {worldCountries.map(country => {
                        const count = mapGeoData.countryMap.get(normalizeCountryName(country.name)) || 0;
                        const isHovered = hoveredCountry?.name === country.name;
                        return (
                          <path
                            key={country.id}
                            d={country.d}
                            fill={getHeatFill(count, mapGeoData.maxCountryCount, isHovered)}
                            stroke={isHovered ? '#8b3a2b' : '#c9bca8'}
                            strokeWidth={(isHovered ? 1.2 : 0.6) * invScale}
                            strokeLinejoin="round"
                            style={{ transition: 'fill 0.15s ease' }}
                            onMouseEnter={e => {
                              if (isDragging) return;
                              setHoveredPoint(null);
                              setHoveredCountry({ name: country.name, count });
                              setTooltipPos({ x: e.clientX, y: e.clientY });
                            }}
                            onMouseMove={e => {
                              if (!isDragging) setTooltipPos({ x: e.clientX, y: e.clientY });
                            }}
                            onMouseLeave={() => setHoveredCountry(null)}
                          />
                        );
                      })}
                    </g>

                    {/* 有效问答定位打点 */}
                    {mapGeoData.points.map(point => {
                      const { x, y } = projectWorldLatLon(point.lat, point.lon);
                      const isQmDom = point.qmQa >= point.ziweiQa;
                      const dotColor = isQmDom ? '#cf1322' : '#722ed1';
                      const pulseColor = isQmDom ? 'rgba(207, 19, 34, 0.25)' : 'rgba(114, 46, 209, 0.25)';
                      const baseR = Math.min(11, 4 + Math.sqrt(point.qaCount) * 1.25);
                      const radius = baseR * invScale;
                      return (
                        <g
                          key={point.key}
                          style={{ cursor: 'pointer' }}
                          onMouseEnter={e => {
                            if (isDragging) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredCountry(null);
                            setHoveredPoint(point);
                            setTooltipPos({ x: rect.left, y: rect.top });
                          }}
                          onMouseLeave={() => setHoveredPoint(null)}
                        >
                          <circle cx={x} cy={y} r={radius * 1.8} fill={pulseColor}>
                            <animate attributeName="r" values={`${radius * 1.2};${radius * 2.1};${radius * 1.2}`} dur="2.4s" repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0.7;0.2;0.7" dur="2.4s" repeatCount="indefinite" />
                          </circle>
                          <circle cx={x} cy={y} r={radius} fill={dotColor} stroke="#fff" strokeWidth={1.6 * invScale} />
                          <text
                            x={x + radius + 3 * invScale}
                            y={y + 3 * invScale}
                            fontSize={9 * invScale}
                            fontWeight="700"
                            fill="#333"
                            style={{ pointerEvents: 'none' }}
                          >
                            {point.city}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              )}

              {(hoveredPoint || hoveredCountry) && tooltipPos && !isDragging && (
                <div
                  style={{
                    position: 'fixed',
                    left: `${tooltipPos.x + 12}px`,
                    top: `${tooltipPos.y - 48}px`,
                    background: 'rgba(26, 25, 24, 0.92)',
                    color: '#fff',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    pointerEvents: 'none',
                    zIndex: 99,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.18)',
                    minWidth: '135px',
                  }}
                >
                  {hoveredPoint ? (
                    <>
                      <div style={{ fontWeight: 700, fontSize: '12px', marginBottom: '3px' }}>
                        📍 {[hoveredPoint.country, hoveredPoint.region, hoveredPoint.city].filter(Boolean).join(' · ')}
                      </div>
                      <div style={{ color: '#d4cbbe' }}>有效问答: <strong>{hoveredPoint.qaCount}</strong> 次 ({hoveredPoint.sessions} 组)</div>
                      <div style={{ color: '#ff7875' }}>🔴 奇门: {hoveredPoint.qmQa} 次</div>
                      <div style={{ color: '#d3adf7' }}>🟣 紫微: {hoveredPoint.ziweiQa} 次</div>
                    </>
                  ) : hoveredCountry ? (
                    <>
                      <div style={{ fontWeight: 700, fontSize: '12px', marginBottom: '2px' }}>🌍 {hoveredCountry.name}</div>
                      <div style={{ color: '#d4cbbe' }}>有效问答: <strong>{hoveredCountry.count}</strong> 次</div>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {/* 右侧：占问分类统计（替换原热门地区排行，与右上性别卡片对齐） */}
          <div style={{ background: '#fff', borderRadius: '10px', border: '1px solid #e6dfd3', padding: '16px 18px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: '#1a1918' }}>
                🏷️ 占问分类统计
              </h3>
              {listCategory !== 'all' ? (
                <button
                  onClick={() => setListCategory('all')}
                  style={{ fontSize: '11px', color: '#8b3a2b', background: '#fbf0ee', border: 'none', borderRadius: '4px', padding: '2px 7px', cursor: 'pointer', fontWeight: 600 }}
                >
                  清除筛选 ({listCategory})
                </button>
              ) : (
                <span style={{ fontSize: '11px', color: '#8c8275' }}>点击可筛选下方明细</span>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflowY: 'auto', paddingRight: '2px' }}>
              {stats.categories.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 10px', color: '#8c8275', fontSize: '12px' }}>
                  暂无分类统计数据
                </div>
              ) : (
                stats.categories.map((cat, index) => {
                  const active = listCategory === cat.name;
                  return (
                    <div
                      key={cat.name}
                      onClick={() => setListCategory(active ? 'all' : cat.name)}
                      style={{
                        cursor: 'pointer',
                        padding: '6px 8px',
                        borderRadius: '8px',
                        background: active ? '#fbf0ee' : 'transparent',
                        border: active ? '1px solid rgba(139,58,43,0.25)' : '1px solid transparent',
                        transition: 'background 0.15s',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', marginBottom: '5px' }}>
                        <span style={{ fontWeight: 600, color: active ? '#8b3a2b' : '#1a1918' }}>
                          <span style={{ display: 'inline-block', width: '18px', color: index < 3 ? '#8b3a2b' : '#8c8275' }}>
                            {index + 1}.
                          </span>
                          {cat.name}
                        </span>
                        <span style={{ color: '#6d665e' }}>
                          <strong>{cat.qaCount}</strong> 次 ({cat.percentage}%)
                        </span>
                      </div>
                      <div style={{ height: '6px', background: '#f2ece1', borderRadius: '3px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.max(4, cat.percentage)}%`,
                            height: '100%',
                            background: active || index === 0 ? '#8b3a2b' : '#c87d68',
                            borderRadius: '3px',
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ════════════ 3. 合并明细总表（访客归属地 + 问答明细合一） ════════════ */}
        <div style={{ background: '#fff', borderRadius: '10px', border: '1px solid #e6dfd3', padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <div>
              <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: '#1a1918' }}>
                📋 问答与访客明细总表
              </h2>
              <div style={{ fontSize: '11.5px', color: '#8c8275', marginTop: '2px' }}>
                当前筛选：<strong>{filteredRecords.length}</strong> 组有效对话 / <strong>{filteredTotalQa}</strong> 次问答（一问一答计 1 次）
              </div>
            </div>

            <div className="shu-filter-bar">
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                {(['all', 'ziwei', 'qm'] as const).map(p => (
                  <button
                    key={p}
                    onClick={() => setListPlatform(p)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: listPlatform === p ? '1px solid #8b3a2b' : '1px solid #e6dfd3',
                      background: listPlatform === p ? '#fbf0ee' : '#fff',
                      color: listPlatform === p ? '#8b3a2b' : '#6d665e',
                    }}
                  >
                    {p === 'all' ? '全部平台' : p === 'ziwei' ? '🟣 紫微' : '🔴 奇门'}
                  </button>
                ))}
              </div>

              <select
                value={listCategory}
                onChange={e => setListCategory(e.target.value)}
                style={{
                  padding: '5px 10px',
                  borderRadius: '6px',
                  border: '1px solid #d4cbbe',
                  background: '#fff',
                  fontSize: '12px',
                  color: '#554f47',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="all">全部分类</option>
                {stats.categories.map(c => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.qaCount})
                  </option>
                ))}
              </select>

              <input
                type="text"
                className="shu-search-input"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="搜索姓名、问题、分类、地区、IP..."
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #d4cbbe',
                  fontSize: '12px',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          <div className="shu-table-desktop" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#faf9f5', borderBottom: '1px solid #e6dfd3', textAlign: 'left', color: '#6d665e' }}>
                  <th style={{ padding: '10px 12px' }}>时间</th>
                  <th style={{ padding: '10px 12px' }}>平台</th>
                  <th style={{ padding: '10px 12px' }}>求测人</th>
                  <th style={{ padding: '10px 12px' }}>分类与占问事项</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center' }}>问答次数</th>
                  <th style={{ padding: '10px 12px' }}>归属地 / IP</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#8c8275' }}>
                      暂无符合条件的有效问答记录
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map(rec => {
                    const loc = formatLocation(rec);
                    const isFemale = rec.gender === '女' || rec.gender === 'female';
                    const isMale = rec.gender === '男' || rec.gender === 'male';
                    return (
                      <tr key={rec.id} style={{ borderBottom: '1px solid #f0ebe1' }}>
                        <td style={{ padding: '10px 12px', color: '#6d665e', whiteSpace: 'nowrap' }}>{rec.createdDate}</td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              background: rec.type === 'qm' ? '#fff1f0' : '#f9f0ff',
                              color: rec.type === 'qm' ? '#cf1322' : '#722ed1',
                              border: rec.type === 'qm' ? '1px solid #ffa39e' : '1px solid #d3adf7',
                            }}
                          >
                            {rec.type === 'qm' ? '奇门' : '紫微'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          {editingNameId === rec.id ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <input
                                type="text"
                                value={editingNameValue}
                                onChange={e => setEditingNameValue(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') handleSaveName(rec.id);
                                  if (e.key === 'Escape') cancelEditName();
                                }}
                                autoFocus
                                maxLength={40}
                                placeholder="输入求测人备注"
                                style={{
                                  width: '115px',
                                  padding: '3px 7px',
                                  borderRadius: '5px',
                                  border: '1px solid #8b3a2b',
                                  fontSize: '12px',
                                  outline: 'none',
                                }}
                              />
                              <button
                                onClick={() => handleSaveName(rec.id)}
                                disabled={savingName}
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '5px',
                                  border: 'none',
                                  background: '#8b3a2b',
                                  color: '#fff',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  cursor: savingName ? 'wait' : 'pointer',
                                }}
                              >
                                {savingName ? '...' : '保存'}
                              </button>
                              <button
                                onClick={cancelEditName}
                                style={{
                                  padding: '3px 6px',
                                  borderRadius: '5px',
                                  border: '1px solid #d4cbbe',
                                  background: '#fff',
                                  color: '#6d665e',
                                  fontSize: '11px',
                                  cursor: 'pointer',
                                }}
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <span style={{ fontWeight: 600, color: '#1a1918' }}>{rec.name || '求测人'}</span>
                              {(isMale || isFemale) && (
                                <span
                                  style={{
                                    padding: '1px 6px',
                                    borderRadius: '8px',
                                    fontSize: '10.5px',
                                    fontWeight: 600,
                                    background: isFemale ? '#fff0f6' : '#f0f7ff',
                                    color: isFemale ? '#c41d7f' : '#0958d9',
                                  }}
                                >
                                  {isFemale ? '女' : '男'}
                                </span>
                              )}
                              <button
                                onClick={() => startEditName(rec.id, rec.name || '')}
                                title="编辑求测人姓名/备注"
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  cursor: 'pointer',
                                  fontSize: '11.5px',
                                  color: '#9c9388',
                                  padding: '2px 4px',
                                  borderRadius: '4px',
                                }}
                              >
                                ✏️
                              </button>
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', maxWidth: '360px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                            {(() => {
                              const entries =
                                rec.categoryCounts && Object.keys(rec.categoryCounts).length > 0
                                  ? Object.entries(rec.categoryCounts)
                                      .filter(([, c]) => Number(c) > 0)
                                      .sort((a, b) => Number(b[1]) - Number(a[1]))
                                  : [[rec.category || '其他', rec.qaCount]];
                              return entries.map(([catName, catCnt]) => (
                                <span
                                  key={catName}
                                  style={{
                                    flexShrink: 0,
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    fontSize: '10.5px',
                                    fontWeight: 600,
                                    background: listCategory === catName ? '#8b3a2b' : '#f5efe6',
                                    color: listCategory === catName ? '#fff' : '#8b3a2b',
                                  }}
                                >
                                  {entries.length > 1 ? `${catName}×${catCnt}` : catName}
                                </span>
                              ));
                            })()}
                            {rec.type === 'qm' && rec.topic && (
                              <span style={{ fontWeight: 600, color: '#1a1918', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px' }}>
                                {rec.topic}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '11px', color: '#8c8275', marginTop: '3px' }}>
                            {rec.wuxingJu} ｜ {rec.solarDate}
                          </div>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 9px',
                              borderRadius: '10px',
                              background: '#fbf0ee',
                              color: '#8b3a2b',
                              fontWeight: 700,
                              fontSize: '12px',
                            }}
                          >
                            {rec.qaCount} 次
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 600, color: loc ? '#1a1918' : '#b5ada3' }}>
                            {loc || '—'}
                          </div>
                          {(rec.ip || rec.device) && (
                            <div style={{ fontSize: '11px', color: '#8c8275', fontFamily: 'monospace', marginTop: '2px' }}>
                              {[rec.ip, rec.device].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            onClick={() => handleViewDetail(rec.id)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              border: '1px solid #8b3a2b',
                              background: '#fbf0ee',
                              color: '#8b3a2b',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              marginRight: '6px',
                            }}
                          >
                            查看明细
                          </button>
                          <button
                            onClick={() => handleDeleteRecord(rec.id, rec.name || rec.topic)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              border: '1px solid #e6dfd3',
                              background: '#fff',
                              color: '#8c8275',
                              fontSize: '12px',
                              cursor: 'pointer',
                            }}
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 移动端卡片列表（小屏自动替代宽表格） */}
          <div className="shu-cards-mobile">
            {filteredRecords.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 12px', color: '#8c8275', fontSize: '13px' }}>
                暂无符合条件的有效问答记录
              </div>
            ) : (
              filteredRecords.map(rec => {
                const loc = formatLocation(rec);
                const isFemale = rec.gender === '女' || rec.gender === 'female';
                const isMale = rec.gender === '男' || rec.gender === 'male';
                return (
                  <div
                    key={`m_${rec.id}`}
                    style={{
                      background: '#fcfbf8',
                      border: '1px solid #e6dfd3',
                      borderRadius: '10px',
                      padding: '12px 13px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    {/* 第一行：平台 + 求测人(可编辑) + 问答次数 */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            padding: '2px 7px',
                            borderRadius: '10px',
                            fontSize: '11px',
                            fontWeight: 600,
                            background: rec.type === 'qm' ? '#fff1f0' : '#f9f0ff',
                            color: rec.type === 'qm' ? '#cf1322' : '#722ed1',
                            border: rec.type === 'qm' ? '1px solid #ffa39e' : '1px solid #d3adf7',
                          }}
                        >
                          {rec.type === 'qm' ? '奇门' : '紫微'}
                        </span>

                        {editingNameId === rec.id ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <input
                              type="text"
                              value={editingNameValue}
                              onChange={e => setEditingNameValue(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleSaveName(rec.id);
                                if (e.key === 'Escape') cancelEditName();
                              }}
                              autoFocus
                              maxLength={40}
                              placeholder="求测人备注"
                              style={{
                                width: '110px',
                                padding: '3px 7px',
                                borderRadius: '5px',
                                border: '1px solid #8b3a2b',
                                fontSize: '12px',
                                outline: 'none',
                              }}
                            />
                            <button
                              onClick={() => handleSaveName(rec.id)}
                              disabled={savingName}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '5px',
                                border: 'none',
                                background: '#8b3a2b',
                                color: '#fff',
                                fontSize: '11px',
                                fontWeight: 600,
                              }}
                            >
                              保存
                            </button>
                            <button
                              onClick={cancelEditName}
                              style={{
                                padding: '3px 6px',
                                borderRadius: '5px',
                                border: '1px solid #d4cbbe',
                                background: '#fff',
                                color: '#6d665e',
                                fontSize: '11px',
                              }}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <>
                            <span style={{ fontWeight: 700, fontSize: '13.5px', color: '#1a1918' }}>{rec.name || '求测人'}</span>
                            {(isMale || isFemale) && (
                              <span
                                style={{
                                  padding: '1px 6px',
                                  borderRadius: '8px',
                                  fontSize: '10.5px',
                                  fontWeight: 600,
                                  background: isFemale ? '#fff0f6' : '#f0f7ff',
                                  color: isFemale ? '#c41d7f' : '#0958d9',
                                }}
                              >
                                {isFemale ? '女' : '男'}
                              </span>
                            )}
                            <button
                              onClick={() => startEditName(rec.id, rec.name || '')}
                              title="编辑求测人"
                              style={{ border: 'none', background: 'transparent', fontSize: '12px', padding: '2px 4px', cursor: 'pointer' }}
                            >
                              ✏️
                            </button>
                          </>
                        )}
                      </div>

                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '10px',
                          background: '#fbf0ee',
                          color: '#8b3a2b',
                          fontWeight: 700,
                          fontSize: '11.5px',
                        }}
                      >
                        {rec.qaCount} 次
                      </span>
                    </div>

                    {/* 第二行：分类 + 主题（紫微直接展示多分类标签，奇门附带具体占问事项） */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '5px', flexWrap: 'wrap' }}>
                      {(() => {
                        const entries =
                          rec.categoryCounts && Object.keys(rec.categoryCounts).length > 0
                            ? Object.entries(rec.categoryCounts)
                                .filter(([, c]) => Number(c) > 0)
                                .sort((a, b) => Number(b[1]) - Number(a[1]))
                            : [[rec.category || '其他', rec.qaCount]];
                        return entries.map(([catName, catCnt]) => (
                          <span
                            key={catName}
                            style={{
                              flexShrink: 0,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              fontSize: '10.5px',
                              fontWeight: 600,
                              background: listCategory === catName ? '#8b3a2b' : '#f5efe6',
                              color: listCategory === catName ? '#fff' : '#8b3a2b',
                              marginTop: '1px',
                            }}
                          >
                            {entries.length > 1 ? `${catName}×${catCnt}` : catName}
                          </span>
                        ));
                      })()}
                      {rec.type === 'qm' && rec.topic && (
                        <span style={{ fontWeight: 600, fontSize: '13px', color: '#1a1918', lineHeight: 1.45, wordBreak: 'break-word' }}>
                          {rec.topic}
                        </span>
                      )}
                    </div>

                    {/* 第三行：时间、局数、归属地 */}
                    <div style={{ fontSize: '11.5px', color: '#8c8275', display: 'flex', flexWrap: 'wrap', gap: '4px 10px' }}>
                      <span>🕒 {rec.createdDate}</span>
                      <span>{rec.wuxingJu}</span>
                      {loc && <span>📍 {loc}</span>}
                    </div>

                    {/* 第四行：操作按钮 */}
                    <div style={{ display: 'flex', gap: '8px', paddingTop: '4px', borderTop: '1px dashed #ebe3d6' }}>
                      <button
                        onClick={() => handleViewDetail(rec.id)}
                        style={{
                          flex: 1,
                          padding: '7px 12px',
                          borderRadius: '7px',
                          border: '1px solid #8b3a2b',
                          background: '#fbf0ee',
                          color: '#8b3a2b',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        查看盘面与明细
                      </button>
                      <button
                        onClick={() => handleDeleteRecord(rec.id, rec.name || rec.topic)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '7px',
                          border: '1px solid #e6dfd3',
                          background: '#fff',
                          color: '#8c8275',
                          fontSize: '12.5px',
                          cursor: 'pointer',
                        }}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </main>

      {/* ════════════ 问答明细查看抽屉（加宽左右分栏：左盘面信息，右问答信息） ════════════ */}
      {(selectedCase || loadingDetail) && (
        <div
          onClick={() => !loadingDetail && setSelectedCase(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(26, 25, 24, 0.48)',
            zIndex: 80,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            className="shu-drawer-panel"
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fcfbf8',
              boxShadow: '-8px 0 36px rgba(0,0,0,0.2)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* 顶部信息栏 */}
            <div
              className="shu-drawer-header"
              style={{
                background: '#fff',
                borderBottom: '1px solid #e6dfd3',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexShrink: 0,
              }}
            >
              <div>
                <div style={{ fontSize: '15.5px', fontWeight: 700, color: '#1a1918', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {selectedCase ? (
                    <>
                      <span>{selectedCase.type === 'qm' ? '🔴 奇门' : '🟣 紫微'} ·</span>
                      {editingNameId === selectedCase.id ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <input
                            type="text"
                            value={editingNameValue}
                            onChange={e => setEditingNameValue(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleSaveName(selectedCase.id);
                              if (e.key === 'Escape') cancelEditName();
                            }}
                            autoFocus
                            maxLength={40}
                            placeholder="输入求测人备注"
                            style={{
                              width: '160px',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              border: '1px solid #8b3a2b',
                              fontSize: '13.5px',
                              fontWeight: 600,
                              outline: 'none',
                            }}
                          />
                          <button
                            onClick={() => handleSaveName(selectedCase.id)}
                            disabled={savingName}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              border: 'none',
                              background: '#8b3a2b',
                              color: '#fff',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: savingName ? 'wait' : 'pointer',
                            }}
                          >
                            {savingName ? '保存中...' : '保存'}
                          </button>
                          <button
                            onClick={cancelEditName}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              border: '1px solid #d4cbbe',
                              background: '#fff',
                              color: '#6d665e',
                              fontSize: '12px',
                              cursor: 'pointer',
                            }}
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <>
                          <span>{selectedCase.name || '求测人'} ({selectedCase.gender})</span>
                          <button
                            onClick={() => startEditName(selectedCase.id, selectedCase.name || '')}
                            title="编辑求测人姓名/备注"
                            style={{
                              padding: '2px 8px',
                              borderRadius: '5px',
                              border: '1px solid #e6dfd3',
                              background: '#faf9f5',
                              color: '#8b3a2b',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            ✏️ 编辑求测人
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    '加载中...'
                  )}
                </div>
                {selectedCase && (
                  <div style={{ fontSize: '11.5px', color: '#8c8275', marginTop: '3px' }}>
                    {selectedCase.createdDate} ｜ {selectedCase.wuxingJu} ｜ {selectedCase.solarDate}
                    {formatLocation(selectedCase) ? ` ｜ 📍 ${formatLocation(selectedCase)}` : ''}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                {selectedCase && (
                  <button
                    onClick={() => downloadCaseHtml(selectedCase)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: '1px solid #d4cbbe',
                      background: '#fff',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    ⬇️ 导出 HTML
                  </button>
                )}
                <button
                  onClick={() => setSelectedCase(null)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#8b3a2b',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  关闭
                </button>
              </div>
            </div>

            {/* 移动端切换条：一键在「盘面信息」与「完整问答」间切换（桌面端隐藏） */}
            {!loadingDetail && selectedCase && (
              <div className="shu-drawer-mobile-tabs">
                <button
                  onClick={() => setMobileDrawerTab('chart')}
                  style={{
                    padding: '8px 10px',
                    borderRadius: '7px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: mobileDrawerTab === 'chart' ? '1px solid #8b3a2b' : '1px solid #e6dfd3',
                    background: mobileDrawerTab === 'chart' ? '#8b3a2b' : '#fff',
                    color: mobileDrawerTab === 'chart' ? '#fff' : '#554f47',
                  }}
                >
                  {selectedCase.type === 'qm' ? '🧭 奇门盘面' : '🔮 紫微命盘'}
                </button>
                <button
                  onClick={() => setMobileDrawerTab('chat')}
                  style={{
                    padding: '8px 10px',
                    borderRadius: '7px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: mobileDrawerTab === 'chat' ? '1px solid #8b3a2b' : '1px solid #e6dfd3',
                    background: mobileDrawerTab === 'chat' ? '#8b3a2b' : '#fff',
                    color: mobileDrawerTab === 'chat' ? '#fff' : '#554f47',
                  }}
                >
                  💬 完整问答 ({Math.max(1, (selectedCase?.messages || []).filter((m: any) => m.role === 'assistant').length)}轮)
                </button>
              </div>
            )}

            {/* 主体内容区：桌面端左右双栏，移动端按 Tab 切换 */}
            {loadingDetail ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8c8275', fontSize: '14px' }}>
                正在读取完整盘面与问答记录...
              </div>
            ) : (
              <div className="shu-drawer-body">
                {/* 左半边：完整盘面信息 */}
                <div
                  className={`shu-drawer-chart-pane${mobileDrawerTab !== 'chart' ? ' shu-drawer-pane-hidden-mobile' : ''}`}
                >
                  {selectedCase && <CaseChartPreview record={selectedCase} alwaysExpanded />}
                </div>

                {/* 右半边：问答信息 */}
                <div
                  className={`shu-drawer-chat-pane${mobileDrawerTab !== 'chat' ? ' shu-drawer-pane-hidden-mobile' : ''}`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#8b3a2b' }}>
                      💬 完整问答记录
                    </span>
                    <span style={{ fontSize: '11.5px', color: '#8c8275' }}>
                      共 {Math.max(1, (selectedCase?.messages || []).filter((m: any) => m.role === 'assistant').length)} 轮问答
                    </span>
                  </div>

                  {selectedCase?.topic && (
                    <div style={{ background: '#fbf0ee', border: '1px solid rgba(139,58,43,0.2)', borderRadius: '8px', padding: '10px 14px', fontSize: '13px', color: '#8b3a2b', fontWeight: 600 }}>
                      占问主题：{selectedCase.topic}
                    </div>
                  )}

                  {(selectedCase?.messages || []).map((msg: any, idx: number) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#8c8275', marginBottom: '4px' }}>
                        {msg.role === 'user' ? (selectedCase.name || '求测人') : (selectedCase.type === 'qm' ? '赛博奇门国手' : '紫微大师')}
                      </div>
                      <div
                        style={{
                          maxWidth: '94%',
                          background: msg.role === 'user' ? '#fbf0ee' : '#ffffff',
                          border: msg.role === 'user' ? '1px solid rgba(139,58,43,0.25)' : '1px solid #e6dfd3',
                          borderRadius: '10px',
                          padding: '12px 16px',
                          fontSize: '13px',
                          lineHeight: 1.75,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          color: '#242220',
                        }}
                      >
                        {msg.role === 'user' ? cleanCaseUserContent(msg.content || '') : (msg.content || '')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
