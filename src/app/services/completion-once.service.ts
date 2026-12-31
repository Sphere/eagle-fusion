import { Injectable, inject } from '@angular/core'
import { NavigationEnd, Router } from '@angular/router'
import { filter } from 'rxjs/operators'

/**
 * One "completed" (status 2) progress write per completion attempt of a resource.
 *
 * An attempt starts when the learner opens a resource in the viewer (`/viewer/.../do_…`) or starts or
 * retakes an assessment ({@link beginAttempt}). Within an attempt the players send status 2 many times:
 * the PDF player for every page past 75%, the YouTube link on every window blur, the quiz on the
 * result and again on Done, SCORM on every commit, and the 5s/10s/15s gateway retries. lern adds 1 to
 * `completedcount` for each, so one completion showed as 50 or 214. Only the first reaches the server
 * as status 2; {@link RepeatCompletionGuardInterceptor} sends the rest as status 1, which still saves
 * position and access time and never lowers the stored status.
 */
@Injectable({ providedIn: 'root' })
export class CompletionOnceService {
  private readonly router = inject(Router)
  /** Keys (`user|course|batch|content`) whose status 2 already reached the server in this attempt. */
  private readonly sent = new Set<string>()
  /** A status-2 write still in flight, resolving to whether the server accepted it. */
  private readonly inFlight = new Map<string, Promise<boolean>>()
  private viewerContentId: string | null = null

  constructor() {
    this.viewerContentId = this.contentIdIn(this.router.url)
    this.router.events.pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd)).subscribe(event => {
      const contentId = this.contentIdIn(event.urlAfterRedirects)
      // a query-param change on the open resource is not a new visit; opening another one (or reopening) is
      if (contentId !== this.viewerContentId && contentId) {
        this.beginAttempt(contentId)
      }
      this.viewerContentId = contentId
    })
  }

  /** A new completion attempt of `contentId`: its next status 2 is sent as a completion again. */
  beginAttempt(contentId: string | undefined | null): void {
    if (!contentId) {
      return
    }
    const suffix = `|${contentId}`
    Array.from(this.sent).filter(key => key.endsWith(suffix)).forEach(key => this.sent.delete(key))
  }

  key(userId: string | undefined, courseId: string | undefined, batchId: string | undefined, contentId: string | undefined): string {
    return [userId || '', courseId || '', batchId || '', contentId || ''].join('|')
  }

  /** Whether this attempt's completion already reached the server. */
  isSent(key: string): boolean {
    return this.sent.has(key)
  }

  /** The completion of this attempt currently in flight, if any. */
  pending(key: string): Promise<boolean> | undefined {
    return this.inFlight.get(key)
  }

  /** Registers a status-2 write; `done(ok)` must be called once with the outcome. */
  track(key: string): (ok: boolean) => void {
    let settle: (ok: boolean) => void = () => undefined
    const outcome = new Promise<boolean>(resolve => { settle = resolve })
    this.inFlight.set(key, outcome)
    return (ok: boolean) => {
      if (this.inFlight.get(key) === outcome) {
        this.inFlight.delete(key)
      }
      if (ok) {
        this.sent.add(key)
      }
      settle(ok)
    }
  }

  private contentIdIn(url: string | undefined): string | null {
    const path = (url || '').split('?')[0]
    if (!path.includes('/viewer/')) {
      return null
    }
    const match = path.match(/do_\w+/)
    return match ? match[0] : null
  }
}
