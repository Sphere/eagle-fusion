import { isDevMode } from '@angular/core'
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic'

import { AppModule } from './app/app.module'
import { installProductionConsoleGuard } from './app/services/production-console-guard'

// Stage/production builds: no debug output, no data in warnings/errors (see production-console-guard.ts).
if (!isDevMode()) {
  installProductionConsoleGuard()
}

platformBrowserDynamic()
  .bootstrapModule(AppModule)
  .catch(err => console.error(err))
