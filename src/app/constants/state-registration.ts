/**
 * State self-registration forms. Each page draws its own logo bar, so RootComponent hides the app's header,
 * bottom nav, mobile footer and chat there (on a phone the logged-in header covered the form's logos).
 */
export const STATE_REGISTRATION_PATHS = ['/bnrc/register', '/uttarpradesh/register', '/madhyapradesh/register', '/meghalaya/register']

export const isStateRegistrationUrl = (url: string): boolean =>
  STATE_REGISTRATION_PATHS.some(path => (url || '').includes(path))
