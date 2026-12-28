import { Component, OnDestroy, OnInit, inject } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { AbstractControl, FormBuilder, ValidationErrors, ValidatorFn, Validators } from '@angular/forms'
import { ActivatedRoute, CanMatchFn, UrlSegment } from '@angular/router'
import { MatDialog } from '@angular/material/dialog'
import { MatSnackBar } from '@angular/material/snack-bar'
import { TranslateService } from '@ngx-translate/core'
import { Subject } from 'rxjs'
import { takeUntil } from 'rxjs/operators'

import { LoggerService } from '../../../../library/ws-widget/utils/src/public-api'
import { UserProfileService } from '../../../../project/ws/app/src/lib/routes/user-profile/services/user-profile.service'
// Direct file import: the author library's barrel pulls its whole module graph into this page.
import { LoaderService } from '../../../../project/ws/author/src/lib/services/loader.service'
import { S3_END_POINTS } from '../../constants/apiConstants'
import { ThemeService } from '../../services/theme.service'
import { BnrcmodalComponent } from '../bnrc-popup/bnrc-modal-component'

// The same rules as the ui-proxies meghalayaUser schema, so the API never refuses what the form accepted.
/** People's names: English letters, spaces, "." and "'" (B. Marak, D'Souza), starting with a letter. */
export const ENGLISH_NAME_PATTERN = /^[A-Za-z][A-Za-z\s.']*$/
export const NAME_MAX_LENGTH = 60
/** Places, facilities, posts and degrees as people write them ("PHC, Mawlai", "B.Sc. Nursing (Post Basic)"). */
export const PLACE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ,.()/'&+-]*$/
export const PLACE_MAX_LENGTH = 120
export const INDIAN_MOBILE_PATTERN = /^[6-9]\d{9}$/
export const MIN_AGE = 18
export const MAX_AGE = 70

// Options from the client's registration sheet (Registration.xlsx). Gender and qualification are not
// asked: every Meghalaya ANM is female and ANM-qualified, and ui-proxies stores those values.
export const SERVICE_TYPES = ['Regular', 'Contractual']
export const APPOINTING_BODIES = ['NHM', 'MHIS', 'MHSSP']
/** Select value that switches to a typed entry (block, facility type, facility, appointing body). */
export const OTHER_OPTION = '__other__'
/**
 * Sent as blockOthers / facilityTypeOthers / facilityNameOthers when the value was typed rather than picked
 * from the state list (same flag the MP and BNRC forms send), so typed entries can be found and reconciled.
 */
export const OTHERS_FLAG = 'Others'
/** Facility types in the state facility list; offered when a block has no list of its own. */
export const FACILITY_TYPES = [
  'Sub Centre', 'Health and Wellness Centre', 'Primary Health Centre', 'Community Health Centre', 'Hospital',
  'Clinic/ Dispensary', 'Medical College', 'Blood Bank', 'Ayurveda Hospital/ Nursing Home', 'Dental Clinic',
  'Diagnostic Laboratory', 'Homeopathy Dispensary/ Clinic/ Polyclinic (OPD only)', 'Homeopathy Hospital/ Nursing Home', 'Pharmacy',
]

/** Designation stored for everyone registering through the ANM form (no designation field is shown). */
export const MEGHALAYA_ANM_DESIGNATION = 'ANM_MEGHALAYA'

/** Sent with every registration from the ANM form; the ui-proxies route accepts exactly these values. */
export const MEGHALAYA_ANM_FIXED_VALUES = {
  designation: MEGHALAYA_ANM_DESIGNATION,
  role: 'In Service',
  roleForInService: 'Public Health Facility',
}

export interface IMeghalayaFormConfig {
  /** Translation key of the page heading. */
  titleKey: string
  /** Values the learner does not choose; sent with every registration for this role. */
  fixedValues: Record<string, string>
  /** district -> block -> facility file (S3). */
  facilityListUrl: string
}

/**
 * One entry per Meghalaya registration form, keyed by the URL segment: /meghalaya/register/<role>.
 * A new role is a new entry here plus its schema in the ui-proxies meghalayaUser route.
 */
export const MEGHALAYA_FORMS: Record<string, IMeghalayaFormConfig> = {
  anm: {
    titleKey: 'MEGHALAYA_ANM_REGISTRATION_TITLE',
    fixedValues: MEGHALAYA_ANM_FIXED_VALUES,
    facilityListUrl: S3_END_POINTS.meghalayaFacilityListUrl,
  },
}
export const DEFAULT_MEGHALAYA_ROLE = 'anm'

/**
 * Registration through the Meghalaya form is closed at the client's request (23 Dec 2026): the page shows
 * a notice with the helpline instead of the form, and no OTP or account request is sent.
 * Set to false to reopen the form.
 */
export const MEGHALAYA_REGISTRATION_CLOSED = true
export const MEGHALAYA_HELPLINE = '8730934442'

/** Route guard: only known roles match, so /meghalaya/register/<unknown> falls through to "not found". */
export const meghalayaRoleMatch: CanMatchFn = (_route, segments: UrlSegment[]) =>
  Object.prototype.hasOwnProperty.call(MEGHALAYA_FORMS, segments[2]?.path ?? '')

export interface IFacility {
  name: string
  /** Facility level / type, e.g. "Sub Centre". */
  type: string
  /** Health Facility Registry id, e.g. "IN1710000607"; '' when unknown. */
  hfrId: string
}

/** district -> block -> facilities (empty when the file lists no facilities for a block). */
export type DistrictData = Record<string, Record<string, IFacility[]>>

const toFacility = (f: unknown): IFacility | null => {
  if (typeof f === 'string') {
    return f.trim() ? { name: f.trim(), type: '', hfrId: '' } : null
  }
  const item = f as Partial<IFacility> | null
  const name = String(item?.name ?? '').trim()
  return name ? { name, type: String(item?.type ?? '').trim(), hfrId: String(item?.hfrId ?? '').trim() } : null
}

/**
 * Parses the facility file. Accepts `{ "<District>": { "<Block>": [{ name, type, hfrId } | "<name>"] } }`,
 * `{ "<District>": ["<Block>", ...] }` (blocks only), and either wrapped in an array.
 * Anything malformed gives an empty map, and the form asks for typed names instead.
 */
export function parseDistrictData(data: unknown): DistrictData {
  const root = Array.isArray(data) ? data[0] : data
  if (!root || typeof root !== 'object') {
    return {}
  }
  const result: DistrictData = {}
  Object.entries(root as Record<string, unknown>).forEach(([district, blocks]) => {
    const byBlock: Record<string, IFacility[]> = {}
    if (Array.isArray(blocks)) {
      blocks.filter(block => typeof block === 'string').forEach(block => { byBlock[block] = [] })
    } else if (blocks && typeof blocks === 'object') {
      Object.entries(blocks as Record<string, unknown>).forEach(([block, facilities]) => {
        byBlock[block] = Array.isArray(facilities) ? facilities.map(toFacility).filter((f): f is IFacility => !!f) : []
      })
    }
    result[district] = byBlock
  })
  return result
}

const byName = (a: string, b: string) => a.localeCompare(b)
/** Trims and collapses inner whitespace ("  Ibanri   K " -> "Ibanri K"). */
export const tidy = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ')

/** Whole years between an ISO date (YYYY-MM-DD) and today; NaN when it is not a real date. */
export function ageOn(isoDate: string, today = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '')
  if (!match) {
    return Number.NaN
  }
  const [year, month, day] = [+match[1], +match[2], +match[3]]
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return Number.NaN
  }
  let age = today.getFullYear() - year
  if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) {
    age -= 1
  }
  return age
}

/** DOB must be a real date giving an age between MIN_AGE and MAX_AGE. */
export const dobValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  if (!control.value) {
    return null
  }
  const age = ageOn(control.value)
  if (Number.isNaN(age)) {
    return { dob: true }
  }
  return age < MIN_AGE || age > MAX_AGE ? { age: true } : null
}

/** YYYY-MM-DD (date input) -> DD/MM/YYYY, the format existing profiles store (the profile DOB picker splits on "/"). */
export const toProfileDate = (isoDate: string) => isoDate.split('-').reverse().join('/')

/** YYYY-MM-DD for a date `years` before today, for the date input's min/max. */
const isoYearsAgo = (years: number, today = new Date()) => {
  const d = new Date(today.getFullYear() - years, today.getMonth(), today.getDate())
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const placeValidators = (required: boolean) => [
  ...(required ? [Validators.required] : []),
  Validators.pattern(PLACE_NAME_PATTERN),
  Validators.maxLength(PLACE_MAX_LENGTH),
]

/**
 * Meghalaya self-registration (/meghalaya/register/:role, see MEGHALAYA_FORMS). Fields follow the
 * state's registration sheet: personal details, current posting (district -> block -> facility type
 * -> facility from the state facility list) and employment. Then phone OTP (ws-bnrc-login-otp) and
 * account creation through the ui-proxies meghalayaUserCreation route.
 */
@Component({
  standalone: false,
  selector: 'ws-meghalaya-register',
  templateUrl: './meghalaya-register.component.html',
  styleUrls: ['./meghalaya-register.component.scss'],
})
export class MeghalayaRegisterComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder).nonNullable
  private readonly http = inject(HttpClient)
  private readonly userProfileSvc = inject(UserProfileService)
  private readonly dialog = inject(MatDialog)
  private readonly snackBar = inject(MatSnackBar)
  private readonly loader = inject(LoaderService)
  private readonly translate = inject(TranslateService)
  private readonly logger = inject(LoggerService)
  private readonly route = inject(ActivatedRoute)
  private readonly theme = inject(ThemeService)

  /** NHM Meghalaya logo beside the Aastrika one (the form is always light, so the dark-text file). */
  readonly meghalayaLogo = S3_END_POINTS.MEGHALAYA_LOGO_LIGHT

  /** The form for the :role in the URL (the route guard only lets known roles through). */
  readonly formConfig: IMeghalayaFormConfig =
    MEGHALAYA_FORMS[this.route.snapshot?.paramMap?.get('role') ?? ''] ?? MEGHALAYA_FORMS[DEFAULT_MEGHALAYA_ROLE]

  readonly serviceTypes = SERVICE_TYPES
  readonly appointingBodies = APPOINTING_BODIES
  readonly otherOption = OTHER_OPTION
  readonly nameMaxLength = NAME_MAX_LENGTH
  readonly placeMaxLength = PLACE_MAX_LENGTH
  /** Date input bounds: born between MAX_AGE and MIN_AGE years ago. */
  readonly dobMin = isoYearsAgo(MAX_AGE + 1)
  readonly dobMax = isoYearsAgo(MIN_AGE)
  readonly registrationClosed = MEGHALAYA_REGISTRATION_CLOSED
  readonly helpline = MEGHALAYA_HELPLINE
  otpPage = false
  isSubmitting = false

  /** The state facility file; empty when it cannot be loaded. */
  districtData: DistrictData = {}
  districts: string[] = []
  blocks: string[] = []
  facilityTypes: string[] = FACILITY_TYPES
  /** Facilities of the chosen block and level. */
  facilities: IFacility[] = []
  /** No district list (file missing or empty): district is typed. */
  districtTyped = false
  /** The chosen district has no block list: block is typed. */
  blockTyped = false

  private readonly destroy$ = new Subject<void>()

  readonly form = this.fb.group({
    // Personal details
    firstName: ['', [Validators.required, Validators.pattern(ENGLISH_NAME_PATTERN), Validators.maxLength(NAME_MAX_LENGTH)]],
    lastName: ['', [Validators.required, Validators.pattern(ENGLISH_NAME_PATTERN), Validators.maxLength(NAME_MAX_LENGTH)]],
    phone: ['', [Validators.required, Validators.pattern(INDIAN_MOBILE_PATTERN)]],
    dob: ['', [Validators.required, dobValidator]],
    // Current posting
    district: ['', Validators.required],
    block: ['', Validators.required],
    blockOther: [''],
    facilityType: ['', Validators.required],
    facilityTypeOther: [''],
    facilityChoice: [''],
    facilityName: ['', placeValidators(true)],
    // Employment
    serviceType: ['', Validators.required],
    appointedBy: [''],
    appointedByOther: [''],
  })

  ngOnInit(): void {
    // The form is always light; the user's saved theme comes back when they leave the page.
    this.theme.forceLightTheme(true)
    if (this.registrationClosed) {
      return
    }
    const watch = (field: string, handler: (value: string) => void) =>
      this.form.get(field)?.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(handler)
    watch('district', district => this.onDistrictChange(district))
    watch('block', () => this.onBlockChange())
    watch('facilityType', () => this.onFacilityTypeChange())
    watch('facilityChoice', () => this.applyFacilityValidators())
    watch('serviceType', () => this.applyAppointedByValidators())
    watch('appointedBy', () => this.applyAppointedByValidators())
    this.loadDistricts()
  }

  ngOnDestroy(): void {
    this.theme.forceLightTheme(false)
    this.destroy$.next()
    this.destroy$.complete()
  }

  loadDistricts(): void {
    this.http.get(this.formConfig.facilityListUrl).pipe(takeUntil(this.destroy$)).subscribe({
      next: data => this.applyDistrictData(parseDistrictData(data)),
      error: err => {
        // The form still works with typed names if S3 is unreachable.
        this.logger.log('[MeghalayaRegister] facility list unavailable, using typed fields', err?.status)
        this.applyDistrictData({})
      },
    })
  }

  applyDistrictData(data: DistrictData): void {
    this.districtData = data
    this.districts = Object.keys(data).sort(byName)
    this.districtTyped = this.districts.length === 0
    this.setValidators('district', this.districtTyped ? placeValidators(true) : [Validators.required])
    this.onDistrictChange(this.value('district'))
  }

  onDistrictChange(district: string): void {
    const byBlock = (!this.districtTyped && district && this.districtData[district]) || {}
    this.blocks = Object.keys(byBlock).sort(byName)
    // Typed when there is no list at all, or the chosen district has no blocks in it.
    this.blockTyped = this.districtTyped || (!!district && this.blocks.length === 0)
    this.form.controls.block.setValue('', { emitEvent: false })
    this.setValidators('block', this.blockTyped ? placeValidators(true) : [Validators.required])
    this.onBlockChange()
  }

  /** "Others" picked in the block list: the block is typed in blockOther. */
  get blockOtherPicked(): boolean {
    return !this.blockTyped && this.value('block') === OTHER_OPTION
  }

  /** "Others" picked in the facility type list: the type is typed in facilityTypeOther. */
  get facilityTypeOtherPicked(): boolean {
    return this.value('facilityType') === OTHER_OPTION
  }

  /** Facilities listed for the chosen district and block. */
  private blockFacilities(): IFacility[] {
    const district = this.value('district')
    const block = this.value('block')
    return (!this.blockTyped && district && block && this.districtData[district]?.[block]) || []
  }

  onBlockChange(): void {
    const listed = this.blockFacilities()
    const levels = [...new Set(listed.map(f => f.type).filter(Boolean))].sort(byName)
    // Only the levels that exist in this block; every level when the block has no list (or is typed).
    this.facilityTypes = levels.length ? levels : FACILITY_TYPES
    this.form.patchValue({ facilityType: '', blockOther: this.blockOtherPicked ? this.value('blockOther') : '' }, { emitEvent: false })
    this.setValidators('blockOther', this.blockOtherPicked ? placeValidators(true) : [])
    this.onFacilityTypeChange()
  }

  onFacilityTypeChange(): void {
    const level = this.value('facilityType')
    const typedLevel = this.facilityTypeOtherPicked
    this.facilities = level && !typedLevel
      ? this.blockFacilities().filter(f => f.type === level).sort((a, b) => byName(a.name, b.name))
      : []
    this.form.patchValue({ facilityChoice: '', facilityName: '', facilityTypeOther: typedLevel ? this.value('facilityTypeOther') : '' },
      { emitEvent: false })
    this.setValidators('facilityTypeOther', typedLevel ? placeValidators(true) : [])
    this.applyFacilityValidators()
  }

  /**
   * The facility is picked from the list unless there is none for this posting: district or block
   * typed (or "Others"), a chosen block with no facilities in the file, or a typed facility type.
   * Before a block and type are chosen the (still empty) dropdown shows, so people pick rather than type.
   */
  get facilityListed(): boolean {
    const noList = this.districtTyped || this.blockTyped || this.facilityTypeOtherPicked
      || (!!this.value('block') && this.blockFacilities().length === 0)
    return !noList
  }

  /** Typed facility when there is no list or "not in the list" is picked. */
  get facilityTyped(): boolean {
    return !this.facilityListed || this.value('facilityChoice') === OTHER_OPTION
  }

  applyFacilityValidators(): void {
    this.setValidators('facilityChoice', this.facilityListed ? [Validators.required] : [])
    this.setValidators('facilityName', this.facilityTyped ? placeValidators(true) : [])
    if (!this.facilityTyped) {
      this.form.controls.facilityName.setValue('', { emitEvent: false })
    }
  }

  get isContractual(): boolean {
    return this.value('serviceType') === 'Contractual'
  }

  get appointedByTyped(): boolean {
    return this.isContractual && this.value('appointedBy') === OTHER_OPTION
  }

  /** Appointing body is asked only for contractual staff; "Other" asks for the name. */
  applyAppointedByValidators(): void {
    if (!this.isContractual) {
      this.form.patchValue({ appointedBy: '', appointedByOther: '' }, { emitEvent: false })
    }
    this.setValidators('appointedBy', this.isContractual ? [Validators.required] : [])
    this.setValidators('appointedByOther', this.appointedByTyped ? placeValidators(true) : [])
  }

  /** Keeps only digits in the phone field (people paste "+91 98765-43210"). */
  onPhoneInput(): void {
    const control = this.form.controls.phone
    let digits = control.value.replace(/\D/g, '')
    if (digits.length > 10 && digits.startsWith('91')) {
      digits = digits.slice(2)
    }
    digits = digits.slice(0, 10)
    if (digits !== control.value) {
      control.setValue(digits)
    }
  }

  /** "+91 98765 43210" for the OTP step. */
  get formattedPhone(): string {
    const phone = this.value('phone')
    return phone.length === 10 ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : phone
  }

  hasError(field: string, error: string): boolean {
    const control = this.form.get(field)
    return !!control && control.touched && control.hasError(error)
  }

  isInvalid(field: string): boolean {
    const control = this.form.get(field)
    return !!control && control.touched && control.invalid
  }

  /** Request body for createUser: tidied form values plus the role's fixed values. */
  buildFormValues(): Record<string, unknown> {
    const value = this.form.getRawValue()
    const picked = this.facilityTyped ? null : this.facilities.find(f => f.name === value.facilityChoice)
    const appointedBy = !this.isContractual ? '' : this.appointedByTyped ? value.appointedByOther : value.appointedBy
    const flag = (typed: boolean) => (typed ? OTHERS_FLAG : '')
    return {
      firstName: tidy(value.firstName),
      lastName: tidy(value.lastName),
      phone: +value.phone,
      dob: toProfileDate(value.dob),
      district: tidy(value.district),
      // The typed name goes in the field itself; the *Others flag says it is not from the state list.
      block: tidy(this.blockOtherPicked ? value.blockOther : value.block),
      blockOthers: flag(this.blockTyped || this.blockOtherPicked),
      facilityType: tidy(this.facilityTypeOtherPicked ? value.facilityTypeOther : value.facilityType),
      facilityTypeOthers: flag(this.facilityTypeOtherPicked),
      facilityName: tidy(picked ? picked.name : value.facilityName),
      facilityNameOthers: flag(this.facilityTyped),
      facilityCode: picked?.hfrId ?? '',
      serviceType: value.serviceType,
      appointedBy: tidy(appointedBy),
      ...this.formConfig.fixedValues,
    }
  }

  onSubmit(): void {
    if (this.registrationClosed) {
      return
    }
    this.form.markAllAsTouched()
    if (this.form.invalid || this.isSubmitting) {
      if (this.form.invalid) {
        // The fields show their own errors; take the learner to the first one. (A snackbar here sat
        // over the Submit button for seconds and swallowed the next tap.)
        this.focusFirstInvalidField()
      }
      return
    }
    this.isSubmitting = true
    this.loader.changeLoad.next(true)
    this.userProfileSvc.meghalayaSendOtp({ phone: this.value('phone') }).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: IApiResponse) => {
        this.loader.changeLoad.next(false)
        if (res?.status === 'success') {
          this.otpPage = true
          this.openSnackbar(res.message)
        } else {
          this.isSubmitting = false
          this.openSnackbar(res?.message || this.translate.instant('OTP_SEND_FAILED'))
        }
      },
      error: (error: IApiError) => {
        this.isSubmitting = false
        this.loader.changeLoad.next(false)
        this.openSnackbar(error?.error?.message || this.translate.instant('OTP_SEND_FAILED'))
      },
    })
  }

  /** Scrolls to and focuses the first invalid field, in form order. */
  focusFirstInvalidField(): void {
    const first = Object.keys(this.form.controls).find(name => this.form.get(name)?.invalid)
    const el = first && typeof document !== 'undefined' ? document.getElementById(`mr-${first}`) : null
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.focus({ preventScroll: true })
    }
  }

  /** Called by ws-bnrc-login-otp once the OTP is verified. */
  createUser(): void {
    if (this.registrationClosed) {
      return
    }
    this.loader.changeLoad.next(true)
    this.userProfileSvc.meghalayaRegistration({ request: { formValues: this.buildFormValues() } })
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: (res: IApiResponse) => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          if (res?.status === 'SUCCESS') {
            this.dialog.open(BnrcmodalComponent, {
              width: '350px',
              height: '305px',
              panelClass: 'overview-modal',
              disableClose: true,
              data: { message: this.translate.instant('MEGHALAYA_REGISTRATION_SUCCESS'), from: 'Meghalaya' },
            })
          } else {
            this.openSnackbar(res?.message || this.translate.instant('REGISTRATION_FAILED'))
          }
        },
        error: (error: IApiError) => {
          this.isSubmitting = false
          this.loader.changeLoad.next(false)
          this.openSnackbar(error?.error?.message || this.translate.instant('REGISTRATION_FAILED'))
        },
      })
  }

  /** Back from the OTP step to correct the details. */
  editDetails(): void {
    this.otpPage = false
    this.isSubmitting = false
  }

  private value(field: string): string {
    return String(this.form.get(field)?.value ?? '')
  }

  private setValidators(field: string, validators: ValidatorFn[]): void {
    const control = this.form.get(field)
    control?.setValidators(validators)
    control?.updateValueAndValidity({ emitEvent: false })
  }

  private openSnackbar(message: string, duration = 8000): void {
    this.snackBar.open(message, 'X', { duration })
  }
}

interface IApiResponse {
  status?: string
  message?: string
}

interface IApiError {
  error?: { message?: string }
}
