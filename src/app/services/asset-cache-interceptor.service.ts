import { Injectable } from '@angular/core'
import {
  HttpErrorResponse, HttpEvent, HttpHandler, HttpHeaders, HttpInterceptor, HttpRequest, HttpResponse,
} from '@angular/common/http'
import { Observable, of, throwError } from 'rxjs'
import { catchError, filter, map, shareReplay, tap } from 'rxjs/operators'

/**
 * Caches the static config / translation JSON files, and checks them with the server once per page load.
 *
 * Before: the files were copied into sessionStorage on a tab's first load and served from there for the
 * rest of the tab's life without ever asking the server again. After a deploy an open tab kept the old
 * translations and configs (raw keys like SELECT_BLOCK_FIRST on new screens) until it was closed; even a
 * hard reload did not help.
 *
 * Now each saved copy keeps the file's ETag / Last-Modified, and the first request for a file on every
 * page load is a conditional request:
 *  - unchanged: the server answers 304 with no body and the saved copy is used (cheap);
 *  - changed (a deploy, or an asset-only rebuild): the new file comes back and replaces the copy.
 * Within a page load each file is requested once and shared by all callers. If the request fails and a
 * copy exists, the copy is used. Entries in the previous (unvalidated) format are removed.
 *
 * The validators are sent without `Cache-Control: no-cache`: the static server treats that header as a
 * forced reload and returns the full file even when it has not changed.
 */

/** Current entries: { body, etag, lastModified }. */
const CACHE_PREFIX = 'asset_cache_v2:'
/** Entries of the previous version (plain bodies, never revalidated); removed on startup. */
const LEGACY_CACHE_PREFIX = 'asset_cache:'

// Files cached. Per-language files (apps, toc, i18n) match every language variant,
// e.g. apps.json, apps.hi.json, apps.kn.json, so a new language is cached without a change here.
const LANG = String.raw`(?:\.[a-z]{2,3}(?:-[A-Za-z]{2,4})?)?`
const CACHEABLE_PATTERNS: RegExp[] = [
  new RegExp(String.raw`fusion-assets/files/apps${LANG}\.json`),
  /fusion-assets\/files\/site\.config\.json/,
  /fusion-assets\/files\/widgets\.config\.json/,
  /fusion-assets\/files\/features\.config\.json/,
  /fusion-assets\/files\/search\.json/,
  new RegExp(String.raw`fusion-assets/files/toc${LANG}\.json`),
  /fusion-assets\/files\/license\.meta\.json/,
  /assets\/i18n\/[a-z]{2,3}(?:-[A-Za-z]{2,4})?\.json/,
]

interface ICachedAsset {
  body: unknown
  etag: string | null
  lastModified: string | null
}

/** One shared (validated) response per file for the life of the page. */
const pageCache = new Map<string, Observable<HttpResponse<unknown>>>()

/** Callers get their own copy, so one caller mutating a config cannot change what the next one sees. */
const copyBody = (body: unknown) => (body && typeof body === 'object' ? JSON.parse(JSON.stringify(body)) : body)

@Injectable({ providedIn: 'root' })
export class AssetCacheInterceptorService implements HttpInterceptor {

  constructor() {
    AssetCacheInterceptorService.removeKeys(LEGACY_CACHE_PREFIX)
  }

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (req.method !== 'GET' || !this.isCacheable(req.url)) {
      return next.handle(req)
    }
    const key = this.getCacheKey(req.url)
    let shared = pageCache.get(key)
    if (!shared) {
      shared = this.revalidate(req, next, key).pipe(
        tap({ error: () => pageCache.delete(key) }),
        shareReplay(1),
      )
      pageCache.set(key, shared)
    }
    return shared.pipe(map(res => res.clone({ body: copyBody(res.body) })))
  }

  /** Conditional request for one file: the saved copy on 304 (or on failure), the new file on 200. */
  private revalidate(req: HttpRequest<any>, next: HttpHandler, key: string): Observable<HttpResponse<unknown>> {
    const saved = this.read(key)
    let headers: HttpHeaders = req.headers
    if (saved?.etag) {
      headers = headers.set('If-None-Match', saved.etag)
    }
    if (saved?.lastModified) {
      headers = headers.set('If-Modified-Since', saved.lastModified)
    }
    const fromSaved = () => new HttpResponse({ status: 200, body: saved!.body, url: req.url })
    return next.handle(req.clone({ headers })).pipe(
      filter((event): event is HttpResponse<unknown> => event instanceof HttpResponse),
      map(res => {
        if (res.status === 200 && res.body) {
          this.write(key, { body: res.body, etag: res.headers.get('ETag'), lastModified: res.headers.get('Last-Modified') })
          return res
        }
        if (res.status === 304 && saved) {
          return fromSaved()
        }
        // Unusable answer: forget it so the next page load asks again.
        pageCache.delete(key)
        return res
      }),
      catchError((error: HttpErrorResponse) => {
        // HttpClient reports 304 as an error; it means the saved copy is current.
        // Any other failure (offline, 5xx): the saved copy beats a broken page.
        return saved ? of(fromSaved()) : throwError(() => error)
      }),
    )
  }

  private read(key: string): ICachedAsset | null {
    try {
      const raw = sessionStorage.getItem(CACHE_PREFIX + key)
      const parsed = raw ? JSON.parse(raw) : null
      return parsed && 'body' in parsed ? parsed : null
    } catch {
      return null
    }
  }

  private write(key: string, entry: ICachedAsset): void {
    try {
      sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry))
    } catch {
      // sessionStorage full or unavailable — the file is still used for this page load
    }
  }

  /** Check if the URL matches any cacheable pattern */
  private isCacheable(url: string): boolean {
    return CACHEABLE_PATTERNS.some(pattern => pattern.test(url))
  }

  /** One key per file, ignoring query strings (e.g. "assets/i18n/en.json?v=2" -> "assets/i18n/en.json") */
  private getCacheKey(url: string): string {
    for (const pattern of CACHEABLE_PATTERNS) {
      const match = pattern.exec(url)
      if (match) {
        return match[0]
      }
    }
    return url
  }

  /** Drops every cached file (page and sessionStorage); the next request downloads it in full. */
  static clearCache(): void {
    pageCache.clear()
    AssetCacheInterceptorService.removeKeys(CACHE_PREFIX)
    AssetCacheInterceptorService.removeKeys(LEGACY_CACHE_PREFIX)
  }

  private static removeKeys(prefix: string): void {
    try {
      const keys: string[] = []
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i)
        if (k && k.startsWith(prefix)) {
          keys.push(k)
        }
      }
      keys.forEach(k => sessionStorage.removeItem(k))
    } catch {
      // sessionStorage unavailable (privacy mode) — nothing stored
    }
  }
}
