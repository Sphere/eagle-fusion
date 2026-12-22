import { readFileSync } from 'fs'
import { join } from 'path'

// The routing module pulls in the whole app (path aliases jest can't resolve), so assert on its source.
describe('app routes - passbook', () => {
  const src = readFileSync(join(__dirname, 'app-routing.module.ts'), 'utf8')

  it('redirects profile-dashboard to the web profile page', () => {
    expect(src).toMatch(/path: 'profile-dashboard',\s+redirectTo: 'app\/profile-view',\s+pathMatch: 'full'/)
  })

  it('serves app/user/passbook from the competency module with the competency guards', () => {
    expect(src).toMatch(
      /path: 'app\/user\/passbook',\s+loadChildren: \(\) =>\s+import\('\.\/routes\/competency\/competency\.module'\)[^}]*canActivate: \[GeneralGuard, EmptyRouteGuard\]/,
    )
  })

  it('keeps the competency route', () => {
    expect(src).toContain("path: 'app/user/competency'")
  })
})
