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
  if (raw.startsWith('请重点分析【')) {
    const m = raw.match(/请重点分析【(.*?)】/);
    if (m) return `请重点分析【${m[1]}】的宫位格局与星曜影响。`;
  }
  if (raw.startsWith('请分析【')) {
    const m = raw.match(/请分析【(.*?)】/);
    if (m) return `请深入分析【${m[1]}】的作用与影响。`;
  }
  return raw;
}

function formatTimestampForFilename(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  return `${year}-${month}-${day}-${hours}${minutes}${seconds}`;
}

export function downloadCaseHtml(record: any): void {
  const isQm = record.type === 'qm' || (record.key && record.key.startsWith('case_qm_'));
  const userName = record.name || '求测人';
  const masterTitle = isQm ? '赛博奇门国手' : '紫微大师 · 倪海夏体系';
  const prefix = isQm ? '阴盘奇门全案' : '紫微命盘全案';
  const fileName = `${prefix}_${userName}_${formatTimestampForFilename()}.html`;

  const messagesHtml = (record.messages || []).map((m: any) => {
    const isUser = m.role === 'user';
    if (isUser) {
      return `
        <div class="chat-row chat-right">
          <div class="bubble-wrap bubble-user-wrap">
            <span class="chat-name">${userName}</span>
            <div class="chat-bubble chat-bubble-user">
              ${cleanCaseUserContent(m.content || '')}
            </div>
          </div>
          <div class="chat-avatar chat-avatar-user">👤</div>
        </div>
      `;
    }
    let feedbackHtml = '';
    if (m.feedback === 'accurate') {
      feedbackHtml = `<div class="chat-feedback feedback-accurate">👍 求测人反馈：准</div>`;
    } else if (m.feedback === 'inaccurate') {
      feedbackHtml = `<div class="chat-feedback feedback-inaccurate">👎 求测人反馈：不准</div>`;
    }

    let notesHtml = '';
    if (m.notes) {
      notesHtml = `<div class="chat-msg-notes">📝 <strong>大师批注：</strong>${m.notes}</div>`;
    }

    return `
      <div class="chat-row chat-left">
        <div class="chat-avatar chat-avatar-master">☯</div>
        <div class="bubble-wrap bubble-master-wrap">
          <span class="chat-name">${masterTitle}</span>
          <div class="chat-bubble chat-bubble-master">
            ${m.content || ''}
            ${feedbackHtml}
            ${notesHtml}
          </div>
        </div>
      </div>
    `;
  }).join('\n');

  const fullHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${prefix} - ${userName}</title>
  <style>
    body { background: #fcfbf8; color: #242220; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif; padding: 24px; line-height: 1.6; }
    .container { max-width: 860px; margin: 0 auto; }
    .card { background: #fff; border: 1px solid #e6dfd3; border-radius: 12px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(0,0,0,0.02); }
    .title { font-size: 22px; font-weight: 700; color: #8b3a2b; text-align: center; margin-bottom: 8px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; }
    
    .conversation-stream { display: flex; flex-direction: column; gap: 20px; }
    .chat-row { display: flex; align-items: flex-start; gap: 12px; }
    .chat-left { justify-content: flex-start; }
    .chat-right { justify-content: flex-end; }
    .chat-avatar {
      width: 34px; height: 34px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font-size: 15px; flex-shrink: 0;
    }
    .chat-avatar-master { background: #8b3a2b; color: #fff; box-shadow: 0 2px 6px rgba(139,58,43,0.25); }
    .chat-avatar-user { background: #f0eae1; color: #6d665e; border: 1px solid #d4cbbe; }
    .bubble-wrap { display: flex; flex-direction: column; max-width: 82%; }
    .bubble-master-wrap { align-items: flex-start; }
    .bubble-user-wrap { align-items: flex-end; }
    .chat-name { font-size: 11px; color: #8c8275; margin-bottom: 4px; letter-spacing: 0.04em; }
    .chat-bubble { font-size: 13.5px; line-height: 1.75; padding: 12px 16px; word-break: break-word; white-space: pre-wrap; }
    .chat-bubble-master { background: #ffffff; border: 1px solid #e6dfd3; border-radius: 4px 16px 16px 16px; color: #242220; box-shadow: 0 2px 6px rgba(0,0,0,0.02); }
    .chat-bubble-user { background: #fbf0ee; border: 1px solid rgba(139, 58, 43, 0.25); border-radius: 16px 4px 16px 16px; color: #1a1918; box-shadow: 0 1px 3px rgba(0,0,0,0.02); }
    .chat-feedback { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #e6dfd3; font-size: 11px; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; }
    .feedback-accurate { color: #389e0d; }
    .feedback-inaccurate { color: #cf1322; }
    .chat-msg-notes { margin-top: 8px; padding: 6px 10px; background: #fffbe6; border-left: 3px solid #d48806; border-radius: 0 4px 4px 0; font-size: 11.5px; color: #874d00; line-height: 1.5; }
    .notes-box { background: #fffbe6; border-left: 4px solid #faad14; padding: 14px 18px; border-radius: 0 8px 8px 0; margin-top: 16px; font-size: 13px; line-height: 1.7; color: #874d00; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <div class="title">☯ ${prefix}档案</div>
      <div style="text-align: center; font-size: 12px; color: #8c8275; margin-bottom: 16px;">
        归档时间: ${record.createdDate || '-'} &nbsp;|&nbsp; 案例ID: ${record.id || '-'}
      </div>
      <div class="grid">
        <div>姓名：<strong>${record.name}</strong></div>
        <div>性别：<strong>${record.gender}</strong></div>
        <div>公历：<strong>${record.solarDate || '-'}</strong></div>
        <div>农历：<strong>${record.lunarDate || '-'}</strong></div>
        <div>局数：<strong>${record.wuxingJu || '-'}</strong></div>
        <div>主题：<strong>${record.topic || record.question || '-'}</strong></div>
      </div>
      ${record.notes ? `
        <div class="notes-box">
          <strong>📝 大师批注与调优复盘：</strong><br />
          ${record.notes}
        </div>
      ` : ''}
    </div>

    <div class="card">
      <h3 style="font-size: 16px; font-weight: 700; color: #8b3a2b; margin-bottom: 20px;">全案推演与问答记录</h3>
      <div class="conversation-stream">
        ${messagesHtml || '<div style="text-align: center; color: #8c8275;">暂无问答流</div>'}
      </div>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
