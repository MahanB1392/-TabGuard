import { MESSAGE_TYPES, TAB_POLICY, POLICY_REASON } from '../utils/constants.js';

const state = {
  snapshot: null,
  selectedIds: new Set(),
  lastClickedIndex: null,
  filter: 'all',
  search: '',
  sort: 'window',
  pendingConfirmAction: null
};

const els = {
  globalStatusPill: document.getElementById('globalStatusPill'),
  globalEnableToggle: document.getElementById('globalEnableToggle'),
  pauseBtn: document.getElementById('pauseBtn'),
  pauseBtnLabel: document.getElementById('pauseBtnLabel'),
  openDashboardBtn: document.getElementById('openDashboardBtn'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
  statTotal: document.getElementById('statTotal'),
  statOnline: document.getElementById('statOnline'),
  statBlocked: document.getElementById('statBlocked'),
  statSelected: document.getElementById('statSelected'),
  activeTabTitle: document.getElementById('activeTabTitle'),
  activeTabStatus: document.getElementById('activeTabStatus'),
  searchInput: document.getElementById('searchInput'),
  sortSelect: document.getElementById('sortSelect'),
  filterPills: Array.from(document.querySelectorAll('.filter-pill')),
  selAllBtn: document.getElementById('selAllBtn'),
  deselAllBtn: document.getElementById('deselAllBtn'),
  invertSelBtn: document.getElementById('invertSelBtn'),
  selActiveBtn: document.getElementById('selActiveBtn'),
  selYoutubeBtn: document.getElementById('selYoutubeBtn'),
  selBlockedBtn: document.getElementById('selBlockedBtn'),
  selOnlineBtn: document.getElementById('selOnlineBtn'),
  feedbackBanner: document.getElementById('feedbackBanner'),
  tabList: document.getElementById('tabList'),
  emptyState: document.getElementById('emptyState'),
  blockSelectedBtn: document.getElementById('blockSelectedBtn'),
  allowSelectedBtn: document.getElementById('allowSelectedBtn'),
  blockSelectedCount: document.getElementById('blockSelectedCount'),
  allowSelectedCount: document.getElementById('allowSelectedCount'),
  blockAllBtn: document.getElementById('blockAllBtn'),
  allowAllBtn: document.getElementById('allowAllBtn'),
  confirmModal: document.getElementById('confirmModal'),
  confirmTitle: document.getElementById('confirmTitle'),
  confirmMessage: document.getElementById('confirmMessage'),
  confirmCancelBtn: document.getElementById('confirmCancelBtn'),
  confirmOkBtn: document.getElementById('confirmOkBtn')
};

let feedbackTimer = null;

async function sendBg(message) {
  return chrome.runtime.sendMessage(message);
}

function showFeedback(text, kind = 'success') {
  if (feedbackTimer) {
    clearTimeout(feedbackTimer);
  }
  els.feedbackBanner.textContent = text;
  els.feedbackBanner.className = `feedback-banner ${kind}`;
  feedbackTimer = setTimeout(() => {
    els.feedbackBanner.classList.add('hidden');
  }, 4500);
}

function openConfirm(title, message, onConfirm) {
  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  state.pendingConfirmAction = onConfirm;
  els.confirmModal.classList.remove('hidden');
}

function closeConfirm() {
  state.pendingConfirmAction = null;
  els.confirmModal.classList.add('hidden');
}

function formatReason(tab) {
  switch (tab.reason) {
    case POLICY_REASON.EXCLUSION:
      return `Whitelisted (${tab.exclusionDomain})`;
    case POLICY_REASON.MANUAL_OVERRIDE:
      return 'Manual';
    case POLICY_REASON.GROUP_POLICY:
      return 'Group';
    case POLICY_REASON.SMART_ACTIVE:
      return 'Smart Active';
    case POLICY_REASON.GLOBAL_DISABLED:
      return 'Disabled';
    case POLICY_REASON.GLOBAL_PAUSED:
      return 'Paused';
    case POLICY_REASON.INELIGIBLE_URL:
      return 'Browser URL';
    default:
      return 'Default';
  }
}

function getFilteredAndSortedTabs() {
  if (!state.snapshot) return [];
  const q = state.search.trim().toLowerCase();

  let list = state.snapshot.tabs.filter(tab => {
    if (q) {
      const hay = `${tab.title} ${tab.domain} ${tab.url}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    switch (state.filter) {
      case 'online':
        return tab.policy === TAB_POLICY.ONLINE;
      case 'blocked':
        return tab.policy === TAB_POLICY.BLOCKED;
      case 'youtube':
        return tab.isYouTube;
      case 'active':
        return tab.active;
      case 'selected':
        return state.selectedIds.has(tab.id);
      default:
        return true;
    }
  });

  list = [...list].sort((a, b) => {
    if (state.sort === 'title') {
      return a.title.localeCompare(b.title);
    }
    if (state.sort === 'domain') {
      return a.domain.localeCompare(b.domain) || a.title.localeCompare(b.title);
    }
    if (state.sort === 'status') {
      const aScore = a.policy === TAB_POLICY.BLOCKED ? 0 : 1;
      const bScore = b.policy === TAB_POLICY.BLOCKED ? 0 : 1;
      return aScore - bScore || a.windowNumber - b.windowNumber || a.index - b.index;
    }
    return a.windowNumber - b.windowNumber || a.index - b.index;
  });

  return list;
}

function pruneSelection() {
  if (!state.snapshot) return;
  const openSet = new Set(state.snapshot.tabs.map(t => t.id));
  for (const id of state.selectedIds) {
    if (!openSet.has(id)) {
      state.selectedIds.delete(id);
    }
  }
}

function render() {
  const snap = state.snapshot;
  if (!snap) return;

  pruneSelection();

  // Global status
  els.globalEnableToggle.checked = snap.enabled;
  els.pauseBtn.disabled = !snap.enabled;
  els.pauseBtnLabel.textContent = snap.paused ? 'Resume' : 'Pause';

  if (!snap.enabled) {
    els.globalStatusPill.textContent = 'DISABLED';
    els.globalStatusPill.className = 'status-pill status-disabled';
  } else if (snap.paused) {
    els.globalStatusPill.textContent = 'PAUSED';
    els.globalStatusPill.className = 'status-pill status-paused';
  } else {
    els.globalStatusPill.textContent = 'ACTIVE';
    els.globalStatusPill.className = 'status-pill status-active';
  }

  // Mode buttons
  for (const btn of els.modeBtns) {
    btn.classList.toggle('active', btn.dataset.mode === snap.mode);
  }

  // Stats
  const total = snap.tabs.length;
  const blocked = snap.tabs.filter(t => t.policy === TAB_POLICY.BLOCKED).length;
  const online = total - blocked;
  const selectedCount = state.selectedIds.size;

  els.statTotal.textContent = String(total);
  els.statOnline.textContent = String(online);
  els.statBlocked.textContent = String(blocked);
  els.statSelected.textContent = String(selectedCount);

  // Active tab info (prefer focused window's active tab)
  const activeTab =
    snap.tabs.find(t => t.active && t.windowFocused) ||
    snap.tabs.find(t => t.active);
  if (activeTab) {
    els.activeTabTitle.textContent = activeTab.title;
    const isBlocked = activeTab.policy === TAB_POLICY.BLOCKED;
    els.activeTabStatus.textContent = isBlocked ? 'BLOCKED' : 'ONLINE';
    els.activeTabStatus.className = `active-status ${isBlocked ? 'badge-blocked' : 'badge-online'}`;
  } else {
    els.activeTabTitle.textContent = '—';
  }

  // Batch buttons
  els.blockSelectedCount.textContent = String(selectedCount);
  els.allowSelectedCount.textContent = String(selectedCount);
  els.blockSelectedBtn.disabled = selectedCount === 0 || !snap.enabled;
  els.allowSelectedBtn.disabled = selectedCount === 0;

  // Tab list
  const visibleTabs = getFilteredAndSortedTabs();
  els.tabList.innerHTML = '';
  els.emptyState.classList.toggle('hidden', visibleTabs.length > 0);

  const frag = document.createDocumentFragment();
  visibleTabs.forEach((tab, idx) => {
    const li = document.createElement('li');
    const isSelected = state.selectedIds.has(tab.id);
    const isBlocked = tab.policy === TAB_POLICY.BLOCKED;

    li.className = [
      'tab-row',
      isSelected ? 'selected' : '',
      !tab.eligible ? 'is-ineligible' : isBlocked ? 'is-blocked' : 'is-online'
    ].filter(Boolean).join(' ');

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'tab-checkbox';
    cb.checked = isSelected;
    cb.setAttribute('aria-label', `Select ${tab.title}`);
    cb.addEventListener('click', e => {
      if (e.shiftKey && state.lastClickedIndex !== null) {
        const start = Math.min(state.lastClickedIndex, idx);
        const end = Math.max(state.lastClickedIndex, idx);
        for (let i = start; i <= end; i++) {
          if (cb.checked) {
            state.selectedIds.add(visibleTabs[i].id);
          } else {
            state.selectedIds.delete(visibleTabs[i].id);
          }
        }
      } else {
        if (cb.checked) {
          state.selectedIds.add(tab.id);
        } else {
          state.selectedIds.delete(tab.id);
        }
      }
      state.lastClickedIndex = idx;
      render();
    });

    const winBadge = document.createElement('span');
    winBadge.className = 'win-badge';
    winBadge.textContent = `W${tab.windowNumber}`;
    winBadge.title = `Chrome Window ${tab.windowNumber}`;

    const favicon = document.createElement('img');
    favicon.className = 'tab-favicon';
    favicon.src = tab.favIconUrl || '../assets/icons/icon16.png';
    favicon.alt = '';
    favicon.addEventListener('error', () => {
      favicon.src = '../assets/icons/icon16.png';
    });

    const info = document.createElement('div');
    info.className = 'tab-info';
    info.title = `${tab.title}\n${tab.url}`;
    info.addEventListener('click', async () => {
      await sendBg({ type: MESSAGE_TYPES.FOCUS_TAB, tabId: tab.id });
    });

    const titleEl = document.createElement('div');
    titleEl.className = 'tab-title';
    titleEl.textContent = tab.title;

    const metaEl = document.createElement('div');
    metaEl.className = 'tab-meta';

    const domainEl = document.createElement('span');
    domainEl.className = 'tab-domain';
    domainEl.textContent = tab.domain || 'browser';

    const reasonEl = document.createElement('span');
    reasonEl.className = 'reason-tag';
    reasonEl.textContent = formatReason(tab);

    metaEl.appendChild(domainEl);
    metaEl.appendChild(reasonEl);
    info.appendChild(titleEl);
    info.appendChild(metaEl);

    const statusBadge = document.createElement('span');
    if (!tab.eligible) {
      statusBadge.className = 'status-badge badge-ineligible';
      statusBadge.textContent = 'SYSTEM';
    } else if (isBlocked) {
      statusBadge.className = 'status-badge badge-blocked';
      statusBadge.textContent = 'BLOCKED';
    } else {
      statusBadge.className = 'status-badge badge-online';
      statusBadge.textContent = 'ONLINE';
    }

    const switchLabel = document.createElement('label');
    switchLabel.className = 'switch';
    switchLabel.title = tab.eligible
      ? 'Toggle internet access (On = Online, Off = Blocked)'
      : 'Restricted URL cannot be blocked';

    const toggleInput = document.createElement('input');
    toggleInput.type = 'checkbox';
    toggleInput.checked = !isBlocked;
    toggleInput.disabled = !tab.eligible || !snap.enabled;
    toggleInput.addEventListener('change', async () => {
      const targetPolicy = toggleInput.checked ? TAB_POLICY.ONLINE : TAB_POLICY.BLOCKED;
      const res = await sendBg({
        type: MESSAGE_TYPES.SET_TAB_POLICY,
        tabId: tab.id,
        policy: targetPolicy
      });
      await refresh();
      if (!res?.success) {
        const msg = res?.failures?.[0]?.error || res?.error || 'Failed to update tab rule.';
        showFeedback(msg, 'error');
      }
    });

    const slider = document.createElement('span');
    slider.className = 'slider';
    switchLabel.appendChild(toggleInput);
    switchLabel.appendChild(slider);

    li.appendChild(cb);
    li.appendChild(winBadge);
    li.appendChild(favicon);
    li.appendChild(info);
    li.appendChild(statusBadge);
    li.appendChild(switchLabel);
    frag.appendChild(li);
  });

  els.tabList.appendChild(frag);
}

async function refresh() {
  const res = await sendBg({ type: MESSAGE_TYPES.GET_STATE_SNAPSHOT });
  if (res && res.success) {
    state.snapshot = res.data;
    render();
  } else {
    showFeedback(res?.error || 'Unable to load TabGuard state.', 'error');
  }
}

async function handleBatchAction(targetPolicy) {
  const ids = [...state.selectedIds];
  if (ids.length === 0) return;

  const res = await sendBg({
    type: MESSAGE_TYPES.BATCH_SET_TABS_POLICY,
    tabIds: ids,
    policy: targetPolicy
  });

  await refresh();

  const verb = targetPolicy === TAB_POLICY.BLOCKED ? 'Blocked' : 'Restored';
  if (res?.success) {
    const okCount = res.succeededTabIds.length;
    const failCount = res.failures?.length || 0;
    if (failCount > 0) {
      const firstErr = res.failures[0].error;
      showFeedback(
        `${verb} ${okCount} tab(s); ${failCount} skipped/failed (${firstErr}).`,
        'warning'
      );
    } else {
      showFeedback(`${verb} ${okCount} selected tab(s).`, 'success');
    }
  } else {
    const firstErr = res?.failures?.[0]?.error || res?.error || 'Batch update failed.';
    showFeedback(`Operation failed: ${firstErr}`, 'error');
  }
}

// Event Listeners
els.globalEnableToggle.addEventListener('change', async () => {
  const res = await sendBg({
    type: MESSAGE_TYPES.SET_GLOBAL_ENABLED,
    enabled: els.globalEnableToggle.checked
  });
  await refresh();
  if (!res?.success) {
    showFeedback(res?.errors?.[0]?.error || 'Failed to toggle TabGuard.', 'error');
  } else {
    showFeedback(
      els.globalEnableToggle.checked
        ? 'TabGuard protection enabled.'
        : 'TabGuard disabled — all managed restrictions removed.',
      'success'
    );
  }
});

els.pauseBtn.addEventListener('click', async () => {
  const nextPaused = !state.snapshot?.paused;
  await sendBg({ type: MESSAGE_TYPES.SET_GLOBAL_PAUSED, paused: nextPaused });
  await refresh();
  showFeedback(
    nextPaused ? 'Protection paused (tabs temporarily online).' : 'Protection resumed.',
    'success'
  );
});

els.modeBtns.forEach(btn => {
  btn.addEventListener('click', async () => {
    const res = await sendBg({
      type: MESSAGE_TYPES.SET_MODE,
      mode: btn.dataset.mode
    });
    await refresh();
    if (!res?.success) {
      showFeedback(res?.error || 'Failed to switch mode.', 'error');
    }
  });
});

els.openDashboardBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
});

els.openSettingsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

els.searchInput.addEventListener('input', () => {
  state.search = els.searchInput.value;
  render();
});

els.sortSelect.addEventListener('change', () => {
  state.sort = els.sortSelect.value;
  render();
});

els.filterPills.forEach(pill => {
  pill.addEventListener('click', () => {
    els.filterPills.forEach(p => p.classList.remove('active'));
    pill.classList.add('active');
    state.filter = pill.dataset.filter;
    render();
  });
});

// Selection Helpers
els.selAllBtn.addEventListener('click', () => {
  for (const tab of getFilteredAndSortedTabs()) {
    state.selectedIds.add(tab.id);
  }
  render();
});

els.deselAllBtn.addEventListener('click', () => {
  state.selectedIds.clear();
  state.lastClickedIndex = null;
  render();
});

els.invertSelBtn.addEventListener('click', () => {
  for (const tab of getFilteredAndSortedTabs()) {
    if (state.selectedIds.has(tab.id)) {
      state.selectedIds.delete(tab.id);
    } else {
      state.selectedIds.add(tab.id);
    }
  }
  render();
});

els.selActiveBtn.addEventListener('click', () => {
  state.selectedIds.clear();
  for (const tab of state.snapshot?.tabs || []) {
    if (tab.active) state.selectedIds.add(tab.id);
  }
  render();
});

els.selYoutubeBtn.addEventListener('click', () => {
  state.selectedIds.clear();
  for (const tab of state.snapshot?.tabs || []) {
    if (tab.isYouTube) state.selectedIds.add(tab.id);
  }
  render();
});

els.selBlockedBtn.addEventListener('click', () => {
  state.selectedIds.clear();
  for (const tab of state.snapshot?.tabs || []) {
    if (tab.policy === TAB_POLICY.BLOCKED) state.selectedIds.add(tab.id);
  }
  render();
});

els.selOnlineBtn.addEventListener('click', () => {
  state.selectedIds.clear();
  for (const tab of state.snapshot?.tabs || []) {
    if (tab.policy === TAB_POLICY.ONLINE) state.selectedIds.add(tab.id);
  }
  render();
});

// Batch Actions
els.blockSelectedBtn.addEventListener('click', () => {
  handleBatchAction(TAB_POLICY.BLOCKED);
});

els.allowSelectedBtn.addEventListener('click', () => {
  handleBatchAction(TAB_POLICY.ONLINE);
});

els.blockAllBtn.addEventListener('click', async () => {
  const exec = async () => {
    const res = await sendBg({ type: MESSAGE_TYPES.BLOCK_ALL_ELIGIBLE });
    await refresh();
    if (res?.success) {
      showFeedback(`Blocked ${res.succeededTabIds.length} eligible tab(s).`, 'success');
    } else {
      showFeedback(res?.failures?.[0]?.error || 'Failed to block all tabs.', 'error');
    }
  };

  if (state.snapshot?.settings?.confirmBeforeBlockAll) {
    openConfirm(
      'Block All Eligible Tabs?',
      'This will block new network requests across all eligible open tabs (except whitelisted exclusions).',
      exec
    );
  } else {
    await exec();
  }
});

els.allowAllBtn.addEventListener('click', async () => {
  const res = await sendBg({ type: MESSAGE_TYPES.ALLOW_ALL_TABS });
  await refresh();
  if (res?.success) {
    showFeedback(`Restored internet access for ${res.succeededTabIds.length} tab(s).`, 'success');
  } else {
    showFeedback('Failed to restore all tabs.', 'error');
  }
});

els.confirmCancelBtn.addEventListener('click', closeConfirm);
els.confirmOkBtn.addEventListener('click', async () => {
  const fn = state.pendingConfirmAction;
  closeConfirm();
  if (fn) await fn();
});

refresh();
