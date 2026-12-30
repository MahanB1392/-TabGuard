import {
  OPERATING_MODES,
  TAB_POLICY,
  POLICY_REASON
} from '../utils/constants.js';
import { extractDomain } from '../utils/helpers.js';
import { isTabEligible, matchesDomainExclusion } from '../utils/validators.js';

/**
 * Evaluates the effective network policy for a single tab using the strict
 * 6-tier precedence model:
 * 1. Global disable / pause
 * 2. Explicit user-defined exclusions (whitelist)
 * 3. Manual per-tab override
 * 4. Group policy
 * 5. Automatic active-tab policy (Smart Active mode)
 * 6. Default policy
 */
export function evaluateTabPolicy(tab, stateSnapshot) {
  const url = tab.pendingUrl || tab.url || '';
  const domain = extractDomain(url);
  const eligible = isTabEligible(tab);

  if (!eligible) {
    return {
      tabId: tab.id,
      eligible: false,
      policy: TAB_POLICY.ONLINE,
      reason: POLICY_REASON.INELIGIBLE_URL,
      domain,
      groupIds: []
    };
  }

  const { enabled, paused, mode, settings, exclusions, groups, manualPolicies } = stateSnapshot;

  // Find groups containing this tab
  const memberGroups = (groups || []).filter(
    g => Array.isArray(g.tabIds) && g.tabIds.includes(tab.id)
  );
  const groupIds = memberGroups.map(g => g.id);

  // 1. Global disable or pause
  if (!enabled) {
    return {
      tabId: tab.id,
      eligible: true,
      policy: TAB_POLICY.ONLINE,
      reason: POLICY_REASON.GLOBAL_DISABLED,
      domain,
      groupIds
    };
  }

  if (paused) {
    return {
      tabId: tab.id,
      eligible: true,
      policy: TAB_POLICY.ONLINE,
      reason: POLICY_REASON.GLOBAL_PAUSED,
      domain,
      groupIds
    };
  }

  // Check matching exclusion
  const matchingExclusion = (exclusions || []).find(ex =>
    matchesDomainExclusion(domain, ex)
  );

  // Check manual per-tab override
  const manualOverride = manualPolicies ? manualPolicies[tab.id] : undefined;

  // 2. Explicit user-defined exclusions (unless user explicitly opted into manual override over exclusions)
  if (matchingExclusion) {
    if (settings?.allowManualOverrideOverExclusion && manualOverride) {
      return {
        tabId: tab.id,
        eligible: true,
        policy: manualOverride,
        reason: POLICY_REASON.MANUAL_OVERRIDE,
        domain,
        groupIds
      };
    }
    return {
      tabId: tab.id,
      eligible: true,
      policy: TAB_POLICY.ONLINE,
      reason: POLICY_REASON.EXCLUSION,
      exclusionDomain: matchingExclusion.domain,
      domain,
      groupIds
    };
  }

  // 3. Manual per-tab override
  if (manualOverride === TAB_POLICY.BLOCKED || manualOverride === TAB_POLICY.ONLINE) {
    return {
      tabId: tab.id,
      eligible: true,
      policy: manualOverride,
      reason: POLICY_REASON.MANUAL_OVERRIDE,
      domain,
      groupIds
    };
  }

  // 4. Group policy (independent of active-tab changes)
  if (memberGroups.length > 0) {
    const hasBlockedGroup = memberGroups.some(g => g.policy === TAB_POLICY.BLOCKED);
    const hasOnlineGroup = memberGroups.some(g => g.policy === TAB_POLICY.ONLINE);
    if (hasBlockedGroup) {
      return {
        tabId: tab.id,
        eligible: true,
        policy: TAB_POLICY.BLOCKED,
        reason: POLICY_REASON.GROUP_POLICY,
        domain,
        groupIds
      };
    }
    if (hasOnlineGroup) {
      return {
        tabId: tab.id,
        eligible: true,
        policy: TAB_POLICY.ONLINE,
        reason: POLICY_REASON.GROUP_POLICY,
        domain,
        groupIds
      };
    }
  }

  // 5. Automatic active-tab policy (Mode B: Smart Active Tab)
  if (mode === OPERATING_MODES.SMART_ACTIVE) {
    return {
      tabId: tab.id,
      eligible: true,
      policy: tab.active ? TAB_POLICY.ONLINE : TAB_POLICY.BLOCKED,
      reason: POLICY_REASON.SMART_ACTIVE,
      domain,
      groupIds
    };
  }

  // 6. Default policy
  const defaultPolicy = settings?.autoProtectNewTabs
    ? TAB_POLICY.BLOCKED
    : TAB_POLICY.ONLINE;

  return {
    tabId: tab.id,
    eligible: true,
    policy: defaultPolicy,
    reason: POLICY_REASON.DEFAULT_POLICY,
    domain,
    groupIds
  };
}

/**
 * Evaluates policies for an array of tabs.
 */
export function evaluateAllTabs(tabs, stateSnapshot) {
  const results = new Map();
  for (const tab of tabs) {
    results.set(tab.id, evaluateTabPolicy(tab, stateSnapshot));
  }
  return results;
}
