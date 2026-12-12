// Ads are not enabled. Keep this allowlist empty until a specific public
// editorial route has passed content, privacy, legal, and publisher-policy review.
// Never infer eligibility from a broad route prefix or authenticated state.
const APPROVED_AD_PATHS = new Set();

export function isAdEligiblePath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) {
    return false;
  }

  const pathOnly = pathname.split(/[?#]/, 1)[0];
  const normalized = pathOnly.length > 1
    ? pathOnly.replace(/\/+$/, '')
    : pathOnly;

  return APPROVED_AD_PATHS.has(normalized);
}
