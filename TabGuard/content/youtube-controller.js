(() => {
  'use strict';

  const BADGE_ID = 'tabguard-yt-status-badge';
  let currentPolicy = 'online';
  let pausedVideos = new WeakMap();

  function getVideos() {
    return Array.from(document.querySelectorAll('video'));
  }

  function showBlockedBadge() {
    if (document.getElementById(BADGE_ID)) {
      return;
    }
    const badge = document.createElement('div');
    badge.id = BADGE_ID;
    badge.setAttribute('role', 'status');
    badge.style.cssText = [
      'position:fixed',
      'bottom:16px',
      'right:16px',
      'z-index:2147483647',
      'display:flex',
      'align-items:center',
      'gap:8px',
      'padding:8px 12px',
      'background:#0b1120',
      'color:#f8fafc',
      'border:1px solid #3b82f6',
      'border-radius:8px',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'font-size:12px',
      'font-weight:600',
      'box-shadow:0 8px 24px rgba(0,0,0,0.45)',
      'pointer-events:auto'
    ].join(';');

    const dot = document.createElement('span');
    dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:#ef4444;display:inline-block;';

    const text = document.createElement('span');
    text.textContent = 'TabGuard: New network requests blocked';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.title = 'Dismiss';
    closeBtn.style.cssText = [
      'background:transparent',
      'border:none',
      'color:#94a3b8',
      'font-size:15px',
      'line-height:1',
      'cursor:pointer',
      'padding:0 2px'
    ].join(';');
    closeBtn.addEventListener('click', () => badge.remove());

    badge.appendChild(dot);
    badge.appendChild(text);
    badge.appendChild(closeBtn);
    (document.body || document.documentElement).appendChild(badge);
  }

  function removeBlockedBadge() {
    const badge = document.getElementById(BADGE_ID);
    if (badge) {
      badge.remove();
    }
  }

  async function applyPolicy(policy, autoPause, autoResume) {
    currentPolicy = policy;
    const videos = getVideos();

    if (policy === 'blocked') {
      showBlockedBadge();
      if (autoPause) {
        for (const video of videos) {
          if (!video.paused && !video.ended) {
            pausedVideos.set(video, {
              wasPlaying: true,
              savedTime: video.currentTime
            });
            try {
              video.pause();
            } catch {
              // Ignore media pause errors
            }
          }
        }
      }
    } else {
      removeBlockedBadge();
      if (autoResume) {
        for (const video of videos) {
          const state = pausedVideos.get(video);
          if (state && state.wasPlaying) {
            pausedVideos.delete(video);
            try {
              const playPromise = video.play();
              if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {
                  // Respect browser autoplay restrictions silently
                });
              }
            } catch {
              // Respect autoplay restrictions
            }
          }
        }
      } else {
        pausedVideos = new WeakMap();
      }
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'TABGUARD_TAB_STATUS_CHANGED') {
      applyPolicy(
        message.policy,
        Boolean(message.autoPause),
        Boolean(message.autoResume)
      );
      sendResponse({ ok: true, policy: currentPolicy });
    }
  });

  // Query initial tab status on load
  try {
    chrome.runtime.sendMessage({ type: 'TABGUARD_YOUTUBE_PING' }, response => {
      if (chrome.runtime.lastError || !response || !response.success) {
        return;
      }
      if (response.policy === 'blocked') {
        applyPolicy('blocked', Boolean(response.autoPause), Boolean(response.autoResume));
      }
    });
  } catch {
    // Extension context invalidated
  }
})();
