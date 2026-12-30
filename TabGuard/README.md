# TabGuard — Multi-Tab Internet Access Controller for Google Chrome

**TabGuard** is a Manifest V3 Chrome extension that gives you precise, independent control over internet access for individual browser tabs and multiple selected tabs simultaneously—across all open Chrome windows.

Unlike simple "pause background tabs" utilities, TabGuard lets you select any combination of tabs (for example, 5 out of 10 open tabs across 2 windows) and block or restore their network access at once, completely independent of which tab is currently active.

---

## Installation (Developer Mode / Load Unpacked)

1. Open Google Chrome.
2. Visit `chrome://extensions` in the address bar.
3. Toggle **Developer mode** ON (top-right corner).
4. Click **Load unpacked**.
5. Select the `TabGuard` project folder (the directory containing `manifest.json`).

---

## Key Features

### 1. Multi-Tab Selection & Batch Control
- Select any number of tabs across any number of Chrome windows (including **Shift+Click** range selection).
- Quick selection helpers: **Select All**, **Deselect All**, **Invert**, **Active**, **YouTube**, **Blocked**, and **Online**.
- **Block Selected** / **Allow Selected** applies atomic `chrome.declarativeNetRequest` session rule updates and reports exact per-tab success or failure (never faking success).
- Search by title or domain, filter (`All`, `Online`, `Blocked`, `YouTube`, `Active`, `Selected`), and sort (`Window & Order`, `Title`, `Domain`, `Status`).

### 2. Three Operating Modes
- **Mode A — Manual Multi-Tab Control (Default):** You explicitly choose which tabs are blocked or online. Switching active tabs never alters your policies.
- **Mode B — Smart Active Tab:** Automatically allows the active tab in each window and blocks other eligible tabs, while respecting exclusions (and optionally manual overrides).
- **Mode C — Group Control:** Create named tab groups (e.g., *YouTube Tutorials*, *Research*, *Work*), assign tabs across windows, and block or allow entire groups independently of active-tab switches.

### 3. Website Exclusions (Whitelist) & Policy Precedence
Exclude domains (with safe subdomain matching, e.g., `mail.google.com` or `google.com`) so critical tools stay online.

TabGuard evaluates every tab using a deterministic **6-tier precedence order**:
1. **Global Disable / Pause** — Immediately removes all TabGuard blocking rules.
2. **Explicit Website Exclusions** — Keeps whitelisted domains online.
3. **Manual Per-Tab Override** — Explicit user block/allow on a specific tab.
4. **Group Policy** — Named group block/allow policy.
5. **Smart Active Tab** — Automatic active-tab allow (only when Mode B is active).
6. **Default Policy** — Online by default (or Blocked if *Automatically Protect New Tabs* is enabled).

### 4. YouTube Optimization
- Detects YouTube tabs and can optionally pause playing `<video>` elements when a tab is blocked—without reloading the page.
- Displays a dismissible TabGuard status badge on blocked YouTube pages.
- Optionally attempts to resume paused videos when the tab is restored, respecting Chrome's autoplay policies.

### 5. Multi-Window Support & Restart Recovery
- Displays window badges (`W1`, `W2`, …) for all open Chrome windows.
- Persists settings, exclusions, groups, and URL-based policy snapshots in `chrome.storage.local`, reconciling saved policies to newly assigned tab IDs after a browser restart.
- Automatically cleans up rules when tabs are closed and recovers state after MV3 service worker suspension.

---

## Permissions Audit

TabGuard follows a strict **local-first, zero-telemetry** architecture. No data leaves your browser.

| Permission | Why It Is Needed |
| --- | --- |
| `declarativeNetRequest` | Blocks new network requests on specific `tabIds` using Chrome's native session rules without inspecting request/response bodies. |
| `declarativeNetRequestFeedback` | Enables `onRuleMatchedDebug` in unpacked Developer Mode to count real blocked requests per tab on the Dashboard. |
| `tabs` | Reads tab titles, URLs, domains, favicons, window IDs, and active status, and detects tab creation, navigation, and closure. |
| `storage` | Persists settings, exclusions, groups, and restart snapshots in `chrome.storage.local`, and active session policies in `chrome.storage.session`. |
| `webNavigation` | Detects top-level navigation commits (`onCommitted`) so domain exclusions and policies update immediately on navigation. |

TabGuard does **not** request `<all_urls>` host permissions, does **not** run analytics or tracking, and makes **zero** external network requests.

---

## Technical Limitations (Chrome MV3 Networking)

1. **Existing Connections:** `declarativeNetRequest` blocks *new* network requests. Already-open **WebSocket** connections, **WebRTC** peer streams, and **already-downloaded video/audio buffers** cannot be retroactively severed by `declarativeNetRequest` until a new request is issued.
2. **Service Worker CacheStorage:** Responses served directly from a website's own Service Worker `CacheStorage` without hitting the network are not intercepted by `declarativeNetRequest`, though outbound `fetch()` calls from that Service Worker are subject to rules.
3. **Browser-Internal URLs:** Chrome prohibits extensions from blocking `chrome://`, `chrome-extension://`, `edge://`, `about:`, `devtools://`, or `file://` URLs. TabGuard marks these as `SYSTEM` (ineligible) and reports them accurately if included in a batch selection.
4. **Bandwidth / Byte Counts:** Chrome MV3 does not expose per-tab byte-transfer counts to extensions. TabGuard never invents fake MB/GB numbers; the Dashboard reports only exact rule counts and measured blocked request counts (when running unpacked).
5. **Incognito Windows:** Incognito tabs are only visible if you explicitly enable *"Allow in Incognito"* on `chrome://extensions`.

---

## Troubleshooting

- **Blocked YouTube video keeps playing for a few seconds:** The browser is playing already-buffered video segments. Enable *Auto-Pause Playing Videos When Blocked* in Settings to pause the `<video>` element immediately.
- **Blocked request counter shows `N/A`:** `onRuleMatchedDebug` is only available when TabGuard is loaded as an unpacked extension in Developer Mode.
- **Tabs stayed online after selecting them:** Check if the tab is a `SYSTEM` URL (`chrome://...`) or matches an active Website Exclusion in Settings.
