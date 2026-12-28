import { HttpClient } from '@angular/common/http'
import { TestBed } from '@angular/core/testing'
import { FormBuilder } from '@angular/forms'
import { MatDialog } from '@angular/material/dialog'
import { MatSnackBar } from '@angular/material/snack-bar'
import { ActivatedRoute, Route, UrlSegment, convertToParamMap } from '@angular/router'
import { TranslateService } from '@ngx-translate/core'
import { of, throwError } from 'rxjs'

import { LoggerService } from '../../../../library/ws-widget/utils/src/public-api'
import { UserProfileService } from '../../../../project/ws/app/src/lib/routes/user-profile/services/user-profile.service'
import { LoaderService } from '../../../../project/ws/author/src/lib/services/loader.service'
import { S3_END_POINTS } from '../../constants/apiConstants'
import { ThemeService } from '../../services/theme.service'
import { BnrcmodalComponent } from '../bnrc-popup/bnrc-modal-component'
import {
  FACILITY_TYPES,
  MEGHALAYA_ANM_FIXED_VALUES,
  MEGHALAYA_FORMS,
  MEGHALAYA_HELPLINE,
  MEGHALAYA_REGISTRATION_CLOSED,
  MeghalayaRegisterComponent,
  OTHER_OPTION,
  ageOn,
  meghalayaRoleMatch,
  parseDistrictData,
  toProfileDate,
} from './meghalaya-register.component'

const FILE = {
  'East Khasi Hills': {
    Mylliem: [
      { name: 'SC Mawlai', type: 'Sub Centre', hfrId: 'IN1710000001' },
      { name: 'Laitkor PHC', type: 'Primary Health Centre', hfrId: 'IN1710000002' },
      { name: 'Andrew SC', type: 'Sub Centre', hfrId: 'IN1710000003' },
    ],
    Mawphlang: [],
  },
  'Ri Bhoi': {},
}

/** An ISO date `years` ago (minus a day, so the birthday has passed). */
const yearsAgo = (years: number) => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - years)
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}

describe('meghalayaRoleMatch', () => {
  const matches = (url: string) => meghalayaRoleMatch({} as Route, url.split('/').map(path => new UrlSegment(path, {})))

  it('matches a configured role and nothing else', () => {
    expect(matches('meghalaya/register/anm')).toBe(true)
    expect(matches('meghalaya/register/doctor')).toBe(false)
    expect(matches('meghalaya/register/toString')).toBe(false)
    expect(matches('meghalaya/register')).toBe(false)
  })
})

describe('parseDistrictData', () => {
  it('reads districts -> blocks -> facilities with type and HFR id', () => {
    expect(parseDistrictData(FILE)['East Khasi Hills'].Mylliem[0]).toEqual({ name: 'SC Mawlai', type: 'Sub Centre', hfrId: 'IN1710000001' })
  })

  it('reads blocks-only and name-only shapes, also wrapped in an array', () => {
    expect(parseDistrictData({ 'East Khasi Hills': ['Mylliem'] })).toEqual({ 'East Khasi Hills': { Mylliem: [] } })
    expect(parseDistrictData([{ 'Ri Bhoi': { Umsning: ['PHC B', { name: ' ' }, null] } }]))
      .toEqual({ 'Ri Bhoi': { Umsning: [{ name: 'PHC B', type: '', hfrId: '' }] } })
  })

  it('returns an empty map for missing or malformed data', () => {
    expect(parseDistrictData(null)).toEqual({})
    expect(parseDistrictData('oops')).toEqual({})
    expect(parseDistrictData([])).toEqual({})
    expect(parseDistrictData({ 'West Garo Hills': 'x' })).toEqual({ 'West Garo Hills': {} })
  })
})

describe('date helpers', () => {
  it('computes age in whole years and rejects impossible dates', () => {
    const today = new Date(2026, 10, 30)
    expect(ageOn('2000-11-30', today)).toBe(26)
    expect(ageOn('2000-12-01', today)).toBe(25)
    expect(ageOn('2001-02-30', today)).toBeNaN()
    expect(ageOn('30-11-2000', today)).toBeNaN()
  })

  it('converts the date input value to the profile format', () => {
    expect(toProfileDate('1990-04-07')).toBe('07/04/1990')
  })
})

describe('MeghalayaRegisterComponent', () => {
  let component: MeghalayaRegisterComponent
  let http: any
  let userProfileSvc: any
  let dialog: any
  let snackBar: any
  let loader: any
  let translate: any
  let theme: any

  const pick = (c: MeghalayaRegisterComponent, district: string, block: string, level: string) => {
    c.form.controls.district.setValue(district)
    c.form.controls.block.setValue(block)
    c.form.controls.facilityType.setValue(level)
  }

  /** A complete form, with the facility picked from the list. */
  const fillValid = (c: MeghalayaRegisterComponent) => {
    c.form.patchValue({
      firstName: 'Ibanri', lastName: 'Kharkongor', phone: '9876543210', dob: '1990-04-07', serviceType: 'Regular',
    })
    pick(c, 'East Khasi Hills', 'Mylliem', 'Sub Centre')
    c.form.controls.facilityChoice.setValue('SC Mawlai')
  }

  beforeEach(() => {
    http = { get: jest.fn().mockReturnValue(of(FILE)) }
    userProfileSvc = {
      meghalayaSendOtp: jest.fn().mockReturnValue(of({ status: 'success', message: 'OTP sent' })),
      meghalayaRegistration: jest.fn().mockReturnValue(of({ status: 'SUCCESS' })),
    }
    dialog = { open: jest.fn() }
    snackBar = { open: jest.fn() }
    loader = { changeLoad: { next: jest.fn() } }
    translate = { instant: jest.fn((key: string) => key) }
    theme = { forceLightTheme: jest.fn() }
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: HttpClient, useValue: http },
        { provide: UserProfileService, useValue: userProfileSvc },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: LoaderService, useValue: loader },
        { provide: TranslateService, useValue: translate },
        { provide: ThemeService, useValue: theme },
        { provide: LoggerService, useValue: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ role: 'anm' }) } } },
      ],
    })
    component = TestBed.runInInjectionContext(() => new MeghalayaRegisterComponent())
    // Registration is closed in production; these specs cover the form as it works when reopened.
    ;(component as { registrationClosed: boolean }).registrationClosed = false
    component.ngOnInit()
  })

  afterEach(() => component.ngOnDestroy())

  describe('registration closed', () => {
    let closed: MeghalayaRegisterComponent

    beforeEach(() => {
      http.get.mockClear()
      closed = TestBed.runInInjectionContext(() => new MeghalayaRegisterComponent())
      closed.ngOnInit()
    })

    afterEach(() => closed.ngOnDestroy())

    it('is closed and shows the helpline', () => {
      expect(MEGHALAYA_REGISTRATION_CLOSED).toBe(true)
      expect(closed.registrationClosed).toBe(true)
      expect(closed.helpline).toBe(MEGHALAYA_HELPLINE)
      expect(MEGHALAYA_HELPLINE).toBe('8730934442')
    })

    it('keeps the light theme but does not load the facility file', () => {
      expect(theme.forceLightTheme).toHaveBeenCalledWith(true)
      expect(http.get).not.toHaveBeenCalled()
    })

    it('sends no OTP and creates no account, even with a complete form', () => {
      closed.applyDistrictData(parseDistrictData(FILE))
      fillValid(closed)
      closed.onSubmit()
      closed.createUser()
      expect(userProfileSvc.meghalayaSendOtp).not.toHaveBeenCalled()
      expect(userProfileSvc.meghalayaRegistration).not.toHaveBeenCalled()
      expect(closed.otpPage).toBe(false)
    })
  })

  describe('branding and theme', () => {
    it('shows the NHM Meghalaya logo (light file)', () => {
      expect(component.meghalayaLogo).toBe(S3_END_POINTS.MEGHALAYA_LOGO_LIGHT)
      expect(component.meghalayaLogo).toBe('https://aastar-assets.s3.ap-south-1.amazonaws.com/images/Meghalaya+logos+light.svg')
    })

    it('forces light theme while open and releases it on leave', () => {
      expect(theme.forceLightTheme).toHaveBeenCalledWith(true)
      expect(theme.forceLightTheme).not.toHaveBeenCalledWith(false)
      component.ngOnDestroy()
      expect(theme.forceLightTheme).toHaveBeenLastCalledWith(false)
    })
  })

  it('uses the form and facility file for the role in the URL', () => {
    expect(component.formConfig).toBe(MEGHALAYA_FORMS.anm)
    expect(http.get).toHaveBeenCalledWith(S3_END_POINTS.meghalayaFacilityListUrl)
  })

  describe('posting: district, block, facility type and facility', () => {
    it('lists the districts from the file, sorted', () => {
      expect(component.districts).toEqual(['East Khasi Hills', 'Ri Bhoi'])
      expect(component.districtTyped).toBe(false)
    })

    it('shows the facility dropdown, not a text box, before the posting is chosen', () => {
      expect(component.facilityListed).toBe(true)
      expect(component.facilityTyped).toBe(false)
      component.form.controls.district.setValue('East Khasi Hills')
      component.form.controls.block.setValue('Mylliem')
      expect(component.facilityTyped).toBe(false)
      expect(component.facilities).toEqual([])
    })

    it('lists the district\'s blocks and clears the block when the district changes', () => {
      component.form.controls.district.setValue('East Khasi Hills')
      expect(component.blocks).toEqual(['Mawphlang', 'Mylliem'])
      component.form.controls.block.setValue('Mylliem')
      component.form.controls.district.setValue('Ri Bhoi')
      expect(component.form.controls.block.value).toBe('')
      expect(component.blockTyped).toBe(true)
    })

    it('offers only the facility types present in the block, then that type\'s facilities', () => {
      pick(component, 'East Khasi Hills', 'Mylliem', 'Sub Centre')
      expect(component.facilityTypes).toEqual(['Primary Health Centre', 'Sub Centre'])
      expect(component.facilities.map(f => f.name)).toEqual(['Andrew SC', 'SC Mawlai'])
      expect(component.facilityListed).toBe(true)
      expect(component.form.controls.facilityChoice.hasError('required')).toBe(true)
      expect(component.form.controls.facilityName.valid).toBe(true)
    })

    it('clears the facility when the type changes', () => {
      pick(component, 'East Khasi Hills', 'Mylliem', 'Sub Centre')
      component.form.controls.facilityChoice.setValue('SC Mawlai')
      component.form.controls.facilityType.setValue('Primary Health Centre')
      expect(component.form.controls.facilityChoice.value).toBe('')
      expect(component.facilities.map(f => f.name)).toEqual(['Laitkor PHC'])
    })

    it('asks for a typed facility when it is not in the list', () => {
      pick(component, 'East Khasi Hills', 'Mylliem', 'Sub Centre')
      component.form.controls.facilityChoice.setValue(OTHER_OPTION)
      expect(component.facilityTyped).toBe(true)
      expect(component.form.controls.facilityName.hasError('required')).toBe(true)
    })

    it('offers every facility type and a typed facility for a block without a list', () => {
      pick(component, 'East Khasi Hills', 'Mawphlang', 'Sub Centre')
      expect(component.facilityTypes).toEqual(FACILITY_TYPES)
      expect(component.facilityListed).toBe(false)
      expect(component.facilityTyped).toBe(true)
      expect(component.form.controls.facilityChoice.valid).toBe(true)
    })

    it('falls back to typed district, block and facility when the file cannot be loaded', () => {
      http.get.mockReturnValue(throwError(() => ({ status: 403 })))
      component.loadDistricts()
      expect(component.districtTyped).toBe(true)
      expect(component.blockTyped).toBe(true)
      expect(component.facilityTypes).toEqual(FACILITY_TYPES)
      component.form.controls.district.setValue('West Garo Hills')
      expect(component.form.controls.district.valid).toBe(true)
    })
  })

  describe('validation', () => {
    it('accepts English names with "." and "\'" and rejects others', () => {
      component.form.controls.firstName.setValue('B. D\'Souza')
      expect(component.form.controls.firstName.valid).toBe(true)
      component.form.controls.firstName.setValue(' Ibanri')
      expect(component.form.controls.firstName.hasError('pattern')).toBe(true)
    })

    it('requires the last name', () => {
      expect(component.form.controls.lastName.hasError('required')).toBe(true)
      component.form.controls.lastName.setValue('Kharkongor')
      expect(component.form.controls.lastName.valid).toBe(true)
    })

    it('does not ask for gender, qualification or deployed-from (every Meghalaya ANM is female and ANM-qualified)', () => {
      expect(component.form.get('gender')).toBeNull()
      expect(component.form.get('qualification')).toBeNull()
      expect(component.form.get('qualificationOther')).toBeNull()
      expect(component.form.get('deployedFrom')).toBeNull()
      fillValid(component)
      expect(component.form.valid).toBe(true)
    })

    it('keeps only the 10 mobile digits when a number is pasted with +91 and separators', () => {
      component.form.controls.phone.setValue('+91 98765-43210')
      component.onPhoneInput()
      expect(component.form.controls.phone.value).toBe('9876543210')
      expect(component.formattedPhone).toBe('+91 98765 43210')
      component.form.controls.phone.setValue('1234567890')
      expect(component.form.controls.phone.hasError('pattern')).toBe(true)
    })

    it('accepts ages 18 to 70 only', () => {
      const dob = component.form.controls.dob
      dob.setValue(yearsAgo(17))
      expect(dob.hasError('age')).toBe(true)
      dob.setValue(yearsAgo(18))
      expect(dob.valid).toBe(true)
      dob.setValue(yearsAgo(71))
      expect(dob.hasError('age')).toBe(true)
      dob.setValue('2001-02-30')
      expect(dob.hasError('dob')).toBe(true)
    })

    it('has no title or email field', () => {
      expect(component.form.get('title')).toBeNull()
      expect(component.form.get('email')).toBeNull()
    })

    it('asks who appointed contractual staff, with a typed name for "Other"', () => {
      component.form.controls.serviceType.setValue('Contractual')
      expect(component.form.controls.appointedBy.hasError('required')).toBe(true)
      component.form.controls.appointedBy.setValue(OTHER_OPTION)
      expect(component.form.controls.appointedByOther.hasError('required')).toBe(true)
      component.form.controls.appointedByOther.setValue('District Health Society')
      expect(component.form.controls.appointedByOther.valid).toBe(true)

      component.form.controls.serviceType.setValue('Regular')
      expect(component.form.controls.appointedBy.value).toBe('')
      expect(component.form.controls.appointedBy.valid).toBe(true)
      expect(component.form.controls.appointedByOther.valid).toBe(true)
    })

    it('does not send an OTP for an incomplete form and takes the learner to the first invalid field', () => {
      const field = document.createElement('input')
      field.id = 'mr-firstName'
      field.scrollIntoView = jest.fn()
      document.body.appendChild(field)
      try {
        component.onSubmit()
        expect(userProfileSvc.meghalayaSendOtp).not.toHaveBeenCalled()
        expect(snackBar.open).not.toHaveBeenCalled()
        expect(component.hasError('firstName', 'required')).toBe(true)
        expect(field.scrollIntoView).toHaveBeenCalled()
        expect(document.activeElement).toBe(field)
      } finally {
        field.remove()
      }
    })
  })

  describe('submission', () => {
    it('sends the OTP and moves to the OTP step', () => {
      fillValid(component)
      expect(component.form.valid).toBe(true)
      component.onSubmit()
      expect(userProfileSvc.meghalayaSendOtp).toHaveBeenCalledWith({ phone: '9876543210' })
      expect(component.otpPage).toBe(true)
    })

    it('stays on the form when the OTP cannot be sent', () => {
      userProfileSvc.meghalayaSendOtp.mockReturnValue(throwError(() => ({ error: { message: 'Too many requests' } })))
      fillValid(component)
      component.onSubmit()
      expect(component.otpPage).toBe(false)
      expect(component.isSubmitting).toBe(false)
      expect(snackBar.open).toHaveBeenCalledWith('Too many requests', 'X', expect.anything())
    })

    it('builds the request with the picked facility\'s HFR id, tidied values and the fixed values', () => {
      fillValid(component)
      component.form.patchValue({ firstName: ' Ibanri ', lastName: 'Kharkongor  ' })
      expect(component.buildFormValues()).toEqual({
        firstName: 'Ibanri', lastName: 'Kharkongor', phone: 9876543210, dob: '07/04/1990', district: 'East Khasi Hills',
        block: 'Mylliem', facilityType: 'Sub Centre', facilityName: 'SC Mawlai', facilityCode: 'IN1710000001',
        blockOthers: '', facilityTypeOthers: '', facilityNameOthers: '',
        serviceType: 'Regular', appointedBy: '', ...MEGHALAYA_ANM_FIXED_VALUES,
      })
    })

    it('sends a typed block, facility type and facility with the Others flags and no HFR id', () => {
      fillValid(component)
      component.form.controls.block.setValue(OTHER_OPTION)
      expect(component.blockOtherPicked).toBe(true)
      // A typed block has no facility list: every facility type is offered and the facility is typed.
      expect(component.facilityTypes).toEqual(FACILITY_TYPES)
      expect(component.form.valid).toBe(false)
      component.form.controls.blockOther.setValue('New   Block ')
      component.form.controls.facilityType.setValue(OTHER_OPTION)
      expect(component.facilityTypeOtherPicked).toBe(true)
      component.form.controls.facilityTypeOther.setValue('Urban PHC')
      expect(component.facilityListed).toBe(false)
      component.form.controls.facilityName.setValue('UPHC Nongpoh')
      expect(component.form.valid).toBe(true)
      expect(component.buildFormValues()).toEqual(expect.objectContaining({
        block: 'New Block', blockOthers: 'Others', facilityType: 'Urban PHC', facilityTypeOthers: 'Others',
        facilityName: 'UPHC Nongpoh', facilityNameOthers: 'Others', facilityCode: '',
      }))
    })

    it('types only the facility type when a listed block is kept', () => {
      fillValid(component)
      component.form.controls.facilityType.setValue(OTHER_OPTION)
      expect(component.facilities).toEqual([])
      expect(component.facilityTyped).toBe(true)
      component.form.controls.facilityTypeOther.setValue('Urban PHC')
      component.form.controls.facilityName.setValue('UPHC Shillong')
      expect(component.buildFormValues()).toEqual(expect.objectContaining({
        block: 'Mylliem', blockOthers: '', facilityType: 'Urban PHC', facilityTypeOthers: 'Others',
        facilityNameOthers: 'Others', facilityCode: '',
      }))
    })

    it('requires the typed value once Others is picked, and drops it when a listed value is picked again', () => {
      fillValid(component)
      component.form.controls.block.setValue(OTHER_OPTION)
      expect(component.form.controls.blockOther.hasError('required')).toBe(true)
      component.form.controls.blockOther.setValue('New Block')
      component.form.controls.block.setValue('Mylliem')
      expect(component.blockOtherPicked).toBe(false)
      expect(component.form.controls.blockOther.value).toBe('')
      expect(component.form.controls.blockOther.valid).toBe(true)
    })

    it('always sends the ANM_MEGHALAYA designation', () => {
      fillValid(component)
      expect(component.form.get('designation')).toBeNull()
      expect(component.buildFormValues().designation).toBe('ANM_MEGHALAYA')
    })

    it('sends a typed facility without an HFR id, and the typed appointing body', () => {
      fillValid(component)
      component.form.controls.facilityChoice.setValue(OTHER_OPTION)
      component.form.controls.facilityName.setValue('Umiam Sub Centre')
      component.form.controls.serviceType.setValue('Contractual')
      component.form.controls.appointedBy.setValue(OTHER_OPTION)
      component.form.controls.appointedByOther.setValue('District Health Society')
      expect(component.form.valid).toBe(true)
      expect(component.buildFormValues()).toEqual(expect.objectContaining({
        facilityName: 'Umiam Sub Centre', facilityCode: '', serviceType: 'Contractual', appointedBy: 'District Health Society',
      }))
    })

    it('creates the account after the OTP and shows the success dialog', () => {
      fillValid(component)
      component.createUser()
      expect(userProfileSvc.meghalayaRegistration).toHaveBeenCalledWith({ request: { formValues: component.buildFormValues() } })
      expect(dialog.open).toHaveBeenCalledWith(BnrcmodalComponent, expect.objectContaining({
        data: { message: 'MEGHALAYA_REGISTRATION_SUCCESS', from: 'Meghalaya' },
      }))
    })

    it('shows the server message when the account cannot be created', () => {
      userProfileSvc.meghalayaRegistration.mockReturnValue(of({ status: 'FAILED', message: 'Access denied' }))
      fillValid(component)
      component.createUser()
      expect(dialog.open).not.toHaveBeenCalled()
      expect(snackBar.open).toHaveBeenCalledWith('Access denied', 'X', expect.anything())
    })

    it('returns to the form from the OTP step', () => {
      component.otpPage = true
      component.isSubmitting = true
      component.editDetails()
      expect(component.otpPage).toBe(false)
      expect(component.isSubmitting).toBe(false)
    })
  })
})
