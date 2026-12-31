import { readFileSync } from 'fs'
import { join } from 'path'

// The routing module pulls in the whole app (path aliases jest can't resolve), so assert on its source.
describe('app routes - passbook', () => {
  const src = readFileSync(join(__dirname, 'app-routing.module.ts'), 'utf8')

  it('redirects profile-dashboard to the web profile page', () => {
    expect(src).toMatch(/path: 'profile-dashboard',\s+redirectTo: 'app\/profile-view',\s+pathMatch: 'full'/)
  })

  it('serves passbook as a lazy child of app/profile-view, behind the profile guards', () => {
    expect(src).toMatch(
      /path: 'app\/profile-view',\s+component: MobileProfileDashboardComponent,\s+canActivate: \[GeneralGuard, EmptyRouteGuard\],\s+children: \[\s+\{[^}]*path: 'passbook',\s+loadChildren: \(\) =>\s+import\('\.\/routes\/competency\/competency\.module'\)/,
    )
  })

  it('no longer exposes a standalone app/user/passbook route', () => {
    expect(src).not.toContain("path: 'app/user/passbook'")
  })

  it('keeps the competency route', () => {
    expect(src).toContain("path: 'app/user/competency'")
  })
})
