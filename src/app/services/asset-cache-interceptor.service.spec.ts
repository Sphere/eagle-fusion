import { Subject, firstValueFrom, of, throwError } from 'rxjs'
import { HttpErrorResponse, HttpEvent, HttpEventType, HttpHeaders, HttpRequest, HttpResponse } from '@angular/common/http'
import { AssetCacheInterceptorService } from './asset-cache-interceptor.service'

const EN = 'http://localhost/assets/i18n/en.json'
const KEY = 'asset_cache_v2:assets/i18n/en.json'
const ETAG = 'W/"f391-1a22bfaabd0"'
const LAST_MODIFIED = 'Mon, 30 Nov 2026 10:22:58 GMT'

const ok = (body: unknown, headers: Record<string, string> = { ETag: ETAG, 'Last-Modified': LAST_MODIFIED }) =>
  new HttpResponse({ status: 200, body, headers: new HttpHeaders(headers) })
const notModified = () => throwError(() => new HttpErrorResponse({ status: 304, statusText: 'Not Modified' }))
const save = (body: unknown) => sessionStorage.setItem(KEY, JSON.stringify({ body, etag: ETAG, lastModified: LAST_MODIFIED }))

describe('AssetCacheInterceptorService', () => {
  let service: AssetCacheInterceptorService
  let mockHandler: any

  const fetch = (url = EN) => firstValueFrom(service.intercept(new HttpRequest('GET', url), mockHandler)) as Promise<HttpResponse<any>>
  const sent = (call = 0): HttpRequest<unknown> => mockHandler.handle.mock.calls[call][0]
  /** A new page load: the in-page cache is empty, sessionStorage is kept. */
  const reloadPage = () => {
    const saved = Object.fromEntries(Object.keys(sessionStorage).map(k => [k, sessionStorage.getItem(k)]))
    AssetCacheInterceptorService.clearCache()
    Object.entries(saved).forEach(([k, v]) => sessionStorage.setItem(k, v as string))
    service = new AssetCacheInterceptorService()
  }

  beforeEach(() => {
    sessionStorage.clear()
    AssetCacheInterceptorService.clearCache()
    service = new AssetCacheInterceptorService()
    mockHandler = { handle: jest.fn().mockImplementation(() => of(ok({ Home: 'Home' }))) }
  })

  afterEach(() => {
    sessionStorage.clear()
    AssetCacheInterceptorService.clearCache()
    jest.clearAllMocks()
  })

  describe('requests it does not cache', () => {
    it('passes non-GET requests through untouched', async () => {
      const req = new HttpRequest('POST', 'http://localhost/fusion-assets/files/apps.json', {})
      await firstValueFrom(service.intercept(req, mockHandler))
      expect(mockHandler.handle).toHaveBeenCalledWith(req)
    })

    it('passes GET requests for other URLs through untouched', async () => {
      const req = new HttpRequest('GET', 'http://localhost/api/data')
      await firstValueFrom(service.intercept(req, mockHandler))
      expect(mockHandler.handle).toHaveBeenCalledWith(req)
    })
  })

  describe('first load', () => {
    it('downloads the file and saves it with its ETag and Last-Modified', async () => {
      expect((await fetch()).body).toEqual({ Home: 'Home' })
      expect(sent().headers.has('If-None-Match')).toBe(false)
      expect(JSON.parse(sessionStorage.getItem(KEY)!)).toEqual({ body: { Home: 'Home' }, etag: ETAG, lastModified: LAST_MODIFIED })
    })

    it('never sends Cache-Control: no-cache (the server would then always send the full file)', async () => {
      save({ Home: 'Home' })
      await fetch()
      expect(sent().headers.has('Cache-Control')).toBe(false)
    })
  })

  describe('next page load', () => {
    it('asks the server whether the saved copy is current and uses it on 304', async () => {
      save({ Home: 'Saved' })
      mockHandler.handle.mockReturnValue(notModified())
      expect((await fetch()).body).toEqual({ Home: 'Saved' })
      expect(sent().headers.get('If-None-Match')).toBe(ETAG)
      expect(sent().headers.get('If-Modified-Since')).toBe(LAST_MODIFIED)
    })

    it('replaces the saved copy when the server has a new file (after a deploy)', async () => {
      save({ Home: 'Old' })
      mockHandler.handle.mockReturnValue(of(ok({ Home: 'Old', NEW_KEY: 'New' }, { ETag: 'W/"new"' })))
      expect((await fetch()).body).toEqual({ Home: 'Old', NEW_KEY: 'New' })
      expect(JSON.parse(sessionStorage.getItem(KEY)!).etag).toBe('W/"new"')
    })

    it('checks again on every page load', async () => {
      await fetch()
      reloadPage()
      mockHandler.handle.mockReturnValue(notModified())
      await fetch()
      expect(mockHandler.handle).toHaveBeenCalledTimes(2)
      expect(sent(1).headers.get('If-None-Match')).toBe(ETAG)
    })

    it('uses the saved copy when the request fails', async () => {
      save({ Home: 'Saved' })
      mockHandler.handle.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' })))
      expect((await fetch()).body).toEqual({ Home: 'Saved' })
    })
  })

  describe('within a page load', () => {
    it('requests each file once and shares it, ignoring query strings', async () => {
      await fetch()
      expect((await fetch(`${EN}?v=2`)).body).toEqual({ Home: 'Home' })
      expect(mockHandler.handle).toHaveBeenCalledTimes(1)
    })

    it('shares one request between concurrent callers', async () => {
      const pending = new Subject<HttpEvent<unknown>>()
      mockHandler.handle.mockReturnValue(pending)
      const a = fetch()
      const b = fetch()
      pending.next({ type: HttpEventType.Sent })
      pending.next(ok({ Home: 'Home' }))
      pending.complete()
      expect((await a).body).toEqual({ Home: 'Home' })
      expect((await b).body).toEqual({ Home: 'Home' })
      expect(mockHandler.handle).toHaveBeenCalledTimes(1)
    })

    it('gives each caller its own copy of the body', async () => {
      const first = await fetch()
      first.body.Home = 'changed by a caller'
      expect((await fetch()).body).toEqual({ Home: 'Home' })
    })

    it('keeps separate entries per file', async () => {
      await fetch(EN)
      await fetch('http://localhost/assets/i18n/hi.json')
      expect(mockHandler.handle).toHaveBeenCalledTimes(2)
    })

    it('retries after a failure when nothing is saved', async () => {
      mockHandler.handle.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      await expect(fetch()).rejects.toBeInstanceOf(HttpErrorResponse)
      expect((await fetch()).body).toEqual({ Home: 'Home' })
      expect(mockHandler.handle).toHaveBeenCalledTimes(2)
    })

    it('does not keep an empty response', async () => {
      mockHandler.handle.mockReturnValueOnce(of(new HttpResponse({ status: 200, body: null })))
      await fetch()
      await fetch()
      expect(mockHandler.handle).toHaveBeenCalledTimes(2)
      expect(sessionStorage.getItem(KEY)).not.toBeNull()
    })
  })

  describe('old cache format', () => {
    it('removes entries the previous version saved (never revalidated) and keeps other keys', () => {
      sessionStorage.setItem('asset_cache:assets/i18n/en.json', '{"Home":"stale"}')
      sessionStorage.setItem('other_key', 'preserve-me')
      service = new AssetCacheInterceptorService()
      expect(sessionStorage.getItem('asset_cache:assets/i18n/en.json')).toBeNull()
      expect(sessionStorage.getItem('other_key')).toBe('preserve-me')
    })

    it('ignores a malformed saved entry and downloads the file', async () => {
      sessionStorage.setItem(KEY, '{not json')
      expect((await fetch()).body).toEqual({ Home: 'Home' })
      expect(sent().headers.has('If-None-Match')).toBe(false)
    })
  })

  describe('clearCache', () => {
    it('drops saved and in-page copies so the next request downloads the file', async () => {
      await fetch()
      sessionStorage.setItem('other_key', 'preserve-me')
      AssetCacheInterceptorService.clearCache()
      expect(sessionStorage.getItem(KEY)).toBeNull()
      expect(sessionStorage.getItem('other_key')).toBe('preserve-me')
      await fetch()
      expect(mockHandler.handle).toHaveBeenCalledTimes(2)
      expect(sent(1).headers.has('If-None-Match')).toBe(false)
    })
  })
})
