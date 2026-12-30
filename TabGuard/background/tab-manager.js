import {
  TAB_POLICY,
  OPERATING_MODES,
  MESSAGE_TYPES,
  POLICY_REASON,
  DEFAULT_SETTINGS
} from '../utils/constants.js';
import {
  extractDomain,
  isYouTubeUrl,
  generateId,
  safeSendTabMessage,
  AsyncQueue
} from '../utils/helpers.js';
import {
  isTabEligible,
  isValidPolicy,
  isValidMode,
  normalizeDomainInput,
  isValidDomain,
  matchesDomainExclusion,
  sanitizeGroupName
} from '../utils/validators.js';
import { evaluateTabPolicy, evaluateAllTabs } from './policy-engine.js';

export class TabManager {
  constructor(stateManager, ruleManager) {
    this.state = stateManager;
    this.rules = ruleManager;
    this._opQueue = new AsyncQueue();
  }

  /**
   * Queries all open tabs across all Chrome windows and enriches them
   * with window index labels, eligibility, domain, YouTube flag, and effective policy.
   */
  async getEnrichedTabs() {
    const [tabs, windows] = await Promise.all([
      chrome.tabs.query({}),
      chrome.windows.getAll({ populate: false })
    ]);

    // Map windowId -> stable 1-based display index (W1, W2, ...)
    const sortedWindows = [...windows].sort((a, b) => a.id - b.id);
    const windowIndexMap = new Map();
    sortedWindows.forEach((win, idx) => {
      windowIndexMap.set(win.id, {
        windowNumber: idx + 1,
        focused: Boolean(win.focused),
        incognito: Boolean(win.incognito)
      });
    });

    const snapshot = this.state.getSnapshot();
    const enriched = [];

    for (const tab of tabs) {
      const url = tab.pendingUrl || tab.url || '';
      const domain = extractDomain(url);
      const evaluation = evaluateTabPolicy(tab, snapshot);
      const winInfo = windowIndexMap.get(tab.windowId) || {
        windowNumber: 1,
        focused: false,
        incognito: Boolean(tab.incognito)
      };

      const appliedState = this.rules.getTabAppliedState(tab.id);

      enriched.push({
        id: tab.id,
        windowId: tab.windowId,
        windowNumber: winInfo.windowNumber,
        windowFocused: winInfo.focused,
        incognito: Boolean(tab.incognito),
        index: tab.index,
        title: tab.title || url || 'Untitled Tab',
        url,
        domain,
        favIconUrl: tab.favIconUrl || '',
        active: Boolean(tab.active),
        audible: Boolean(tab.audible),
        isYouTube: isYouTubeUrl(url),
        eligible: evaluation.eligible,
        policy: evaluation.policy,
        appliedState,
        reason: evaluation.reason,
        exclusionDomain: evaluation.exclusionDomain || null,
        groupIds: evaluation.groupIds,
        hasManualOverride: Object.prototype.hasOwnProperty.call(
          snapshot.manualPolicies,
          tab.id
        ),
        blockedRequests: snapshot.blockedRequestCounts[tab.id] || 0
      });
    }

    return enriched;
  }

  async getFullDashboardSnapshot() {
    const tabs = await this.getEnrichedTabs();
    const stateSnapshot = this.state.getSnapshot();
    return {
      ...stateSnapshot,
      tabs,
      ruleCount: this.rules.tabRuleMap.size,
      maxRules: this.rules.getMaxSessionRules()
    };
  }

  /**
   * Re-evaluates all open tabs and applies declarativeNetRequest rules atomically.
   * Also notifies YouTube content scripts of any status changes.
   */
  async syncAllTabs(options = {}) {
    return this._opQueue.enqueue(async () => {
      return this._syncAllTabsInternal(options);
    });
  }

  async _syncAllTabsInternal(options = {}) {
    const tabs = await chrome.tabs.query({});
    const snapshot = this.state.getSnapshot();
    const previousStates = new Map();
    for (const [tabId, info] of this.rules.tabRuleMap.entries()) {
      previousStates.set(tabId, info.lastAppliedState);
    }

    const desiredPolicies = evaluateAllTabs(tabs, snapshot);
    const result = await this.rules.reconcileRules(desiredPolicies, {
      blockMainFrame: snapshot.settings.blockMainFrame,
      cleanupClosedTabs: true
    });

    if (result.success) {
      this._saveRestartSnapshots(tabs, desiredPolicies, snapshot);
      if (options.notifyContentScripts !== false) {
        await this._notifyChangedYouTubeTabs(tabs, desiredPolicies, previousStates, snapshot.settings);
      }
    }

    return {
      ...result,
      desiredPolicies
    };
  }

  /**
   * Batch block or allow multiple selected tabs simultaneously.
   * Validates existence, eligibility, and exclusions; never reports success
   * unless declarativeNetRequest.updateSessionRules succeeds.
   */
  async batchSetTabsPolicy(tabIds, targetPolicy) {
    if (!Array.isArray(tabIds) || tabIds.length === 0) {
      return {
        success: false,
        succeededTabIds: [],
        failures: [{ tabId: -1, error: 'No tabs selected.' }]
      };
    }
    if (!isValidPolicy(targetPolicy)) {
      return {
        success: false,
        succeededTabIds: [],
        failures: [{ tabId: -1, error: `Invalid policy: ${targetPolicy}` }]
      };
    }

    return this._opQueue.enqueue(async () => {
      const uniqueIds = [...new Set(tabIds.map(Number).filter(Number.isInteger))];
      const allTabs = await chrome.tabs.query({});
      const tabById = new Map(allTabs.map(t => [t.id, t]));
      const snapshot = this.state.getSnapshot();

      const failures = [];
      const candidateTabIds = [];
      const previousManualPolicies = new Map();

      for (const tabId of uniqueIds) {
        const tab = tabById.get(tabId);
        if (!tab) {
          failures.push({ tabId, error: 'Tab no longer exists (may have been closed).' });
          continue;
        }
        if (!isTabEligible(tab)) {
          failures.push({
            tabId,
            title: tab.title,
            error: 'Browser-internal or unsupported URL cannot be blocked.'
          });
          continue;
        }

        // Check if an active exclusion prevents manual blocking
        if (
          targetPolicy === TAB_POLICY.BLOCKED &&
          !snapshot.settings.allowManualOverrideOverExclusion
        ) {
          const domain = extractDomain(tab.pendingUrl || tab.url || '');
          const matchedEx = snapshot.exclusions.find(ex =>
            matchesDomainExclusion(domain, ex)
          );
          if (matchedEx) {
            failures.push({
              tabId,
              title: tab.title,
              error: `Excluded by whitelist rule (${matchedEx.domain}).`
            });
            continue;
          }
        }

        candidateTabIds.push(tabId);
        previousManualPolicies.set(tabId, this.state.session.manualPolicies[tabId]);
      }

      if (candidateTabIds.length === 0) {
        return {
          success: false,
          succeededTabIds: [],
          failures
        };
      }

      // Apply manual overrides tentatively
      for (const tabId of candidateTabIds) {
        this.state.setManualPolicy(tabId, targetPolicy);
      }

      const syncResult = await this._syncAllTabsInternal();

      if (!syncResult.success) {
        // Roll back manual overrides on rule update failure
        for (const [tabId, prevVal] of previousManualPolicies.entries()) {
          this.state.setManualPolicy(tabId, prevVal);
        }
        return {
          success: false,
          succeededTabIds: [],
          failures: [
            ...failures,
            ...syncResult.errors.map(e => ({
              tabId: e.tabId,
              error: e.error
            }))
          ]
        };
      }

      await Promise.all([
        this.state.saveSessionImmediate(),
        this.state.saveLocalImmediate()
      ]);

      return {
        success: true,
        succeededTabIds: candidateTabIds,
        failures
      };
    });
  }

  async setTabPolicy(tabId, targetPolicy) {
    return this.batchSetTabsPolicy([tabId], targetPolicy);
  }

  async blockAllEligibleTabs() {
    const tabs = await chrome.tabs.query({});
    const eligibleIds = tabs.filter(isTabEligible).map(t => t.id);
    if (eligibleIds.length === 0) {
      return { success: true, succeededTabIds: [], failures: [] };
    }
    return this.batchSetTabsPolicy(eligibleIds, TAB_POLICY.BLOCKED);
  }

  async allowAllTabs() {
    return this._opQueue.enqueue(async () => {
      const tabs = await chrome.tabs.query({});
      const prevManual = { ...this.state.session.manualPolicies };
      const prevGroupPolicies = this.state.local.groups.map(g => ({ id: g.id, policy: g.policy }));

      // Set all eligible tabs to ONLINE or clear blocking manual/group policies
      for (const tab of tabs) {
        if (isTabEligible(tab)) {
          this.state.setManualPolicy(tab.id, TAB_POLICY.ONLINE);
        }
      }
      for (const group of this.state.local.groups) {
        if (group.policy === TAB_POLICY.BLOCKED) {
          group.policy = TAB_POLICY.ONLINE;
          group.updatedAt = Date.now();
        }
      }

      const syncResult = await this._syncAllTabsInternal();
      if (!syncResult.success) {
        this.state.session.manualPolicies = prevManual;
        for (const gp of prevGroupPolicies) {
          const g = this.state.local.groups.find(x => x.id === gp.id);
          if (g) g.policy = gp.policy;
        }
        return { success: false, succeededTabIds: [], failures: syncResult.errors };
      }

      await Promise.all([
        this.state.saveSessionImmediate(),
        this.state.saveLocalImmediate()
      ]);

      return {
        success: true,
        succeededTabIds: tabs.filter(isTabEligible).map(t => t.id),
        failures: []
      };
    });
  }

  async clearManualOverride(tabId) {
    return this._opQueue.enqueue(async () => {
      const prev = this.state.session.manualPolicies[tabId];
      this.state.clearManualPolicy(tabId);
      const syncResult = await this._syncAllTabsInternal();
      if (!syncResult.success) {
        this.state.setManualPolicy(tabId, prev);
        return { success: false, errors: syncResult.errors };
      }
      await this.state.saveSessionImmediate();
      return { success: true };
    });
  }

  async setGlobalEnabled(enabled) {
    return this._opQueue.enqueue(async () => {
      const prev = this.state.local.enabled;
      this.state.local.enabled = Boolean(enabled);
      if (enabled) {
        this.state.local.paused = false;
      }
      this.state.local.lastPolicyUpdate = Date.now();

      if (!this.state.local.enabled) {
        const clearRes = await this.rules.clearAllRules();
        if (!clearRes.success) {
          this.state.local.enabled = prev;
          return { success: false, errors: clearRes.errors };
        }
        const tabs = await chrome.tabs.query({});
        const desired = evaluateAllTabs(tabs, this.state.getSnapshot());
        await this._notifyChangedYouTubeTabs(tabs, desired, new Map(), this.state.local.settings);
      } else {
        const syncRes = await this._syncAllTabsInternal();
        if (!syncRes.success) {
          this.state.local.enabled = prev;
          return { success: false, errors: syncRes.errors };
        }
      }

      await this.state.saveLocalImmediate();
      return { success: true, enabled: this.state.local.enabled };
    });
  }

  async setGlobalPaused(paused) {
    return this._opQueue.enqueue(async () => {
      const prev = this.state.local.paused;
      this.state.local.paused = Boolean(paused);
      this.state.local.lastPolicyUpdate = Date.now();

      const syncRes = await this._syncAllTabsInternal();
      if (!syncRes.success) {
        this.state.local.paused = prev;
        return { success: false, errors: syncRes.errors };
      }
      await this.state.saveLocalImmediate();
      return { success: true, paused: this.state.local.paused };
    });
  }

  async setMode(mode) {
    if (!isValidMode(mode)) {
      return { success: false, error: `Invalid operating mode: ${mode}` };
    }
    return this._opQueue.enqueue(async () => {
      const prevMode = this.state.local.mode;
      this.state.local.mode = mode;
      this.state.local.lastPolicyUpdate = Date.now();

      // In Smart Active mode, if user configured not to respect manual overrides,
      // or when switching modes, evaluate cleanly
      if (
        mode === OPERATING_MODES.SMART_ACTIVE &&
        !this.state.local.settings.smartActiveRespectsManualOverrides
      ) {
        this.state.session.manualPolicies = {};
      }

      const syncRes = await this._syncAllTabsInternal();
      if (!syncRes.success) {
        this.state.local.mode = prevMode;
        return { success: false, errors: syncRes.errors };
      }
      await Promise.all([
        this.state.saveLocalImmediate(),
        this.state.saveSessionImmediate()
      ]);
      return { success: true, mode };
    });
  }

  // --- Group Control (Mode C) ---

  async createGroup(name, tabIds = []) {
    const cleanName = sanitizeGroupName(name);
    if (!cleanName) {
      return { success: false, error: 'Group name cannot be empty.' };
    }
    return this._opQueue.enqueue(async () => {
      const validIds = [...new Set((tabIds || []).map(Number).filter(Number.isInteger))];
      const group = {
        id: generateId('grp'),
        name: cleanName,
        policy: null, // null = inherit, 'online', or 'blocked'
        tabIds: validIds,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      this.state.local.groups.push(group);
      await this.state.saveLocalImmediate();
      return { success: true, group };
    });
  }

  async renameGroup(groupId, newName) {
    const cleanName = sanitizeGroupName(newName);
    if (!cleanName) {
      return { success: false, error: 'Group name cannot be empty.' };
    }
    return this._opQueue.enqueue(async () => {
      const group = this.state.local.groups.find(g => g.id === groupId);
      if (!group) {
        return { success: false, error: 'Group not found.' };
      }
      group.name = cleanName;
      group.updatedAt = Date.now();
      await this.state.saveLocalImmediate();
      return { success: true, group };
    });
  }

  async deleteGroup(groupId) {
    return this._opQueue.enqueue(async () => {
      const idx = this.state.local.groups.findIndex(g => g.id === groupId);
      if (idx === -1) {
        return { success: false, error: 'Group not found.' };
      }
      this.state.local.groups.splice(idx, 1);
      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, errors: syncRes.errors };
    });
  }

  async addTabsToGroup(groupId, tabIds) {
    return this._opQueue.enqueue(async () => {
      const group = this.state.local.groups.find(g => g.id === groupId);
      if (!group) {
        return { success: false, error: 'Group not found.' };
      }
      const existing = new Set(group.tabIds || []);
      for (const id of tabIds || []) {
        if (Number.isInteger(Number(id))) {
          existing.add(Number(id));
        }
      }
      group.tabIds = [...existing];
      group.updatedAt = Date.now();
      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, group, errors: syncRes.errors };
    });
  }

  async removeTabsFromGroup(groupId, tabIds) {
    return this._opQueue.enqueue(async () => {
      const group = this.state.local.groups.find(g => g.id === groupId);
      if (!group) {
        return { success: false, error: 'Group not found.' };
      }
      const removeSet = new Set((tabIds || []).map(Number));
      group.tabIds = (group.tabIds || []).filter(id => !removeSet.has(id));
      group.updatedAt = Date.now();
      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, group, errors: syncRes.errors };
    });
  }

  async setGroupPolicy(groupId, policy) {
    if (policy !== null && !isValidPolicy(policy)) {
      return { success: false, error: 'Invalid group policy.' };
    }
    return this._opQueue.enqueue(async () => {
      const group = this.state.local.groups.find(g => g.id === groupId);
      if (!group) {
        return { success: false, error: 'Group not found.' };
      }
      const prevPolicy = group.policy;
      const prevManual = { ...this.state.session.manualPolicies };

      group.policy = policy;
      group.updatedAt = Date.now();
      // Clear manual overrides on member tabs so the explicit group action takes effect
      for (const tId of group.tabIds || []) {
        delete this.state.session.manualPolicies[tId];
      }
      this.state.local.lastPolicyUpdate = Date.now();

      const syncRes = await this._syncAllTabsInternal();
      if (!syncRes.success) {
        group.policy = prevPolicy;
        this.state.session.manualPolicies = prevManual;
        return { success: false, errors: syncRes.errors };
      }

      await Promise.all([
        this.state.saveLocalImmediate(),
        this.state.saveSessionImmediate()
      ]);
      return { success: true, group };
    });
  }

  // --- Exclusions / Whitelist ---

  async addExclusion({ domain, includeSubdomains = true, note = '' }) {
    const normalized = normalizeDomainInput(domain);
    if (!isValidDomain(normalized)) {
      return { success: false, error: 'Please enter a valid domain name (e.g. mail.google.com).' };
    }

    return this._opQueue.enqueue(async () => {
      const duplicate = this.state.local.exclusions.find(
        e => e.domain === normalized
      );
      if (duplicate) {
        return { success: false, error: `${normalized} is already in the exclusion list.` };
      }

      const item = {
        id: generateId('ex'),
        domain: normalized,
        includeSubdomains: Boolean(includeSubdomains),
        enabled: true,
        note: String(note || '').trim().slice(0, 120),
        createdAt: Date.now()
      };
      this.state.local.exclusions.push(item);
      this.state.local.lastPolicyUpdate = Date.now();

      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, exclusion: item, errors: syncRes.errors };
    });
  }

  async updateExclusion(id, updates) {
    return this._opQueue.enqueue(async () => {
      const item = this.state.local.exclusions.find(e => e.id === id);
      if (!item) {
        return { success: false, error: 'Exclusion rule not found.' };
      }
      if (typeof updates.domain === 'string') {
        const normalized = normalizeDomainInput(updates.domain);
        if (!isValidDomain(normalized)) {
          return { success: false, error: 'Invalid domain name.' };
        }
        item.domain = normalized;
      }
      if (typeof updates.enabled === 'boolean') {
        item.enabled = updates.enabled;
      }
      if (typeof updates.includeSubdomains === 'boolean') {
        item.includeSubdomains = updates.includeSubdomains;
      }
      if (typeof updates.note === 'string') {
        item.note = updates.note.trim().slice(0, 120);
      }

      this.state.local.lastPolicyUpdate = Date.now();
      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, exclusion: item, errors: syncRes.errors };
    });
  }

  async removeExclusion(id) {
    return this._opQueue.enqueue(async () => {
      const idx = this.state.local.exclusions.findIndex(e => e.id === id);
      if (idx === -1) {
        return { success: false, error: 'Exclusion rule not found.' };
      }
      this.state.local.exclusions.splice(idx, 1);
      this.state.local.lastPolicyUpdate = Date.now();
      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, errors: syncRes.errors };
    });
  }

  // --- Settings ---

  async updateSettings(partialSettings) {
    return this._opQueue.enqueue(async () => {
      this.state.local.settings = {
        ...this.state.local.settings,
        ...(partialSettings || {})
      };
      this.state.local.lastPolicyUpdate = Date.now();
      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, settings: this.state.local.settings };
    });
  }

  async resetSettings() {
    return this._opQueue.enqueue(async () => {
      this.state.local.settings = { ...DEFAULT_SETTINGS };
      this.state.local.mode = DEFAULT_SETTINGS.defaultMode;
      this.state.local.lastPolicyUpdate = Date.now();
      const syncRes = await this._syncAllTabsInternal();
      await this.state.saveLocalImmediate();
      return { success: syncRes.success, settings: this.state.local.settings };
    });
  }

  // --- Restart Reconciliation ---

  /**
   * Reconciles saved URL-based policy snapshots against newly assigned Chrome tab IDs
   * after a full browser restart.
   */
  async reconcileAfterRestart() {
    return this._opQueue.enqueue(async () => {
      const { settings, restartSnapshots } = this.state.local;
      if (!settings.restoreStatesOnRestart || !Array.isArray(restartSnapshots) || restartSnapshots.length === 0) {
        return { restoredCount: 0 };
      }

      const tabs = await chrome.tabs.query({});
      const remainingSnapshots = [...restartSnapshots];
      let restoredCount = 0;

      // Clear stale group tabIds from previous browser session
      const groupByName = new Map(this.state.local.groups.map(g => [g.name, g]));
      for (const g of this.state.local.groups) {
        g.tabIds = [];
      }

      for (const tab of tabs) {
        if (!isTabEligible(tab)) continue;
        const url = tab.pendingUrl || tab.url || '';
        const snapIdx = remainingSnapshots.findIndex(s => s.url === url);
        if (snapIdx !== -1) {
          const snap = remainingSnapshots.splice(snapIdx, 1)[0];
          if (snap.policy === TAB_POLICY.BLOCKED || snap.policy === TAB_POLICY.ONLINE) {
            this.state.setManualPolicy(tab.id, snap.policy);
            restoredCount += 1;
          }
          if (Array.isArray(snap.groupNames)) {
            for (const gName of snap.groupNames) {
              const grp = groupByName.get(gName);
              if (grp && !grp.tabIds.includes(tab.id)) {
                grp.tabIds.push(tab.id);
              }
            }
          }
        }
      }

      await Promise.all([
        this.state.saveSessionImmediate(),
        this.state.saveLocalImmediate()
      ]);

      await this._syncAllTabsInternal();
      return { restoredCount };
    });
  }

  _saveRestartSnapshots(tabs, desiredPolicies, snapshot) {
    if (!snapshot.settings.restoreStatesOnRestart) {
      return;
    }
    const groupNameById = new Map((snapshot.groups || []).map(g => [g.id, g.name]));
    const snapshots = [];

    for (const tab of tabs) {
      if (!isTabEligible(tab)) continue;
      const evalRes = desiredPolicies.get(tab.id);
      if (!evalRes) continue;
      const hasManual = Object.prototype.hasOwnProperty.call(snapshot.manualPolicies, tab.id);
      const groupNames = (evalRes.groupIds || [])
        .map(id => groupNameById.get(id))
        .filter(Boolean);

      if (hasManual || groupNames.length > 0 || evalRes.policy === TAB_POLICY.BLOCKED) {
        snapshots.push({
          url: tab.pendingUrl || tab.url || '',
          policy: evalRes.policy,
          groupNames,
          savedAt: Date.now()
        });
      }
    }

    this.state.local.restartSnapshots = snapshots.slice(0, 200);
    this.state.scheduleSaveLocal();
  }

  async _notifyChangedYouTubeTabs(tabs, desiredPolicies, previousStates, settings) {
    for (const tab of tabs) {
      const url = tab.pendingUrl || tab.url || '';
      if (!isYouTubeUrl(url)) continue;
      const evalRes = desiredPolicies.get(tab.id);
      if (!evalRes) continue;
      const prevState = previousStates.get(tab.id) || TAB_POLICY.ONLINE;
      const newState = evalRes.policy;
      if (prevState !== newState) {
        await safeSendTabMessage(tab.id, {
          type: MESSAGE_TYPES.TAB_STATUS_CHANGED,
          policy: newState,
          autoPause: Boolean(settings.youtubeAutoPause),
          autoResume: Boolean(settings.youtubeAutoResume)
        });
      }
    }
  }
}
