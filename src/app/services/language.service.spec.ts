jest.mock('@ngx-translate/core', () => {
  const { of } = jest.requireActual('rxjs')
  return {
    TranslateService: class {
      use = jest.fn().mockReturnValue(of({}))
      get = jest.fn().mockReturnValue({ subscribe: jest.fn() })
      instant = jest.fn().mockImplementation((k: string) => k)
    },
  }
})

import { throwError } from 'rxjs'
import { LanguageService } from './language.service'
import { TranslateService } from '@ngx-translate/core'

describe('LanguageService', () => {
  let service: LanguageService
  let mockTranslate: any

  beforeEach(() => {
    localStorage.clear()
    mockTranslate = new TranslateService()
    service = new LanguageService(mockTranslate)
  })

  afterEach(() => {
    localStorage.clear()
    jest.clearAllMocks()
  })

  it('should create', () => {
    expect(service).toBeTruthy()
  })

  it('defaults to "en" when localStorage is empty', () => {
    expect(service.getCurrentLanguage()).toBe('en')
  })

  it('restores language from localStorage on init', () => {
    localStorage.setItem('language', 'hi')
    const svc2 = new LanguageService(mockTranslate)
    expect(svc2.getCurrentLanguage()).toBe('hi')
  })

  it('setLanguage to valid code updates current language', () => {
    service.setLanguage('hi')
    expect(service.getCurrentLanguage()).toBe('hi')
    expect(mockTranslate.use).toHaveBeenCalledWith('hi')
  })

  it('setLanguage accepts any language without a code change (e.g. kn, ta)', () => {
    service.setLanguage('kn')
    expect(service.getCurrentLanguage()).toBe('kn')
    expect(mockTranslate.use).toHaveBeenCalledWith('kn')
    service.setLanguage('ta')
    expect(service.getCurrentLanguage()).toBe('ta')
    expect(document.documentElement.lang).toBe('ta')
  })

  it('setLanguage ignores malformed codes', () => {
    service.setLanguage('hi')
    for (const code of ['', '   ', '../en', 'english', 'e1', undefined as any]) {
      service.setLanguage(code)
    }
    expect(service.getCurrentLanguage()).toBe('hi')
  })

  it('setLanguage falls back to en when the translation file fails to load', () => {
    mockTranslate.use.mockReturnValueOnce(throwError(() => new Error('404')))
    service.setLanguage('zz')
    expect(mockTranslate.use).toHaveBeenLastCalledWith('en')
    expect(service.getCurrentLanguage()).toBe('en')
    expect(localStorage.getItem('language')).toBe('en')
  })

  it('does not mark the start-up default as the user\'s choice', () => {
    expect(localStorage.getItem('language')).toBe('en')
    expect(service.hasChosenLanguage()).toBe(false)
  })

  it('setLanguage marks the language as chosen', () => {
    service.setLanguage('kn')
    expect(service.hasChosenLanguage()).toBe(true)
    expect(localStorage.getItem('languageChosen')).toBe('true')
  })

  it('setLanguage with chosen=false still stores the language for other readers', () => {
    service.setLanguage('kn', false)
    expect(service.getCurrentLanguage()).toBe('kn')
    expect(localStorage.getItem('language')).toBe('kn')
    expect(service.hasChosenLanguage()).toBe(false)
  })

  it('restores a chosen language as chosen after reload', () => {
    service.setLanguage('kn')
    const svc2 = new LanguageService(mockTranslate)
    expect(svc2.getCurrentLanguage()).toBe('kn')
    expect(svc2.hasChosenLanguage()).toBe(true)
  })

  describe('applyDefaultLanguage', () => {
    it('applies the org default when the user has not chosen a language', () => {
      service.applyDefaultLanguage('hi')
      expect(service.getCurrentLanguage()).toBe('hi')
      expect(mockTranslate.use).toHaveBeenLastCalledWith('hi')
      expect(localStorage.getItem('language')).toBe('hi')
      expect(service.hasChosenLanguage()).toBe(false)
    })

    it('lets a changed org default replace an earlier org default', () => {
      service.applyDefaultLanguage('hi')
      service.applyDefaultLanguage('kn')
      expect(service.getCurrentLanguage()).toBe('kn')
    })

    it('falls back to en when no org default is given', () => {
      service.setLanguage('kn', false)
      service.applyDefaultLanguage(undefined)
      expect(service.getCurrentLanguage()).toBe('en')
    })

    it('keeps the user\'s chosen language over the org default', () => {
      service.setLanguage('kn')
      service.applyDefaultLanguage('hi')
      expect(service.getCurrentLanguage()).toBe('kn')
      expect(localStorage.getItem('language')).toBe('kn')
    })

    it('does not mark the fallback as chosen when an org default fails to load', () => {
      mockTranslate.use.mockReturnValueOnce(throwError(() => new Error('404')))
      service.applyDefaultLanguage('zz')
      expect(service.getCurrentLanguage()).toBe('en')
      expect(service.hasChosenLanguage()).toBe(false)
    })
  })

  it('setLanguage persists to localStorage', () => {
    service.setLanguage('hi')
    expect(localStorage.getItem('language')).toBe('hi')
  })

  it('isDefaultLanguage is true only for en', () => {
    expect(service.isDefaultLanguage()).toBe(true)
    service.setLanguage('kn')
    expect(service.isDefaultLanguage()).toBe(false)
  })

  it('isLanguage matches current language code', () => {
    service.setLanguage('hi')
    expect(service.isLanguage('hi')).toBe(true)
    expect(service.isLanguage('en')).toBe(false)
  })

  it('getTranslation delegates to translateService.get', () => {
    service.getTranslation('KEY', { param: 'val' })
    expect(mockTranslate.get).toHaveBeenCalledWith('KEY', { param: 'val' })
  })

  it('instant delegates to translateService.instant', () => {
    const result = service.instant('MY_KEY')
    expect(mockTranslate.instant).toHaveBeenCalledWith('MY_KEY', undefined)
    expect(result).toBe('MY_KEY')
  })
})
