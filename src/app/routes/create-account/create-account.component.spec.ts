jest.mock('uuid', () => ({ v4: jest.fn().mockReturnValue('test-uuid') }))

jest.mock('../password-validator', () => ({ mustMatch: jest.fn().mockReturnValue(null) }))

jest.mock('@ws/author/src/public-api', () => ({
  LoaderService: class { changeLoad = { next: jest.fn() } },
}))

jest.mock('../../../../library/ws-widget/utils/src/public-api', () => ({
  ConfigurationsService: class {
    userProfile = null
    unMappedUser = null
    instanceConfig = null
  },
  LoggerService: class { log = jest.fn(); error = jest.fn() },
  TelemetryService: class { registrationInteract = jest.fn() },
  ValueService: class { isXSmall$ = { pipe: jest.fn(), subscribe: jest.fn() } },
}))

jest.mock('../signup/signup.service', () => ({
  SignupService: class {
    ssoWithMobileEmail = jest.fn()
    ssoWithMobileEmailOrgForm = jest.fn()
    plumb5SendEvent = jest.fn()
    plumb5SendForm = jest.fn()
  },
}))

jest.mock('../language-dialog/language-dialog.component', () => ({
  LanguageDialogComponent: class {},
}))

jest.mock('../create-account-modal/create-account-dialog.component', () => ({
  CreateAccountDialogComponent: class {},
}))

jest.mock('src/app/services/language.service', () => ({
  ...jest.requireActual('src/app/services/language.service'),
  LanguageService: class { setLanguage = jest.fn(); getCurrentLanguage = jest.fn().mockReturnValue('en') },
}))

jest.mock('src/app/services/user-agent.service', () => ({
  UserAgentResolverService: class {
    requestGeolocation = jest.fn()
    getUtmParams = jest.fn().mockReturnValue({})
    getStoredGeolocation = jest.fn().mockReturnValue(null)
    generateCookie = jest.fn()
    getUserAgent = jest.fn()
  },
}))

jest.mock('@ngx-translate/core', () => ({
  TranslateService: class { instant = jest.fn().mockImplementation((k: string) => k) },
}))

jest.mock('src/app/constants/apiConstants', () => ({
  S3_END_POINTS: { ORG_SELECTIVE_COURSE: '/mock-org-endpoint' },
  PROTECTED_SLAG_V8: '/apis/protected/v8',
  PROXY_SLAG_V8: '/apis/proxies/v8',
  PUBLIC_SLAG_V8: '/apis/public/v8',
}))

import { FormBuilder, Validators } from '@angular/forms'
import { of } from 'rxjs'
import { CreateAccountComponent } from './create-account.component'

describe('CreateAccountComponent', () => {
  let component: CreateAccountComponent
  let mockSnackBar: any
  let mockSignupService: any
  let mockRouter: any
  let mockDialog: any
  let mockLoader: any
  let mockConfigSvc: any
  let mockValueSvc: any
  let mockRoute: any
  let mockHttp: any
  let mockLanguageService: any
  let mockLogger: any
  let mockTranslate: any
  let mockCdr: any
  let mockUserAgentSvc: any
  let mockTelemetrySvc: any

  beforeEach(() => {
    jest.useFakeTimers()
    mockSnackBar = { open: jest.fn() }
    mockSignupService = {
      ssoWithMobileEmail: jest.fn().mockReturnValue(of({})),
      ssoWithMobileEmailOrgForm: jest.fn().mockReturnValue(of({})),
      plumb5SendEvent: jest.fn().mockReturnValue(of({})),
      plumb5SendForm: jest.fn().mockReturnValue(of({})),
    }
    mockRouter = { navigate: jest.fn(), navigateByUrl: jest.fn(), url: '/some/path' }
    mockDialog = { open: jest.fn().mockReturnValue({ afterClosed: jest.fn().mockReturnValue(of(null)) }) }
    mockLoader = { changeLoad: { next: jest.fn() } }
    mockConfigSvc = { userProfile: null, unMappedUser: null, instanceConfig: null }
    mockValueSvc = { isXSmall$: of(false) }
    mockRoute = {
      paramMap: {
        pipe: jest.fn().mockReturnValue({ subscribe: jest.fn() }),
      },
    }
    mockHttp = { get: jest.fn().mockReturnValue(of({})) }
    mockLanguageService = { setLanguage: jest.fn(), getCurrentLanguage: jest.fn().mockReturnValue('en') }
    mockLogger = { log: jest.fn(), error: jest.fn() }
    mockTranslate = { instant: jest.fn().mockImplementation((k: string) => k) }
    mockCdr = { detectChanges: jest.fn() }
    mockUserAgentSvc = {
      requestGeolocation: jest.fn(),
      getUtmParams: jest.fn().mockReturnValue({}),
      getStoredGeolocation: jest.fn().mockReturnValue(null),
    }
    mockTelemetrySvc = { registrationInteract: jest.fn() }

    localStorage.clear()
    sessionStorage.clear()

    component = new CreateAccountComponent(
      new FormBuilder(),
      mockSnackBar,
      mockSignupService,
      mockRouter,
      mockDialog,
      mockLoader,
      mockConfigSvc,
      mockValueSvc,
      mockRoute,
      mockHttp,
      mockLanguageService,
      mockLogger,
      mockTranslate,
      mockCdr,
      mockUserAgentSvc,
      mockTelemetrySvc,
    )
  })

  afterEach(() => {
    jest.useRealTimers()
    localStorage.clear()
    sessionStorage.clear()
    jest.clearAllMocks()
  })

  it('should create', () => {
    expect(component).toBeTruthy()
  })

  it('should initialize createAccountForm with required controls', () => {
    expect(component.createAccountForm.get('firstname')).toBeTruthy()
    expect(component.createAccountForm.get('lastname')).toBeTruthy()
    expect(component.createAccountForm.get('emailOrMobile')).toBeTruthy()
    expect(component.createAccountForm.get('district')).toBeTruthy()
  })

  it('should initialize createAccountWithPasswordForm with password and confirmPassword', () => {
    expect(component.createAccountWithPasswordForm.get('password')).toBeTruthy()
    expect(component.createAccountWithPasswordForm.get('confirmPassword')).toBeTruthy()
  })

  it('should initialize otpCodeForm with otpCode control', () => {
    expect(component.otpCodeForm.get('otpCode')).toBeTruthy()
  })

  it('should default langPage to true and createAccount to false', () => {
    expect(component.langPage).toBe(true)
    expect(component.createAccount).toBe(false)
  })

  describe('toggle1', () => {
    it('should toggle hide1', () => {
      expect(component.hide1).toBe(true)
      component.toggle1()
      expect(component.hide1).toBe(false)
      component.toggle1()
      expect(component.hide1).toBe(true)
    })

    it('should update iconChange1', () => {
      component.toggle1()
      expect(component.iconChange1).toBe('fas fa-eye')
    })
  })

  describe('toggle2', () => {
    it('should toggle hide2', () => {
      expect(component.hide2).toBe(true)
      component.toggle2()
      expect(component.hide2).toBe(false)
    })
  })

  describe('emailOrMobileErrorStatus', () => {
    it('should return empty string when control is pristine', () => {
      expect(component.emailOrMobileErrorStatus).toBe('')
    })

    it('should return "required" when control is dirty and empty', () => {
      const ctrl = component.createAccountForm.get('emailOrMobile')
      ctrl?.markAsDirty()
      ctrl?.setValue('')
      expect(component.emailOrMobileErrorStatus).toBe('required')
    })
  })

  describe('preferredLanguageChange', () => {
    it('should set preferedLanguage to Hindi when "hi"', () => {
      component.preferredLanguageChange('hi')
      expect(component.preferedLanguage.id).toBe('hi')
    })

    it('should set preferedLanguage to English when "en"', () => {
      component.preferredLanguageChange('en')
      expect(component.preferedLanguage.id).toBe('en')
    })

    it('should offer and select a language added in the form data', () => {
      (component as any).playlistSvc = {
        languageOptions: () => [{ code: 'en', name: 'English' }, { code: 'kn', name: 'ಕನ್ನಡ' }],
      }
      expect(component.preferredLanguageList.map(l => l.id)).toEqual(['en', 'kn'])
      component.preferredLanguageChange('kn')
      expect(component.preferedLanguage).toEqual({ id: 'kn', lang: 'ಕನ್ನಡ' })
      expect(mockLanguageService.setLanguage).toHaveBeenCalledWith('kn')
    })
  })

  describe('onDistrictChange', () => {
    it('should set institutes from districtInstituteMap', () => {
      component.districtInstituteMap = { Delhi: ['Apollo', 'AIIMS'] }
      component.onDistrictChange('Delhi')
      expect(component.institutes).toEqual(['Apollo', 'AIIMS'])
    })

    it('should set empty institutes for unknown district', () => {
      component.districtInstituteMap = {}
      component.onDistrictChange('Unknown')
      expect(component.institutes).toEqual([])
    })
  })

  describe('redirect', () => {
    let origLocation: Location

    beforeEach(() => {
      origLocation = window.location
      Object.defineProperty(window, 'location', { value: { href: '' }, configurable: true })
    })

    afterEach(() => {
      Object.defineProperty(window, 'location', { value: origLocation, configurable: true })
    })

    it('should set langPage true for lang val', () => {
      component.redirect('lang')
      jest.runAllTimers()
      expect(component.langPage).toBe(true)
      expect(window.location.href).toBe('/public/home')
    })

    it('should set langPage true for createAccount val', () => {
      component.redirect('createAccount')
      jest.runAllTimers()
      expect(component.langPage).toBe(true)
      expect(component.createAccount).toBe(false)
    })

    it('should set createAccount true for confirmPassword val', () => {
      component.redirect('confirmPassword')
      jest.runAllTimers()
      expect(component.createAccount).toBe(true)
    })

    it('should set createAccount true for unknown val (default)', () => {
      component.redirect('unknown')
      jest.runAllTimers()
      expect(component.createAccount).toBe(true)
    })
  })

  describe('help', () => {
    it('should open dialog with help selected', () => {
      component.help()
      expect(mockDialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: expect.objectContaining({ selected: 'help' }) }),
      )
    })
  })

  describe('handleKeyDown', () => {
    it('should call help on Enter key', () => {
      const spy = jest.spyOn(component, 'help')
      const event = { key: 'Enter', preventDefault: jest.fn() } as any
      component.handleKeyDown(event)
      expect(spy).toHaveBeenCalled()
      expect(event.preventDefault).toHaveBeenCalled()
    })

    it('should call help on Space key', () => {
      const spy = jest.spyOn(component, 'help')
      const event = { key: ' ', preventDefault: jest.fn() } as any
      component.handleKeyDown(event)
      expect(spy).toHaveBeenCalled()
    })

    it('should not call help for other keys', () => {
      const spy = jest.spyOn(component, 'help')
      const event = { key: 'Tab', preventDefault: jest.fn() } as any
      component.handleKeyDown(event)
      expect(spy).not.toHaveBeenCalled()
    })
  })

  describe('selectedDistrict getter', () => {
    it('should return district form value', () => {
      component.createAccountForm.get('district')?.setValue('Delhi')
      expect(component.selectedDistrict).toBe('Delhi')
    })

    it('should return empty string when not set', () => {
      component.createAccountForm.get('district')?.setValue(null)
      expect(component.selectedDistrict).toBe('')
    })
  })

  describe('eventTrigger', () => {
    it('should return early when form is falsy', () => {
      expect(() => component.eventTrigger('Signup', 'user')).not.toThrow()
      expect(mockSignupService.plumb5SendEvent).not.toHaveBeenCalled()
    })

    it('should call plumb5SendEvent and plumb5SendForm when form is provided', () => {
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'test@test.com' })
      component.eventTrigger('Signup', 'user', component.createAccountForm)
      expect(mockSignupService.plumb5SendEvent).toHaveBeenCalled()
      expect(mockSignupService.plumb5SendForm).toHaveBeenCalled()
    })
  })

  describe('showParentForm', () => {
    it('should reinitialize form for "true" event', () => {
      component.showParentForm('true')
      expect(component.createAccountForm.get('firstname')).toBeTruthy()
    })

    it('should not change form for other events', () => {
      const originalForm = component.createAccountForm
      component.showParentForm('false')
      expect(component.createAccountForm).toBe(originalForm)
    })
  })

  describe('onSubmit', () => {
    it('should set emailPhoneType to phone for 10-digit number', () => {
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: '9876543210' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(component.emailPhoneType).toBe('phone')
      expect(component.isMobile).toBe(true)
    })

    it('should set emailPhoneType to email for email input', () => {
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'test@example.com' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(component.emailPhoneType).toBe('email')
    })

    it('should open snackbar for invalid input', () => {
      component.createAccountForm.patchValue({ emailOrMobile: 'invalid' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
    })
  })

  describe('ngOnDestroy', () => {
    it('should complete without error', () => {
      expect(() => component.ngOnDestroy()).not.toThrow()
    })
  })

  describe('ngOnInit', () => {
    it('should not throw and call requestGeolocation', () => {
      expect(() => component.ngOnInit()).not.toThrow()
      expect(mockUserAgentSvc.requestGeolocation).toHaveBeenCalled()
    })

    it('should load stored language from localStorage', () => {
      localStorage.setItem('preferedLanguage', JSON.stringify({ id: 'hi', lang: 'हिंदी' }))
      component.ngOnInit()
      expect(component.preferedLanguage.id).toBe('hi')
    })
  })

  describe('langChanged', () => {
    it('should set createAccount page state', () => {
      component.langChanged()
      jest.runAllTimers()
      expect(component.createAccount).toBe(true)
      expect(component.langPage).toBe(false)
    })
  })

  describe('homePage', () => {
    it('should navigate to /page/home when unMappedUser has id and isOrgSelectiveCourse is false', () => {
      localStorage.setItem('isOrgSelectiveCourse', 'false')
      mockConfigSvc.unMappedUser = { id: 'user-1' }
      component.homePage()
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/page/home'])
    })

    it('should navigate to /public/home when unMappedUser has no id', () => {
      localStorage.setItem('isOrgSelectiveCourse', 'false')
      mockConfigSvc.unMappedUser = null
      component.homePage()
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/public/home'])
    })

    it('should not navigate when isOrgSelectiveCourse is true', () => {
      localStorage.setItem('isOrgSelectiveCourse', 'true')
      component.homePage()
      expect(mockRouter.navigate).not.toHaveBeenCalled()
    })
  })

  describe('gotoHome', () => {
    let origLocation: Location

    beforeEach(() => {
      origLocation = window.location
      Object.defineProperty(window, 'location', { value: { reload: jest.fn() }, configurable: true })
    })

    afterEach(() => {
      Object.defineProperty(window, 'location', { value: origLocation, configurable: true })
    })

    it('should call router.navigate with /page/home', async () => {
      mockRouter.navigate = jest.fn().mockReturnValue(Promise.resolve(true))
      component.gotoHome()
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/page/home'])
      await Promise.resolve()
      expect(window.location.reload).toHaveBeenCalled()
    })
  })

  describe('userExist', () => {
    it('should open CreateAccountDialogComponent with userExist selected', () => {
      component.userExist()
      expect(mockDialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: expect.objectContaining({ selected: 'userExist' }) }),
      )
    })

    it('should navigate to login when dialog returns "login"', () => {
      mockDialog.open = jest.fn().mockReturnValue({
        afterClosed: jest.fn().mockReturnValue(of('login')),
      })
      component.userExist()
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/public/login')
    })
  })

  describe('optionSelected', () => {
    it('should open dialog with name and firstname/lastname', () => {
      component.createAccountForm.patchValue({ firstname: 'Jane', lastname: 'Doe' })
      component.optionSelected()
      expect(mockDialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: expect.objectContaining({ selected: 'name' }) }),
      )
    })

    it('should set confirmPassword page when loginSelected=password and dialog returns confirm', () => {
      mockDialog.open = jest.fn().mockReturnValue({
        afterClosed: jest.fn().mockReturnValue(of('confirm')),
      })
      component.loginSelected = 'password'
      component.optionSelected()
      jest.runAllTimers()
      expect(component.confirmPassword).toBe(true)
    })
  })

  describe('changeLanguage', () => {
    it('should open LanguageDialogComponent and update language on close', () => {
      mockDialog.open = jest.fn().mockReturnValue({
        afterClosed: jest.fn().mockReturnValue(of({ id: 'hi', lang: 'हिंदी' })),
      })
      component.changeLanguage()
      expect(mockLanguageService.setLanguage).toHaveBeenCalledWith('hi')
    })
  })

  describe('onSubmit success path', () => {
    it('should open snackbar on successful signup with mobile', () => {
      mockSignupService.ssoWithMobileEmail = jest.fn().mockReturnValue(
        of({ message: 'User successfully created', userId: 'u1' })
      )
      mockUserAgentSvc.getStoredGeolocation = jest.fn().mockReturnValue({ lat: 0 })
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: '9876543210' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
    })

    it('should open snackbar for error status response', () => {
      mockSignupService.ssoWithMobileEmail = jest.fn().mockReturnValue(
        of({ status: 'error', message: 'User already exists' })
      )
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'test@example.com' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
    })
  })

  describe('onSubmit error path', () => {
    it('should show snackbar but NOT the userExist dialog for a generic failure', () => {
      const { throwError } = require('rxjs')
      mockSignupService.ssoWithMobileEmail = jest.fn().mockReturnValue(
        throwError(() => ({ error: { message: 'Sorry ! User not created. Please try again in sometime.', status: 'failed' } }))
      )
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'test@example.com' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
      expect(mockDialog.open).not.toHaveBeenCalled()
    })

    it('should open the userExist dialog when the API reports the user already exists', () => {
      const { throwError } = require('rxjs')
      mockSignupService.ssoWithMobileEmail = jest.fn().mockReturnValue(
        throwError(() => ({ error: { message: 'User already exists' } }))
      )
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'test@example.com' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
      expect(mockDialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: expect.objectContaining({ selected: 'userExist' }) }),
      )
    })
  })

  describe('isUserExistsError', () => {
    it('returns true for "already exists" and "already registered" messages', () => {
      expect((component as any).isUserExistsError('User already exists')).toBe(true)
      expect((component as any).isUserExistsError('This user is already registered')).toBe(true)
    })

    it('returns false for generic failures and empty input', () => {
      expect((component as any).isUserExistsError('Sorry ! User not created. Please try again in sometime.')).toBe(false)
      expect((component as any).isUserExistsError('')).toBe(false)
      expect((component as any).isUserExistsError(undefined)).toBe(false)
    })
  })

  // ----- Additional coverage for uncovered branches -----

  const makeParamMap = (m: Record<string, string>) => ({
    paramMap: of({ get: (k: string) => (k in m ? m[k] : null) }),
  })

  const instantiate = (routeOverride?: any, httpOverride?: any) =>
    new CreateAccountComponent(
      new FormBuilder(),
      mockSnackBar,
      mockSignupService,
      mockRouter,
      mockDialog,
      mockLoader,
      mockConfigSvc,
      mockValueSvc,
      routeOverride || mockRoute,
      httpOverride || mockHttp,
      mockLanguageService,
      mockLogger,
      mockTranslate,
      mockCdr,
      mockUserAgentSvc,
      mockTelemetrySvc,
    )

  describe('loadPreferredLanguage (constructor)', () => {
    it('reads a valid stored language into preferedLanguage', () => {
      localStorage.setItem('preferedLanguage', JSON.stringify({ id: 'hi', lang: 'हिंदी' }))
      const c = instantiate()
      expect(c.preferredLanguage).toBe('hi')
      expect(c.preferedLanguage.id).toBe('hi')
    })

    it('logs an error and does not throw for malformed stored language', () => {
      localStorage.setItem('preferedLanguage', '{not-json')
      expect(() => instantiate()).not.toThrow()
      expect(mockLogger.error).toHaveBeenCalled()
    })
  })

  describe('loadStoredLanguage (ngOnInit)', () => {
    it('logs an error when stored language is malformed JSON', () => {
      localStorage.setItem('preferedLanguage', '{not-json')
      const c = instantiate()
      c.ngOnInit()
      expect(mockLogger.error).toHaveBeenCalled()
    })
  })

  describe('initializeFromRoute', () => {
    it('shows the language page and marks non-org course when params are missing', () => {
      const c = instantiate(makeParamMap({}))
      c.ngOnInit()
      jest.runAllTimers()
      expect(localStorage.getItem('isOrgSelectiveCourse')).toBe('false')
      expect(c.langPage).toBe(true)
    })

    it('resolves org, role, districts and institutes for a matching org-selective route', () => {
      const orgData = {
        states: [
          {
            code: 'KA',
            name: 'Karnataka',
            organisations: [{ orgName: 'Org One', orgId: 'oid1', roles: ['ASHA'] }],
            districts: [{ name: 'D1', institutes: ['Inst1'] }],
          },
        ],
      }
      const http = { get: jest.fn().mockReturnValue(of(orgData)) }
      const c = instantiate(makeParamMap({ stateCode: 'ka', orgName: 'Org%20One', role: 'asha' }), http)
      c.ngOnInit()
      expect(localStorage.getItem('isOrgSelectiveCourse')).toBe('true')
      expect(c.isOrgSelectiveCourse).toBe(true)
      expect(c.organisationId).toBe('oid1')
      expect(c.channelName).toBe('Org One')
      expect(c.userRole).toBe('ASHA')
      expect(c.state).toBe('Karnataka')
      expect(c.districts).toEqual(['D1'])
      expect(c.showDistricts).toBe(true)
      expect(c.createAccountForm.get('district')?.hasValidator(Validators.required)).toBe(true)
      expect(localStorage.getItem('showDistricts')).toBe('true')
    })

    it('returns early when the state code does not match', () => {
      const http = { get: jest.fn().mockReturnValue(of({ states: [{ code: 'ZZ', name: 'X', organisations: [] }] })) }
      const c = instantiate(makeParamMap({ stateCode: 'ka', orgName: 'Org One' }), http)
      c.ngOnInit()
      expect(c.organisationId).toBe('0132317968766894088')
    })

    it('returns early when the org name does not match', () => {
      const orgData = { states: [{ code: 'KA', name: 'Karnataka', organisations: [{ orgName: 'Other', orgId: 'x', roles: [] }] }] }
      const http = { get: jest.fn().mockReturnValue(of(orgData)) }
      const c = instantiate(makeParamMap({ stateCode: 'ka', orgName: 'Org One' }), http)
      c.ngOnInit()
      expect(c.channelName).toBeUndefined()
    })

    it('falls back to the role param and clears district validators when there are no districts', () => {
      const orgData = {
        states: [{ code: 'KA', name: 'Karnataka', organisations: [{ orgName: 'Org One', orgId: 'oid1', roles: ['ADMIN'] }], districts: [] }],
      }
      const http = { get: jest.fn().mockReturnValue(of(orgData)) }
      const c = instantiate(makeParamMap({ stateCode: 'ka', orgName: 'Org One', role: 'unknown-role' }), http)
      c.ngOnInit()
      expect(c.userRole).toBe('unknown-role')
      expect(c.showDistricts).toBe(false)
      expect(localStorage.getItem('showDistricts')).toBe('false')
    })
  })

  describe('onPopState', () => {
    it('navigates home with force', () => {
      const spy = jest.spyOn(component as any, 'navigateToHome').mockImplementation(() => undefined)
      component.onPopState()
      expect(spy).toHaveBeenCalledWith(true)
    })
  })

  describe('navigateToHome (non-force)', () => {
    it('uses router.navigate when not forced', () => {
      ;(component as any).navigateToHome(false)
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/public/home'])
    })
  })

  describe('password validation subscription', () => {
    it('updates validation images to ticks when a strong password is typed', () => {
      component.ngOnInit()
      component.createAccountWithPasswordForm.get('password')?.setValue('Abcdef1@')
      expect(component.passwordValidation.length).toContain('tick-icon')
      expect(component.passwordValidation.uppercase).toContain('tick-icon')
      expect(component.passwordValidation.number).toContain('tick-icon')
      expect(component.passwordValidation.specialChar).toContain('tick-icon')
    })

    it('resets validation images to gray dots when the password is cleared', () => {
      component.ngOnInit()
      component.createAccountWithPasswordForm.get('password')?.setValue('Abcdef1@')
      component.createAccountWithPasswordForm.get('password')?.setValue('')
      expect(component.passwordValidation.length).toContain('gray-dot')
    })
  })

  describe('emailOrMobile debounce subscription', () => {
    it('clears emailDelaid after the debounce window', () => {
      component.ngOnInit()
      component.emailDelaid = true
      component.createAccountForm.get('emailOrMobile')?.setValue('some@mail.com')
      jest.advanceTimersByTime(300)
      expect(component.emailDelaid).toBe(false)
    })
  })

  describe('emailOrMobileErrorStatus branches', () => {
    it('returns empty string when emailDelaid is true even for an invalid control', () => {
      const ctrl = component.createAccountForm.get('emailOrMobile')
      ctrl?.setValue('bad')
      ctrl?.markAsDirty()
      component.emailDelaid = true
      expect(component.emailOrMobileErrorStatus).toBe('')
    })

    it('returns "pattern" for an invalid pattern', () => {
      const ctrl = component.createAccountForm.get('emailOrMobile')
      ctrl?.setValue('not-valid-input')
      ctrl?.markAsDirty()
      expect(component.emailOrMobileErrorStatus).toBe('pattern')
    })
  })

  describe('handleOptionDialogClose (otp path)', () => {
    it('shows the otp page and submits when loginSelected is otp and dialog confirms', () => {
      mockDialog.open = jest.fn().mockReturnValue({ afterClosed: jest.fn().mockReturnValue(of('confirm')) })
      component.loginSelected = 'otp'
      component.createAccountForm.patchValue({ firstname: 'A', lastname: 'B', emailOrMobile: '9876543210' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.optionSelected()
      jest.runAllTimers()
      expect(component.otpPage).toBe(true)
      expect(mockSignupService.ssoWithMobileEmail).toHaveBeenCalled()
    })

    it('navigates to login when dialog returns "login"', () => {
      mockDialog.open = jest.fn().mockReturnValue({ afterClosed: jest.fn().mockReturnValue(of('login')) })
      mockRouter.url = '/some/path'
      component.optionSelected()
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/public/login')
    })
  })

  describe('navigateToLogin', () => {
    let origLocation: Location

    beforeEach(() => {
      origLocation = window.location
    })

    afterEach(() => {
      Object.defineProperty(window, 'location', { value: origLocation, configurable: true })
    })

    it('redirects to a stored login_url when present', () => {
      Object.defineProperty(window, 'location', { value: { href: '' }, configurable: true })
      localStorage.setItem('login_url', '/custom/login')
      ;(component as any).navigateToLogin()
      expect(window.location.href).toBe('/custom/login')
    })

    it('removes url_before_login and navigates by url when on public home', () => {
      localStorage.setItem('url_before_login', '/prev')
      mockRouter.url = '/public/home'
      ;(component as any).navigateToLogin()
      expect(localStorage.getItem('url_before_login')).toBeNull()
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/public/login')
    })
  })

  describe('org-selective submission', () => {
    it('calls ssoWithMobileEmailOrgForm and includes org fields for email signup', () => {
      component.isOrgSelectiveCourse = true
      component.organisationId = 'oid1'
      component.userRole = 'ASHA'
      component.channelName = 'Org One'
      component.state = 'Karnataka'
      component.createAccountForm.get('district')?.setValue('D1')
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'john@example.com' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSignupService.ssoWithMobileEmailOrgForm).toHaveBeenCalledWith(
        expect.objectContaining({ organisationId: 'oid1', role: 'ASHA', channelName: 'Org One', state: 'Karnataka', district: 'D1' }),
      )
    })

    it('calls ssoWithMobileEmailOrgForm for phone signup', () => {
      component.isOrgSelectiveCourse = true
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: '9876543210' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSignupService.ssoWithMobileEmailOrgForm).toHaveBeenCalledWith(expect.objectContaining({ phone: '9876543210' }))
    })

    it('handles an org-selective email signup error', () => {
      const { throwError } = require('rxjs')
      component.isOrgSelectiveCourse = true
      mockSignupService.ssoWithMobileEmailOrgForm = jest.fn().mockReturnValue(throwError(() => ({ error: { msg: 'boom' } })))
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'john@example.com' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
    })

    it('handles an org-selective phone signup error', () => {
      const { throwError } = require('rxjs')
      component.isOrgSelectiveCourse = true
      mockSignupService.ssoWithMobileEmailOrgForm = jest.fn().mockReturnValue(throwError(() => ({ error: { message: 'boom' } })))
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: '9876543210' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
    })
  })

  describe('phone signup error path', () => {
    it('handles a signup error for phone submission', () => {
      const { throwError } = require('rxjs')
      mockSignupService.ssoWithMobileEmail = jest.fn().mockReturnValue(throwError(() => ({ error: { msg: 'boom' } })))
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: '9876543210' })
      component.createAccountWithPasswordForm.patchValue({ password: 'Test@1234', confirmPassword: 'Test@1234' })
      component.onSubmit(component.createAccountWithPasswordForm, component.createAccountForm)
      expect(mockSnackBar.open).toHaveBeenCalled()
      expect(mockLoader.changeLoad.next).toHaveBeenCalledWith(false)
    })
  })

  describe('handleSignupSuccess geolocation polling', () => {
    it('fires telemetry via the fallback timeout when geolocation never resolves', () => {
      mockUserAgentSvc.getStoredGeolocation = jest.fn().mockReturnValue(null)
      ;(component as any).handleSignupSuccess({ message: 'User successfully created', userId: 'u1' }, 'email')
      jest.advanceTimersByTime(3000)
      expect(mockTelemetrySvc.registrationInteract).toHaveBeenCalled()
    })

    it('fires telemetry from the interval once geolocation becomes available', () => {
      let calls = 0
      mockUserAgentSvc.getStoredGeolocation = jest.fn(() => {
        calls += 1
        return calls > 1 ? { latitude: 1 } : null
      })
      ;(component as any).handleSignupSuccess({ message: 'User successfully created', userId: 'u1' }, 'mobile')
      jest.advanceTimersByTime(300)
      expect(mockTelemetrySvc.registrationInteract).toHaveBeenCalled()
    })
  })

  describe('trackFacebookPixel', () => {
    it('logs an error when fbq throws', () => {
      ;(window as any).fbq = jest.fn(() => {
        throw new Error('pixel failure')
      })
      mockUserAgentSvc.getStoredGeolocation = jest.fn().mockReturnValue({ latitude: 1 })
      ;(component as any).handleSignupSuccess({ message: 'User successfully created', userId: 'u1' }, 'email')
      expect(mockLogger.error).toHaveBeenCalledWith('Facebook pixel error:', expect.any(Error))
      delete (window as any).fbq
    })
  })

  describe('eventTrigger subscription callbacks', () => {
    it('logs success when plumb5 calls resolve', () => {
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'test@test.com' })
      component.eventTrigger('Signup', 'user', component.createAccountForm)
      expect(mockLogger.log).toHaveBeenCalledWith('Event tracking success:', expect.anything())
    })

    it('logs an error when plumb5 calls fail', () => {
      const { throwError } = require('rxjs')
      mockSignupService.plumb5SendEvent = jest.fn().mockReturnValue(throwError(() => new Error('fail')))
      component.createAccountForm.patchValue({ firstname: 'John', lastname: 'Doe', emailOrMobile: 'test@test.com' })
      component.eventTrigger('Signup', 'user', component.createAccountForm)
      expect(mockLogger.error).toHaveBeenCalledWith('Event tracking error:', expect.any(Error))
    })

    it('catches errors thrown while building the event payload', () => {
      component.eventTrigger('Signup', 'user', { value: {} } as any)
      expect(mockLogger.error).toHaveBeenCalledWith('Error in event tracking:', expect.any(Error))
    })
  })
})
