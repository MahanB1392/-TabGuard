import { StateManager } from './state-manager.js';
import { RuleManager } from './rule-manager.js';
import { TabManager } from './tab-manager.js';
import { EventHandler } from './event-handler.js';

const stateManager = new StateManager();
const ruleManager = new RuleManager();
const tabManager = new TabManager(stateManager, ruleManager);

let initPromise = null;

async function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      await stateManager.init();
      await ruleManager.syncFromBrowser();

      // If session rules/manualPolicies are empty on startup, reconcile from restartSnapshots
      const hasSessionPolicies =
        Object.keys(stateManager.session.manualPolicies).length > 0;
      if (!hasSessionPolicies && stateManager.local.restartSnapshots.length > 0) {
        await tabManager.reconcileAfterRestart();
      } else {
        await tabManager.syncAllTabs({ notifyContentScripts: false });
      }
    })().catch(err => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const eventHandler = new EventHandler(
  stateManager,
  ruleManager,
  tabManager,
  ensureInitialized
);

eventHandler.register();

chrome.runtime.onInstalled.addListener(async details => {
  if (details.reason === 'install') {
    await stateManager.init();
    stateManager.local.mode = stateManager.local.settings.defaultMode;
    await stateManager.saveLocalImmediate();
  }
  await ensureInitialized();
});

chrome.runtime.onStartup.addListener(async () => {
  initPromise = null;
  await ensureInitialized();
});

// Trigger initialization immediately on service worker wakeup
ensureInitialized().catch(err => {
  console.error('[TabGuard] Initialization error:', err);
});
