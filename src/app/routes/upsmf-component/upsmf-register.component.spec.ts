jest.mock('../../../../library/ws-widget/utils/src/public-api', () => ({
  ConfigurationsService: class {},
  LoggerService: class { log = jest.fn() },
  ValueService: class { isXSmall$ = { subscribe: jest.fn((cb: any) => cb(false)) } },
}))

jest.mock('../../../../project/ws/app/src/lib/routes/user-profile/services/user-profile.service', () => ({
  UserProfileService: class {
    upsmfSendOtp = jest.fn()
    upsmfRegistration = jest.fn()
  },
}))

jest.mock('../../../../project/ws/author/src/public-api', () => ({
  LoaderService: class { changeLoad = { next: jest.fn() } },
}))

jest.mock('../bnrc-popup/bnrc-modal-component', () => ({
  BnrcmodalComponent: class {},
}))

jest.mock('../../constants/apiConstants', () => ({
  S3_END_POINTS: { UP_DISTRICT_CONFIG: 'https://s3/up-districts.json' },
}))

import { FormBuilder } from '@angular/forms'
import { TestBed } from '@angular/core/testing'
import { TranslateService } from '@ngx-translate/core'
import { EhrmsLookupService } from './ehrms-lookup.service'
import { of, BehaviorSubject } from 'rxjs'
import { UpsmfRegisterComponent } from './upsmf-register.component'

describe('UpsmfRegisterComponent', () => {
  let component: UpsmfRegisterComponent
  let mockHttp: any
  let mockSnackBar: any
  let mockDialog: any
  let mockLoader: any
  let mockLogger: any
  let mockRoute: any
  let queryParamsSubject: BehaviorSubject<any>
  let mockEhrms: any

  beforeEach(() => {
    mockEhrms = { isMock: true, lookup: jest.fn() }
    queryParamsSubject = new BehaviorSubject({})
    mockHttp = { get: jest.fn().mockReturnValue(of([])) }
    mockSnackBar = { open: jest.fn() }
    mockDialog = { open: jest.fn() }
    mockLoader = { changeLoad: { next: jest.fn() } }
    mockLogger = { log: jest.fn() }
    mockRoute = { queryParams: queryParamsSubject.asObservable() }

    TestBed.configureTestingModule({
      providers: [
        { provide: EhrmsLookupService, useValue: mockEhrms },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key) } },
      ],
    })
    component = TestBed.runInInjectionContext(() => new UpsmfRegisterComponent(
      {} as any,
      { isXSmall$: { subscribe: jest.fn() } } as any,
      { upsmfSendOtp: jest.fn(), upsmfRegistration: jest.fn() } as any,
      mockSnackBar,
      mockHttp,
      new FormBuilder(),
      mockDialog,
      mockLoader,
      mockRoute,
      mockLogger,
      { detectChanges: jest.fn() } as any,
    ))
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('should create', () => {
    expect(component).toBeTruthy()
  })

  it('should initialize all three forms on construction', () => {
    expect(component.anmRegistrationForm).toBeDefined()
    expect(component.preServiceForm).toBeDefined()
    expect(component.medicalOfficerForm).toBeDefined()
  })

  it('should default service type flags to false/inService', () => {
    expect(component.isPreService).toBe(false)
    expect(component.isMedicalOfficerUP).toBe(false)
    expect(component.isStudent).toBe(false)
    expect(component.isFaculty).toBe(false)
  })

  describe('ngOnInit', () => {
    it('should set isInService=true for service=inservice', () => {
      queryParamsSubject.next({ service: 'inservice' })
      component.ngOnInit()
      expect(component.isInService).toBe(true)
      expect(component.isPreService).toBe(false)
    })

    it('should set isPreService=true for service=preservice', () => {
      queryParamsSubject.next({ service: 'preservice' })
      component.ngOnInit()
      expect(component.isPreService).toBe(true)
      expect(component.isInService).toBe(false)
    })

    it('should set isMedicalOfficerUP=true for service=medicalofficerup', () => {
      queryParamsSubject.next({ service: 'medicalofficerup' })
      component.ngOnInit()
      expect(component.isMedicalOfficerUP).toBe(true)
      expect(component.isInService).toBe(false)
    })

    it('should default isInService=true for unknown service', () => {
      queryParamsSubject.next({ service: 'unknown' })
      component.ngOnInit()
      expect(component.isInService).toBe(true)
    })
  })

  describe('onRoleChange', () => {
    it('should set isStudent=true for Student', () => {
      component.onRoleChange('Student')
      expect(component.isStudent).toBe(true)
      expect(component.isFaculty).toBe(false)
    })

    it('should set isFaculty=true for Faculty', () => {
      component.onRoleChange('Faculty')
      expect(component.isFaculty).toBe(true)
      expect(component.isStudent).toBe(false)
    })
  })

  describe('onEmploymentTypeChange', () => {
    it('should set isGovernmentEmployee=true for Government', () => {
      component.onEmploymentTypeChange('Government')
      expect(component.isGovernmentEmployee).toBe(true)
      expect(component.isPrivateEmployee).toBe(false)
    })

    it('should set isPrivateEmployee=true for Private', () => {
      component.onEmploymentTypeChange('Private')
      expect(component.isPrivateEmployee).toBe(true)
      expect(component.isGovernmentEmployee).toBe(false)
    })
  })

  describe('onDistrictChange', () => {
    it('should populate blocks when district has data', () => {
      component.biharDistrictData = { 'UP': { 'Block1': {}, 'Block2': {} } }
      component.onDistrictChange('UP')
      expect(component.blocks).toEqual(['Block1', 'Block2'])
    })

    it('should empty blocks for unknown district', () => {
      component.onDistrictChange('Unknown')
      expect(component.blocks).toEqual([])
    })
  })

  describe('onBlockChange', () => {
    it('should populate facilityTypes when district and block have data', () => {
      component.biharDistrictData = { 'UP': { 'Block1': { 'PHC': [], 'CHC': [] } } }
      component.anmRegistrationForm.get('district')?.setValue('UP')
      component.onBlockChange('Block1')
      expect(component.facilityTypes).toEqual(['PHC', 'CHC'])
    })
  })

  describe('openSnackbar', () => {
    it('should call snackBar.open', () => {
      component.openSnackbar('Error message')
      expect(mockSnackBar.open).toHaveBeenCalledWith('Error message', 'X', expect.any(Object))
    })
  })

  describe('onDobChange', () => {
    it('should set dob on anmRegistrationForm when isInService=true', () => {
      component.isInService = true
      component.onDobChange('1990-01-01')
      expect(component.anmRegistrationForm.get('dob')?.value).toBe('1990-01-01')
    })

    it('should not throw when isPreService=true (dob field not present in preServiceForm)', () => {
      component.isInService = false
      component.isPreService = true
      expect(() => component.onDobChange('1990-01-01')).not.toThrow()
    })
  })

  describe('onMedicalOfficerDobChange', () => {
    it('should set dob on medicalOfficerForm', () => {
      component.onMedicalOfficerDobChange('1985-05-10')
      expect(component.medicalOfficerForm.get('dob')?.value).toBe('1985-05-10')
    })
  })

  describe('onDateOfJoiningChange', () => {
    it('should set dateOfJoining on medicalOfficerForm', () => {
      component.onDateOfJoiningChange('2010-03-15')
      expect(component.medicalOfficerForm.get('dateOfJoining')?.value).toBe('2010-03-15')
    })
  })

  describe('onFacilityTypeChange', () => {
    it('should populate availableFacilities when all selections are set', () => {
      component.biharDistrictData = { 'UP': { 'Block1': { 'PHC': [{ name: 'Facility1' }] } } }
      component.anmRegistrationForm.get('district')?.setValue('UP')
      component.anmRegistrationForm.get('block')?.setValue('Block1')
      component.onFacilityTypeChange('PHC')
      expect(component.availableFacilities).toEqual([{ name: 'Facility1' }])
    })

    it('should clear availableFacilities for unknown facility type', () => {
      component.biharDistrictData = {}
      component.onFacilityTypeChange('Unknown')
      expect(component.availableFacilities).toEqual([])
    })
  })

  describe('onSubmit', () => {
    it('should call onSubmitInService when isInService=true', () => {
      component.isInService = true
      const spy = jest.spyOn(component, 'onSubmitInService').mockImplementation(() => {})
      component.onSubmit()
      expect(spy).toHaveBeenCalled()
    })

    it('should call onSubmitPreService when isPreService=true', () => {
      component.isInService = false
      component.isPreService = true
      const spy = jest.spyOn(component, 'onSubmitPreService').mockImplementation(() => {})
      component.onSubmit()
      expect(spy).toHaveBeenCalled()
    })
  })

  describe('onSubmitInService', () => {
    it('should call upsmfSendOtp and set otpPage=true on success status=success', () => {
      component.isInService = true
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(of({ status: 'success', message: 'OTP sent' })),
      } as any
      component.anmRegistrationForm.patchValue({
        firstName: 'John', lastName: 'Doe', phone: '9876543210',
        dob: '1990-01-01', regNurseRegMidwifeNumber: 'REG001', roleForInService: 'Government',
      })
      component.onSubmitInService()
      expect(component.otpPage).toBe(true)
    })

    it('should call openSnackbar when otp response is not success', () => {
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(of({ status: 'fail', message: 'Error' })),
      } as any
      component.anmRegistrationForm.patchValue({
        firstName: 'John', lastName: 'Doe', phone: '9876543210',
        dob: '1990-01-01', regNurseRegMidwifeNumber: 'REG001', roleForInService: 'Government',
      })
      component.onSubmitInService()
      expect(mockSnackBar.open).toHaveBeenCalled()
    })

    it('should not call upsmfSendOtp when form is invalid', () => {
      const mockSendOtp = jest.fn()
      component.userProfileSvc = { upsmfSendOtp: mockSendOtp } as any
      component.onSubmitInService()
      expect(mockSendOtp).not.toHaveBeenCalled()
    })
  })

  describe('onSubmitPreService', () => {
    it('should call upsmfSendOtp when preServiceForm is valid', () => {
      component.isPreService = true
      component.isInService = false
      const mockSendOtp = jest.fn().mockReturnValue(of({ status: 'success', message: 'OTP sent' }))
      component.userProfileSvc = { upsmfSendOtp: mockSendOtp } as any
      component.preServiceForm.patchValue({
        firstName: 'Jane', lastName: 'Doe', phone: '9876543210',
        district: 'UP', role: 'Student',
      })
      component.onSubmitPreService()
      expect(mockSendOtp).toHaveBeenCalled()
    })
  })

  describe('assignFields', () => {
    it('should log field info without throwing', () => {
      component.assignFields('phone', '1234567890', {})
      expect(mockLogger.log).toHaveBeenCalled()
    })
  })

  describe('createUser', () => {
    it('should call upsmfRegistration and open dialog on SUCCESS', () => {
      component.isInService = true
      component.isGovernmentEmployee = false
      component.userProfileSvc = {
        upsmfRegistration: jest.fn().mockReturnValue(of({ status: 'SUCCESS' })),
      } as any
      component.createUser({})
      expect(mockDialog.open).toHaveBeenCalled()
    })

    it('should call openSnackbar when upsmfRegistration status is not SUCCESS', () => {
      component.isInService = true
      component.isGovernmentEmployee = false
      component.userProfileSvc = {
        upsmfRegistration: jest.fn().mockReturnValue(of({ status: 'FAIL', message: 'Failed' })),
      } as any
      component.createUser({})
      expect(mockSnackBar.open).toHaveBeenCalledWith('Failed', 'X', expect.any(Object))
    })

    it('should map facilityName object to name and code for government employees', () => {
      component.isInService = true
      component.isGovernmentEmployee = true
      const mockRegistration = jest.fn().mockReturnValue(of({ status: 'SUCCESS' }))
      component.userProfileSvc = { upsmfRegistration: mockRegistration } as any
      component.anmRegistrationForm.get('facilityName')?.setValue({ name: 'PHC One', code: 42 })
      component.createUser({})
      const sent = mockRegistration.mock.calls[0][0].request.formValues
      expect(sent.facilityName).toBe('PHC One')
      expect(sent.facilityCode).toBe('42')
    })

    it('should send Student role for pre-service students and reset the pre-service form on SUCCESS', () => {
      component.isInService = false
      component.isPreService = true
      component.isStudent = true
      const mockRegistration = jest.fn().mockReturnValue(of({ status: 'SUCCESS' }))
      component.userProfileSvc = { upsmfRegistration: mockRegistration } as any
      component.preServiceForm.patchValue({ firstName: 'Jane', phone: '9876543210' })
      component.createUser({})
      const sent = mockRegistration.mock.calls[0][0].request.formValues
      expect(sent.serviceType).toBe('Student')
      expect(sent.role).toBe('Student')
      expect(component.isStudent).toBe(false)
      expect(component.otpPage).toBe(false)
    })

    it('should send Faculty role for pre-service faculty', () => {
      component.isInService = false
      component.isPreService = true
      component.isFaculty = true
      const mockRegistration = jest.fn().mockReturnValue(of({ status: 'FAIL', message: 'nope' }))
      component.userProfileSvc = { upsmfRegistration: mockRegistration } as any
      component.createUser({})
      expect(mockRegistration.mock.calls[0][0].request.formValues.role).toBe('Faculty')
    })

    it('should send Medical Officer-UP role and reset the medical officer form on SUCCESS', () => {
      component.isInService = false
      component.isPreService = false
      component.isMedicalOfficerUP = true
      const mockRegistration = jest.fn().mockReturnValue(of({ status: 'SUCCESS' }))
      component.userProfileSvc = { upsmfRegistration: mockRegistration } as any
      component.medicalOfficerForm.patchValue({ firstName: 'Max', phone: '9876543210' })
      component.createUser({})
      expect(mockRegistration.mock.calls[0][0].request.formValues.role).toBe('Medical Officer-UP')
      expect(component.medicalOfficerForm.get('firstName')?.value).toBe('')
    })

    it('should open snackbar with the error message when upsmfRegistration errors', () => {
      const { throwError } = require('rxjs')
      component.isInService = true
      component.isGovernmentEmployee = false
      component.userProfileSvc = {
        upsmfRegistration: jest.fn().mockReturnValue(throwError(() => ({ error: { message: 'server down' } }))),
      } as any
      component.createUser({})
      expect(mockSnackBar.open).toHaveBeenCalledWith('server down', 'X', expect.any(Object))
    })
  })

  describe('ngOnInit side effects', () => {
    it('should populate districts from the district config response', () => {
      mockHttp.get.mockReturnValue(of([{ DistrictA: {}, DistrictB: {} }]))
      component.ngOnInit()
      expect(component.districts).toEqual(['DistrictA', 'DistrictB'])
      expect(component.biharDistrictData).toEqual({ DistrictA: {}, DistrictB: {} })
    })

    it('should wire district/block/facilityType valueChanges to their handlers', () => {
      const districtSpy = jest.spyOn(component, 'onDistrictChange')
      const blockSpy = jest.spyOn(component, 'onBlockChange')
      const facilitySpy = jest.spyOn(component, 'onFacilityTypeChange')
      component.biharDistrictData = { UP: { Block1: { PHC: [] } } }
      component.ngOnInit()
      component.anmRegistrationForm.get('district')?.setValue('UP')
      component.anmRegistrationForm.get('block')?.setValue('Block1')
      component.anmRegistrationForm.get('facilityType')?.setValue('PHC')
      expect(districtSpy).toHaveBeenCalledWith('UP')
      expect(blockSpy).toHaveBeenCalledWith('Block1')
      expect(facilitySpy).toHaveBeenCalledWith('PHC')
    })

    it('should show the back button on x-small screens', () => {
      component.valueSvc = { isXSmall$: of(true) } as any
      component.ngOnInit()
      expect(component.showbackButton).toBe(true)
    })
  })

  describe('onBlockChange fallback', () => {
    it('should clear facilityTypes when the block is not in the district data', () => {
      component.biharDistrictData = { UP: {} }
      component.anmRegistrationForm.get('district')?.setValue('UP')
      component.facilityTypes = ['stale']
      component.onBlockChange('MissingBlock')
      expect(component.facilityTypes).toEqual([])
    })
  })

  describe('submit error paths', () => {
    const { throwError } = require('rxjs')

    const validInService = {
      firstName: 'John', lastName: 'Doe', phone: '9876543210',
      dob: '1990-01-01', regNurseRegMidwifeNumber: 'REG001', roleForInService: 'Government',
    }

    it('onSubmitInService opens snackbar with error message when OTP request errors', () => {
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(throwError(() => ({ error: { message: 'otp failed' } }))),
      } as any
      component.anmRegistrationForm.patchValue(validInService)
      component.onSubmitInService()
      expect(component.isSubmitting).toBe(false)
      expect(mockSnackBar.open).toHaveBeenCalledWith('otp failed', 'X', expect.any(Object))
    })

    it('onSubmitPreService opens snackbar with fallback message when OTP status is not success', () => {
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(of({ status: 'fail' })),
      } as any
      component.preServiceForm.patchValue({
        firstName: 'Jane', lastName: 'Doe', phone: '9876543210', district: 'UP', role: 'Student',
      })
      component.onSubmitPreService()
      expect(mockSnackBar.open).toHaveBeenCalledWith('Failed to send OTP. Please try again.', 'X', expect.any(Object))
    })

    it('onSubmitPreService opens snackbar with error message when OTP request errors', () => {
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(throwError(() => ({ error: { message: 'pre otp failed' } }))),
      } as any
      component.preServiceForm.patchValue({
        firstName: 'Jane', lastName: 'Doe', phone: '9876543210', district: 'UP', role: 'Student',
      })
      component.onSubmitPreService()
      expect(mockSnackBar.open).toHaveBeenCalledWith('pre otp failed', 'X', expect.any(Object))
    })
  })

  describe('onSubmitMedicalOfficer', () => {
    const validMedicalOfficer = {
      hrmsId: 'HRMS1', firstName: 'Max', lastName: 'Well', phone: '9876543210',
      district: 'UP', dob: '1980-01-01', dateOfJoining: '2010-01-01',
    }

    it('sets otpPage=true when OTP is sent successfully', () => {
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(of({ status: 'success', message: 'sent' })),
      } as any
      component.medicalOfficerForm.patchValue(validMedicalOfficer)
      component.onSubmitMedicalOfficer()
      expect(component.otpPage).toBe(true)
      expect(mockSnackBar.open).toHaveBeenCalledWith('sent', 'X', expect.any(Object))
    })

    it('opens snackbar when OTP status is not success', () => {
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(of({ status: 'fail', message: 'mo fail' })),
      } as any
      component.medicalOfficerForm.patchValue(validMedicalOfficer)
      component.onSubmitMedicalOfficer()
      expect(mockSnackBar.open).toHaveBeenCalledWith('mo fail', 'X', expect.any(Object))
    })

    it('opens snackbar with error message when OTP request errors', () => {
      const { throwError } = require('rxjs')
      component.userProfileSvc = {
        upsmfSendOtp: jest.fn().mockReturnValue(throwError(() => ({ error: { message: 'mo error' } }))),
      } as any
      component.medicalOfficerForm.patchValue(validMedicalOfficer)
      component.onSubmitMedicalOfficer()
      expect(mockSnackBar.open).toHaveBeenCalledWith('mo error', 'X', expect.any(Object))
    })

    it('does not call upsmfSendOtp when the form is invalid', () => {
      const mockSendOtp = jest.fn()
      component.userProfileSvc = { upsmfSendOtp: mockSendOtp } as any
      component.onSubmitMedicalOfficer()
      expect(mockSendOtp).not.toHaveBeenCalled()
    })
  })

  describe('e-HRMS registration (Government ANM)', () => {
    const found = {
      status: 'found',
      record: {
        ehrmsCode: '1234567', phone: '******3210', name: 'KM SUNITA VERMA', dob: '**/**/1988',
        serviceType: 'Contractual', district: 'AGRA', block: 'Barauli Ahir', facilityType: 'SC',
        facilityName: 'NAGLA DEV SC', facilityCode: 'FC9001',
      },
    }

    const lookUp = (code: string, result: any) => {
      mockEhrms.lookup.mockReturnValue(of(result))
      component.anmRegistrationForm.get('hrmsId')?.setValue(code)
      component.fetchEhrmsDetails()
    }

    beforeEach(() => {
      component.ngOnInit()
    })

    it('opens on the Government ANM path', () => {
      expect(component.isGovernmentEmployee).toBe(true)
      expect(component.anmRegistrationForm.get('role')?.value).toBe('ANM-UP')
    })

    it('fills the form from the record, keeping the masked phone and splitting the name', () => {
      lookUp('1234567', found)
      const value = component.anmRegistrationForm.value
      expect(component.ehrmsState).toBe('found')
      expect(value.phone).toBe('******3210')
      expect(value.firstName).toBe('SUNITA')
      expect(value.lastName).toBe('VERMA')
      expect(value.facilityCode).toBe('FC9001')
      expect(component.anmRegistrationForm.valid).toBe(true)
    })

    it('accepts a one-word name (no last name)', () => {
      lookUp('123456', { ...found, record: { ...found.record, name: 'REKHA' } })
      expect(component.anmRegistrationForm.value.lastName).toBe('')
      expect(component.anmRegistrationForm.valid).toBe(true)
    })

    it('sends the e-HRMS code with the OTP request, so the OTP goes to the e-HRMS number', () => {
      mockEhrms.isMock = false
      const upsmfSendOtp = jest.fn().mockReturnValue(of({ status: 'success', message: 'OTP sent' }))
      component.userProfileSvc = { upsmfSendOtp } as any
      lookUp('1234567', found)
      component.onSubmitInService()
      expect(upsmfSendOtp).toHaveBeenCalledWith({ phone: '******3210', hrmsId: '1234567' })
      expect(component.otpPage).toBe(true)
    })

    it('does not send an OTP in preview mode', () => {
      const upsmfSendOtp = jest.fn()
      component.userProfileSvc = { upsmfSendOtp } as any
      lookUp('1234567', found)
      component.onSubmitInService()
      expect(upsmfSendOtp).not.toHaveBeenCalled()
      expect(mockDialog.open).toHaveBeenCalled()
    })

    it('looks the code up on the first Submit instead of sending an OTP', () => {
      mockEhrms.isMock = false
      const upsmfSendOtp = jest.fn()
      component.userProfileSvc = { upsmfSendOtp } as any
      mockEhrms.lookup.mockReturnValue(of(found))
      component.anmRegistrationForm.get('hrmsId')?.setValue('1234567')
      component.onSubmitInService()
      expect(mockEhrms.lookup).toHaveBeenCalledWith('1234567')
      expect(upsmfSendOtp).not.toHaveBeenCalled()
    })

    it('shows "not found" for an unknown code', () => {
      lookUp('11111', { status: 'notFound' })
      expect(component.ehrmsState).toBe('error')
      expect(component.ehrmsErrorKey).toBe('UP_EHRMS_ERR_INVALID')
    })

    it('lists the missing fields of an incomplete record', () => {
      lookUp('1000003', { status: 'incomplete', record: { ...found.record, phone: '' }, missingFields: ['phone'] })
      expect(component.ehrmsErrorKey).toBe('UP_EHRMS_ERR_INCOMPLETE')
      expect(component.ehrmsMissingFieldKeys).toEqual(['UP_EHRMS_FIELD_PHONE'])
    })

    it('clears the fetched details when the code is edited', () => {
      lookUp('1234567', found)
      component.onEhrmsCodeInput()
      expect(component.ehrmsState).toBe('idle')
      expect(component.anmRegistrationForm.value.phone).toBe('')
    })
  })
})
