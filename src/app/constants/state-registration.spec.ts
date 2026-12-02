import { STATE_REGISTRATION_PATHS, isStateRegistrationUrl } from './state-registration'

// The app header, bottom nav, mobile footer and chat are hidden on these pages (RootComponent).
describe('isStateRegistrationUrl', () => {
  it.each([
    '/bnrc/register',
    '/bnrc/register?service=StaffNurse',
    '/uttarpradesh/register',
    '/madhyapradesh/register',
    '/meghalaya/register',
    '/meghalaya/register/anm',
  ])('matches %s', url => {
    expect(isStateRegistrationUrl(url)).toBe(true)
  })

  it.each(['/page/home', '/public/home', '/app/profile-view', '/meghalaya', ''])('does not match %s', url => {
    expect(isStateRegistrationUrl(url)).toBe(false)
  })

  it('treats a missing url as no match', () => {
    expect(isStateRegistrationUrl(undefined as unknown as string)).toBe(false)
  })

  it('covers the four state forms', () => {
    expect(STATE_REGISTRATION_PATHS).toEqual([
      '/bnrc/register', '/uttarpradesh/register', '/madhyapradesh/register', '/meghalaya/register',
    ])
  })
})
