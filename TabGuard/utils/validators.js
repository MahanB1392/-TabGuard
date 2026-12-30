import { RESTRICTED_URL_PREFIXES, TAB_POLICY, OPERATING_MODES } from './constants.js';

/**
 * Checks whether a tab URL is eligible for declarativeNetRequest blocking.
 * Browser-internal pages (chrome://, chrome-extension://, about:, etc.) cannot
 * and should not be managed by TabGuard.
 */
export function isTabEligible(tab) {
  if (!tab || typeof tab.id !== 'number' || tab.id < 0) {
    return false;
  }
  const url = tab.pendingUrl || tab.url || '';
  if (!url || typeof url !== 'string') {
    return false;
  }
  const lower = url.toLowerCase();
  for (const prefix of RESTRICTED_URL_PREFIXES) {
    if (lower.startsWith(prefix)) {
      return false;
    }
  }
  return lower.startsWith('http://') || lower.startsWith('https://');
}

/**
 * Normalizes a user-entered domain or URL into a clean lowercase hostname.
 * Strips scheme, path, query, port, and leading "*." if present.
 */
export function normalizeDomainInput(raw) {
  if (!raw || typeof raw !== 'string') {
    return '';
  }
  let cleaned = raw.trim().toLowerCase();
  if (!cleaned) {
    return '';
  }

  // Strip scheme if user pasted a full URL
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      cleaned = parsed.hostname.toLowerCase();
    } catch {
      return '';
    }
  } else {
    // Strip leading wildcard prefix
    cleaned = cleaned.replace(/^\*\./, '');
    // Strip path/query/hash/port
    cleaned = cleaned.split('/')[0].split('?')[0].split('#')[0].split(':')[0];
  }

  // Remove trailing dot
  cleaned = cleaned.replace(/\.$/, '');
  return cleaned;
}

/**
 * Validates that a normalized domain string is a safe, well-formed hostname.
 */
export function isValidDomain(domain) {
  if (!domain || typeof domain !== 'string' || domain.length > 253) {
    return false;
  }
  // Must contain at least one dot (unless localhost) and only valid hostname chars
  if (domain === 'localhost') {
    return true;
  }
  if (!domain.includes('.')) {
    return false;
  }
  const hostnameRegex = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/;
  return hostnameRegex.test(domain);
}

/**
 * Safe domain & subdomain matching.
 * - exact: true -> hostname === pattern
 * - exact: false (default) -> hostname === pattern || hostname.endsWith('.' + pattern)
 * Prevents false positives like "evilgoogle.com" matching "google.com".
 */
export function matchesDomainExclusion(hostname, exclusion) {
  if (!hostname || !exclusion || !exclusion.enabled || !exclusion.domain) {
    return false;
  }
  const host = hostname.toLowerCase();
  const pattern = exclusion.domain.toLowerCase();
  if (host === pattern) {
    return true;
  }
  if (exclusion.includeSubdomains !== false) {
    return host.endsWith('.' + pattern);
  }
  return false;
}

export function isValidPolicy(policy) {
  return policy === TAB_POLICY.ONLINE || policy === TAB_POLICY.BLOCKED;
}

export function isValidMode(mode) {
  return (
    mode === OPERATING_MODES.MANUAL ||
    mode === OPERATING_MODES.SMART_ACTIVE ||
    mode === OPERATING_MODES.GROUP
  );
}

export function sanitizeGroupName(name) {
  if (!name || typeof name !== 'string') {
    return '';
  }
  return name.trim().replace(/\s+/g, ' ').slice(0, 60);
}
