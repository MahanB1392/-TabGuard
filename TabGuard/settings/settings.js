import { MESSAGE_TYPES } from '../utils/constants.js';

const els = {
  feedbackBanner: document.getElementById('feedbackBanner'),
  openDashboardBtn: document.getElementById('openDashboardBtn'),
  resetSettingsBtn: document.getElementById('resetSettingsBtn'),
  defaultModeSelect: document.getElementById('defaultModeSelect'),
  autoProtectNewTabs: document.getElementById('autoProtectNewTabs'),
  restoreStatesOnRestart: document.getElementById('restoreStatesOnRestart'),
  blockMainFrame: document.getElementById('blockMainFrame'),
  smartActiveRespectsManualOverrides: document.getElementById('smartActiveRespectsManualOverrides'),
  confirmBeforeBlockAll: document.getElementById('confirmBeforeBlockAll'),
  themeSelect: document.getElementById('themeSelect'),
  youtubeAutoPause: document.getElementById('youtubeAutoPause'),
  youtubeAutoResume: document.getElementById('youtubeAutoResume'),
  allowManualOverrideOverExclusion: document.getElementById('allowManualOverrideOverExclusion'),
  addExclusionForm: document.getElementById('addExclusionForm'),
  exclusionDomainInput: document.getElementById('exclusionDomainInput'),
  exclusionNoteInput: document.getElementById('exclusionNoteInput'),
  exclusionSubdomainsInput: document.getElementById('exclusionSubdomainsInput'),
  exclusionsList: document.getElementById('exclusionsList')
};

async function sendBg(msg) {
  return chrome.runtime.sendMessage(msg);
}

function showFeedback(text, kind = 'success') {
  els.feedbackBanner.textContent = text;
  els.feedbackBanner.className = `feedback-banner ${kind}`;
  setTimeout(() => els.feedbackBanner.classList.add('hidden'), 4000);
}

function renderExclusions(exclusions) {
  els.exclusionsList.innerHTML = '';
  if (!exclusions || exclusions.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'desc';
    empty.textContent = 'No website exclusions configured yet.';
    els.exclusionsList.appendChild(empty);
    return;
  }

  for (const ex of exclusions) {
    const row = document.createElement('div');
    row.className = 'exclusion-item';

    const info = document.createElement('div');
    info.className = 'exclusion-info';

    const dom = document.createElement('span');
    dom.className = 'exclusion-domain';
    dom.textContent = ex.domain;

    const meta = document.createElement('span');
    meta.className = 'exclusion-meta';
    const subLabel = ex.includeSubdomains ? 'Includes subdomains' : 'Exact domain only';
    meta.textContent = ex.note ? `${subLabel} — ${ex.note}` : subLabel;

    info.append(dom, meta);

    const actions = document.createElement('div');
    actions.className = 'exclusion-actions';

    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'checkbox';
    toggle.checked = ex.enabled;
    toggle.title = 'Enable / Disable exclusion';
    toggle.addEventListener('change', async () => {
      await sendBg({
        type: MESSAGE_TYPES.UPDATE_EXCLUSION,
        id: ex.id,
        updates: { enabled: toggle.checked }
      });
      await load();
    });

    const editBtn = document.createElement('button');
    editBtn.className = 'btn btn-ghost btn-sm';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', async () => {
      const nextDom = window.prompt('Edit excluded domain:', ex.domain);
      if (nextDom && nextDom.trim()) {
        const res = await sendBg({
          type: MESSAGE_TYPES.UPDATE_EXCLUSION,
          id: ex.id,
          updates: { domain: nextDom }
        });
        if (!res?.success) {
          showFeedback(res?.error || 'Invalid domain.', 'error');
        } else {
          showFeedback('Exclusion updated.');
        }
        await load();
      }
    });

    const removeBtn = document.createElement('button');
    removeBtn.className = 'btn btn-danger-outline btn-sm';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', async () => {
      await sendBg({ type: MESSAGE_TYPES.REMOVE_EXCLUSION, id: ex.id });
      showFeedback(`Removed ${ex.domain} from exclusions.`);
      await load();
    });

    actions.append(toggle, editBtn, removeBtn);
    row.append(info, actions);
    els.exclusionsList.appendChild(row);
  }
}

async function load() {
  const res = await sendBg({ type: MESSAGE_TYPES.GET_STATE_SNAPSHOT });
  if (!res?.success) return;
  const s = res.data.settings;

  els.defaultModeSelect.value = s.defaultMode;
  els.autoProtectNewTabs.checked = Boolean(s.autoProtectNewTabs);
  els.restoreStatesOnRestart.checked = Boolean(s.restoreStatesOnRestart);
  els.blockMainFrame.checked = Boolean(s.blockMainFrame);
  els.smartActiveRespectsManualOverrides.checked = Boolean(s.smartActiveRespectsManualOverrides);
  els.confirmBeforeBlockAll.checked = Boolean(s.confirmBeforeBlockAll);
  els.themeSelect.value = s.theme || 'dark-navy';
  els.youtubeAutoPause.checked = Boolean(s.youtubeAutoPause);
  els.youtubeAutoResume.checked = Boolean(s.youtubeAutoResume);
  els.allowManualOverrideOverExclusion.checked = Boolean(s.allowManualOverrideOverExclusion);

  renderExclusions(res.data.exclusions);
}

async function saveSetting(key, value) {
  const res = await sendBg({
    type: MESSAGE_TYPES.UPDATE_SETTINGS,
    settings: { [key]: value }
  });
  if (res?.success) {
    showFeedback('Settings saved.');
  } else {
    showFeedback('Failed to save setting.', 'error');
  }
}

els.defaultModeSelect.addEventListener('change', () => saveSetting('defaultMode', els.defaultModeSelect.value));
els.autoProtectNewTabs.addEventListener('change', () => saveSetting('autoProtectNewTabs', els.autoProtectNewTabs.checked));
els.restoreStatesOnRestart.addEventListener('change', () => saveSetting('restoreStatesOnRestart', els.restoreStatesOnRestart.checked));
els.blockMainFrame.addEventListener('change', () => saveSetting('blockMainFrame', els.blockMainFrame.checked));
els.smartActiveRespectsManualOverrides.addEventListener('change', () => saveSetting('smartActiveRespectsManualOverrides', els.smartActiveRespectsManualOverrides.checked));
els.confirmBeforeBlockAll.addEventListener('change', () => saveSetting('confirmBeforeBlockAll', els.confirmBeforeBlockAll.checked));
els.themeSelect.addEventListener('change', () => saveSetting('theme', els.themeSelect.value));
els.youtubeAutoPause.addEventListener('change', () => saveSetting('youtubeAutoPause', els.youtubeAutoPause.checked));
els.youtubeAutoResume.addEventListener('change', () => saveSetting('youtubeAutoResume', els.youtubeAutoResume.checked));
els.allowManualOverrideOverExclusion.addEventListener('change', () => saveSetting('allowManualOverrideOverExclusion', els.allowManualOverrideOverExclusion.checked));

els.addExclusionForm.addEventListener('submit', async e => {
  e.preventDefault();
  const domain = els.exclusionDomainInput.value.trim();
  const note = els.exclusionNoteInput.value.trim();
  const includeSubdomains = els.exclusionSubdomainsInput.checked;

  const res = await sendBg({
    type: MESSAGE_TYPES.ADD_EXCLUSION,
    exclusion: { domain, note, includeSubdomains }
  });

  if (res?.success) {
    els.exclusionDomainInput.value = '';
    els.exclusionNoteInput.value = '';
    showFeedback(`Added ${res.exclusion.domain} to exclusions.`);
    await load();
  } else {
    showFeedback(res?.error || 'Could not add exclusion.', 'error');
  }
});

els.openDashboardBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
});

els.resetSettingsBtn.addEventListener('click', async () => {
  if (!window.confirm('Reset all TabGuard settings to defaults?')) return;
  await sendBg({ type: MESSAGE_TYPES.RESET_SETTINGS });
  showFeedback('Settings reset to defaults.');
  await load();
});

load();
