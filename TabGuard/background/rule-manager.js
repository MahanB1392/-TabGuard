import {
  RULE_CONSTANTS,
  TAB_POLICY,
  ALL_RESOURCE_TYPES,
  SUBRESOURCE_TYPES
} from '../utils/constants.js';
import { AsyncQueue } from '../utils/helpers.js';

/**
 * Centralized declarativeNetRequest Session Rule Manager.
 *
 * Maintains the authoritative mapping:
 *   Tab ID -> { policy, ruleIds, lastAppliedState, lastUpdatedAt, url }
 *
 * Uses chrome.declarativeNetRequest.updateSessionRules() because Chrome MV3
 * supports `condition.tabIds` exclusively on session-scoped rules.
 * All mutations are serialized through an AsyncQueue to prevent race conditions.
 */
export class RuleManager {
  constructor() {
    this.tabRuleMap = new Map();
    this._queue = new AsyncQueue();
    this._lastSyncError = null;
  }

  getRuleIdForTab(tabId) {
    return RULE_CONSTANTS.RULE_ID_BASE + tabId;
  }

  getMaxSessionRules() {
    return (
      (chrome.declarativeNetRequest &&
        chrome.declarativeNetRequest.MAX_NUMBER_OF_SESSION_RULES) ||
      RULE_CONSTANTS.MAX_SESSION_RULES_FALLBACK
    );
  }

  _buildBlockRule(tabId, blockMainFrame = true) {
    const resourceTypes = blockMainFrame
      ? [...ALL_RESOURCE_TYPES]
      : [...SUBRESOURCE_TYPES];

    return {
      id: this.getRuleIdForTab(tabId),
      priority: RULE_CONSTANTS.BLOCK_PRIORITY,
      action: {
        type: 'block'
      },
      condition: {
        tabIds: [tabId],
        resourceTypes
      }
    };
  }

  /**
   * Rebuilds in-memory tabRuleMap from actual Chrome session rules.
   * Used on service worker wakeup/recovery and after failed updates.
   */
  async syncFromBrowser() {
    return this._queue.enqueue(async () => {
      const existingRules = await chrome.declarativeNetRequest.getSessionRules();
      this.tabRuleMap.clear();

      for (const rule of existingRules) {
        if (
          rule.id >= RULE_CONSTANTS.RULE_ID_BASE &&
          Array.isArray(rule.condition?.tabIds)
        ) {
          for (const tabId of rule.condition.tabIds) {
            this.tabRuleMap.set(tabId, {
              policy: TAB_POLICY.BLOCKED,
              ruleIds: [rule.id],
              lastAppliedState: TAB_POLICY.BLOCKED,
              lastUpdatedAt: Date.now(),
              url: ''
            });
          }
        }
      }
      return existingRules;
    });
  }

  /**
   * Atomically reconciles Chrome session rules with the desired tab policies.
   *
   * @param {Map<number, { eligible: boolean, policy: string, reason: string }>} desiredPolicies
   * @param {{ blockMainFrame?: boolean, cleanupClosedTabs?: boolean }} options
   * @returns {Promise<{ success: boolean, addedCount: number, removedCount: number, errors: Array<{ tabId: number, error: string }> }>}
   */
  async reconcileRules(desiredPolicies, options = {}) {
    const { blockMainFrame = true, cleanupClosedTabs = true } = options;

    return this._queue.enqueue(async () => {
      const existingRules = await chrome.declarativeNetRequest.getSessionRules();
      const existingByTabId = new Map();
      const orphanedRuleIds = [];

      for (const rule of existingRules) {
        if (
          rule.id >= RULE_CONSTANTS.RULE_ID_BASE &&
          Array.isArray(rule.condition?.tabIds) &&
          rule.condition.tabIds.length === 1
        ) {
          const tId = rule.condition.tabIds[0];
          if (existingByTabId.has(tId)) {
            // Duplicate rule detected — mark extra for removal
            orphanedRuleIds.push(rule.id);
          } else {
            existingByTabId.set(tId, rule);
          }
        } else if (rule.id >= RULE_CONSTANTS.RULE_ID_BASE) {
          orphanedRuleIds.push(rule.id);
        }
      }

      const removeRuleIds = [...orphanedRuleIds];
      const addRules = [];
      const targetResourceTypes = blockMainFrame
        ? ALL_RESOURCE_TYPES
        : SUBRESOURCE_TYPES;

      // Determine rules to add or update
      for (const [tabId, evalResult] of desiredPolicies.entries()) {
        const existingRule = existingByTabId.get(tabId);
        const shouldBlock = evalResult.eligible && evalResult.policy === TAB_POLICY.BLOCKED;

        if (shouldBlock) {
          const needsUpdate =
            !existingRule ||
            !this._arraysEqual(existingRule.condition?.resourceTypes || [], targetResourceTypes);

          if (needsUpdate) {
            if (existingRule) {
              removeRuleIds.push(existingRule.id);
            }
            addRules.push(this._buildBlockRule(tabId, blockMainFrame));
          }
        } else if (existingRule) {
          removeRuleIds.push(existingRule.id);
        }
      }

      // Clean up rules for tabs that no longer exist
      if (cleanupClosedTabs) {
        for (const [tabId, existingRule] of existingByTabId.entries()) {
          if (!desiredPolicies.has(tabId)) {
            removeRuleIds.push(existingRule.id);
          }
        }
      }

      const uniqueRemoveIds = [...new Set(removeRuleIds)];

      // Nothing to change — avoid unnecessary Chrome API calls
      if (uniqueRemoveIds.length === 0 && addRules.length === 0) {
        this._updateMapFromDesired(desiredPolicies);
        return {
          success: true,
          addedCount: 0,
          removedCount: 0,
          errors: []
        };
      }

      // Quota check before applying
      const maxRules = this.getMaxSessionRules();
      const projectedCount = existingRules.length - uniqueRemoveIds.length + addRules.length;
      if (projectedCount > maxRules) {
        const msg = `Session rule quota exceeded (${projectedCount}/${maxRules}).`;
        this._lastSyncError = msg;
        return {
          success: false,
          addedCount: 0,
          removedCount: 0,
          errors: [{ tabId: -1, error: msg }]
        };
      }

      try {
        await chrome.declarativeNetRequest.updateSessionRules({
          removeRuleIds: uniqueRemoveIds,
          addRules
        });

        this._lastSyncError = null;
        this._updateMapFromDesired(desiredPolicies);

        return {
          success: true,
          addedCount: addRules.length,
          removedCount: uniqueRemoveIds.length,
          errors: []
        };
      } catch (err) {
        const errorMessage = err?.message || 'Failed to update declarativeNetRequest session rules.';
        this._lastSyncError = errorMessage;

        // Re-sync in-memory map to actual Chrome state so we never lie about applied rules
        const actualRules = await chrome.declarativeNetRequest.getSessionRules();
        this.tabRuleMap.clear();
        for (const rule of actualRules) {
          if (Array.isArray(rule.condition?.tabIds)) {
            for (const tId of rule.condition.tabIds) {
              this.tabRuleMap.set(tId, {
                policy: TAB_POLICY.BLOCKED,
                ruleIds: [rule.id],
                lastAppliedState: TAB_POLICY.BLOCKED,
                lastUpdatedAt: Date.now(),
                url: ''
              });
            }
          }
        }

        const affectedTabIds = [
          ...new Set([
            ...addRules.flatMap(r => r.condition.tabIds),
            ...uniqueRemoveIds.map(id => id - RULE_CONSTANTS.RULE_ID_BASE)
          ])
        ];

        return {
          success: false,
          addedCount: 0,
          removedCount: 0,
          errors: affectedTabIds.map(tabId => ({ tabId, error: errorMessage }))
        };
      }
    });
  }

  /**
   * Removes all TabGuard session rules (used on Global Disable or Pause).
   */
  async clearAllRules() {
    return this._queue.enqueue(async () => {
      const existingRules = await chrome.declarativeNetRequest.getSessionRules();
      const ids = existingRules
        .filter(r => r.id >= RULE_CONSTANTS.RULE_ID_BASE)
        .map(r => r.id);

      if (ids.length === 0) {
        this.tabRuleMap.clear();
        return { success: true, removedCount: 0, errors: [] };
      }

      try {
        await chrome.declarativeNetRequest.updateSessionRules({
          removeRuleIds: ids,
          addRules: []
        });
        this.tabRuleMap.clear();
        this._lastSyncError = null;
        return { success: true, removedCount: ids.length, errors: [] };
      } catch (err) {
        const errorMessage = err?.message || 'Failed to clear session rules.';
        this._lastSyncError = errorMessage;
        return {
          success: false,
          removedCount: 0,
          errors: [{ tabId: -1, error: errorMessage }]
        };
      }
    });
  }

  getTabAppliedState(tabId) {
    return this.tabRuleMap.get(tabId)?.lastAppliedState || TAB_POLICY.ONLINE;
  }

  _updateMapFromDesired(desiredPolicies) {
    const now = Date.now();
    // Remove closed tabs
    for (const tabId of this.tabRuleMap.keys()) {
      if (!desiredPolicies.has(tabId)) {
        this.tabRuleMap.delete(tabId);
      }
    }
    for (const [tabId, evalResult] of desiredPolicies.entries()) {
      const isBlocked = evalResult.eligible && evalResult.policy === TAB_POLICY.BLOCKED;
      this.tabRuleMap.set(tabId, {
        policy: evalResult.policy,
        ruleIds: isBlocked ? [this.getRuleIdForTab(tabId)] : [],
        lastAppliedState: isBlocked ? TAB_POLICY.BLOCKED : TAB_POLICY.ONLINE,
        lastUpdatedAt: now,
        url: evalResult.url || ''
      });
    }
  }

  _arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    const setB = new Set(b);
    return a.every(item => setB.has(item));
  }
}
