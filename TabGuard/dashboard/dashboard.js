import { MESSAGE_TYPES, TAB_POLICY } from '../utils/constants.js';

const state = {
  snapshot: null,
  selectedIds: new Set(),
  search: '',
  filter: 'all'
};

const els = {
  modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
  refreshBtn: document.getElementById('refreshBtn'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  feedbackBanner: document.getElementById('feedbackBanner'),
  metricTotal: document.getElementById('metricTotal'),
  metricOnline: document.getElementById('metricOnline'),
  metricBlocked: document.getElementById('metricBlocked'),
  metricBlockedReqs: document.getElementById('metricBlockedReqs'),
  telemetryNote: document.getElementById('telemetryNote'),
  metricRules: document.getElementById('metricRules'),
  metricLastUpdate: document.getElementById('metricLastUpdate'),
  blockSelectedBtn: document.getElementById('blockSelectedBtn'),
  allowSelectedBtn: document.getElementById('allowSelectedBtn'),
  selCountA: document.getElementById('selCountA'),
  selCountB: document.getElementById('selCountB'),
  searchInput: document.getElementById('searchInput'),
  filterSelect: document.getElementById('filterSelect'),
  selAllBtn: document.getElementById('selAllBtn'),
  deselAllBtn: document.getElementById('deselAllBtn'),
  invertSelBtn: document.getElementById('invertSelBtn'),
  masterCheckbox: document.getElementById('masterCheckbox'),
  tabTableBody: document.getElementById('tabTableBody'),
  createGroupForm: document.getElementById('createGroupForm'),
  newGroupName: document.getElementById('newGroupName'),
  groupsList: document.getElementById('groupsList')
};

async function sendBg(msg) {
  return chrome.runtime.sendMessage(msg);
}

function showFeedback(text, kind = 'success') {
  els.feedbackBanner.textContent = text;
  els.feedbackBanner.className = `feedback-banner ${kind}`;
  setTimeout(() => els.feedbackBanner.classList.add('hidden'), 4500);
}

function getVisibleTabs() {
  if (!state.snapshot) return [];
  const q = state.search.trim().toLowerCase();
  return state.snapshot.tabs.filter(tab => {
    if (q) {
      const hay = `${tab.title} ${tab.domain} ${tab.url}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (state.filter === 'online') return tab.policy === TAB_POLICY.ONLINE;
    if (state.filter === 'blocked') return tab.policy === TAB_POLICY.BLOCKED;
    if (state.filter === 'youtube') return tab.isYouTube;
    if (state.filter === 'selected') return state.selectedIds.has(tab.id);
    return true;
  });
}

function render() {
  const snap = state.snapshot;
  if (!snap) return;

  // Prune closed tabs
  const openSet = new Set(snap.tabs.map(t => t.id));
  for (const id of state.selectedIds) {
    if (!openSet.has(id)) state.selectedIds.delete(id);
  }

  for (const btn of els.modeBtns) {
    btn.classList.toggle('active', btn.dataset.mode === snap.mode);
  }

  const total = snap.tabs.length;
  const blocked = snap.tabs.filter(t => t.policy === TAB_POLICY.BLOCKED).length;
  const online = total - blocked;

  els.metricTotal.textContent = String(total);
  els.metricOnline.textContent = String(online);
  els.metricBlocked.textContent = String(blocked);
  els.metricBlockedReqs.textContent = snap.telemetrySupported
    ? String(snap.totalBlockedRequests)
    : 'N/A';
  els.telemetryNote.textContent = snap.telemetrySupported
    ? 'Measured via DNR Feedback (unpacked mode)'
    : 'DNR Feedback only active in unpacked Developer Mode';
  els.metricRules.textContent = `${snap.ruleCount} / ${snap.maxRules}`;
  els.metricLastUpdate.textContent = snap.lastPolicyUpdate
    ? `Last update: ${new Date(snap.lastPolicyUpdate).toLocaleTimeString()}`
    : 'Last update: —';

  const selCount = state.selectedIds.size;
  els.selCountA.textContent = String(selCount);
  els.selCountB.textContent = String(selCount);
  els.blockSelectedBtn.disabled = selCount === 0 || !snap.enabled;
  els.allowSelectedBtn.disabled = selCount === 0;

  // Render table
  const visible = getVisibleTabs();
  els.tabTableBody.innerHTML = '';
  for (const tab of visible) {
    const tr = document.createElement('tr');
    const isBlocked = tab.policy === TAB_POLICY.BLOCKED;

    const tdCb = document.createElement('td');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = state.selectedIds.has(tab.id);
    cb.addEventListener('change', () => {
      if (cb.checked) state.selectedIds.add(tab.id);
      else state.selectedIds.delete(tab.id);
      render();
    });
    tdCb.appendChild(cb);

    const tdWin = document.createElement('td');
    const winSpan = document.createElement('span');
    winSpan.className = 'win-badge';
    winSpan.textContent = `W${tab.windowNumber}`;
    tdWin.appendChild(winSpan);

    const tdTab = document.createElement('td');
    const cell = document.createElement('div');
    cell.className = 'tab-cell';
    const img = document.createElement('img');
    img.src = tab.favIconUrl || '../assets/icons/icon16.png';
    img.alt = '';
    img.addEventListener('error', () => { img.src = '../assets/icons/icon16.png'; });
    const textWrap = document.createElement('div');
    textWrap.className = 'tab-cell-text';
    const titleDiv = document.createElement('div');
    titleDiv.className = 'tab-cell-title';
    titleDiv.textContent = tab.title;
    const domDiv = document.createElement('div');
    domDiv.className = 'tab-cell-domain';
    domDiv.textContent = tab.domain || tab.url;
    textWrap.appendChild(titleDiv);
    textWrap.appendChild(domDiv);
    cell.appendChild(img);
    cell.appendChild(textWrap);
    tdTab.appendChild(cell);

    const tdReason = document.createElement('td');
    tdReason.textContent = tab.reason;

    const tdReqs = document.createElement('td');
    tdReqs.textContent = snap.telemetrySupported ? String(tab.blockedRequests) : '—';

    const tdStatus = document.createElement('td');
    const badge = document.createElement('span');
    if (!tab.eligible) {
      badge.className = 'badge badge-system';
      badge.textContent = 'SYSTEM';
    } else if (isBlocked) {
      badge.className = 'badge badge-blocked';
      badge.textContent = 'BLOCKED';
    } else {
      badge.className = 'badge badge-online';
      badge.textContent = 'ONLINE';
    }
    tdStatus.appendChild(badge);

    const tdToggle = document.createElement('td');
    const sw = document.createElement('label');
    sw.className = 'switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !isBlocked;
    input.disabled = !tab.eligible || !snap.enabled;
    input.addEventListener('change', async () => {
      const targetPolicy = input.checked ? TAB_POLICY.ONLINE : TAB_POLICY.BLOCKED;
      await sendBg({ type: MESSAGE_TYPES.SET_TAB_POLICY, tabId: tab.id, policy: targetPolicy });
      await refresh();
    });
    const slider = document.createElement('span');
    slider.className = 'slider';
    sw.appendChild(input);
    sw.appendChild(slider);
    tdToggle.appendChild(sw);

    tr.append(tdCb, tdWin, tdTab, tdReason, tdReqs, tdStatus, tdToggle);
    els.tabTableBody.appendChild(tr);
  }

  // Render Groups
  els.groupsList.innerHTML = '';
  if (snap.groups.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'hint-text';
    empty.textContent = 'No groups created yet.';
    els.groupsList.appendChild(empty);
  } else {
    for (const grp of snap.groups) {
      const card = document.createElement('div');
      card.className = 'group-card';

      const top = document.createElement('div');
      top.className = 'group-card-top';
      const title = document.createElement('span');
      title.className = 'group-name';
      title.textContent = grp.name;
      const badge = document.createElement('span');
      badge.className = `badge ${grp.policy === TAB_POLICY.BLOCKED ? 'badge-blocked' : 'badge-online'}`;
      badge.textContent = grp.policy ? grp.policy.toUpperCase() : 'INHERIT';
      top.append(title, badge);

      const meta = document.createElement('div');
      meta.className = 'group-meta';
      meta.textContent = `${grp.tabIds.length} tab(s) assigned`;

      const actions = document.createElement('div');
      actions.className = 'group-actions';

      const blockBtn = document.createElement('button');
      blockBtn.className = 'btn btn-danger btn-sm';
      blockBtn.textContent = 'Block Group';
      blockBtn.addEventListener('click', async () => {
        await sendBg({ type: MESSAGE_TYPES.SET_GROUP_POLICY, groupId: grp.id, policy: TAB_POLICY.BLOCKED });
        await refresh();
        showFeedback(`Blocked group "${grp.name}".`);
      });

      const allowBtn = document.createElement('button');
      allowBtn.className = 'btn btn-primary btn-sm';
      allowBtn.textContent = 'Allow Group';
      allowBtn.addEventListener('click', async () => {
        await sendBg({ type: MESSAGE_TYPES.SET_GROUP_POLICY, groupId: grp.id, policy: TAB_POLICY.ONLINE });
        await refresh();
        showFeedback(`Allowed group "${grp.name}".`);
      });

      const addSelBtn = document.createElement('button');
      addSelBtn.className = 'btn btn-ghost btn-sm';
      addSelBtn.textContent = '+ Add Selected';
      addSelBtn.disabled = state.selectedIds.size === 0;
      addSelBtn.addEventListener('click', async () => {
        await sendBg({
          type: MESSAGE_TYPES.ADD_TABS_TO_GROUP,
          groupId: grp.id,
          tabIds: [...state.selectedIds]
        });
        await refresh();
      });

      const remSelBtn = document.createElement('button');
      remSelBtn.className = 'btn btn-ghost btn-sm';
      remSelBtn.textContent = '− Remove Selected';
      remSelBtn.disabled = state.selectedIds.size === 0;
      remSelBtn.addEventListener('click', async () => {
        await sendBg({
          type: MESSAGE_TYPES.REMOVE_TABS_FROM_GROUP,
          groupId: grp.id,
          tabIds: [...state.selectedIds]
        });
        await refresh();
      });

      const renameBtn = document.createElement('button');
      renameBtn.className = 'btn btn-ghost btn-sm';
      renameBtn.textContent = 'Rename';
      renameBtn.addEventListener('click', async () => {
        const nextName = window.prompt('Rename group:', grp.name);
        if (nextName && nextName.trim()) {
          await sendBg({ type: MESSAGE_TYPES.RENAME_GROUP, groupId: grp.id, name: nextName });
          await refresh();
        }
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-ghost btn-sm';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        await sendBg({ type: MESSAGE_TYPES.DELETE_GROUP, groupId: grp.id });
        await refresh();
      });

      actions.append(blockBtn, allowBtn, addSelBtn, remSelBtn, renameBtn, delBtn);
      card.append(top, meta, actions);
      els.groupsList.appendChild(card);
    }
  }
}

async function refresh() {
  const res = await sendBg({ type: MESSAGE_TYPES.GET_STATE_SNAPSHOT });
  if (res?.success) {
    state.snapshot = res.data;
    render();
  }
}

els.modeBtns.forEach(btn => {
  btn.addEventListener('click', async () => {
    await sendBg({ type: MESSAGE_TYPES.SET_MODE, mode: btn.dataset.mode });
    await refresh();
  });
});

els.refreshBtn.addEventListener('click', refresh);
els.openSettingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());

els.searchInput.addEventListener('input', () => {
  state.search = els.searchInput.value;
  render();
});

els.filterSelect.addEventListener('change', () => {
  state.filter = els.filterSelect.value;
  render();
});

els.selAllBtn.addEventListener('click', () => {
  for (const t of getVisibleTabs()) state.selectedIds.add(t.id);
  render();
});

els.deselAllBtn.addEventListener('click', () => {
  state.selectedIds.clear();
  render();
});

els.invertSelBtn.addEventListener('click', () => {
  for (const t of getVisibleTabs()) {
    if (state.selectedIds.has(t.id)) state.selectedIds.delete(t.id);
    else state.selectedIds.add(t.id);
  }
  render();
});

els.masterCheckbox.addEventListener('change', () => {
  for (const t of getVisibleTabs()) {
    if (els.masterCheckbox.checked) state.selectedIds.add(t.id);
    else state.selectedIds.delete(t.id);
  }
  render();
});

els.blockSelectedBtn.addEventListener('click', async () => {
  const res = await sendBg({
    type: MESSAGE_TYPES.BATCH_SET_TABS_POLICY,
    tabIds: [...state.selectedIds],
    policy: TAB_POLICY.BLOCKED
  });
  await refresh();
  showFeedback(
    res?.success
      ? `Blocked ${res.succeededTabIds.length} tab(s).`
      : res?.failures?.[0]?.error || 'Failed to block selected tabs.',
    res?.success ? 'success' : 'error'
  );
});

els.allowSelectedBtn.addEventListener('click', async () => {
  const res = await sendBg({
    type: MESSAGE_TYPES.BATCH_SET_TABS_POLICY,
    tabIds: [...state.selectedIds],
    policy: TAB_POLICY.ONLINE
  });
  await refresh();
  showFeedback(
    res?.success
      ? `Restored ${res.succeededTabIds.length} tab(s).`
      : res?.failures?.[0]?.error || 'Failed to allow selected tabs.',
    res?.success ? 'success' : 'error'
  );
});

els.createGroupForm.addEventListener('submit', async e => {
  e.preventDefault();
  const name = els.newGroupName.value.trim();
  if (!name) return;
  const res = await sendBg({
    type: MESSAGE_TYPES.CREATE_GROUP,
    name,
    tabIds: [...state.selectedIds]
  });
  if (res?.success) {
    els.newGroupName.value = '';
    await refresh();
    showFeedback(`Created group "${res.group.name}".`);
  } else {
    showFeedback(res?.error || 'Failed to create group.', 'error');
  }
});

refresh();
