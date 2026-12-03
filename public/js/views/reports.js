import { icon } from '../icons.js';
import { emptyState } from '../ui.js';
import {
  getState,
  applicationById,
  candidateById,
  jobById,
  getJobHiredCount,
  getJobDraftCandidatesCount,
} from '../store.js';
import {
  esc,
  formatDate,
  formatDateInput,
  lastMonths,
  monthKey,
  pct,
  avg,
  stageLabel,
  stageIndex,
  sum,
  downloadText,
  stampForFile,
  toCSV,
} from '../utils.js';
import { PIPELINE } from '../data.js';

let range = '90';

const RANGES = {
  month: { label: '本月', days: null },
  '90': { label: '近 90 天', days: 90 },
  year: { label: '今年', days: null },
  all: { label: '全部', days: null },
};

function rangeBounds(key) {
  const now = new Date();
  if (key === 'month') return { start: new Date(now.getFullYear(), now.getMonth(), 1), label: `${now.getMonth() + 1} 月` };
  if (key === '90') {
    const start = new Date(now);
    start.setDate(start.getDate() - 90);
    start.setHours(0, 0, 0, 0);
    return { start, label: '近 90 天' };
  }
  if (key === 'year') return { start: new Date(now.getFullYear(), 0, 1), label: `${now.getFullYear()} 年` };
  return { start: new Date(2000, 0, 1), label: '全部时间' };
}

function inRange(dateValue, start) {
  return dateValue && new Date(dateValue) >= start;
}

export function render() {
  const state = getState();
  const { start, label } = rangeBounds(range);
  const appsInRange = state.applications.filter((app) => inRange(app.appliedAt, start));
  const hiredInRange = state.applications.filter((app) => app.hiredAt && inRange(app.hiredAt, start));
  const candidatesInRange = state.candidates.filter((candidate) => inRange(candidate.createdAt, start));
  const offersInRange = state.offers.filter((offer) => inRange(offer.createdAt, start));
  const decidedOffers = offersInRange.filter((offer) => ['已接受', '已入职', '已拒绝'].includes(offer.status));
  const acceptedOffers = decidedOffers.filter((offer) => ['已接受', '已入职'].includes(offer.status));
  const acceptance = decidedOffers.length ? pct(acceptedOffers.length, decidedOffers.length) : 0;
  const cycleDays = hiredInRange.length
    ? Math.round(
        avg(hiredInRange, (app) => (new Date(app.hiredAt) - new Date(app.appliedAt)) / 86400000)
      )
    : null;

  const reached = PIPELINE.map((stage, index) => {
    return appsInRange.filter((app) => {
      const historyIndexes = (app.stageHistory || []).map((item) => stageIndex(item.stage));
      const maxIndex = Math.max(stageIndex(app.stage), ...historyIndexes);
      return maxIndex >= index && app.status !== 'withdrawn';
    }).length;
  });
  const base = reached[0] || 0;
  const funnelRows = PIPELINE.map((stage, index) => {
    const count = reached[index];
    const width = base ? Math.max(2, (count / base) * 100) : 0;
    return `<div class="report-funnel-row">
      <span class="funnel-name">${esc(stage.label)}</span>
      <div class="report-funnel-track"><div class="report-funnel-fill" style="width:${width}%;background:${stage.color}"></div></div>
      <span class="report-funnel-count">${count}</span>
    </div>`;
  }).join('');

  const months = lastMonths(6);
  const trend = months.map((month) => {
    const added = state.candidates.filter((candidate) => monthKey(candidate.createdAt) === month.key).length;
    const hires = state.applications.filter((app) => app.hiredAt && monthKey(app.hiredAt) === month.key).length;
    return { ...month, added, hires };
  });
  const maxTrend = Math.max(1, ...trend.map((item) => Math.max(item.added, item.hires)));
  const hasTrend = trend.some((item) => item.added > 0 || item.hires > 0);
  const trendBars = trend
    .map(
      (item) => `<div class="trend-column">
        <div class="trend-bars">
          <div class="trend-bar applicant" style="height:${Math.max(3, (item.added / maxTrend) * 130)}px" data-value="${item.added} 位新增"></div>
          <div class="trend-bar hire" style="height:${Math.max(3, (item.hires / maxTrend) * 130)}px" data-value="${item.hires} 人入职"></div>
        </div>
        <span class="trend-label">${esc(item.label)}</span>
      </div>`
    )
    .join('');

  // 来源表现
  const sourceMap = new Map();
  for (const app of appsInRange) {
    const source = app.source || '其他';
    if (!sourceMap.has(source)) {
      sourceMap.set(source, { source, total: 0, interview: 0, offer: 0, hired: 0 });
    }
    const item = sourceMap.get(source);
    item.total += 1;
    const maxIndex = Math.max(...(app.stageHistory || []).map((history) => stageIndex(history.stage)), stageIndex(app.stage));
    if (maxIndex >= 2) item.interview += 1;
    if (maxIndex >= 5 || state.offers.some((offer) => offer.applicationId === app.id)) item.offer += 1;
    if (app.status === 'hired') item.hired += 1;
  }
  const sources = [...sourceMap.values()].sort((a, b) => b.hired - a.hired || b.interview - a.interview || b.total - a.total);
  const maxSource = Math.max(1, ...sources.map((item) => item.total));
  const sourceRows = sources
    .map(
      (item) => `<div class="source-report-row">
        <span class="source-report-name">${esc(item.source)}</span>
        <div class="source-report-track"><div class="source-report-fill" style="width:${Math.round((item.total / maxSource) * 100)}%"></div></div>
        <span class="source-report-value">${item.total}</span>
        <span class="source-report-rate">${item.interview ? pct(item.interview, item.total) : 0}%</span>
      </div>`
    )
    .join('');

  // 阶段用时
  const durations = Object.fromEntries(PIPELINE.map((stage) => [stage.key, []]));
  for (const app of appsInRange) {
    const history = [...(app.stageHistory || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
    for (let i = 1; i < history.length; i += 1) {
      const days = (new Date(history[i].at) - new Date(history[i - 1].at)) / 86400000;
      if (days >= 0 && days < 365) (durations[history[i].stage] || []).push(days);
    }
  }
  const durationRows = PIPELINE.filter((stage) => stage.key !== 'hired').map((stage) => ({
    stage,
    days: durations[stage.key]?.length ? avg(durations[stage.key]) : null,
    sample: durations[stage.key]?.length || 0,
  })).filter((item) => item.days !== null && item.sample > 0);
  const maxDuration = Math.max(1, ...durationRows.map((item) => item.days));
  const slowest = [...durationRows].sort((a, b) => b.days - a.days)[0];

  // 职位表现
  const jobs = [...state.jobs]
    .map((job) => {
      const apps = state.applications.filter((app) => app.jobId === job.id);
      const hired = apps.filter((app) => app.status === 'hired').length;
      const active = apps.filter((app) => app.status === 'active' && app.stage !== 'hired').length;
      const offers = state.offers.filter((offer) => apps.some((app) => app.id === offer.applicationId) && !['已拒绝'].includes(offer.status)).length;
      return { job, total: apps.length, hired, active, offers };
    })
    .sort((a, b) => {
      if (a.job.status !== b.job.status) return a.job.status === '招聘中' ? -1 : 1;
      return b.hired - a.hired || b.active - a.active;
    });
  const jobRows = jobs
    .filter((row) => row.total > 0 || row.job.status === '招聘中')
    .map((row) => {
      const percent = row.job.headcount ? Math.min(100, Math.round((row.hired / row.job.headcount) * 100)) : 0;
      return `<tr>
        <td><div style="font-weight:600">${esc(row.job.title)}</div><div class="muted small">${esc(row.job.department || '')} · ${esc(row.job.location || '')}</div></td>
        <td>${row.job.headcount}</td>
        <td>${row.active}</td>
        <td>${row.offers}</td>
        <td>${row.hired}</td>
        <td class="bar-cell"><div class="job-perf-bar"><div class="progress"><span style="width:${percent}%"></span></div><span>${row.hired}/${row.job.headcount}</span></div></td>
      </tr>`;
    })
    .join('');

  const bestSource = [...sources].sort((a, b) => pct(b.interview, b.total) - pct(a.interview, a.total))[0];
  const insights = [];
  if (bestSource && bestSource.total >= 2) {
    insights.push({
      icon: 'trending',
      text: `<strong>${esc(bestSource.source)}</strong> 的面试转化率最高，达到 ${pct(bestSource.interview, bestSource.total)}%。可以继续加深这个渠道的投入。`,
    });
  }
  if (slowest) {
    insights.push({
      icon: 'clock',
      text: `流程中平均耗时最长的是<strong>「${esc(slowest.stage.label)}」</strong>，平均 ${slowest.days.toFixed(1)} 天。这里是当前最值得优化的环节。`,
    });
  }
  if (decidedOffers.length) {
    insights.push({
      icon: 'award',
      text: `本周期共有 ${decidedOffers.length} 份 Offer 有了明确结果，接受率为 <strong>${acceptance}%</strong>${acceptance < 80 ? '，建议提前了解候选人的其他机会与决策因素。' : '，薪酬与沟通节奏较为健康。'}`,
    });
  }
  if (!insights.length) {
    insights.push({ icon: 'sparkles', text: '当有更多流程数据后，这里会自动生成渠道、效率和 Offer 接受率的洞察。' });
  }

  const html = `
    <div class="view reports-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">INSIGHTS</div>
          <h1>数据报表</h1>
          <p class="subtitle">不为了报表而报表。用数据找到招聘中最值得改进的那一个环节。</p>
        </div>
        <div class="page-head-actions">
          <div class="segmented">
            ${Object.entries(RANGES)
              .map(
                ([key, item]) =>
                  `<button class="segment ${range === key ? 'is-active' : ''}" type="button" data-range="${key}">${item.label}</button>`
              )
              .join('')}
          </div>
          <button class="btn btn-secondary" type="button" data-export-report>${icon('download', 14)} 导出报表</button>
        </div>
      </header>

      <div class="report-kpis">
        <div class="report-kpi">
          <div class="report-kpi-label">新增候选人 <span class="icon">${icon('users', 14)}</span></div>
          <div class="report-kpi-value">${candidatesInRange.length}<small>位</small></div>
          <div class="report-kpi-foot">${label} · 当前人才库 ${state.candidates.length} 位</div>
        </div>
        <div class="report-kpi">
          <div class="report-kpi-label">成功入职 <span class="icon">${icon('door', 14)}</span></div>
          <div class="report-kpi-value">${hiredInRange.length}<small>人</small></div>
          <div class="report-kpi-foot">${label} · 正在流程中 ${state.applications.filter((app) => app.status === 'active' && app.stage !== 'hired').length} 人</div>
        </div>
        <div class="report-kpi">
          <div class="report-kpi-label">Offer 接受率 <span class="icon">${icon('file-check', 14)}</span></div>
          <div class="report-kpi-value">${decidedOffers.length ? `${acceptance}<small>%</small>` : '—'}</div>
          <div class="report-kpi-foot">基于 ${decidedOffers.length || 0} 份有结果的 Offer</div>
        </div>
        <div class="report-kpi">
          <div class="report-kpi-label">平均招聘周期 <span class="icon">${icon('clock', 14)}</span></div>
          <div class="report-kpi-value">${cycleDays !== null ? `${cycleDays}<small>天</small>` : '—'}</div>
          <div class="report-kpi-foot">从加入流程到正式入职</div>
        </div>
      </div>

      <div class="report-grid">
        <section class="panel report-span-7">
          <div class="panel-head"><div><h2>招聘节奏</h2><p>近 6 个月的新增候选人与入职人数</p></div></div>
          <div class="panel-body">
            ${
              hasTrend
                ? `<div class="trend-chart">${trendBars}</div>
                  <div class="trend-legend">
                    <span><i style="background:#c5d3c8"></i>新增候选人</span>
                    <span><i style="background:var(--coral)"></i>入职</span>
                  </div>`
                : emptyState('chart', '暂无趋势数据', '添加候选人并推进流程后，这里会显示近 6 个月的招聘节奏。')
            }
          </div>
        </section>

        <section class="panel report-span-5">
          <div class="panel-head"><div><h2>招聘漏斗</h2><p>${esc(label)}各阶段累计到达人数</p></div></div>
          <div class="panel-body">
            ${base ? `<div class="report-funnel">${funnelRows}</div><div class="funnel-foot"><span>进入流程 ${base} 人</span><span>Offer 转化率 ${pct(reached[5], base)}%</span></div>` : emptyState('chart', '暂无漏斗数据', '在当前时间范围内还没有候选人进入流程。')}
          </div>
        </section>

        <section class="panel report-span-7">
          <div class="panel-head"><div><h2>渠道表现</h2><p>不只是看简历量，更要看能否走到面试与入职</p></div><span class="badge badge-gray">${sources.length} 个渠道</span></div>
          <div class="panel-body">
            ${
              sources.length
                ? `<div class="source-report-head"><span>渠道</span><span>简历量</span><span>面试率</span></div>${sourceRows}`
                : emptyState('chart', '暂无渠道数据', '添加候选人后，这里会自动评估各渠道的转化质量。')
            }
          </div>
        </section>

        <section class="panel report-span-5">
          <div class="panel-head"><div><h2>阶段用时</h2><p>转换到各阶段平均花了多久</p></div></div>
          <div class="panel-body">
            ${
              durationRows.length
                ? `<div class="duration-list">${durationRows
                    .map(
                      (item) => `<div class="duration-row">
                        <span class="duration-name">${esc(item.stage.short)}</span>
                        <div class="duration-track"><span style="width:${Math.max(4, (item.days / maxDuration) * 100)}%;background:${item.stage.color}"></span></div>
                        <strong>${item.days.toFixed(1)}<small>天</small></strong>
                      </div>`
                    )
                    .join('')}</div><div class="source-note">${icon('info', 12)} 仅统计已完成阶段转换的记录，当前未完成阶段不计入。</div>`
                : emptyState('clock', '还没有足够的阶段数据', '随着流程推进，这里会显示每个阶段的平均停留时间。')
            }
          </div>
        </section>

        <section class="panel report-span-12">
          <div class="panel-head"><div><h2>职位进展</h2><p>每个职位的 HC、流程与入职完成情况</p></div><button class="text-link-with-arrow" type="button" data-go-jobs>职位管理 ${icon('arrow-right', 12)}</button></div>
          <div class="panel-body">
            ${
              jobRows
                ? `<table class="job-performance-table"><thead><tr><th>职位</th><th>HC</th><th>流程中</th><th>Offer</th><th>已入职</th><th>完成进度</th></tr></thead><tbody>${jobRows}</tbody></table>`
                : emptyState('briefcase', '还没有职位数据', '创建职位并加入候选人后，这里会显示每个职位的进展。')
            }
          </div>
        </section>

        <section class="panel report-span-12">
          <div class="panel-head"><div><h2>数据洞察</h2><p>基于当前数据自动生成的观察</p></div></div>
          <div class="panel-body">
            <div class="insight-list">
              ${insights
                .map(
                  (insight) => `<div class="insight"><span class="insight-icon">${icon(insight.icon, 12)}</span><p>${insight.text}</p></div>`
                )
                .join('')}
            </div>
          </div>
        </section>
      </div>
      <div class="table-foot">
        <span>统计口径：${esc(label)}加入流程的候选人；入职按实际入职时间统计。</span>
        <span>最后更新 ${esc(formatDate(new Date()))}</span>
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        range = btn.dataset.range;
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelector('[data-export-report]')?.addEventListener('click', () => {
      exportReport({ label, candidatesInRange, hiredInRange, decidedOffers, acceptance, cycleDays, reached, sources });
    });
    root.querySelector('[data-go-jobs]')?.addEventListener('click', () => {
      location.hash = '#/jobs';
    });
  }

  return { html, mount };
}

function exportReport({ label, candidatesInRange, hiredInRange, decidedOffers, acceptance, cycleDays, reached, sources }) {
  const lines = [
    ['拾才招聘数据报表', label],
    ['导出时间', new Date().toLocaleString('zh-CN')],
    [],
    ['核心指标', '数值'],
    ['新增候选人', candidatesInRange.length],
    ['成功入职', hiredInRange.length],
    ['Offer 接受率', decidedOffers.length ? `${acceptance}%` : '—'],
    ['平均招聘周期', cycleDays !== null ? `${cycleDays} 天` : '—'],
    [],
    ['招聘漏斗', '人数'],
    ...PIPELINE.map((stage, index) => [stage.label, reached[index]]),
    [],
    ['渠道表现', '简历量', '进入面试', 'Offer', '入职'],
    ...sources.map((source) => [source.source, source.total, source.interview, source.offer, source.hired]),
  ];
  const csv = lines.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  downloadText(`拾才-招聘报表-${stampForFile()}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
}
