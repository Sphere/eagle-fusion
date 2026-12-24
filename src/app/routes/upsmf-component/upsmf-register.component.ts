import { ChangeDetectorRef, Component, OnInit, ElementRef, ViewChild, inject } from '@angular/core'
import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms'
import { MatDialog } from '@angular/material/dialog'
import { MatSnackBar } from '@angular/material/snack-bar'
import { HttpClient } from '@angular/common/http'
import { ActivatedRoute } from '@angular/router'
import { TranslateService } from '@ngx-translate/core'

import { ConfigurationsService, LoggerService, ValueService } from '../../../../library/ws-widget/utils/src/public-api'
import { UserProfileService } from '../../../../project/ws/app/src/lib/routes/user-profile/services/user-profile.service'
import { LoaderService } from '../../../../project/ws/author/src/public-api'
import { BnrcmodalComponent } from '../bnrc-popup/bnrc-modal-component'
import { S3_END_POINTS } from '../../constants/apiConstants'
import { EhrmsLookupService, IEhrmsLookupResult, IEhrmsRecord, MASKED_PHONE, splitEhrmsName } from './ehrms-lookup.service'

export type EhrmsState = 'idle' | 'loading' | 'found' | 'error'

/** Translation key of each e-HRMS field, for the read-only summary and the missing-fields list. */
export const EHRMS_FIELD_LABELS: Partial<Record<keyof IEhrmsRecord, string>> = {
  phone: 'UP_EHRMS_FIELD_PHONE',
  name: 'UP_EHRMS_FIELD_NAME',
  dob: 'UP_EHRMS_FIELD_DOB',
  serviceType: 'UP_EHRMS_FIELD_SERVICE_TYPE',
  district: 'UP_EHRMS_FIELD_DISTRICT',
  block: 'UP_EHRMS_FIELD_BLOCK',
  facilityType: 'UP_EHRMS_FIELD_FACILITY_TYPE',
  facilityName: 'UP_EHRMS_FIELD_FACILITY_NAME',
  facilityCode: 'UP_EHRMS_FIELD_FACILITY_CODE',
}

const EHRMS_ERROR_KEYS: Record<string, string> = {
  notFound: 'UP_EHRMS_ERR_INVALID',
  alreadyRegistered: 'UP_EHRMS_ERR_ALREADY_REGISTERED',
  incomplete: 'UP_EHRMS_ERR_INCOMPLETE',
  unavailable: 'UP_EHRMS_ERR_UNAVAILABLE',
}

const NAME_PATTERN = /^[A-Za-z][A-Za-z\s]*$/

/**
 * UP asked (Dec 2026) to remove the Private ANM option: every in-service ANM registers as Government
 * through e-HRMS. The Private form is kept; set this to true to offer it again.
 */
export const UP_PRIVATE_ANM_ENABLED = false

/** UP helpdesk for ANM (ANM-UP) registration, shown below the form and the OTP step. */
export const UP_ANM_HELPDESK_NUMBER = '9151895186'

@Component({
    standalone: false,
    selector: 'ws-upsmf-register',
    templateUrl: './upsmf-register.component.html',
    styleUrls: ['./upsmf-register.component.scss'],
    
})
export class UpsmfRegisterComponent implements OnInit {
  // Form groups
  anmRegistrationForm: FormGroup
  preServiceForm: FormGroup
  medicalOfficerForm: FormGroup

  // Service type flags
  isInService = false
  isPreService = false
  isMedicalOfficerUP = false

  // Role flags for pre-service
  isStudent = false
  isFaculty = false

  // Employment type flags for in-service
  isGovernmentEmployee = false
  isPrivateEmployee = false
  readonly privateAnmEnabled = UP_PRIVATE_ANM_ENABLED
  readonly helpdeskNumber = UP_ANM_HELPDESK_NUMBER
  /** Government of Uttar Pradesh logo beside the Aastrika one (same file as the UP demo videos page). */
  readonly upLogo = S3_END_POINTS.UP_GOV_LOGO
  isEkshamata = true // Flag for DOB component

  // Form submission flags
  isSubmitting = false
  otpPage = false
  showbackButton = false

  // e-HRMS lookup (government ANMs)
  ehrmsState: EhrmsState = 'idle'
  ehrmsErrorKey = ''
  ehrmsMissingFieldKeys: string[] = []
  ehrmsRecord: IEhrmsRecord | null = null
  ehrmsSummary: { labelKey: string, value: string }[] = []
  private ehrmsRequestId = 0
  /** Code of the last lookup, so pressing Submit again does not repeat a search whose answer cannot change. */
  private ehrmsLastCode = ''
  private readonly ehrmsSvc = inject(EhrmsLookupService)
  private readonly translate = inject(TranslateService)

  // Dropdown data
  districts: string[] = []
  blocks: string[] = []
  facilityTypes: string[] = []
  availableFacilities: any[] = []

  // Pre-service specific options
  professions = ['Student', 'Faculty']
  instituteTypes = ['Government Medical College', 'Private Medical College', 'Nursing School', 'ANM Training Institute', 'Government Nursing College', 'Private Nursing College']
  courseSelection = ['ANM Course', 'GNM Course', 'B.Sc Nursing', 'Post Basic B.Sc Nursing', 'M.Sc Nursing']
  facultyTypes = ['Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer', 'Clinical Instructor', 'Principal', 'Vice Principal']

  // Data URLs
  biharDistrictData: any = {}

  @ViewChild('toastSuccess', { static: true }) toastSuccess!: ElementRef<any>

  constructor(
    public configSvc: ConfigurationsService,
    public valueSvc: ValueService,
    public userProfileSvc: UserProfileService,
    public snackBar: MatSnackBar,
    public http: HttpClient,
    private readonly formBuilder: FormBuilder,
    private readonly dialog: MatDialog,
    private readonly loader: LoaderService,
    private readonly route: ActivatedRoute,
    private readonly logger: LoggerService,
    private readonly cdr: ChangeDetectorRef
  ) {
    this.anmRegistrationForm = this.createInServiceFormGroup()
    this.preServiceForm = this.createPreServiceFormGroup()
    this.medicalOfficerForm = this.createMedicalOfficerFormGroup()
  }

  ngOnInit(): void {
    // Check query parameter to determine service type
    this.route.queryParams.subscribe(params => {
      const service = params['service']
      if (service === 'inservice') {
        this.isInService = true
        this.isPreService = false
        this.isMedicalOfficerUP = false
      } else if (service === 'preservice') {
        this.isPreService = true
        this.isInService = false
        this.isMedicalOfficerUP = false
      } else if (service === 'medicalofficerup') {
        this.isMedicalOfficerUP = true
        this.isInService = false
        this.isPreService = false
      } else {
        // Default to in-service if no valid parameter
        this.isInService = true
        this.isPreService = false
        this.isMedicalOfficerUP = false
      }
    })

    this.loadDistrictData()
    this.setupFormSubscriptions()
    this.setupResponsiveLayout()
    this.selectDefaultEmploymentType()
  }

  /** With the Private option off there is nothing to choose: the in-service form opens on e-HRMS. */
  private selectDefaultEmploymentType(): void {
    if (this.privateAnmEnabled) {
      return
    }
    this.anmRegistrationForm.get('roleForInService')?.setValue('Government')
    this.onEmploymentTypeChange('Government')
  }

  private createInServiceFormGroup(): FormGroup {
    return this.formBuilder.group({
      firstName: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/),
      ]),
      lastName: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/),
      ]),
      phone: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[6-9]\d{9}$/),
      ]),
      dob: new FormControl('', [Validators.required]),
      regNurseRegMidwifeNumber: new FormControl('', [Validators.required]),
      roleForInService: new FormControl('', [Validators.required]),
      role: new FormControl(''),
      serviceType: new FormControl(''),
      hrmsId: new FormControl(''),
      district: new FormControl(''),
      block: new FormControl(''),
      facilityType: new FormControl(''),
      facilityName: new FormControl(''),
      facilityCode: new FormControl(''),  // Removed as per new requirements
    })
  }

  private createPreServiceFormGroup(): FormGroup {
    return this.formBuilder.group({
      firstName: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/),
      ]),
      lastName: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/),
      ]),
      phone: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[6-9]\d{9}$/),
      ]),
      district: new FormControl('', [Validators.required]),
      role: new FormControl('', [Validators.required]),
      instituteName: new FormControl(''),
      instituteType: new FormControl(''),
      courseSelection: new FormControl(''),
      facultyType: new FormControl(''),
      hrmsId: new FormControl(''),
      upsmfRegistrationNumber: new FormControl(''),
    })
  }

  private createMedicalOfficerFormGroup(): FormGroup {
    return this.formBuilder.group({
      hrmsId: new FormControl('', [Validators.required]),
      firstName: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/),
      ]),
      lastName: new FormControl('', [
        Validators.required,
        Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/),
      ]),
      role: new FormControl('', []),
      phone: new FormControl('', [Validators.required, Validators.pattern(/^[0-9]{10}$/)]),
      district: new FormControl('', [Validators.required]),
      dob: new FormControl('', [Validators.required]),
      dateOfJoining: new FormControl('', [Validators.required]),
      seniorityNumber: new FormControl('', []),
    })
  }

  private loadDistrictData(): void {
    this.logger.log("called")
    this.http.get(S3_END_POINTS.UP_DISTRICT_CONFIG).subscribe((districtData: any) => {
      this.logger.log("districtData", districtData.length > 0)
      if (Array.isArray(districtData) && districtData.length > 0) {
        this.biharDistrictData = districtData[0]
        this.districts = Object.keys(this.biharDistrictData)
      }
    })
  }

  private setupFormSubscriptions(): void {
    // District change for government employees (in-service only)
    this.anmRegistrationForm.get('district')?.valueChanges.subscribe(selectedDistrict => {
      this.onDistrictChange(selectedDistrict)
    })

    // Block change for government employees (in-service only)
    this.anmRegistrationForm.get('block')?.valueChanges.subscribe(selectedBlock => {
      this.onBlockChange(selectedBlock)
    })

    // Facility type change (in-service only)
    this.anmRegistrationForm.get('facilityType')?.valueChanges.subscribe(facilityType => {
      this.onFacilityTypeChange(facilityType)
    })
  }

  private setupResponsiveLayout(): void {
    this.valueSvc.isXSmall$.subscribe(isXSmall => {
      this.showbackButton = isXSmall
    })
  }

  // Pre-service role selection handler
  onRoleChange(selectedRole: string): void {
    this.isStudent = selectedRole === 'Student'
    this.isFaculty = selectedRole === 'Faculty'

    // Update validators based on role
    this.updatePreServiceValidators()
  }

  private updatePreServiceValidators(): void {
    const instituteNameControl = this.preServiceForm.get('instituteName')
    const instituteTypeControl = this.preServiceForm.get('instituteType')
    const courseSelectionControl = this.preServiceForm.get('courseSelection')
    const facultyTypeControl = this.preServiceForm.get('facultyType')
    const hrmsIdControl = this.preServiceForm.get('hrmsId')
    const upsmfRegistrationControl = this.preServiceForm.get('upsmfRegistrationNumber')

      // Clear existing validators
      ;[instituteNameControl, instituteTypeControl, courseSelectionControl,
        facultyTypeControl, hrmsIdControl, upsmfRegistrationControl].forEach(control => {
          control?.clearValidators()
          control?.setValue('')
          control?.updateValueAndValidity()
        })

    if (this.isStudent) {
      // Student-specific required fields
      instituteNameControl?.setValidators([Validators.required, Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/)])
      instituteTypeControl?.setValidators([Validators.required])
      courseSelectionControl?.setValidators([Validators.required])
    } else if (this.isFaculty) {
      // Faculty-specific required fields
      instituteNameControl?.setValidators([Validators.required, Validators.pattern(/^[A-Za-z][A-Za-z\s]*$/)])
      instituteTypeControl?.setValidators([Validators.required])
      facultyTypeControl?.setValidators([Validators.required])
      hrmsIdControl?.setValidators([Validators.required])
      upsmfRegistrationControl?.setValidators([Validators.required])
    }

    // Update validity
    [instituteNameControl, instituteTypeControl, courseSelectionControl,
      facultyTypeControl, hrmsIdControl, upsmfRegistrationControl].forEach(control => {
        control?.updateValueAndValidity()
      })
  }

  onEmploymentTypeChange(roleForInService: string): void {
    this.resetFormValidation()
    this.resetEhrmsLookup()
    this.clearPersonalDetails()

    if (roleForInService === 'Government') {
      this.isGovernmentEmployee = true
      this.isPrivateEmployee = false
      this.setGovernmentValidators()
      this.setPersonalDetailValidators(false)
    } else if (roleForInService === 'Private') {
      this.isGovernmentEmployee = false
      this.isPrivateEmployee = true
      this.setPrivateValidators()
      this.setPersonalDetailValidators(true)
      this.anmRegistrationForm.get('serviceType')?.setValue('Private')
    }
  }

  /**
   * Switching employment type starts the form afresh: details fetched from e-HRMS must not carry over into
   * the manual form (or the reverse), and errors from an earlier Submit must not show on the new fields.
   */
  private clearPersonalDetails(): void {
    const form = this.anmRegistrationForm
    ;['firstName', 'lastName', 'phone', 'dob', 'regNurseRegMidwifeNumber', 'hrmsId']
      .forEach(name => form.get(name)?.setValue('', { emitEvent: false }))
    Object.keys(form.controls)
      .filter(name => name !== 'roleForInService')
      .forEach(name => form.get(name)?.markAsUntouched())
  }

  /**
   * Private ANMs type their own details, so names must be English letters and the nursing registration
   * number is required. Government ANMs get them from e-HRMS: names may hold dots or initials, and the
   * registration number is not part of the e-HRMS record.
   */
  private setPersonalDetailValidators(isManualEntry: boolean): void {
    const form = this.anmRegistrationForm
    const nameValidators = isManualEntry ? [Validators.required, Validators.pattern(NAME_PATTERN)] : [Validators.required]
    form.get('firstName')?.setValidators(nameValidators)
    // e-HRMS names can be one word ("RAMKALI"), which leaves no last name.
    form.get('lastName')?.setValidators(isManualEntry ? nameValidators : [])
    form.get('regNurseRegMidwifeNumber')?.setValidators(isManualEntry ? [Validators.required] : [])
    // e-HRMS sends the mobile number masked; the server sends the OTP to the real one.
    form.get('phone')?.setValidators([Validators.required, Validators.pattern(isManualEntry ? /^[6-9]\d{9}$/ : /^([6-9]\d{9}|\*{6}\d{4})$/)])
    if (!isManualEntry) {
      form.get('regNurseRegMidwifeNumber')?.setValue('')
    }
    ;['firstName', 'lastName', 'phone', 'regNurseRegMidwifeNumber'].forEach(name => form.get(name)?.updateValueAndValidity())
  }

  // ---- e-HRMS lookup ----------------------------------------------------------------------------

  get isEhrmsPreview(): boolean {
    return !!this.ehrmsSvc?.isMock
  }

  /**
   * Looks the code up. Called only from Submit, so the e-HRMS API is hit once per deliberate press,
   * never while typing. A code that was not found, is incomplete or is already registered gives the same
   * answer again, so pressing Submit again for it does nothing; only "service unavailable" is retried.
   */
  fetchEhrmsDetails(): void {
    const codeControl = this.anmRegistrationForm.get('hrmsId')
    codeControl?.markAsTouched()
    if (!codeControl || codeControl.invalid || this.ehrmsState === 'loading' || this.ehrmsState === 'found') {
      return
    }
    const code = String(codeControl.value).trim()
    const isRetryable = this.ehrmsErrorKey === 'UP_EHRMS_ERR_UNAVAILABLE'
    if (this.ehrmsState === 'error' && code === this.ehrmsLastCode && !isRetryable) {
      return
    }
    this.ehrmsLastCode = code
    this.clearEhrmsResult()
    this.ehrmsState = 'loading'
    // A slow answer for a code the user has since changed must not fill in the form.
    const requestId = ++this.ehrmsRequestId
    this.ehrmsSvc.lookup(codeControl.value).subscribe({
      next: result => {
        if (requestId === this.ehrmsRequestId) {
          this.applyEhrmsResult(result)
        }
      },
      error: () => {
        if (requestId === this.ehrmsRequestId) {
          this.applyEhrmsResult({ status: 'unavailable' })
        }
      },
    })
  }

  /** Editing the code discards fetched details, so they always match the code shown. No API call here. */
  onEhrmsCodeInput(): void {
    if (this.ehrmsState !== 'idle') {
      this.ehrmsRequestId++
      this.clearEhrmsResult()
      this.ehrmsState = 'idle'
    }
    this.ehrmsLastCode = ''
  }

  get ehrmsFullName(): string {
    return this.ehrmsRecord?.name || ''
  }

  get ehrmsInitials(): string {
    return this.ehrmsFullName.split(' ').slice(0, 2).map(part => part.charAt(0).toUpperCase()).join('')
  }

  private applyEhrmsResult(result: IEhrmsLookupResult): void {
    if (result.status === 'found' && result.record) {
      this.ehrmsRecord = result.record
      this.ehrmsState = 'found'
      this.fillFormFromEhrms(result.record)
    } else {
      this.ehrmsState = 'error'
      this.ehrmsErrorKey = EHRMS_ERROR_KEYS[result.status] || EHRMS_ERROR_KEYS.unavailable
      this.ehrmsMissingFieldKeys = (result.missingFields || [])
        .map(field => EHRMS_FIELD_LABELS[field])
        .filter((key): key is string => !!key)
    }
    this.cdr.detectChanges()
  }

  private fillFormFromEhrms(record: IEhrmsRecord): void {
    // emitEvent: false - the district/block/facility drop-down listeners would otherwise reset the
    // fields that follow them as each one is set.
    this.anmRegistrationForm.patchValue({
      hrmsId: record.ehrmsCode,
      phone: record.phone,
      ...splitEhrmsName(record.name),
      dob: record.dob,
      serviceType: record.serviceType,
      district: record.district,
      block: record.block,
      facilityType: record.facilityType,
      facilityName: record.facilityName,
      facilityCode: record.facilityCode,
    }, { emitEvent: false })
    this.anmRegistrationForm.updateValueAndValidity({ emitEvent: false })
    // The phone is not in the summary: it has its own field, the only one the ANM can change.
    this.ehrmsSummary = (['dob', 'serviceType', 'district', 'block', 'facilityType', 'facilityName'] as const)
      .map(field => ({ labelKey: EHRMS_FIELD_LABELS[field] as string, value: record[field] }))
  }

  /** True while the phone field still holds the masked e-HRMS number (the OTP then goes to that number). */
  get isEhrmsPhoneMasked(): boolean {
    return MASKED_PHONE.test(String(this.anmRegistrationForm.get('phone')?.value || ''))
  }

  /** Tapping the masked e-HRMS number clears it, so the ANM can type a different one. */
  onEhrmsPhoneFocus(): void {
    if (this.isEhrmsPhoneMasked) {
      this.anmRegistrationForm.get('phone')?.setValue('')
    }
  }

  /** Leaving the field empty puts the e-HRMS number back. */
  onEhrmsPhoneBlur(): void {
    const control = this.anmRegistrationForm.get('phone')
    const ehrmsPhone = this.ehrmsRecord?.phone || ''
    if (control && !String(control.value || '').trim() && MASKED_PHONE.test(ehrmsPhone)) {
      control.setValue(ehrmsPhone)
    }
  }

  private clearEhrmsResult(): void {
    this.ehrmsErrorKey = ''
    this.ehrmsMissingFieldKeys = []
    this.ehrmsRecord = null
    this.ehrmsSummary = []
    const form = this.anmRegistrationForm
    ;['phone', 'firstName', 'lastName', 'dob', 'serviceType', 'district', 'block', 'facilityType', 'facilityName', 'facilityCode']
      .forEach(name => form.get(name)?.setValue('', { emitEvent: false }))
  }

  private resetEhrmsLookup(): void {
    this.ehrmsRequestId++
    this.ehrmsState = 'idle'
    this.ehrmsErrorKey = ''
    this.ehrmsMissingFieldKeys = []
    this.ehrmsRecord = null
    this.ehrmsSummary = []
  }

  /**
   * Preview only: stands in for OTP + createUser, which must not run against sample data. A phone that already
   * has an account is not blocked here: createUser migrates it to UP if needed and updates its profile.
   */
  private submitEhrmsPreview(): void {
    this.openSnackbar(this.translate.instant('UP_EHRMS_PREVIEW_SUBMITTED'))
    this.showSuccessDialog()
  }

  onDobChange(dobValue: string): void {
    if (this.isInService) {
      this.anmRegistrationForm.get('dob')?.setValue(dobValue)
      this.anmRegistrationForm.get('dob')?.updateValueAndValidity()
    } else if (this.isPreService) {
      this.preServiceForm.get('dob')?.setValue(dobValue)
      this.preServiceForm.get('dob')?.updateValueAndValidity()
    }
  }

  onMedicalOfficerDobChange(dobValue: string): void {
    this.medicalOfficerForm.get('dob')?.setValue(dobValue)
    this.medicalOfficerForm.get('dob')?.updateValueAndValidity()
  }

  onDateOfJoiningChange(dateValue: string): void {
    this.medicalOfficerForm.get('dateOfJoining')?.setValue(dateValue)
    this.medicalOfficerForm.get('dateOfJoining')?.updateValueAndValidity()
  }

  onDistrictChange(selectedDistrict: string): void {
    if (selectedDistrict && this.biharDistrictData[selectedDistrict]) {
      this.blocks = Object.keys(this.biharDistrictData[selectedDistrict])
    } else {
      this.blocks = []
    }

    // Reset dependent fields
    this.facilityTypes = []
    this.availableFacilities = []
    this.anmRegistrationForm.get('block')?.reset()
    this.anmRegistrationForm.get('facilityType')?.reset()
    this.anmRegistrationForm.get('facilityName')?.reset()
  }

  onBlockChange(selectedBlock: string): void {
    const selectedDistrict = this.anmRegistrationForm.get('district')?.value

    if (selectedDistrict && selectedBlock && this.biharDistrictData[selectedDistrict][selectedBlock]) {
      this.facilityTypes = Object.keys(this.biharDistrictData[selectedDistrict][selectedBlock])
    } else {
      this.facilityTypes = []
    }

    // Reset dependent fields
    this.availableFacilities = []
    this.anmRegistrationForm.get('facilityType')?.reset()
    this.anmRegistrationForm.get('facilityName')?.reset()
  }

  onFacilityTypeChange(selectedFacilityType: string): void {
    const selectedDistrict = this.anmRegistrationForm.get('district')?.value
    const selectedBlock = this.anmRegistrationForm.get('block')?.value

    if (selectedDistrict && selectedBlock && selectedFacilityType &&
      this.biharDistrictData[selectedDistrict][selectedBlock][selectedFacilityType]) {
      this.availableFacilities = this.biharDistrictData[selectedDistrict][selectedBlock][selectedFacilityType]
    } else {
      this.availableFacilities = []
    }

    // Reset facility selection
    this.anmRegistrationForm.get('facilityName')?.reset()
  }

  private resetFormValidation(): void {
    const governmentFields = ['serviceType', 'hrmsId', 'district', 'block', 'facilityType', 'facilityName']
    const privateFields = ['district', 'facilityName']

      ;[...governmentFields, ...privateFields].forEach(fieldName => {
        const control = this.anmRegistrationForm.get(fieldName)
        if (control) {
          control.clearValidators()
          control.setValue('')
          control.updateValueAndValidity()
        }
      })
  }

  private setGovernmentValidators(): void {
    this.anmRegistrationForm.controls['role'].setValue('ANM-UP')
    this.anmRegistrationForm.get('serviceType')?.setValidators([Validators.required])
    this.anmRegistrationForm.get('hrmsId')?.setValidators([
      Validators.required,
      Validators.pattern(/^[0-9]{5,8}$/),  // only numbers, 5–8 digits
    ])

    this.anmRegistrationForm.get('district')?.setValidators([Validators.required])
    this.anmRegistrationForm.get('block')?.setValidators([Validators.required])
    this.anmRegistrationForm.get('facilityType')?.setValidators([Validators.required])
    this.anmRegistrationForm.get('facilityName')?.setValidators([Validators.required])

    this.updateFormValidation(['serviceType', 'hrmsId', 'district', 'block', 'facilityType', 'facilityName'])
  }

  private setPrivateValidators(): void {
    this.anmRegistrationForm.controls['role'].setValue('ANM-UP')
    this.anmRegistrationForm.get('district')?.setValidators([Validators.required])
    this.anmRegistrationForm.get('facilityName')?.setValidators([
      Validators.required,
      Validators.pattern(/^[A-Za-z, ]+$/),
    ])

    this.updateFormValidation(['district', 'facilityName'])
  }

  private updateFormValidation(fields: string[]): void {
    fields.forEach(fieldName => {
      this.anmRegistrationForm.get(fieldName)?.updateValueAndValidity()
    })
  }

  // Form submission handlers
  onSubmit(): void {
    if (this.isInService) {
      this.onSubmitInService()
    } else if (this.isPreService) {
      this.onSubmitPreService()
    }
  }

  onSubmitInService(): void {
    this.anmRegistrationForm.markAllAsTouched()

    if (this.isGovernmentEmployee) {
      if (this.ehrmsState !== 'found') {
        // First press looks the code up; the user reviews the details and presses Submit again.
        this.fetchEhrmsDetails()
        return
      }
      // Pressing "Confirm & Submit" on the shown details is the user's confirmation.
      if (this.isEhrmsPreview && this.anmRegistrationForm.valid) {
        this.submitEhrmsPreview()
        return
      }
    }

    if (this.anmRegistrationForm.valid) {

      this.loader.changeLoad.next(true)
      this.isSubmitting = true

      // Government ANMs: a number the ANM typed gets the OTP; the masked e-HRMS number means the server
      // sends it to the real e-HRMS number.
      const phone = this.isGovernmentEmployee
        ? { phone: this.anmRegistrationForm.value.phone, hrmsId: this.anmRegistrationForm.value.hrmsId }
        : { phone: this.anmRegistrationForm.value.phone }

      this.userProfileSvc.upsmfSendOtp(phone).subscribe(
        (res: any) => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          if (res.status === 'success') {
            this.otpPage = true
            this.cdr.detectChanges()
            this.openSnackbar(res.message)
          } else {
            this.openSnackbar(res.message || 'Failed to send OTP. Please try again.')
          }
        },
        error => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          this.openSnackbar(error.error.message)
        }
      )
    } else {
      this.handleFormErrors(this.anmRegistrationForm)
    }
  }

  onSubmitPreService(): void {
    this.preServiceForm.markAllAsTouched()

    if (this.preServiceForm.valid) {
      this.loader.changeLoad.next(true)
      this.isSubmitting = true

      const phone = { phone: this.preServiceForm.value.phone }

      this.userProfileSvc.upsmfSendOtp(phone).subscribe(
        (res: any) => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          if (res.status === 'success') {
            this.otpPage = true
            this.cdr.detectChanges()
            this.openSnackbar(res.message)
          } else {
            this.openSnackbar(res.message || 'Failed to send OTP. Please try again.')
          }
        },
        error => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          this.openSnackbar(error.error.message)
        }
      )
    } else {
      this.handleFormErrors(this.preServiceForm)
    }
  }

  onSubmitMedicalOfficer(): void {
    this.medicalOfficerForm.markAllAsTouched()

    if (this.medicalOfficerForm.valid) {
      this.loader.changeLoad.next(true)
      this.isSubmitting = true

      const phone = { phone: this.medicalOfficerForm.value.phone }
      this.userProfileSvc.upsmfSendOtp(phone).subscribe(
        (res: any) => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          if (res.status === 'success') {
            this.otpPage = true
            this.cdr.detectChanges()
            this.openSnackbar(res.message)
          } else {
            this.openSnackbar(res.message || 'Failed to send OTP. Please try again.')
          }
        },
        error => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          this.openSnackbar(error.error.message)
        }
      )
    } else {
      this.handleFormErrors(this.preServiceForm)
    }
  }

  private handleFormErrors(formGroup: FormGroup): void {
    const missingFields: string[] = []

    Object.keys(formGroup.controls).forEach(controlName => {
      const control = formGroup.get(controlName)
      if (control && control.errors && control.errors['required']) {
        missingFields.push(this.getFieldDisplayName(controlName))
      }
    })

    // Optional: Uncomment to show missing fields message
    // if (missingFields.length > 0) {
    //   const errorMessage = `The following fields are required: ${missingFields.join(', ')}.`
    //   this.openSnackbar(errorMessage)
    // } else {
    //   this.openSnackbar('Please check the form for validation errors.')
    // }
  }

  private getFieldDisplayName(fieldName: string): string {
    const fieldNames: { [key: string]: string } = {
      firstName: 'First Name',
      lastName: 'Last Name',
      phone: 'Phone Number',
      dob: 'Date of Birth',
      regNurseRegMidwifeNumber: 'Nursing Registration Number',
      roleForInService: 'Employment Type',
      serviceType: 'Type of Service',
      hrmsId: 'eHRMS Number',
      district: 'District',
      block: 'Block',
      facilityType: 'Facility Type',
      facilityName: 'Facility Name',
      role: 'Role',
      instituteName: 'Name of Institute',
      instituteType: 'Type of Institute',
      courseSelection: 'Course Selection',
      facultyType: 'Type of Faculty',
      upsmfRegistrationNumber: 'UPSMF Registration Number',
      dateOfJoining: 'Date of Joining',
      seniorityNumber: 'Seniority Number',
    }

    return fieldNames[fieldName] || fieldName
  }

  createUser(event: any): void {
    this.logger.log("event", event)
    // The old drop-down stored the facility as { name, code }; e-HRMS fills name and code as text.
    const facility = this.anmRegistrationForm.value.facilityName
    if (this.isGovernmentEmployee && facility && typeof facility === 'object') {
      this.anmRegistrationForm.get('facilityName')?.setValue(facility.name)
      this.anmRegistrationForm.get('facilityCode')?.setValue(String(facility.code))
    }

    // Determine which form data to use
    const currentForm = this.isInService ? this.anmRegistrationForm : (this.isPreService ? this.preServiceForm : this.medicalOfficerForm)
    const formValues = {
      ...currentForm.value,
      phone: +currentForm.value.phone,
    }

    // Add service type identifier
    if (this.isPreService) {
      formValues.serviceType = this.isStudent ? 'Student' : 'Faculty'
      formValues.role = formValues.serviceType
    } else if (this.isMedicalOfficerUP) {
      formValues.role = 'Medical Officer-UP'
    }

    const reqUpdate = {
      request: { formValues },
    }

    this.userProfileSvc.upsmfRegistration(reqUpdate).subscribe(
      (res: any) => {
        this.isSubmitting = false
        this.loader.changeLoad.next(false)

        if (res.status === 'SUCCESS') {
          this.resetForm()
          this.showSuccessDialog()
        } else {
          this.openSnackbar(res.message)
        }
      },
      error => {
        this.isSubmitting = false
        this.loader.changeLoad.next(false)
        this.openSnackbar(error.error.message)
      }
    )
  }

  private resetForm(): void {
    if (this.isInService) {
      this.anmRegistrationForm.reset()
      this.anmRegistrationForm = this.createInServiceFormGroup()
      this.isGovernmentEmployee = false
      this.isPrivateEmployee = false
      this.resetEhrmsLookup()
      this.selectDefaultEmploymentType()
    } else if (this.isPreService) {
      this.preServiceForm.reset()
      this.preServiceForm = this.createPreServiceFormGroup()
      this.isStudent = false
      this.isFaculty = false
    } else if (this.isMedicalOfficerUP) {
      this.medicalOfficerForm.reset()
      this.medicalOfficerForm = this.createMedicalOfficerFormGroup()
    }

    this.otpPage = false
  }

  private showSuccessDialog(): void {
    const message = 'कृपया ई-क्षमता ऐप डाउनलोड करें और दिए गए मोबाइल नंबर के साथ ओटीपी का उपयोग करके लॉगिन करें । Kindly download the e- Kshamata app and login using your given mobile number with OTP'

    this.dialog.open(BnrcmodalComponent, {
      width: '350px',
      height: '305px',
      panelClass: 'overview-modal',
      disableClose: true,
      data: {
        message: message,
        from: 'Upsmf',
      },
    })
  }

  public openSnackbar(primaryMsg: string, duration = 10000): void {
    this.snackBar.open(primaryMsg, 'X', { duration })
  }

  // Utility method for field assignment (if needed for pre-service form)
  assignFields(fieldName: string, value: any, event: any): void {
    this.logger.log('Field assignment:', fieldName, value, event)
    // Additional field processing logic can be added here if needed
  }
}