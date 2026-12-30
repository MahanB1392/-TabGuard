export const OPERATING_MODES = Object.freeze({
  MANUAL: 'manual',
  SMART_ACTIVE: 'smart_active',
  GROUP: 'group'
});

export const TAB_POLICY = Object.freeze({
  ONLINE: 'online',
  BLOCKED: 'blocked'
});

export const POLICY_REASON = Object.freeze({
  GLOBAL_DISABLED: 'global_disabled',
  GLOBAL_PAUSED: 'global_paused',
  INELIGIBLE_URL: 'ineligible_url',
  EXCLUSION: 'exclusion',
  MANUAL_OVERRIDE: 'manual_override',
  GROUP_POLICY: 'group_policy',
  SMART_ACTIVE: 'smart_active',
  DEFAULT_POLICY: 'default_policy'
});

export const STORAGE_KEYS = Object.freeze({
  LOCAL_STATE: 'tabguard_local_state_v1',
  SESSION_STATE: 'tabguard_session_state_v1'
});

export const RULE_CONSTANTS = Object.freeze({
  RULE_ID_BASE: 100000,
  BLOCK_PRIORITY: 10,
  MAX_SESSION_RULES_FALLBACK: 5000
});

export const ALL_RESOURCE_TYPES = Object.freeze([
  'main_frame',
  'sub_frame',
  'stylesheet',
  'script',
  'image',
  'font',
  'object',
  'xmlhttprequest',
  'ping',
  'csp_report',
  'media',
  'websocket',
  'webtransport',
  'webbundle',
  'other'
]);

export const SUBRESOURCE_TYPES = Object.freeze([
  'sub_frame',
  'stylesheet',
  'script',
  'image',
  'font',
  'object',
  'xmlhttprequest',
  'ping',
  'csp_report',
  'media',
  'websocket',
  'webtransport',
  'webbundle',
  'other'
]);

export const RESTRICTED_URL_PREFIXES = Object.freeze([
  'chrome://',
  'chrome-extension://',
  'edge://',
  'about:',
  'devtools://',
  'view-source:',
  'file://',
  'data:',
  'blob:',
  'javascript:'
]);

export const DEFAULT_SETTINGS = Object.freeze({
  defaultMode: OPERATING_MODES.MANUAL,
  autoProtectNewTabs: false,
  restoreStatesOnRestart: true,
  blockMainFrame: true,
  youtubeAutoPause: true,
  youtubeAutoResume: false,
  confirmBeforeBlockAll: true,
  allowManualOverrideOverExclusion: false,
  smartActiveRespectsManualOverrides: true,
  theme: 'dark-navy'
});

export const MESSAGE_TYPES = Object.freeze({
  GET_STATE_SNAPSHOT: 'TABGUARD_GET_STATE_SNAPSHOT',
  SET_GLOBAL_ENABLED: 'TABGUARD_SET_GLOBAL_ENABLED',
  SET_GLOBAL_PAUSED: 'TABGUARD_SET_GLOBAL_PAUSED',
  SET_MODE: 'TABGUARD_SET_MODE',
  SET_TAB_POLICY: 'TABGUARD_SET_TAB_POLICY',
  BATCH_SET_TABS_POLICY: 'TABGUARD_BATCH_SET_TABS_POLICY',
  BLOCK_ALL_ELIGIBLE: 'TABGUARD_BLOCK_ALL_ELIGIBLE',
  ALLOW_ALL_TABS: 'TABGUARD_ALLOW_ALL_TABS',
  CLEAR_MANUAL_OVERRIDE: 'TABGUARD_CLEAR_MANUAL_OVERRIDE',
  CREATE_GROUP: 'TABGUARD_CREATE_GROUP',
  RENAME_GROUP: 'TABGUARD_RENAME_GROUP',
  DELETE_GROUP: 'TABGUARD_DELETE_GROUP',
  ADD_TABS_TO_GROUP: 'TABGUARD_ADD_TABS_TO_GROUP',
  REMOVE_TABS_FROM_GROUP: 'TABGUARD_REMOVE_TABS_FROM_GROUP',
  SET_GROUP_POLICY: 'TABGUARD_SET_GROUP_POLICY',
  ADD_EXCLUSION: 'TABGUARD_ADD_EXCLUSION',
  UPDATE_EXCLUSION: 'TABGUARD_UPDATE_EXCLUSION',
  REMOVE_EXCLUSION: 'TABGUARD_REMOVE_EXCLUSION',
  UPDATE_SETTINGS: 'TABGUARD_UPDATE_SETTINGS',
  RESET_SETTINGS: 'TABGUARD_RESET_SETTINGS',
  RESET_ACTIVITY_STATS: 'TABGUARD_RESET_ACTIVITY_STATS',
  FOCUS_TAB: 'TABGUARD_FOCUS_TAB',
  TAB_STATUS_CHANGED: 'TABGUARD_TAB_STATUS_CHANGED',
  YOUTUBE_PING: 'TABGUARD_YOUTUBE_PING'
});
