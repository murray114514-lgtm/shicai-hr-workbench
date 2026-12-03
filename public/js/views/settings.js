import { icon } from '../icons.js';
import {
  openModal,
  toast,
  confirmDialog,
  avatar,
} from '../ui.js';
import {
  getState,
  updateSettings,
  clearAllData,
  loadDemoData,
  importState,
  buildExportPayload,
  listBackups,
  createManualBackup,
  restoreBackup,
} from '../store.js';
import {
  esc,
  formatDateTime,
  relativeTime,
  downloadBlob,
  stampForFile,
  formatFileSize,
} from '../utils.js';
import { APP_VERSION } from '../data.js';

export function render() {
  const state = getState();
  const settings = state.settings;
  const stats = {
    jobs: state.jobs.length,
    candidates: state.candidates.length,
    applications: state.applications.length,
    interviews: state.interviews.length,
  };

  const html = `
    <div class="view settings-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">SETTINGS</div>
          <h1>设置与数据</h1>
          <p class="subtitle">这是你的私人工作台。在这里调整个人偏好，管理备份，或者重新开始。</p>
        </div>
        <div class="page-head-actions">
          <span class="badge ${state.meta.demo ? 'badge-amber' : 'badge-green'}">${state.meta.demo ? '示例数据模式' : '私人数据'}</span>
        </div>
      </header>

      <div class="settings-layout">
        <nav class="settings-nav" aria-label="设置分区">
          <button type="button" class="is-active" data-scroll-to="settings-profile">个人与公司</button>
          <button type="button" data-scroll-to="settings-preferences">招聘偏好</button>
          <button type="button" data-scroll-to="settings-data">数据与备份</button>
          <button type="button" data-scroll-to="settings-privacy">隐私说明</button>
          <button type="button" data-scroll-to="settings-about">关于拾才</button>
        </nav>

        <div class="settings-content">
          <section class="settings-section" id="settings-profile">
            <div class="settings-section-head">
              <h2>个人与公司</h2>
              <p>这些信息会显示在工作台问候语、导出文件和页面上。</p>
            </div>
            <div class="profile-settings-head">
              ${avatar(settings.hrName || '招聘 HR', '#2f5d50', 'xl')}
              <div>
                <strong>${esc(settings.hrName || '招聘 HR')}</strong>
                <span>${esc(settings.hrTitle || '招聘负责人')} · ${esc(settings.company || '我的公司')}</span>
              </div>
            </div>
            <form class="settings-form" id="profile-form">
              <label class="field"><span class="field-label">你的名字</span><input name="hrName" value="${esc(
                settings.hrName || ''
              )}" required /><span class="field-hint">工作台会用这个名字向你问好。</span></label>
              <label class="field"><span class="field-label">职位 / 头衔</span><input name="hrTitle" value="${esc(
                settings.hrTitle || ''
              )}" placeholder="例如：招聘负责人" /></label>
              <label class="field"><span class="field-label">公司名称</span><input name="company" value="${esc(
                settings.company || ''
              )}" placeholder="例如：澄远科技" /></label>
              <label class="field"><span class="field-label">工作邮箱</span><input name="email" type="email" value="${esc(
                settings.email || ''
              )}" placeholder="name@example.com" /></label>
              <div class="settings-actions">
                <button class="btn btn-primary" type="submit">保存个人信息</button>
              </div>
            </form>
          </section>

          <section class="settings-section" id="settings-preferences">
            <div class="settings-section-head">
              <h2>招聘偏好</h2>
              <p>用于面试安排和工作台目标的默认值，随时可以调整。</p>
            </div>
            <form class="settings-form" id="preferences-form">
              <label class="field"><span class="field-label">上班时间</span><input name="workdayStart" type="time" value="${esc(
                settings.workdayStart || '09:00'
              )}" /></label>
              <label class="field"><span class="field-label">下班时间</span><input name="workdayEnd" type="time" value="${esc(
                settings.workdayEnd || '18:30'
              )}" /></label>
              <label class="field"><span class="field-label">默认面试时长</span>
                <select name="defaultDuration">
                  ${[30, 45, 60, 90]
                    .map((value) => `<option value="${value}" ${Number(settings.defaultDuration) === value ? 'selected' : ''}>${value} 分钟</option>`)
                    .join('')}
                </select>
              </label>
              <label class="field"><span class="field-label">每周面试目标</span><input name="weeklyInterviewGoal" type="number" min="1" max="50" value="${Number(
                settings.weeklyInterviewGoal || 6
              )}" /><span class="field-hint">显示在工作台右上角的周目标进度。</span></label>
              <div class="settings-actions">
                <button class="btn btn-primary" type="submit">保存偏好</button>
              </div>
            </form>
          </section>

          <section class="settings-section" id="settings-data">
            <div class="settings-section-head">
              <h2>数据与备份</h2>
              <p>流程数据保存在本机的 <code>data/workspace.json</code>；简历附件与自动备份默认保存在 <code>data/storage</code>，可通过 <code>storage.config.json</code> 修改。</p>
            </div>
            <div class="data-summary">
              <div><span>职位</span><strong>${stats.jobs}</strong></div>
              <div><span>候选人</span><strong>${stats.candidates}</strong></div>
              <div><span>流程记录</span><strong>${stats.applications}</strong></div>
              <div><span>面试</span><strong>${stats.interviews}</strong></div>
            </div>
            <div class="data-action-row">
              <div class="data-action-copy"><strong>导出完整备份</strong><span>下载 JSON 备份，可以在换电脑或重装后完整恢复。</span></div>
              <div class="data-action-buttons"><button class="btn btn-sm btn-secondary" type="button" data-export-json>${icon('download', 13)} 导出 JSON</button></div>
            </div>
            <div class="data-action-row">
              <div class="data-action-copy"><strong>从备份恢复</strong><span>导入此前导出的 JSON 文件。导入会覆盖当前工作台中的全部数据。</span></div>
              <div class="data-action-buttons">
                <button class="btn btn-sm btn-secondary" type="button" data-import-json>${icon('upload', 13)} 导入备份</button>
                <input type="file" accept="application/json,.json" hidden id="backup-file" />
              </div>
            </div>
            <div class="data-action-row">
              <div class="data-action-copy"><strong>本机自动备份</strong><span>自动保留最近 30 份备份到配置的备份目录（默认 <code>data/storage/自动备份</code>），也可以随时手动创建快照。</span></div>
              <div class="data-action-buttons"><button class="btn btn-sm btn-secondary" type="button" data-create-backup>${icon('database', 13)} 立即备份</button></div>
            </div>
            <div class="backup-list" id="backup-list">
              <div class="inline-empty" style="padding:16px"><strong>正在读取备份…</strong></div>
            </div>
            <div class="data-action-row" style="border-top:1px dashed var(--line)">
              <div class="data-action-copy"><strong>示例数据</strong><span>重新载入示例数据会覆盖现有内容，适合想重新体验工作台时使用。</span></div>
              <div class="data-action-buttons"><button class="btn btn-sm btn-ghost" type="button" data-load-demo>${icon('refresh', 13)} 载入示例</button></div>
            </div>
          </section>

          <section class="settings-section privacy-panel" id="settings-privacy">
            <div class="privacy-big">${icon('shield', 21)}</div>
            <div>
              <h2>私人、独立、只在本机</h2>
              <p>拾才不包含任何账号系统、云同步、分析脚本或第三方请求。候选人姓名、联系方式、面试记录保存在 <code>data/workspace.json</code>；简历附件与备份保存在你配置的存储目录中。这些文件都只在运行服务的这台电脑上。</p>
              <p style="margin-top:6px">如果使用共享电脑，请在离开前退出浏览器，并注意 <code>data/</code> 与存储目录的访问权限。</p>
            </div>
          </section>

          <section class="settings-section danger-zone" id="settings-clear">
            <div class="settings-section-head">
              <h2>清空工作台</h2>
              <p>删除所有职位、候选人、流程、面试、Offer、入职和待办数据，但保留个人资料与偏好设置。</p>
            </div>
            <div class="data-action-row" style="border:0;padding-top:0">
              <div class="data-action-copy"><strong>从一张白纸开始</strong><span>请先在“数据与备份”中导出备份。清空操作不可撤销。</span></div>
              <div class="data-action-buttons"><button class="btn btn-sm btn-outline-danger" type="button" data-clear-all>清空全部数据</button></div>
            </div>
          </section>

          <section class="settings-section" id="settings-about">
            <div class="settings-section-head">
              <h2>关于拾才</h2>
              <p>一个安静、完整、属于招聘 HR 自己的本地工作台。</p>
            </div>
            <div class="about-version">
              <span>版本 v${esc(APP_VERSION)}</span>
              <span>数据格式 v${esc(String(state.version || 1))}</span>
              <span>最近保存 ${esc(relativeTime(state.meta.savedAt || state.meta.updatedAt))}</span>
            </div>
            <p class="muted small" style="margin-top:12px;line-height:1.8">拾才覆盖职位需求、人才库、招聘流程看板、面试安排与反馈、Offer 管理、入职跟进、待办与数据复盘。它不会替你做判断，只是让判断发生得更从容。</p>
          </section>
        </div>
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-scroll-to]').forEach((btn) => {
      btn.addEventListener('click', () => {
        root.querySelectorAll('[data-scroll-to]').forEach((b) => b.classList.toggle('is-active', b === btn));
        document.getElementById(btn.dataset.scrollTo)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    root.querySelector('#profile-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const raw = Object.fromEntries(new FormData(event.target).entries());
      if (!String(raw.hrName || '').trim()) {
        toast('请填写你的名字', { type: 'error' });
        return;
      }
      updateSettings({
        hrName: String(raw.hrName).trim(),
        hrTitle: String(raw.hrTitle).trim(),
        company: String(raw.company).trim(),
        email: String(raw.email).trim(),
      });
      toast('个人信息已保存');
      setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 60);
    });

    root.querySelector('#preferences-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const raw = Object.fromEntries(new FormData(event.target).entries());
      updateSettings({
        workdayStart: raw.workdayStart,
        workdayEnd: raw.workdayEnd,
        defaultDuration: Number(raw.defaultDuration) || 45,
        weeklyInterviewGoal: Number(raw.weeklyInterviewGoal) || 6,
      });
      toast('招聘偏好已保存');
      document.dispatchEvent(new CustomEvent('shicai:refresh'));
    });

    root.querySelector('[data-export-json]')?.addEventListener('click', () => {
      const payload = buildExportPayload();
      downloadBlob(
        `拾才-完整备份-${stampForFile()}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8'
      );
      toast('完整备份已导出');
    });

    const fileInput = root.querySelector('#backup-file');
    root.querySelector('[data-import-json]')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        toast('备份文件超过 25MB，无法导入', { type: 'error' });
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        toast('文件不是有效的 JSON 备份', { type: 'error' });
        return;
      }
      const yes = await confirmDialog({
        title: '用这份备份覆盖当前数据？',
        message: `即将导入「${file.name}」。当前工作台中的全部职位、候选人和流程记录将被替换，建议先导出一份当前备份。`,
        confirmLabel: '确认覆盖并导入',
        danger: true,
      });
      if (!yes) return;
      try {
        await importState(parsed);
        toast('备份已恢复，正在刷新工作台');
        setTimeout(() => {
          location.hash = '#/dashboard';
          document.dispatchEvent(new CustomEvent('shicai:refresh'));
        }, 250);
      } catch (err) {
        toast(err.message || '导入失败，请检查备份文件', { type: 'error' });
      }
    });

    root.querySelector('[data-create-backup]')?.addEventListener('click', async () => {
      const button = root.querySelector('[data-create-backup]');
      button.disabled = true;
      button.innerHTML = `${icon('refresh', 13)} 正在备份…`;
      try {
        await createManualBackup();
        toast('已创建本机备份');
        await renderBackups(root);
      } catch (err) {
        toast(err.message || '备份失败', { type: 'error' });
      } finally {
        button.disabled = false;
        button.innerHTML = `${icon('database', 13)} 立即备份`;
      }
    });

    root.querySelector('[data-load-demo]')?.addEventListener('click', async () => {
      const yes = await confirmDialog({
        title: '载入示例数据？',
        message: '当前工作台数据会被一套虚构的示例数据覆盖，适合重新体验功能。',
        confirmLabel: '载入示例',
        danger: true,
      });
      if (!yes) return;
      await loadDemoData();
      toast('示例数据已载入');
      setTimeout(() => {
        location.hash = '#/dashboard';
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      }, 250);
    });

    root.querySelector('[data-clear-all]')?.addEventListener('click', () => openClearDialog());

    renderBackups(root);
  }

  return { html, mount };
}

async function renderBackups(root) {
  const container = root.querySelector('#backup-list');
  if (!container) return;
  try {
    const backups = await listBackups();
    if (!backups.length) {
      container.innerHTML = `<div class="inline-empty" style="padding:16px"><strong>还没有自动备份</strong><span>保存过一次数据后，系统会自动写入配置的备份目录。</span></div>`;
      return;
    }
    container.innerHTML = `
      <div class="backup-list-title">本机备份 <span>最近 ${backups.length} 份</span></div>
      ${backups
        .slice(0, 5)
        .map(
          (backup) => `<div class="backup-row">
            <span class="backup-icon">${icon('database', 14)}</span>
            <div class="backup-copy">
              <strong>${esc(backup.reason)} · ${esc(formatDateTime(backup.at))}</strong>
              <span>${esc(formatFileSize(backup.size))} · ${esc(relativeTime(backup.at))}</span>
            </div>
            <button class="btn btn-xs btn-ghost" type="button" data-restore-backup="${esc(backup.name)}">恢复</button>
          </div>`
        )
        .join('')}
    `;
    container.querySelectorAll('[data-restore-backup]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const yes = await confirmDialog({
          title: '恢复这份备份？',
          message: '恢复前会先为当前数据创建一份快照，然后切换到所选备份。',
          confirmLabel: '恢复备份',
        });
        if (!yes) return;
        try {
          await restoreBackup(btn.dataset.restoreBackup);
          toast('备份已恢复');
          setTimeout(() => {
            location.hash = '#/dashboard';
            document.dispatchEvent(new CustomEvent('shicai:refresh'));
          }, 250);
        } catch (err) {
          toast(err.message || '恢复失败', { type: 'error' });
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="inline-empty" style="padding:16px"><strong>备份列表读取失败</strong><span>${esc(
      err.message || '请确认本地服务正在运行'
    )}</span></div>`;
  }
}

function openClearDialog() {
  openModal({
    title: '清空所有工作台数据',
    subtitle: '这一步不可撤销。请确认你已经导出备份。',
    eyebrow: 'DANGER ZONE',
    size: 'sm',
    content: `
      <div class="inline-warning" style="margin:0 0 14px">${icon('alert', 16)} 所有职位、候选人、流程、面试、Offer、入职和待办都会被删除。个人资料与招聘偏好会保留。</div>
      <label class="field">
        <span class="field-label">请输入「清空」以确认</span>
        <input type="text" id="clear-confirm-input" placeholder="清空" autocomplete="off" data-autofocus />
      </label>
    `,
    footer: `<button class="btn btn-ghost" type="button" data-cancel>取消</button><button class="btn btn-danger" type="button" data-confirm-clear disabled>确认清空</button>`,
    onMount(modal, layer) {
      const input = modal.querySelector('#clear-confirm-input');
      const button = modal.querySelector('[data-confirm-clear]');
      modal.querySelector('[data-cancel]').addEventListener('click', () => layer.close());
      input.addEventListener('input', () => {
        button.disabled = input.value.trim() !== '清空';
      });
      button.addEventListener('click', async () => {
        if (input.value.trim() !== '清空') return;
        button.disabled = true;
        button.textContent = '正在清空…';
        await clearAllData();
        layer.close();
        toast('工作台已清空，可以从第一个职位开始');
        setTimeout(() => {
          location.hash = '#/dashboard';
          document.dispatchEvent(new CustomEvent('shicai:refresh'));
        }, 250);
      });
    },
  });
}
