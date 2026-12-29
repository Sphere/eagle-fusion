// Server entry for build-time prerendering (`ng build` with the application builder).
// `@angular/localize/init` reaches the server bundle through the `polyfills` option in angular.json.
import 'reflect-metadata'
import './server.polyfills'
import { ApplicationRef } from '@angular/core'
import type { BootstrapContext } from '@angular/platform-browser'

/**
 * The app module is imported lazily on purpose. esbuild splits the server build into chunks, and an
 * ES module's static imports are evaluated before its own body, so a static import of the app would
 * run third-party module-scope code (video.js, keycloak, socket.io, ...) before `server.polyfills`
 * has defined `window` and `document`, and prerendering would die with "window is not defined".
 * Awaiting the import here guarantees the shim has run first. Angular's SSR engine renders a
 * bootstrap function exactly as it renders an NgModule: `platformRef.bootstrapModule(...)`.
 */
export default async function bootstrap(context: BootstrapContext): Promise<ApplicationRef> {
  const { AppServerModule } = await import('./app/app.server.module')
  const moduleRef = await context.platformRef.bootstrapModule(AppServerModule)
  return moduleRef.injector.get(ApplicationRef)
}
