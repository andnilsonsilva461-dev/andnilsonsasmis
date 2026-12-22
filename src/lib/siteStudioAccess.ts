export const SITE_STUDIO_EXCLUSIVE_EMAIL = 'andnilsonsilva461@gmail.com';

export function isSiteStudioExclusiveUser(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === SITE_STUDIO_EXCLUSIVE_EMAIL;
}
