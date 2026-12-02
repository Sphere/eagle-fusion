import { Injectable } from '@angular/core'
import { TranslateService } from '@ngx-translate/core'
import { BehaviorSubject, Observable } from 'rxjs'

export const DEFAULT_LANGUAGE = 'en'

export interface LanguageOption {
  code: string
  name: string
}

// Offered until the form data (accountTab "language" item) has loaded, e.g. before login
export const DEFAULT_LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'हिंदी' },
]

// ISO 639 language code with an optional region, e.g. 'en', 'kn', 'pt-BR'
const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/

// The language in effect (read directly by other code, so always written) and whether the user picked it
const LANGUAGE_KEY = 'language'
const LANGUAGE_CHOSEN_KEY = 'languageChosen'

/**
 * Language variant of a per-language asset: 'apps.json' -> 'apps.kn.json' for 'kn'.
 * The default language (and an empty one) uses the base file. Callers should fall back to the
 * base file when the variant does not exist, so a new language works before its assets are added.
 */
export function localizedAssetPath(basePath: string, language?: string | null): string {
  if (!language || language === DEFAULT_LANGUAGE) {
    return basePath
  }
  return basePath.replace(/\.json$/, `.${language}.json`)
}

@Injectable({
  providedIn: 'root',
})
export class LanguageService {
  private readonly currentLanguage = new BehaviorSubject<string>(DEFAULT_LANGUAGE)
  public currentLanguage$ = this.currentLanguage.asObservable()

  constructor(private readonly translateService: TranslateService) {
    this.initializeLanguage()
  }

  /**
   * Restore the last language in effect, falling back to the default language. This does not mark it
   * as the user's choice, so an org default (see applyDefaultLanguage) can still replace it.
   */
  initializeLanguage(): void {
    const savedLanguage = localStorage.getItem(LANGUAGE_KEY) || DEFAULT_LANGUAGE
    this.setLanguage(savedLanguage, this.hasChosenLanguage())
  }

  /**
   * Set the current language. Any language with an `assets/i18n/<code>.json` file is supported,
   * so a new language needs only that file plus an entry in the form's language options.
   * A code whose file cannot be loaded falls back to the default language.
   * @param languageCode Language code (e.g., 'en', 'hi', 'kn')
   * @param chosen The user picked it (default); defaults applied on their behalf pass false
   */
  setLanguage(languageCode: string, chosen = true): void {
    const code = (languageCode || '').trim()
    if (!LANGUAGE_CODE_PATTERN.test(code)) {
      return
    }
    this.applyLanguage(code, chosen)
    this.translateService.use(code)?.subscribe({
      error: () => {
        if (code !== DEFAULT_LANGUAGE) {
          this.setLanguage(DEFAULT_LANGUAGE, chosen)
        }
      },
    })
  }

  /**
   * Whether the user picked the current language themselves (language dialog, profile, settings)
   */
  hasChosenLanguage(): boolean {
    return localStorage.getItem(LANGUAGE_CHOSEN_KEY) === 'true' &&
      LANGUAGE_CODE_PATTERN.test(localStorage.getItem(LANGUAGE_KEY) || '')
  }

  /**
   * Apply an org/default language only when the user has not chosen one. It is not marked as their
   * choice, so a later change to the org default still reaches users who never picked a language.
   */
  applyDefaultLanguage(languageCode?: string | null): void {
    if (this.hasChosenLanguage()) {
      return
    }
    this.setLanguage(languageCode || DEFAULT_LANGUAGE, false)
  }

  /**
   * Get current language code
   */
  getCurrentLanguage(): string {
    return this.currentLanguage.value
  }

  /**
   * Get translated text
   * @param key Translation key
   * @param params Optional parameters for interpolation
   */
  getTranslation(key: string, params?: any): Observable<string> {
    return this.translateService.get(key, params)
  }

  /**
   * Translate instant (synchronous)
   * @param key Translation key
   * @param params Optional parameters
   */
  instant(key: string, params?: any): string {
    return this.translateService.instant(key, params)
  }

  /**
   * Check if the current language is the default (English) one
   */
  isDefaultLanguage(): boolean {
    return this.getCurrentLanguage() === DEFAULT_LANGUAGE
  }

  /**
   * Check if current language matches given code
   * @param langCode Language code to check (e.g., 'hi', 'en')
   * @returns true if current language matches
   */
  isLanguage(langCode: string): boolean {
    return this.getCurrentLanguage() === langCode
  }

  private applyLanguage(code: string, chosen: boolean): void {
    this.currentLanguage.next(code)
    localStorage.setItem(LANGUAGE_KEY, code)
    if (chosen) {
      localStorage.setItem(LANGUAGE_CHOSEN_KEY, 'true')
    }
    document.documentElement.lang = code
  }
}
