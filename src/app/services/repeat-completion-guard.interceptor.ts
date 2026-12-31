import { Injectable, Injector, inject } from '@angular/core'
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse } from '@angular/common/http'
import { defer, from, Observable } from 'rxjs'
import { finalize, switchMap, tap } from 'rxjs/operators'
import { API_END_POINTS } from '../constants/apiConstants'
import { CompletionOnceService } from './completion-once.service'

/** A progress write (web v2/v3, the mobile SCORM adapter) carrying `request.contents[]` with a `status`. */
const PROGRESS_WRITE_URLS = [
  API_END_POINTS.NEW_PROGRESS_UPDATE,
  API_END_POINTS.NEW_PROGRESS_UPDATE_V3,
  API_END_POINTS.PROGRESS_UPDATE,
]

const COMPLETED = 2
const IN_PROGRESS = 1

/** The fields of a content row this guard reads; everything else passes through untouched. */
interface IProgressContent {
  contentId?: string
  courseId?: string
  batchId?: string
  status?: number | string
  [field: string]: unknown
}

interface IProgressBody {
  request?: { userId?: string, contents?: IProgressContent[], [field: string]: unknown }
  [field: string]: unknown
}

/**
 * Lets one status-2 write per completion attempt through; see {@link CompletionOnceService}.
 *
 * A repeat goes out as status 1, so position and access time are still saved and lern keeps the stored
 * status 2. A repeat sent while the first is still in flight waits for it: if the first failed, the
 * repeat is sent as the completion instead, so a failed write never costs the learner the completion.
 */
@Injectable()
export class RepeatCompletionGuardInterceptor implements HttpInterceptor {
  private readonly injector = inject(Injector)
  private completionsSvc: CompletionOnceService | null = null

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (!this.isProgressWrite(req.url)) {
      return next.handle(req)
    }
    // decided per subscription, so a retry of a confirmed completion goes out as status 1
    return defer(() => this.handleWrite(req, next))
  }

  private handleWrite(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const body = req.body as IProgressBody | null
    const request = body?.request
    const contents = Array.isArray(request?.contents) ? request.contents : []
    const completions = this.completions()
    const keys = contents.map(content => Number(content?.status) === COMPLETED
      ? completions.key(request?.userId, content.courseId, content.batchId, content.contentId)
      : null)
    const waits = keys.map(key => (key ? completions.pending(key) : undefined)).filter((p): p is Promise<boolean> => !!p)
    if (waits.length) {
      // a completion of this attempt is in flight: decide once it has settled
      return from(Promise.all(waits)).pipe(switchMap(() => this.handleWrite(req, next)))
    }

    // decided and registered in the same tick, so a write right behind this one sees it in flight
    let changed = false
    const settles: ((ok: boolean) => void)[] = []
    const sent = contents.map((content, i) => {
      const key = keys[i]
      if (!key) {
        return content
      }
      if (completions.isSent(key)) {
        changed = true
        return { ...content, status: IN_PROGRESS }
      }
      settles.push(completions.track(key))
      return content
    })
    const outgoing = changed ? req.clone({ body: { ...body, request: { ...request, contents: sent } } }) : req
    let ok = false
    return next.handle(outgoing).pipe(
      tap(event => {
        if (event instanceof HttpResponse) {
          ok = true
        }
      }),
      finalize(() => settles.forEach(settle => settle(ok))),
    )
  }

  /** Resolved lazily: the service needs the Router, which must not be pulled in while HttpClient is built. */
  private completions(): CompletionOnceService {
    if (!this.completionsSvc) {
      this.completionsSvc = this.injector.get(CompletionOnceService)
    }
    return this.completionsSvc
  }

  private isProgressWrite(url: string): boolean {
    const path = url.split('?')[0]
    return PROGRESS_WRITE_URLS.some(candidate => path.endsWith(candidate))
  }
}
