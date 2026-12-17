import { Injectable } from '@angular/core'
import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent, HttpErrorResponse, HttpContextToken } from '@angular/common/http'
import { Observable, throwError, timer } from 'rxjs'
import { retryWhen, mergeMap } from 'rxjs/operators'

/**
 * Set on requests that must never be sent twice (e.g. assessment submit). A 502/504 from the
 * gateway does not mean the server did nothing: the assessment submit writes its row before
 * scoring, so a retry stores a second attempt. Lives on the request context, never on the wire.
 */
export const SKIP_RETRY = new HttpContextToken<boolean>(() => false)

@Injectable({
  providedIn: 'root',
})
export class AppRetryInterceptorService implements HttpInterceptor {
  // private maxAttempts = 1
  private readonly scalingDuration = 5000
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (req.context.get(SKIP_RETRY) || (req.body && req.body.excludeRetry)) {
      return next.handle(req)
    }
    return next.handle(req).pipe(retryWhen(this.genericRetryStrategy()))
  }

  private readonly shouldRetry = (error: HttpErrorResponse) => error.status > 500

  private readonly genericRetryStrategy = () => (attempts: Observable<any>) =>
    attempts.pipe(
      mergeMap((error: HttpErrorResponse, i: number) => {
        const retryAttempt = i + 1
        // if maximum number of retries have been met
        // or response is a status code we don't wish to retry, throw error
        if (!this.shouldRetry(error)) {
          return throwError(error)
        }
        // retry after 1s, 2s, etc...
        return timer(retryAttempt * this.scalingDuration)
      }),
    )
}
