import { Injectable, PLATFORM_ID, inject } from '@angular/core'
import { isPlatformBrowser } from '@angular/common'
import { PreloadingStrategy, Route } from '@angular/router'
import { EMPTY, Observable, from, timer } from 'rxjs'
import { catchError, mergeMap } from 'rxjs/operators'

/**
 * Preloads lazy feature modules in the background without competing with the page.
 *
 * PreloadAllModules starts every chunk download the moment the first navigation ends, which
 * fills the browser's per-host connection limit and makes the current page's own API calls
 * (layout form, playlists, home.json) wait behind JavaScript it does not need yet.
 *
 * This strategy waits until the page has settled, then starts one chunk every STAGGER_MS,
 * each only once the browser is idle. Preloads are staggered rather than queued: the router's
 * load of a parent module waits for its children's preloads, so a strict one-at-a-time queue
 * would deadlock. Routes can opt out with `data: { preload: false }`, and nothing is
 * preloaded when the user has asked the browser to save data.
 */
@Injectable({ providedIn: 'root' })
export class IdlePreloadingStrategy implements PreloadingStrategy {
  /** Wait after the first navigation before preloading anything. */
  static readonly START_DELAY_MS = 8000
  /** Gap between the start of one preload and the next. */
  static readonly STAGGER_MS = 600

  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID))
  private scheduled = 0

  preload(route: Route, load: () => Observable<any>): Observable<any> {
    if (route.data && route.data['preload'] === false) {
      return EMPTY
    }
    // Never on the server: `typeof window` is no guard there, because server.polyfills.ts defines a
    // global window for SSR. Preloading during prerender scheduled timers of 8 s + 600 ms per module,
    // and Angular waits for every pending timer before it snapshots a page, so each prerendered
    // page took ~30 s instead of ~1 s. The server has nothing to preload anyway.
    if (!this.isBrowser || this.saveDataRequested()) {
      return EMPTY
    }
    const slot = this.scheduled++
    return timer(IdlePreloadingStrategy.START_DELAY_MS + slot * IdlePreloadingStrategy.STAGGER_MS).pipe(
      mergeMap(() => from(this.whenIdle())),
      mergeMap(() => load()),
      catchError(() => EMPTY),
    )
  }

  private whenIdle(): Promise<void> {
    return new Promise(resolve => {
      const ric = (window as any).requestIdleCallback
      if (typeof ric === 'function') {
        ric(() => resolve(), { timeout: 3000 })
      } else {
        setTimeout(resolve, 200)
      }
    })
  }

  /** Respect the user's data-saver setting: no background downloads. */
  private saveDataRequested(): boolean {
    const connection = (navigator as any).connection
    return !!(connection && connection.saveData)
  }
}
