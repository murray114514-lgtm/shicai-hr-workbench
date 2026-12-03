import { icon } from '../icons.js';
import {
  avatar,
  badge,
  stageBadge,
  emptyState,
  openModal,
  toast,
  formField,
} from '../ui.js';
import {
  getState,
  getApplicationsForCandidate,
  candidateById,
  importCandidates,
} from '../store.js';
import {
  esc,
  relativeTime,
  stageLabel,
  formatDate,
  pct,
  downloadText,
  stampForFile,
  parseCSV,
  toCSV,
} from '../utils.js';
import { PIPELINE, SOURCES, STAGE_LABELS } from '../data.js';
import { openCandidateForm, go } from '../actions.js';
import { openCandidateDetail } from './candidate-detail.js';

let statusFilter = 'all';

function summarize(candidate) {
  const apps = getApplicationsForCandidate(candidate.id);
  const activeApps = apps.filter((app) => app.status === 'active');
  const hiredApps = apps.filter((app) => app.status === 'hired');
  const rejectedApps = apps.filter((app) => app.status === 'rejected');
  const primary = activeApps[0] || hiredApps[0] || rejectedApps[0] || apps[0] || null;
  const category = activeApps.length ? 'active' : hiredApps.length ? 'hired' : 'pool';
  const lastTouched = apps.reduce(
    (latest, app) => (new Date(app.updatedAt) > new Date(latest) ? app.updatedAt : latest),
    candidate.lastContactAt || candidate.createdAt
  );
  return { apps, activeApps, hiredApps, rejectedApps, primary, category, lastTouched };
}

export function render({ params }) {
  const state = getState();
  const queryId = params.get('id');
  const candidates = [...state.candidates].sort((a, b) => {
    const sa = summarize(a);
    const sb = summarize(b);
    const weight = { active: 0, hired: 1, pool: 2 };
    if (weight[sa.category] !== weight[sb.category]) return weight[sa.category] - weight[sb.category];
    return new Date(sb.lastTouched) - new Date(sa.lastTouched);
  });
  const counts = candidates.reduce(
    (acc, candidate) => {
      const { category } = summarize(candidate);
      acc.all += 1;
      acc[category] += 1;
      return acc;
    },
    { all: 0, active: 0, pool: 0, hired: 0 }
  );
  const jobs = state.jobs;
  const activeJobs = jobs.filter((job) => job.status === '招聘中');
  const stageOptions = PIPELINE.map((stage) => ({ key: stage.key, label: stage.label }));

  const html = `
    <div class="view candidates-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">TALENT POOL</div>
          <h1>候选人库</h1>
          <p class="subtitle">把每一位聊过的人都好好记下来。今天不合适的人，可能是下个岗位的正确答案。</p>
        </div>
        <div class="page-head-actions">
          <button class="btn btn-secondary" type="button" data-import>${icon('upload', 14)} 导入 CSV</button>
          <button class="btn btn-secondary" type="button" data-export>${icon('download', 14)} 导出</button>
          <button class="btn btn-primary" type="button" data-add-candidate>${icon('user-plus', 15)} 添加候选人</button>
        </div>
      </header>

      <div class="candidate-insight-row">
        <div class="candidate-insight"><span>人才库总数</span><strong>${counts.all}</strong><small>位候选人</small></div>
        <div class="candidate-insight"><span>正在流程中</span><strong>${counts.active}</strong><small>位 · ${pct(counts.active, counts.all)}%</small></div>
        <div class="candidate-insight"><span>人才库沉淀</span><strong>${counts.pool}</strong><small>位可再次激活</small></div>
        <div class="candidate-insight"><span>已入职</span><strong>${counts.hired}</strong><small>位 · 恭喜</small></div>
      </div>

      <div class="table-toolbar candidate-toolbar">
        <div class="segmented" id="candidate-status-filter">
          ${[
            ['all', '全部', counts.all],
            ['active', '流程中', counts.active],
            ['pool', '人才库', counts.pool],
            ['hired', '已入职', counts.hired],
          ]
            .map(
              ([value, label, count]) =>
                `<button class="segment ${value === statusFilter ? 'is-active' : ''}" type="button" data-category-filter="${value}">${label}<span>${count}</span></button>`
            )
            .join('')}
        </div>
        <div class="spacer"></div>
        <div class="search-box">
          ${icon('search', 14)}
          <input type="search" id="candidate-search" placeholder="搜索姓名、公司、技能…" autocomplete="off" />
        </div>
        <select class="select-sm" id="candidate-job-filter" aria-label="按意向职位筛选">
          <option value="">全部职位</option>
          ${jobs.map((job) => `<option value="${esc(job.id)}">${esc(job.title)}</option>`).join('')}
        </select>
        <select class="select-sm" id="candidate-stage-filter" aria-label="按阶段筛选">
          <option value="">全部阶段</option>
          ${stageOptions.map((stage) => `<option value="${esc(stage.key)}">${esc(stage.label)}</option>`).join('')}
        </select>
        <select class="select-sm" id="candidate-source-filter" aria-label="按来源筛选">
          <option value="">全部来源</option>
          ${[...new Set(candidates.map((candidate) => candidate.source).filter(Boolean))]
            .map((source) => `<option value="${esc(source)}">${esc(source)}</option>`)
            .join('')}
        </select>
      </div>

      ${
        candidates.length
          ? `<div class="table-wrap" id="candidate-table-wrap">
              <table class="data-table candidate-table">
                <thead>
                  <tr>
                    <th>候选人</th>
                    <th>意向职位</th>
                    <th>当前阶段</th>
                    <th>联系方式</th>
                    <th>来源</th>
                    <th>最近更新</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${candidates.map((candidate) => candidateRow(candidate)).join('')}
                </tbody>
              </table>
            </div>
            <div id="candidate-no-results" hidden>${emptyState('search', '没有匹配的候选人', '换个关键词，或调整筛选条件再试试。')}</div>`
          : emptyState(
              'users',
              '人才库还是空的',
              '从添加第一位候选人开始。你也可以用 CSV 一次导入多人，方便迁移现有数据。',
              `<div style="display:flex;gap:7px;justify-content:center;flex-wrap:wrap"><button class="btn btn-primary" type="button" data-add-candidate>${icon(
                'user-plus',
                15
              )} 添加候选人</button><button class="btn btn-secondary" type="button" data-import>${icon(
                'upload',
                14
              )} 导入 CSV</button></div>`
            )
      }
      <div class="table-foot">
        <span>显示 <strong id="candidate-visible-count">${candidates.length}</strong> 位候选人</span>
        <span>候选人信息与附件只保存在本机</span>
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-add-candidate]').forEach((btn) =>
      btn.addEventListener('click', () => openCandidateForm())
    );
    root.querySelectorAll('[data-import]').forEach((btn) =>
      btn.addEventListener('click', () => openImportModal())
    );
    root.querySelectorAll('[data-export]').forEach((btn) =>
      btn.addEventListener('click', () => exportCandidatesCSV()))
    ;
    const search = root.querySelector('#candidate-search');
    const jobFilter = root.querySelector('#candidate-job-filter');
    const stageFilter = root.querySelector('#candidate-stage-filter');
    const sourceFilter = root.querySelector('#candidate-source-filter');

    const applyFilter = () => {
      const q = (search?.value || '').trim().toLowerCase();
      const job = jobFilter?.value || '';
      const stage = stageFilter?.value || '';
      const source = sourceFilter?.value || '';
      let visible = 0;
      root.querySelectorAll('[data-candidate-row]').forEach((row) => {
        const matchCategory = statusFilter === 'all' || row.dataset.category === statusFilter;
        const matchSearch = !q || (row.dataset.search || '').includes(q);
        const matchJob = !job || (row.dataset.jobs || '').split(' ').includes(job);
        const matchStage = !stage || (row.dataset.stages || '').split(' ').includes(stage);
        const matchSource = !source || row.dataset.source === source;
        const show = matchCategory && matchSearch && matchJob && matchStage && matchSource;
        row.hidden = !show;
        if (show) visible += 1;
      });
      const count = root.querySelector('#candidate-visible-count');
      if (count) count.textContent = visible;
      const table = root.querySelector('#candidate-table-wrap');
      const noResults = root.querySelector('#candidate-no-results');
      if (table) table.hidden = visible === 0;
      if (noResults) noResults.hidden = visible > 0;
    };

    root.querySelectorAll('[data-category-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        statusFilter = btn.dataset.categoryFilter;
        root.querySelectorAll('[data-category-filter]').forEach((b) => b.classList.toggle('is-active', b === btn));
        applyFilter();
      });
    });
    search?.addEventListener('input', applyFilter);
    jobFilter?.addEventListener('change', applyFilter);
    stageFilter?.addEventListener('change', applyFilter);
    sourceFilter?.addEventListener('change', applyFilter);
    applyFilter();

    root.querySelectorAll('[data-open-candidate]').forEach((row) => {
      row.addEventListener('click', (event) => {
        if (event.target.closest('a, button')) return;
        go(`#/candidates?id=${row.dataset.candidateId}`);
      });
    });

    if (queryId) {
      const drawer = openCandidateDetail(queryId, {
        onClose: () => {
          if (location.hash.includes('?id=')) history.replaceState(null, '', '#/candidates');
        },
      });
      if (drawer) {
        drawer.onClose = () => {
          if (location.hash.includes('?id=')) history.replaceState(null, '', '#/candidates');
        };
      }
    }
  }

  return { html, mount };
}

function candidateRow(candidate) {
  const summary = summarize(candidate);
  const primary = summary.primary;
  const job = primary ? getState().jobs.find((item) => item.id === primary.jobId) : null;
  const activeApp = summary.activeApps[0] || null;
  const stageKey = activeApp?.stage || (summary.hiredApps[0]?.stage === 'hired' ? 'hired' : null);
  const searchable = [
    candidate.name,
    candidate.currentCompany,
    candidate.currentTitle,
    candidate.phone,
    candidate.email,
    candidate.city,
    candidate.source,
    ...(candidate.tags || []),
    ...(candidate.skills || []),
    ...summary.apps.map((app) => getState().jobs.find((item) => item.id === app.jobId)?.title || ''),
  ]
    .join(' ')
    .toLowerCase();
  return `<tr class="row-click" data-candidate-row data-candidate-id="${esc(candidate.id)}" data-open-candidate data-category="${summary.category}" data-source="${esc(
    candidate.source
  )}" data-jobs="${esc(summary.apps.map((app) => app.jobId).join(' '))}" data-stages="${esc(
    summary.apps.map((app) => app.stage).join(' ')
  )}" data-search="${esc(searchable)}">
    <td>
      <div class="person-cell">
        ${avatar(candidate.name, candidate.avatarColor, 'md', { starred: candidate.starred })}
        <div class="person-cell-copy">
          <div class="person-name">${esc(candidate.name)}${candidate.starred ? `<span class="starred">${icon('star-filled', 11)}</span>` : ''}</div>
          <div class="person-meta">${esc(candidate.currentTitle || '—')}${candidate.currentCompany ? ` @ ${esc(candidate.currentCompany)}` : ''}</div>
        </div>
      </div>
    </td>
    <td>
      ${
        job
          ? `<div class="job-cell">${esc(job.title)}<span>${activeApp ? stageLabel(activeApp.stage) : summary.hiredApps.length ? '已入职' : '历史流程'}</span></div>`
          : `<span class="muted small">人才库</span>`
      }
    </td>
    <td>${
      stageKey
        ? stageBadge(stageKey)
        : `<span class="badge badge-violet">${candidate.pool ? '人才库' : '待激活'}</span>`
    }</td>
    <td>
      <div class="contact-cell">
        ${candidate.phone ? `<span>${esc(candidate.phone)}</span>` : ''}
        ${candidate.email ? `<span>${esc(candidate.email)}</span>` : ''}
        ${!candidate.phone && !candidate.email ? '<span class="faint">未填写</span>' : ''}
      </div>
    </td>
    <td><span class="source-label">${esc(candidate.source || '其他')}</span></td>
    <td><span class="muted small">${esc(relativeTime(summary.lastTouched))}</span></td>
    <td class="text-right"><span class="row-arrow">${icon('chevron-right', 14)}</span></td>
  </tr>`;
}

function exportCandidatesCSV() {
  const state = getState();
  const headers = [
    '姓名',
    '手机号',
    '邮箱',
    '当前公司',
    '当前职位',
    '工作年限',
    '城市',
    '来源',
    '期望薪资',
    '意向职位',
    '阶段',
    '标签',
    '备注',
  ];
  const rows = state.candidates.map((candidate) => {
    const summary = summarize(candidate);
    const primary = summary.primary;
    const job = primary ? state.jobs.find((item) => item.id === primary.jobId) : null;
    return [
      candidate.name,
      candidate.phone,
      candidate.email,
      candidate.currentCompany,
      candidate.currentTitle,
      candidate.years,
      candidate.city,
      candidate.source,
      candidate.expectedSalary,
      job?.title || '',
      primary ? stageLabel(primary.stage) : '',
      (candidate.tags || []).join('、'),
      candidate.summary,
    ];
  });
  downloadText(`拾才-候选人-${stampForFile()}.csv`, toCSV(headers, rows), 'text/csv;charset=utf-8');
  toast(`已导出 ${rows.length} 位候选人`);
}

function downloadTemplate() {
  const headers = [
    '姓名',
    '手机号',
    '邮箱',
    '当前公司',
    '当前职位',
    '工作年限',
    '城市',
    '来源',
    '期望薪资',
    '意向职位',
    '阶段',
    '标签',
    '备注',
  ];
  const sample = [
    '张晓',
    '13800000000',
    'zhangxiao@example.com',
    '某科技公司',
    '高级产品经理',
    '5',
    '上海',
    'BOSS直聘',
    '30-35K',
    '产品经理（AI 方向）',
    '待筛选',
    'B 端、AI 产品',
    '示例行，导入前可删除',
  ];
  downloadText('拾才-候选人导入模板.csv', toCSV(headers, [sample]), 'text/csv;charset=utf-8');
}

function openImportModal() {
  const state = getState();
  const jobs = state.jobs;
  let parsedRows = [];
  let headerMap = {};
  let fileName = '';
  openModal({
    title: '批量导入候选人',
    subtitle: '支持 CSV 文件。第一行是表头，至少需要「姓名」列。',
    eyebrow: 'IMPORT TALENT',
    size: 'lg',
    content: `
      <div class="import-guide">
        <div class="import-guide-head">
          <span class="import-guide-icon">${icon('file-text', 18)}</span>
          <div><strong>使用标准模板最省心</strong><span>意向职位需与职位管理中的名称一致；阶段可填写「待筛选、电话初筛、一面、二面、终面、Offer、待入职」。</span></div>
          <button class="btn btn-sm btn-secondary" type="button" data-download-template>${icon('download', 13)} 下载模板</button>
        </div>
        <div class="import-columns">姓名 · 手机号 · 邮箱 · 当前公司 · 当前职位 · 工作年限 · 城市 · 来源 · 期望薪资 · 意向职位 · 阶段 · 标签 · 备注</div>
      </div>
      <label class="import-drop" id="import-drop">
        ${icon('cloud-upload', 25)}
        <strong id="import-drop-title">选择 CSV 文件，或拖到这里</strong>
        <span id="import-drop-sub">UTF-8 编码 · 单次建议不超过 500 行</span>
        <input type="file" accept=".csv,text/csv" hidden id="import-file" />
      </label>
      <div id="import-preview" hidden></div>
      <div class="inline-note" style="margin-top:14px">${icon('shield', 13)} 文件只在本机解析，不会上传到任何云服务。重复手机号或邮箱会自动跳过。</div>
    `,
    footer: `
      <button class="btn btn-ghost" type="button" data-cancel>取消</button>
      <button class="btn btn-primary" type="button" data-do-import disabled>导入候选人</button>
    `,
    onMount(modal, layer) {
      const fileInput = modal.querySelector('#import-file');
      const drop = modal.querySelector('#import-drop');
      const preview = modal.querySelector('#import-preview');
      const title = modal.querySelector('#import-drop-title');
      const sub = modal.querySelector('#import-drop-sub');
      const importButton = modal.querySelector('[data-do-import]');
      modal.querySelector('[data-download-template]').addEventListener('click', downloadTemplate);
      modal.querySelector('[data-cancel]').addEventListener('click', () => layer.close());

      const readFile = async (file) => {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.csv')) {
          toast('请选择 CSV 格式文件', { type: 'error' });
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          toast('CSV 文件不能超过 5MB', { type: 'error' });
          return;
        }
        fileName = file.name;
        const text = await file.text();
        const parsed = parseCSV(text);
        if (!parsed.headers.length || !parsed.rows.length) {
          toast('没有读取到有效数据，请检查文件内容', { type: 'error' });
          return;
        }
        headerMap = Object.fromEntries(parsed.headers.map((header) => [header, header]));
        const nameKey = parsed.headers.find((header) => ['姓名', '名字', 'name'].includes(header));
        if (!nameKey) {
          toast('CSV 缺少「姓名」列，请使用模板格式', { type: 'error' });
          return;
        }
        parsedRows = parsed.rows
          .map((row) => {
            const get = (...keys) => {
              for (const key of keys) {
                const index = parsed.headers.indexOf(key);
                if (index >= 0) return row[index] || '';
              }
              return '';
            };
            const jobTitle = get('意向职位', '应聘职位', '职位');
            const job = jobs.find((item) => item.title === jobTitle || item.id === jobTitle);
            const stageText = get('阶段', '当前阶段');
            const stageEntry = PIPELINE.find(
              (stage) => stage.label === stageText || stage.short === stageText || stage.key === stageText
            );
            return {
              name: get('姓名', '名字', 'name'),
              phone: get('手机号', '手机', '电话', 'phone'),
              email: get('邮箱', 'email'),
              currentCompany: get('当前公司', '公司'),
              currentTitle: get('当前职位', '职位名称'),
              years: get('工作年限', '年限'),
              city: get('城市', '地点'),
              source: SOURCES.includes(get('来源', '渠道')) ? get('来源', '渠道') : '其他',
              expectedSalary: get('期望薪资', '薪资'),
              jobId: job?.id || '',
              stage: stageEntry?.key || 'screening',
              tags: String(get('标签') || '')
                .split(/[、,，;；]/)
                .map((tag) => tag.trim())
                .filter(Boolean),
              summary: get('备注', '摘要'),
            };
          })
          .filter((row) => String(row.name || '').trim());
        if (!parsedRows.length) {
          toast('没有找到带姓名的有效行', { type: 'error' });
          return;
        }
        const matchedJobs = parsedRows.filter((row) => row.jobId).length;
        title.textContent = fileName;
        sub.textContent = `已识别 ${parsedRows.length} 行 · ${matchedJobs} 行匹配到职位`;
        drop.classList.add('has-file');
        preview.hidden = false;
        preview.innerHTML = `
          <div class="import-preview-head"><strong>数据预览</strong><span>前 ${Math.min(5, parsedRows.length)} 行</span></div>
          <div class="import-preview-list">
            ${parsedRows
              .slice(0, 5)
              .map(
                (row) => `<div class="import-preview-row">
                  <span class="import-preview-name">${esc(row.name)}</span>
                  <span>${esc(row.currentTitle || '—')}${row.currentCompany ? ` @ ${esc(row.currentCompany)}` : ''}</span>
                  <span class="badge badge-gray">${esc(row.jobId ? jobs.find((job) => job.id === row.jobId)?.title || '职位' : '仅人才库')}</span>
                  <span class="muted small">${esc(row.phone || row.email || '—')}</span>
                </div>`
              )
              .join('')}
          </div>
          ${parsedRows.length > 5 ? `<div class="import-more">还有 ${parsedRows.length - 5} 行未显示</div>` : ''}
        `;
        importButton.disabled = false;
        importButton.textContent = `导入 ${parsedRows.length} 位候选人`;
      };

      drop.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => {
        readFile(fileInput.files[0]);
        fileInput.value = '';
      });
      drop.addEventListener('dragover', (event) => {
        event.preventDefault();
        drop.classList.add('is-drag');
      });
      drop.addEventListener('dragleave', () => drop.classList.remove('is-drag'));
      drop.addEventListener('drop', (event) => {
        event.preventDefault();
        drop.classList.remove('is-drag');
        readFile(event.dataTransfer.files[0]);
      });
      importButton.addEventListener('click', () => {
        if (!parsedRows.length) return;
        importButton.disabled = true;
        importButton.textContent = '正在导入…';
        const result = importCandidates(parsedRows);
        layer.close();
        const skippedText = result.skipped.length ? `，跳过 ${result.skipped.length} 位重复数据` : '';
        toast(`成功导入 ${result.created} 位候选人${skippedText}`, {
          type: 'success',
          duration: 5000,
        });
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
    },
  });
}
