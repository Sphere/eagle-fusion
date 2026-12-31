jest.mock('@ws-widget/utils', () => ({
  ConfigurationsService: class {
    nodebbUserProfile = { username: 'testuser' }
    unMappedUser = {
      id: 'user-id-1',
      profileDetails: { preferences: { language: 'en' } },
    }
    hostPath = 'https://sphere.aastrika.org'
  },
}))

import { ConfigService } from './config.service'
import { ConfigurationsService } from '@ws-widget/utils'

describe('ConfigService', () => {
  let service: ConfigService
  let mockConfigSvc: any
  let mockLogger: any
  let orgData: any

  beforeEach(() => {
    localStorage.clear()
    mockConfigSvc = new ConfigurationsService()
    mockLogger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() }
    orgData = ''
    service = new ConfigService(mockConfigSvc, mockLogger, { orgDetails: () => orgData } as any)
  })

  afterEach(() => {
    localStorage.clear()
    jest.clearAllMocks()
  })

  it('should create', () => {
    expect(service).toBeTruthy()
  })

  it('setConfig stores competency data to localStorage', () => {
    const profileData = { professionalDetails: [{ designation: 'Nurse' }] }
    const profileDetails = { personalDetails: {} }
    service.setConfig(profileData, profileDetails)
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored.userName).toBe('testuser')
    expect(stored.id).toBe('user-id-1')
  })

  describe('competencyLibConfig', () => {
    const profile = { professionalDetails: [] }

    it('setConfig forwards orgData.competencyLibConfig', () => {
      orgData = { competencyLibConfig: { showViewCourse: false } }
      service.setConfig(profile, {})
      expect(JSON.parse(localStorage.getItem('competency') || '{}').competencyLibConfig).toEqual({ showViewCourse: false })
    })

    it('is a no-op when the org has no block or Form Config is not loaded', () => {
      service.setConfig(profile, {})
      orgData = { other: 1 }
      service.setPassbookDoIds(['do_1'])
      const stored = JSON.parse(localStorage.getItem('competency') || '{}')
      expect('competencyLibConfig' in stored).toBe(false)
      expect(stored.passbookDoIds).toEqual(['do_1'])
    })

    it('setPassbookDoIds picks it up once Form Config has loaded, and keeps it if later unavailable', () => {
      service.setConfig(profile, {})
      orgData = { competencyLibConfig: { showViewCourse: false } }
      service.setPassbookDoIds([])
      orgData = ''
      service.setConfig(profile, {})
      expect(JSON.parse(localStorage.getItem('competency') || '{}').competencyLibConfig).toEqual({ showViewCourse: false })
    })
  })

  it('setPassbookDoIds merges into the stored config without clobbering other keys', () => {
    localStorage.setItem('competency', JSON.stringify({ userName: 'u', id: '1' }))
    service.setPassbookDoIds(['do_1'])
    expect(JSON.parse(localStorage.getItem('competency'))).toEqual({ userName: 'u', id: '1', passbookDoIds: ['do_1'] })
  })

  it('setPassbookDoIds defaults to [] for a falsy value and tolerates corrupt storage', () => {
    localStorage.setItem('competency', '{bad')
    service.setPassbookDoIds(undefined)
    expect(JSON.parse(localStorage.getItem('competency'))).toEqual({ passbookDoIds: [] })
  })

  it('setConfig preserves passbookDoIds and defaults it to []', () => {
    localStorage.setItem('competency', JSON.stringify({ passbookDoIds: ['do_1'] }))
    service.setConfig({ professionalDetails: [] }, {})
    expect(JSON.parse(localStorage.getItem('competency')).passbookDoIds).toEqual(['do_1'])
    localStorage.clear()
    service.setConfig({ professionalDetails: [] }, {})
    expect(JSON.parse(localStorage.getItem('competency')).passbookDoIds).toEqual([])
  })

  it('setConfig replaces existing competency in localStorage', () => {
    localStorage.setItem('competency', JSON.stringify({ old: true }))
    service.setConfig({ professionalDetails: [] }, {})
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored).not.toHaveProperty('old')
  })

  it('setConfig sets language from user preferences', () => {
    service.setConfig({ professionalDetails: [] }, {})
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored.language).toBe('en')
  })

  it('setConfig defaults userName to empty string when nodebbUserProfile is falsy', () => {
    mockConfigSvc.nodebbUserProfile = null
    service.setConfig({ professionalDetails: [] }, {})
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored.userName).toBe('')
  })

  it('setConfig defaults userName to empty string when username is missing', () => {
    mockConfigSvc.nodebbUserProfile = {}
    service.setConfig({ professionalDetails: [] }, {})
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored.userName).toBe('')
  })

  it('setConfig falls back to "en" when preferences language is undefined and url has no /hi/', () => {
    mockConfigSvc.unMappedUser = { id: 'user-id-1', profileDetails: { preferences: {} } }
    service.setConfig({ professionalDetails: [] }, {})
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored.language).toBe('en')
  })

  it('setConfig falls back to "hi" when preferences language is undefined and url contains /hi/', () => {
    mockConfigSvc.unMappedUser = { id: 'user-id-1', profileDetails: { preferences: {} } }
    const originalLocation = window.location
    delete (window as any).location
    ;(window as any).location = { href: 'http://localhost/hi/home' }
    service.setConfig({ professionalDetails: [] }, {})
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored.language).toBe('hi')
    ;(window as any).location = originalLocation
  })

  it('setConfig falls back to url language when unMappedUser has no profileDetails', () => {
    mockConfigSvc.unMappedUser = { id: 'user-id-1' }
    service.setConfig({ professionalDetails: [] }, {})
    const stored = JSON.parse(localStorage.getItem('competency') || '{}')
    expect(stored.language).toBe('en')
  })

  describe('setPassbookDoIds is additive (languages accumulate)', () => {
    const stored = () => JSON.parse(localStorage.getItem('competency') || '{}').passbookDoIds

    it('[positive] a later call adds ids to the ones already stored', () => {
      service.setPassbookDoIds(['do_en'])
      service.setPassbookDoIds(['do_hi'])
      expect(stored()).toEqual(['do_en', 'do_hi'])
    })

    it('[positive] repeated ids are stored once', () => {
      service.setPassbookDoIds(['do_1', 'do_2'])
      service.setPassbookDoIds(['do_2', 'do_3'])
      expect(stored()).toEqual(['do_1', 'do_2', 'do_3'])
    })

    it('[negative] an empty list clears the stored ids (flag off / nothing to track)', () => {
      service.setPassbookDoIds(['do_1'])
      service.setPassbookDoIds([])
      expect(stored()).toEqual([])
    })

    it('[negative] corrupt or non-array stored ids are ignored, not merged', () => {
      localStorage.setItem('competency', JSON.stringify({ passbookDoIds: 'oops' }))
      service.setPassbookDoIds(['do_1'])
      expect(stored()).toEqual(['do_1'])
    })

    it('[positive] getPassbookDoIds returns only non-empty strings, [] when missing or corrupt', () => {
      expect(service.getPassbookDoIds()).toEqual([])
      localStorage.setItem('competency', JSON.stringify({ passbookDoIds: ['a', '', 5, null, 'b'] }))
      expect(service.getPassbookDoIds()).toEqual(['a', 'b'])
      localStorage.setItem('competency', '{bad')
      expect(service.getPassbookDoIds()).toEqual([])
    })
  })
})
