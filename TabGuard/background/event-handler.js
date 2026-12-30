import { MESSAGE_TYPES, OPERATING_MODES, TAB_POLICY } from '../utils/constants.js';
import { isYouTubeUrl, safeSendTabMessage } from '../utils/helpers.js';

export class EventHandler {
  constructor(stateManager, ruleManager, tabManager, ensureInitFn) {
    this.state = stateManager;
    this.rules = ruleManager;
    this.tabs = tabManager;
    this.ensureInit = ensureInitFn;
  }

  register() {
    // Tab lifecycle events
    chrome.tabs.onCreated.addListener(async () => {
      await this.ensureInit();
      await this.tabs.syncAllTabs();
    });

    chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
      if (!changeInfo.url && changeInfo.status !== 'complete') {
        return;
      }
      await this.ensureInit();
      await this.tabs.syncAllTabs();

      // If a YouTube tab finished loading while blocked, enforce auto-pause
      if (changeInfo.status === 'complete' && isYouTubeUrl(tab?.url || '')) {
        const applied = this.rules.getTabAppliedState(tabId);
        if (applied === TAB_POLICY.BLOCKED) {
          await safeSendTabMessage(tabId, {
            type: MESSAGE_TYPES.TAB_STATUS_CHANGED,
            policy: TAB_POLICY.BLOCKED,
            autoPause: Boolean(this.state.local.settings.youtubeAutoPause),
            autoResume: Boolean(this.state.local.settings.youtubeAutoResume)
          });
        }
      }
    });

    chrome.tabs.onRemoved.addListener(async tabId => {
      await this.ensureInit();
      this.state.removeTabReferences(tabId);
      await this.tabs.syncAllTabs({ notifyContentScripts: false });
    });

    chrome.tabs.onActivated.addListener(async () => {
      await this.ensureInit();
      // Only re-evaluate on tab switch when in Smart Active mode;
      // in Manual and Group modes, switching tabs must NEVER alter tab policies.
      if (this.state.local.mode === OPERATING_MODES.SMART_ACTIVE) {
        await this.tabs.syncAllTabs();
      }
    });

    chrome.tabs.onReplaced.addListener(async (addedTabId, removedTabId) => {
      await this.ensureInit();
      const prevPolicy = this.state.session.manualPolicies[removedTabId];
      if (prevPolicy) {
        this.state.setManualPolicy(addedTabId, prevPolicy);
      }
      this.state.removeTabReferences(removedTabId);
      await this.tabs.syncAllTabs();
    });

    if (chrome.webNavigation && chrome.webNavigation.onCommitted) {
      chrome.webNavigation.onCommitted.addListener(async details => {
        if (details.frameId !== 0) return;
        await this.ensureInit();
        await this.tabs.syncAllTabs();
      });
    }

    // Real-time blocked request telemetry (available in unpacked Developer Mode)
    if (
      chrome.declarativeNetRequest &&
      chrome.declarativeNetRequest.onRuleMatchedDebug
    ) {
      this.state.session.telemetrySupported = true;
      chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(info => {
        const tabId = info?.request?.tabId;
        if (typeof tabId === 'number' && tabId >= 0) {
          this.state.incrementBlockedRequest(tabId);
        }
      });
    }

    // UI & Content Script messaging
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this._handleMessage(message, sender)
        .then(sendResponse)
        .catch(err => {
          sendResponse({
            success: false,
            error: err?.message || 'Unexpected background error.'
          });
        });
      return true;
    });
  }

  async _handleMessage(message, sender) {
    await this.ensureInit();

    if (!message || typeof message.type !== 'string') {
      return { success: false, error: 'Malformed message.' };
    }

    switch (message.type) {
      case MESSAGE_TYPES.GET_STATE_SNAPSHOT: {
        const snapshot = await this.tabs.getFullDashboardSnapshot();
        return { success: true, data: snapshot };
      }

      case MESSAGE_TYPES.SET_GLOBAL_ENABLED:
        return this.tabs.setGlobalEnabled(message.enabled);

      case MESSAGE_TYPES.SET_GLOBAL_PAUSED:
        return this.tabs.setGlobalPaused(message.paused);

      case MESSAGE_TYPES.SET_MODE:
        return this.tabs.setMode(message.mode);

      case MESSAGE_TYPES.SET_TAB_POLICY:
        return this.tabs.setTabPolicy(message.tabId, message.policy);

      case MESSAGE_TYPES.BATCH_SET_TABS_POLICY:
        return this.tabs.batchSetTabsPolicy(message.tabIds, message.policy);

      case MESSAGE_TYPES.BLOCK_ALL_ELIGIBLE:
        return this.tabs.blockAllEligibleTabs();

      case MESSAGE_TYPES.ALLOW_ALL_TABS:
        return this.tabs.allowAllTabs();

      case MESSAGE_TYPES.CLEAR_MANUAL_OVERRIDE:
        return this.tabs.clearManualOverride(message.tabId);

      case MESSAGE_TYPES.CREATE_GROUP:
        return this.tabs.createGroup(message.name, message.tabIds);

      case MESSAGE_TYPES.RENAME_GROUP:
        return this.tabs.renameGroup(message.groupId, message.name);

      case MESSAGE_TYPES.DELETE_GROUP:
        return this.tabs.deleteGroup(message.groupId);

      case MESSAGE_TYPES.ADD_TABS_TO_GROUP:
        return this.tabs.addTabsToGroup(message.groupId, message.tabIds);

      case MESSAGE_TYPES.REMOVE_TABS_FROM_GROUP:
        return this.tabs.removeTabsFromGroup(message.groupId, message.tabIds);

      case MESSAGE_TYPES.SET_GROUP_POLICY:
        return this.tabs.setGroupPolicy(message.groupId, message.policy);

      case MESSAGE_TYPES.ADD_EXCLUSION:
        return this.tabs.addExclusion(message.exclusion || {});

      case MESSAGE_TYPES.UPDATE_EXCLUSION:
        return this.tabs.updateExclusion(message.id, message.updates || {});

      case MESSAGE_TYPES.REMOVE_EXCLUSION:
        return this.tabs.removeExclusion(message.id);

      case MESSAGE_TYPES.UPDATE_SETTINGS:
        return this.tabs.updateSettings(message.settings || {});

      case MESSAGE_TYPES.RESET_SETTINGS:
        return this.tabs.resetSettings();

      case MESSAGE_TYPES.RESET_ACTIVITY_STATS:
        this.state.resetActivityStats();
        return { success: true };

      case MESSAGE_TYPES.FOCUS_TAB: {
        const tabId = Number(message.tabId);
        const tab = await chrome.tabs.get(tabId);
        await chrome.windows.update(tab.windowId, { focused: true });
        await chrome.tabs.update(tabId, { active: true });
        return { success: true };
      }

      case MESSAGE_TYPES.YOUTUBE_PING: {
        const tabId = sender?.tab?.id;
        if (typeof tabId !== 'number') {
          return { success: false };
        }
        const applied = this.rules.getTabAppliedState(tabId);
        return {
          success: true,
          policy: applied,
          autoPause: Boolean(this.state.local.settings.youtubeAutoPause),
          autoResume: Boolean(this.state.local.settings.youtubeAutoResume)
        };
      }

      default:
        return { success: false, error: `Unknown message type: ${message.type}` };
    }
  }
}
