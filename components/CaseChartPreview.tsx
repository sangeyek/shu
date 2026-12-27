'use client';
import { useState } from 'react';

const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

// ════════════ 1. 阴盘奇门原版排盘引擎（与 qm-gemini/components/QimenBoard.tsx 完全一致） ════════════
const QIMEN_GRID_ORDER = [4, 9, 2, 3, 5, 7, 8, 1, 6];

const JIXING_MAP: Record<string, number[]> = {
  '戊': [3], '己': [2], '庚': [8], '辛': [9], '壬': [4], '癸': [4],
};
const RUMU_MAP: Record<string, number[]> = {
  '甲': [2], '乙': [6], '丙': [6], '丁': [8], '戊': [6],
  '己': [8], '庚': [8], '辛': [4], '壬': [4], '癸': [2],
};
const MENPO_MAP: Record<string, number[]> = {
  '休门': [9], '生门': [1], '伤门': [2, 8], '杜门': [2, 8],
  '景门': [6, 7], '死门': [1], '惊门': [3, 4], '开门': [3, 4],
};

function getStemHarms(stem: string | undefined, gw: number): string[] {
  if (!stem) return [];
  const harms: string[] = [];
  if (JIXING_MAP[stem]?.includes(gw)) harms.push('刑');
  if (RUMU_MAP[stem]?.includes(gw)) harms.push('墓');
  return harms;
}

function isDoorMenpo(door: string | undefined, gw: number): boolean {
  if (!door) return false;
  return MENPO_MAP[door]?.includes(gw) || false;
}

function getStemColor(stem?: string): string {
  if (!stem) return '#262626';
  if (stem.includes('甲') || stem.includes('乙')) return '#237804';
  if (stem.includes('丙') || stem.includes('丁')) return '#cf1322';
  if (stem.includes('戊') || stem.includes('己')) return '#874d00';
  if (stem.includes('庚') || stem.includes('辛')) return '#d48806';
  if (stem.includes('壬') || stem.includes('癸')) return '#096dd9';
  return '#262626';
}

function getStarColor(star?: string): string {
  if (!star) return '#595959';
  if (star.includes('英')) return '#cf1322';
  if (star.includes('蓬')) return '#096dd9';
  if (star.includes('冲') || star.includes('辅')) return '#237804';
  if (star.includes('柱') || star.includes('心')) return '#d48806';
  return '#874d00';
}

function getDoorColor(door?: string): string {
  if (!door) return '#8b3a2b';
  if (door.includes('生') || door.includes('死')) return '#874d00';
  if (door.includes('伤') || door.includes('杜')) return '#237804';
  if (door.includes('景')) return '#cf1322';
  if (door.includes('休')) return '#096dd9';
  if (door.includes('开') || door.includes('惊')) return '#d48806';
  return '#8b3a2b';
}

function QimenBoardView({ chart }: { chart: any }) {
  const { timeInfo, yinYang, ju, xunshou, xunkong, zhifuXing, zhishiMen, palaces } = chart;
  const hourRaw = timeInfo?.ganZhiHour || '';
  const hourText = hourRaw ? (hourRaw.endsWith('时') ? hourRaw : `${hourRaw}时`) : '';

  const renderStemWithHarms = (stem: string | undefined, gw: number) => {
    if (!stem) return <div />;
    const harms = getStemHarms(stem, gw);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: '15px', fontWeight: 700, color: getStemColor(stem), lineHeight: 1.1 }}>
          {stem}
        </span>
        {harms.length > 0 && (
          <span style={{ fontSize: '9px', color: '#cf1322', fontWeight: 700, lineHeight: 1, marginTop: '2px' }}>
            {harms.join('')}
          </span>
        )}
      </div>
    );
  };

  const renderDoorWithMenpo = (door: string | undefined, gw: number) => {
    if (!door) return <div style={{ textAlign: 'center', fontSize: '14px', fontWeight: 700, color: '#8b3a2b' }}>—</div>;
    const menpo = isDoorMenpo(door, gw);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: '14px', fontWeight: 700, color: getDoorColor(door), lineHeight: 1.1, letterSpacing: '0.04em' }}>
          {door}
        </span>
        {menpo && (
          <span style={{ fontSize: '9px', color: '#cf1322', fontWeight: 700, lineHeight: 1, marginTop: '2px' }}>
            迫
          </span>
        )}
      </div>
    );
  };

  return (
    <div style={{ userSelect: 'none' }}>
      {/* 盘面大纲标签（与 qm-gemini 完全一致） */}
      <div style={{ textAlign: 'center', marginBottom: '14px' }}>
        <div style={{ fontSize: '10px', letterSpacing: '0.4em', color: '#8c8275', marginBottom: '3px' }}>
          YIN PAN QI MEN DUN JIA
        </div>
        <h2 style={{ fontSize: '16px', fontWeight: 700, color: '#1a1918', margin: '0 0 6px' }}>
          {chart.input?.name ? `${chart.input.name} · ` : ''}阴盘奇门神盘
        </h2>
        <div style={{ fontSize: '12px', color: '#6d665e', display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {timeInfo && (
            <span>
              <strong>
                {timeInfo.ganZhiYear}年 {timeInfo.ganZhiMonth}月 {timeInfo.ganZhiDay}日 {hourText}
              </strong>
            </span>
          )}
          <span style={{ color: '#8b3a2b', fontWeight: 600 }}>{yinYang}遁 {ju} 局</span>
          {xunshou && <span>旬首: <strong>{xunshou}</strong></span>}
          {xunkong && <span>空亡: <strong>{xunkong}</strong></span>}
          {zhifuXing && <span>值符: <strong>{zhifuXing}</strong></span>}
          {zhishiMen && <span>值使: <strong>{zhishiMen}</strong></span>}
        </div>
      </div>

      {/* 3×3 奇门洛书九宫格（保持 1:1 正方形） */}
      <div
        style={{
          width: '100%',
          maxWidth: '440px',
          aspectRatio: '1 / 1',
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gridTemplateRows: 'repeat(3, minmax(0, 1fr))',
          gap: '6px',
          background: '#e6dfd3',
          padding: '6px',
          borderRadius: '10px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.03)',
        }}
      >
        {QIMEN_GRID_ORDER.map(gw => {
          const p = palaces?.[gw] || palaces?.[String(gw)];
          if (!p) return <div key={gw} />;

          /* ── 中五宫 ── */
          if (gw === 5) {
            return (
              <div
                key={gw}
                style={{
                  background: '#faf8f5',
                  borderRadius: '8px',
                  border: '1px solid #e2dacd',
                  padding: '10px 6px',
                  display: 'grid',
                  gridTemplateColumns: '1fr 1.35fr 1fr',
                  gridTemplateRows: '1fr 1fr 1fr',
                  alignItems: 'center',
                }}
              >
                <div /><div /><div />
                <div />
                <div style={{ textAlign: 'center', fontSize: '24px', opacity: 0.18, color: '#8b3a2b', lineHeight: 1 }}>
                  ☯
                </div>
                <div />
                <div /><div />
                <div style={{ textAlign: 'center' }}>
                  {renderStemWithHarms(p.dipan1 || p.tianpan1 || chart.zhongongGan, gw)}
                </div>
              </div>
            );
          }

          /* ── 八宫（与 qm-gemini 100% 一致的 3×3 宫内排布） ── */
          return (
            <div
              key={gw}
              style={{
                background: '#ffffff',
                borderRadius: '8px',
                border: '1px solid #e2dacd',
                padding: '10px 6px',
                display: 'grid',
                gridTemplateColumns: '1fr 1.35fr 1fr',
                gridTemplateRows: '1fr 1fr 1fr',
                alignItems: 'center',
              }}
            >
              {/* 第1行：左上暗干 ｜ 中间八神 ｜ 右上马星/空亡 */}
              <div style={{ textAlign: 'center', fontSize: '15px', fontWeight: 700, color: '#262626', lineHeight: 1.1 }}>
                {p.yingan1 || ''}
              </div>
              <div style={{ textAlign: 'center', fontSize: '14px', fontWeight: 700, color: '#b57d2a', letterSpacing: '0.04em', lineHeight: 1.1 }}>
                {p.bashen || '—'}
              </div>
              <div style={{ textAlign: 'center', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '2px' }}>
                {p.isMaxing && (
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0958d9' }}>马</span>
                )}
                {p.isKongwang && (
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#595959', lineHeight: 1 }}>○</span>
                )}
              </div>

              {/* 第2行：左中寄天盘干 ｜ 中间九星 ｜ 右中天盘干 */}
              {renderStemWithHarms(p.tianpan2, gw)}
              <div style={{ textAlign: 'center', fontSize: '14px', fontWeight: 700, color: getStarColor(p.jiuxing), letterSpacing: '0.04em', lineHeight: 1.1 }}>
                {p.jiuxing || '—'}
              </div>
              {renderStemWithHarms(p.tianpan1, gw)}

              {/* 第3行：左下寄地盘干 ｜ 中间八门 ｜ 右下地盘干 */}
              {renderStemWithHarms(p.dipan2, gw)}
              {renderDoorWithMenpo(p.bamen, gw)}
              {renderStemWithHarms(p.dipan1, gw)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ════════════ 2. 紫微斗数原版命盘（与 ziwei-gemini/components/chart/ChartBoard.tsx 完全一致） ════════════
const BRANCH_GRID_POS: Record<number, [number, number]> = {
  5: [1, 1], 6: [1, 2], 7: [1, 3], 8: [1, 4],
  4: [2, 1],                                    9: [2, 4],
  3: [3, 1],                                   10: [3, 4],
  2: [4, 1], 1: [4, 2], 0: [4, 3],            11: [4, 4],
};

const BRANCH_SVG_POS: Record<number, [number, number]> = {
  5: [12.5, 12.5], 6: [37.5, 12.5], 7: [62.5, 12.5], 8: [87.5, 12.5],
  4: [12.5, 37.5],                                      9: [87.5, 37.5],
  3: [12.5, 62.5],                                     10: [87.5, 62.5],
  2: [12.5, 87.5], 1: [37.5, 87.5], 0: [62.5, 87.5], 11: [87.5, 87.5],
};

const ZIWEI_RENDER_ORDER = [5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4];

const SIHUA_STYLES: Record<string, React.CSSProperties> = {
  '禄': { color: '#2d7a4a', background: 'rgba(45,122,74,0.09)', border: '1px solid rgba(45,122,74,0.22)' },
  '权': { color: '#1a56a8', background: 'rgba(26,86,168,0.09)', border: '1px solid rgba(26,86,168,0.22)' },
  '科': { color: '#8a7018', background: 'rgba(138,112,24,0.09)', border: '1px solid rgba(138,112,24,0.22)' },
  '忌': { color: '#a83228', background: 'rgba(168,50,40,0.09)', border: '1px solid rgba(168,50,40,0.22)' },
};

function getSanFang(branch: number): [number, number, number, number] {
  return [branch, (branch + 6) % 12, (branch + 4) % 12, (branch + 8) % 12];
}

function ZiweiBoardView({ chart }: { chart: any }) {
  const [selectedBranch, setSelectedBranch] = useState<number | null>(null);

  const palaceMap: Record<number, any> = {};
  (chart.palaces || []).forEach((p: any) => {
    palaceMap[p.branch] = p;
  });

  const currentDx = Array.isArray(chart.daXians) ? chart.daXians[chart.currentDaXianIndex] : null;
  const sanFangBranches = selectedBranch !== null ? getSanFang(selectedBranch) : null;
  const sanFangSet = sanFangBranches ? new Set(sanFangBranches) : null;

  return (
    <div style={{ userSelect: 'none' }}>
      {/* 命盘标题（与 ziwei-gemini 完全一致） */}
      <div style={{ textAlign: 'center', marginBottom: '12px' }}>
        <div style={{ fontSize: '10px', letterSpacing: '0.4em', color: '#8c8275', marginBottom: '4px' }}>
          Zi Wei Dou Shu
        </div>
        <h2 style={{ fontSize: '14px', fontWeight: 600, color: '#1a1918', letterSpacing: '0.08em', margin: 0 }}>
          {chart.birthInfo?.name ? `${chart.birthInfo.name} · ` : ''}紫薇命盘
        </h2>
      </div>

      {/* 4×4 命盘网格（保持 1:1 正方形） */}
      <div
        style={{
          width: '100%',
          maxWidth: '460px',
          aspectRatio: '1 / 1',
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gridTemplateRows: 'repeat(4, minmax(0, 1fr))',
          border: '1px solid #d4cbbe',
          borderRadius: '10px',
          overflow: 'hidden',
          position: 'relative',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          background: '#fff',
        }}
      >
        {ZIWEI_RENDER_ORDER.map(branch => {
          const [row, col] = BRANCH_GRID_POS[branch];
          const palace = palaceMap[branch];
          if (!palace) return null;

          const isSelected = selectedBranch === branch;
          const isSanFang = Boolean(sanFangSet?.has(branch) && selectedBranch !== branch);
          const ganzhi = `${STEMS[palace.stem] || ''}${BRANCHES[palace.branch] || ''}`;
          const majorStars = (palace.stars || []).filter((s: any) => s.type === 'major');
          const luckyStars = (palace.stars || []).filter((s: any) => s.type === 'lucky');
          const shaStars = (palace.stars || []).filter((s: any) => s.type === 'sha');

          let bg = '#ffffff';
          let borderColor = '#e6dfd3';
          let boxShadow = 'none';
          if (isSelected) {
            bg = 'rgba(139,58,43,0.06)';
            borderColor = 'rgba(139,58,43,0.35)';
            boxShadow = 'inset 0 0 0 1.5px rgba(139,58,43,0.35)';
          } else if (isSanFang) {
            bg = 'rgba(26,86,168,0.04)';
            borderColor = 'rgba(26,86,168,0.20)';
          } else if (palace.isCurrentDaXian || palace.isMingGong) {
            bg = 'rgba(139,58,43,0.04)';
          }

          return (
            <div
              key={branch}
              onClick={() => setSelectedBranch(isSelected ? null : branch)}
              style={{
                gridRow: row,
                gridColumn: col,
                background: bg,
                borderBottom: `1px solid ${borderColor}`,
                borderRight: `1px solid ${borderColor}`,
                boxShadow,
                padding: '5px 5px 4px',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              {/* 大限年龄（右上角） */}
              {Array.isArray(palace.daXianAge) && (
                <div
                  style={{
                    position: 'absolute',
                    top: '5px',
                    right: '5px',
                    fontSize: '8.5px',
                    fontFamily: 'monospace',
                    color: palace.isCurrentDaXian ? '#8b3a2b' : '#8c8275',
                    fontWeight: palace.isCurrentDaXian ? 600 : 400,
                  }}
                >
                  {palace.daXianAge[0]}–{palace.daXianAge[1]}
                </div>
              )}

              {/* 宫名行 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', paddingRight: '26px' }}>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 500,
                    color: palace.isMingGong ? '#8b3a2b' : palace.isShenGong ? '#1a56a8' : '#8c8275',
                  }}
                >
                  {palace.name}
                </span>
                {palace.isMingGong && (
                  <span style={{ fontSize: '8px', color: '#8b3a2b', border: '1px solid rgba(139,58,43,0.35)', padding: '0 2px', borderRadius: '2px', lineHeight: 1.5 }}>
                    命
                  </span>
                )}
                {palace.isShenGong && (
                  <span style={{ fontSize: '8px', color: '#1a56a8', border: '1px solid rgba(26,86,168,0.25)', padding: '0 2px', borderRadius: '2px', lineHeight: 1.5 }}>
                    身
                  </span>
                )}
              </div>

              {/* 干支 */}
              <div style={{ fontSize: '8.5px', fontFamily: 'monospace', color: '#8c8275', opacity: 0.75, lineHeight: 1.1 }}>
                {ganzhi}
              </div>

              {/* 主星 */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1px' }}>
                {majorStars.length === 0 && (
                  <span style={{ fontSize: '9.5px', color: '#8c8275', opacity: 0.45, fontStyle: 'italic' }}>空宫</span>
                )}
                {majorStars.map((star: any) => {
                  const brightnessColor =
                    star.brightness === 'bright' ? '#9A6210' :
                    star.brightness === 'dim' ? '#C8A870' : '#7A5218';
                  return (
                    <div key={star.name} style={{ display: 'flex', alignItems: 'center', gap: '2px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: brightnessColor, lineHeight: 1.25 }}>
                        {star.name}
                      </span>
                      {star.siHua && SIHUA_STYLES[star.siHua] && (
                        <span
                          style={{
                            ...SIHUA_STYLES[star.siHua],
                            fontSize: '8.5px',
                            fontFamily: 'monospace',
                            fontWeight: 600,
                            padding: '0px 3px',
                            borderRadius: '2px',
                            lineHeight: 1.3,
                          }}
                        >
                          {star.siHua}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 吉星 */}
              {luckyStars.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px' }}>
                  {luckyStars.map((s: any) => (
                    <span key={s.name} style={{ display: 'inline-flex', alignItems: 'center', gap: '1px', fontSize: '8.5px', color: '#1a56a8', opacity: 0.75 }}>
                      {s.name}
                      {s.siHua && SIHUA_STYLES[s.siHua] && (
                        <span style={{ ...SIHUA_STYLES[s.siHua], fontSize: '8px', padding: '0 2px', borderRadius: '2px', lineHeight: 1.2 }}>
                          {s.siHua}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {/* 煞星 */}
              {shaStars.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px' }}>
                  {shaStars.map((s: any) => (
                    <span key={s.name} style={{ fontSize: '8.5px', color: '#a83228', opacity: 0.7 }}>{s.name}</span>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {/* 中央信息区（与 ziwei-gemini 完全一致） */}
        <div
          style={{
            gridRow: '2 / 4',
            gridColumn: '2 / 4',
            background: '#faf9f5',
            borderLeft: '1px solid #e6dfd3',
            borderRight: '1px solid #e6dfd3',
            borderBottom: '1px solid #e6dfd3',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '12px',
          }}
        >
          <div style={{ fontSize: '26px', color: '#8b3a2b', opacity: 0.15, lineHeight: 1 }}>☯</div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '9px', letterSpacing: '0.2em', color: '#8b3a2b', opacity: 0.6, marginBottom: '3px' }}>
              紫薇斗数
            </div>
            <div style={{ fontSize: '10px', color: '#554f47', lineHeight: 1.65 }}>
              <div>命宫 <span style={{ color: '#8b3a2b', fontWeight: 500 }}>{BRANCHES[chart.mingGongBranch]}</span></div>
              <div>身宫 <span style={{ color: '#1a56a8', fontWeight: 500 }}>{BRANCHES[chart.shenGongBranch]}</span></div>
              <div style={{ fontSize: '9px', color: '#8c8275', marginTop: '2px' }}>{chart.wuxingJuName}</div>
            </div>
          </div>
          {currentDx && (
            <div
              style={{
                border: '1px solid rgba(139,58,43,0.3)',
                borderRadius: '6px',
                padding: '5px 10px',
                textAlign: 'center',
                background: '#fbf0ee',
              }}
            >
              <div style={{ fontSize: '8px', color: '#8b3a2b', opacity: 0.75, marginBottom: '1px' }}>当前大限</div>
              <div style={{ fontSize: '12px', color: '#8b3a2b', fontWeight: 700, fontFamily: 'monospace' }}>
                {currentDx.startAge}–{currentDx.endAge}岁
              </div>
              <div style={{ fontSize: '8.5px', color: '#8b3a2b', opacity: 0.7 }}>{currentDx.palaceName}</div>
            </div>
          )}
          {chart.lunarInfo && (
            <div style={{ fontSize: '8.5px', color: '#8c8275', textAlign: 'center', fontFamily: 'monospace', lineHeight: 1.5 }}>
              {chart.lunarInfo.lunarYear}·{chart.lunarInfo.isLeapMonth ? '闰' : ''}{chart.lunarInfo.lunarMonth}月·{chart.lunarInfo.lunarDay}日
            </div>
          )}
        </div>

        {/* 三方四正 SVG 连线层 */}
        {sanFangBranches && (
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10 }}>
            <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
              {(() => {
                const [b0, b1, b2, b3] = sanFangBranches;
                const p0 = BRANCH_SVG_POS[b0];
                const p1 = BRANCH_SVG_POS[b1];
                const p2 = BRANCH_SVG_POS[b2];
                const p3 = BRANCH_SVG_POS[b3];
                const stroke = 'rgba(26,86,168,0.45)';
                return (
                  <>
                    <line x1={`${p0[0]}%`} y1={`${p0[1]}%`} x2={`${p1[0]}%`} y2={`${p1[1]}%`} stroke={stroke} strokeWidth="1.5" strokeDasharray="5,4" strokeLinecap="round" />
                    <line x1={`${p0[0]}%`} y1={`${p0[1]}%`} x2={`${p2[0]}%`} y2={`${p2[1]}%`} stroke={stroke} strokeWidth="1.5" strokeDasharray="5,4" strokeLinecap="round" />
                    <line x1={`${p2[0]}%`} y1={`${p2[1]}%`} x2={`${p3[0]}%`} y2={`${p3[1]}%`} stroke={stroke} strokeWidth="1.5" strokeDasharray="5,4" strokeLinecap="round" />
                    <line x1={`${p3[0]}%`} y1={`${p3[1]}%`} x2={`${p0[0]}%`} y2={`${p0[1]}%`} stroke={stroke} strokeWidth="1.5" strokeDasharray="5,4" strokeLinecap="round" />
                    {[p0, p1, p2, p3].map((pt, i) => (
                      <circle key={i} cx={`${pt[0]}%`} cy={`${pt[1]}%`} r="3" fill={i === 0 ? 'rgba(26,86,168,0.75)' : 'rgba(26,86,168,0.35)'} />
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        )}
      </div>

      {/* 图例 */}
      <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
        {[
          { label: '化禄', c: '#2d7a4a' },
          { label: '化权', c: '#1a56a8' },
          { label: '化科', c: '#8a7018' },
          { label: '化忌', c: '#a83228' },
        ].map(({ label, c }) => (
          <span key={label} style={{ fontSize: '10px', color: c, display: 'flex', alignItems: 'center', gap: '3px' }}>
            <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: c, display: 'inline-block' }} />
            {label}
          </span>
        ))}
        <span style={{ fontSize: '10px', color: '#8c8275' }}>· 点击宫位查看三方四正</span>
      </div>
    </div>
  );
}

export default function CaseChartPreview({
  record,
}: {
  record: any;
  alwaysExpanded?: boolean;
}) {
  if (!record) return null;

  const isQm = record.type === 'qm' || String(record.key || '').startsWith('case_qm_');
  const chart = record.chart;

  if (!chart) {
    return (
      <div style={{ background: '#fff', border: '1px solid #e6dfd3', borderRadius: '10px', padding: '24px', textAlign: 'center', color: '#8c8275', fontSize: '12.5px' }}>
        该历史记录未包含完整排盘数据
      </div>
    );
  }

  return (
    <div className="shu-chart-card">
      {isQm ? <QimenBoardView chart={chart} /> : <ZiweiBoardView chart={chart} />}
    </div>
  );
}
