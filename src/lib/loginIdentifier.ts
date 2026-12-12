const DEMO_USERNAME_PATTERN = /^[a-z0-9._+-]+$/;

/** Resolve short test usernames to their reserved demo email namespace. */
export function normalizeLoginIdentifier(identifier: string): string {
  const normalized = identifier.trim().toLowerCase();
  if (normalized.includes('@')) return normalized;
  return DEMO_USERNAME_PATTERN.test(normalized) ? `${normalized}@demo.local` : normalized;
}
