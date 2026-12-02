import { Injectable } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { BehaviorSubject, Observable, throwError } from 'rxjs'
import { shareReplay, tap, catchError, retry, take } from 'rxjs/operators'
import { LoggerService } from '@ws-widget/utils'
import { localizedAssetPath } from './language.service'

@Injectable({
  providedIn: 'root',
})
export class ConfigCacheService {
  private readonly baseUrl = 'assets/configurations'

  // Cache for language-specific host configs (host.config.json for en, host.config.<lang>.json otherwise)
  private readonly hostConfigCache: Map<string, { subject: BehaviorSubject<any>, call$: Observable<any> | null }> = new Map()

  constructor(private readonly http: HttpClient, private readonly logger: LoggerService) {
    this.restoreFromCache()
  }

  /**
   * Get host config for specified locale (host.config.json for en, host.config.<lang>.json otherwise,
   * falling back to host.config.json when that language has no variant)
   * @param locale - Language locale (e.g., 'en', 'hi')
   */
  getHostConfig(locale = 'en'): Observable<any> {
    if (!this.hostConfigCache.has(locale)) {
      this.hostConfigCache.set(locale, { subject: new BehaviorSubject<any>(null), call$: null })
    }

    const cacheEntry = this.hostConfigCache.get(locale)!
    const cachedData = cacheEntry.subject.value

    if (cachedData) {
      this.logger.log(`[ConfigCache] Returning cached host config for locale: ${locale}`)
      return cacheEntry.subject.asObservable().pipe(take(1))
    }

    if (cacheEntry.call$) {
      this.logger.log(`[ConfigCache] Host config call already in progress for locale: ${locale}`)
      return cacheEntry.call$
    }

    const baseConfigUrl = `${this.baseUrl}/host.config.json`
    const configUrl = localizedAssetPath(baseConfigUrl, locale)

    this.logger.log('[ConfigCache] Fetching host config from', configUrl)
    const request$ = configUrl === baseConfigUrl
      ? this.http.get<any>(configUrl).pipe(retry(1))
      : this.http.get<any>(configUrl).pipe(
        catchError(() => this.http.get<any>(baseConfigUrl).pipe(retry(1))),
      )
    cacheEntry.call$ = request$
      .pipe(
        tap((data: any) => {
          this.logger.log(`[ConfigCache] Host config loaded successfully for locale: ${locale}`)
          cacheEntry.subject.next(data)
          this.cacheToSession(data, locale)
        }),
        catchError((error: any) => {
          this.logger.error(`[ConfigCache] Error fetching host config for locale ${locale}:`, error)
          cacheEntry.call$ = null
          return throwError(error)
        }),
        shareReplay(1),
      )

    return cacheEntry.call$
  }

  /**
   * Cache data to session storage with locale key
   */
  private cacheToSession(data: any, locale = 'en'): void {
    try {
      const cacheKey = `config_hostConfig_${locale}`
      sessionStorage.setItem(cacheKey, JSON.stringify(data))
    } catch (e) {
      this.logger.warn('[ConfigCache] Could not cache config to session storage:', e)
    }
  }

  /**
   * Restore config from session storage on service initialization
   */
  private restoreFromCache(): void {
    try {
      // Restore every locale's config cached this session
      const prefix = 'config_hostConfig_'
      const locales = Object.keys(sessionStorage)
        .filter(key => key.startsWith(prefix))
        .map(key => key.slice(prefix.length))
      locales.forEach(locale => {
        const cacheKey = `${prefix}${locale}`
        const hostConfigCached = sessionStorage.getItem(cacheKey)
        if (hostConfigCached) {
          const data = JSON.parse(hostConfigCached)
          if (data && data.rootOrg) {
            this.logger.log(`[ConfigCache] Restored host config from session storage for locale: ${locale}`)
            if (!this.hostConfigCache.has(locale)) {
              this.hostConfigCache.set(locale, { subject: new BehaviorSubject<any>(null), call$: null })
            }
            this.hostConfigCache.get(locale)!.subject.next(data)
          }
        }
      })
    } catch (e) {
      this.logger.warn('[ConfigCache] Could not restore config from cache:', e)
    }
  }
}
