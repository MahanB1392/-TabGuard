import {
  OPERATING_MODES,
  DEFAULT_SETTINGS,
  STORAGE_KEYS
} from '../utils/constants.js';
import { debounce } from '../utils/helpers.js';

function createDefaultLocalState() {
  return {
    enabled: true,
    paused: false,
    mode: OPERATING_MODES.MANUAL,
    settings: { ...DEFAULT_SETTINGS },
    exclusions: [], // Array<{ id, domain, includeSubdomains, enabled, note, createdAt }>
    groups: [],     // Array<{ id, name, policy, tabIds, createdAt, updatedAt }>
    restartSnapshots: [], // Array<{ url, domain, policy, groupNames, savedAt }>
    lastPolicyUpdate: null
  };
}

function createDefaultSessionState() {
  return {
    manualPolicies: {}, // { [tabId: number]: 'online' | 'blocked' }
    blockedRequestCounts: {}, // { [tabId: number]: number }
    totalBlockedRequests: 0,
    telemetrySupported: false
  };
}

export class StateManager {
  constructor() {
    this.local = createDefaultLocalState();
    this.session = createDefaultSessionState();
    this._initialized = false;
    this._debouncedSaveLocal = debounce(() => this._flushLocal(), 100);
    this._debouncedSaveSession = debounce(() => this._flushSession(), 100);
  }

  async init() {
    if (this._initialized) {
      return;
    }

    const [localRes, sessionRes] = await Promise.all([
      chrome.storage.local.get(STORAGE_KEYS.LOCAL_STATE),
      chrome.storage.session
        ? chrome.storage.session.get(STORAGE_KEYS.SESSION_STATE)
        : Promise.resolve({})
    ]);

    const savedLocal = localRes?.[STORAGE_KEYS.LOCAL_STATE];
    if (savedLocal && typeof savedLocal === 'object') {
      this.local = {
        ...createDefaultLocalState(),
        ...savedLocal,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(savedLocal.settings || {})
        },
        exclusions: Array.isArray(savedLocal.exclusions) ? savedLocal.exclusions : [],
        groups: Array.isArray(savedLocal.groups) ? savedLocal.groups : [],
        restartSnapshots: Array.isArray(savedLocal.restartSnapshots) ? savedLocal.restartSnapshots : []
      };
    }

    const savedSession = sessionRes?.[STORAGE_KEYS.SESSION_STATE];
    if (savedSession && typeof savedSession === 'object') {
      this.session = {
        ...createDefaultSessionState(),
        ...savedSession,
        manualPolicies: savedSession.manualPolicies && typeof savedSession.manualPolicies === 'object'
          ? savedSession.manualPolicies
          : {},
        blockedRequestCounts: savedSession.blockedRequestCounts && typeof savedSession.blockedRequestCounts === 'object'
          ? savedSession.blockedRequestCounts
          : {}
      };
    }

    this._initialized = true;
  }

  async _flushLocal() {
    await chrome.storage.local.set({ [STORAGE_KEYS.LOCAL_STATE]: this.local });
  }

  async _flushSession() {
    if (chrome.storage.session) {
      await chrome.storage.session.set({ [STORAGE_KEYS.SESSION_STATE]: this.session });
    }
  }

  async saveLocalImmediate() {
    await this._flushLocal();
  }

  async saveSessionImmediate() {
    await this._flushSession();
  }

  scheduleSaveLocal() {
    this._debouncedSaveLocal();
  }

  scheduleSaveSession() {
    this._debouncedSaveSession();
  }

  getSnapshot() {
    return {
      enabled: this.local.enabled,
      paused: this.local.paused,
      mode: this.local.mode,
      settings: { ...this.local.settings },
      exclusions: this.local.exclusions.map(e => ({ ...e })),
      groups: this.local.groups.map(g => ({ ...g, tabIds: [...(g.tabIds || [])] })),
      manualPolicies: { ...this.session.manualPolicies },
      blockedRequestCounts: { ...this.session.blockedRequestCounts },
      totalBlockedRequests: this.session.totalBlockedRequests,
      telemetrySupported: this.session.telemetrySupported,
      lastPolicyUpdate: this.local.lastPolicyUpdate
    };
  }

  setManualPolicy(tabId, policy) {
    if (policy === null || policy === undefined) {
      delete this.session.manualPolicies[tabId];
    } else {
      this.session.manualPolicies[tabId] = policy;
    }
    this.local.lastPolicyUpdate = Date.now();
  }

  clearManualPolicy(tabId) {
    if (Object.prototype.hasOwnProperty.call(this.session.manualPolicies, tabId)) {
      delete this.session.manualPolicies[tabId];
      this.local.lastPolicyUpdate = Date.now();
      return true;
    }
    return false;
  }

  incrementBlockedRequest(tabId) {
    if (typeof tabId !== 'number' || tabId < 0) {
      return;
    }
    this.session.blockedRequestCounts[tabId] = (this.session.blockedRequestCounts[tabId] || 0) + 1;
    this.session.totalBlockedRequests += 1;
    this.scheduleSaveSession();
  }

  resetActivityStats() {
    this.session.blockedRequestCounts = {};
    this.session.totalBlockedRequests = 0;
    this.scheduleSaveSession();
  }

  removeTabReferences(tabId) {
    let changedLocal = false;
    let changedSession = false;

    if (Object.prototype.hasOwnProperty.call(this.session.manualPolicies, tabId)) {
      delete this.session.manualPolicies[tabId];
      changedSession = true;
    }
    if (Object.prototype.hasOwnProperty.call(this.session.blockedRequestCounts, tabId)) {
      delete this.session.blockedRequestCounts[tabId];
      changedSession = true;
    }

    for (const group of this.local.groups) {
      if (Array.isArray(group.tabIds) && group.tabIds.includes(tabId)) {
        group.tabIds = group.tabIds.filter(id => id !== tabId);
        changedLocal = true;
      }
    }

    if (changedSession) {
      this.scheduleSaveSession();
    }
    if (changedLocal) {
      this.scheduleSaveLocal();
    }
  }
}
