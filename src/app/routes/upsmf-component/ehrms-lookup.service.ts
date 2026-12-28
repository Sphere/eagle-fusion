import { Injectable, inject } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { Observable, of, throwError } from 'rxjs'
import { catchError, delay, map, mergeMap, timeout } from 'rxjs/operators'

import { API_END_POINTS } from '../../constants/apiConstants'

/**
 * Staff details as e-Kshamata needs them. Sources in the UPkSK ANM API (ANMDetails v1.0, XML, one
 * <ANMLISTAPI> per ANM): ehrmsCode <- EmpCode, name <- Name (one field), phone <- MobileNo,
 * dob <- Dob (DD/MM/YYYY), serviceType <- TypeName (REGULAR/CONTRACTUAL, sent as Regular/Contractual),
 * district <- District, block <- Block, facilityType <- FacilityType (SC, PHC...),
 * facilityName <- FacilityName, facilityCode <- FacilityCode (FC5604).
 */
export interface IEhrmsRecord {
  ehrmsCode: string
  phone: string
  name: string
  dob: string
  serviceType: string
  district: string
  block: string
  facilityType: string
  facilityName: string
  facilityCode: string
}

export type EhrmsLookupStatus = 'found' | 'incomplete' | 'notFound' | 'alreadyRegistered' | 'unavailable'

export interface IEhrmsLookupResult {
  status: EhrmsLookupStatus
  record?: IEhrmsRecord
  /** Keys of IEhrmsRecord that e-HRMS left empty; set only when status is 'incomplete'. */
  missingFields?: (keyof IEhrmsRecord)[]
}

/**
 * Fields the registration needs from e-HRMS; the user cannot type or correct any of them. The mobile number
 * is not one: the form pre-fills it from e-HRMS and the ANM can type a different one.
 */
export const EHRMS_REQUIRED_FIELDS: (keyof IEhrmsRecord)[] = [
  'name', 'dob', 'serviceType', 'district', 'block', 'facilityType', 'facilityName', 'facilityCode',
]

/** Titles written before e-HRMS names ("KM POOJA YADAV" = Kumari Pooja Yadav); not part of the name. */
const NAME_TITLES = new Set(['KM', 'KU', 'KUM', 'SMT', 'SHRIMATI', 'MS', 'MRS', 'MISS', 'DR'])

/**
 * e-HRMS keeps one name ("ASHA KUMARI", or just "RAMKALI"). The profile needs first and last name:
 * the first word is the first name, the rest the last name (empty for a one-word name).
 */
export function splitEhrmsName(name: string): { firstName: string, lastName: string } {
  const words = cleanEhrmsText(name).split(' ').filter(Boolean)
  // Drop a leading title only when a name follows it.
  if (words.length > 1 && NAME_TITLES.has(words[0].replace(/\./g, '').toUpperCase())) {
    words.shift()
  }
  const [firstName = '', ...rest] = words
  return { firstName, lastName: rest.join(' ') }
}

/** Indian mobile number, the same rule the registration form and OTP service use. */
const VALID_PHONE = /^[6-9]\d{9}$/
/**
 * The lookup route is public, so it sends the mobile number masked ("******3210") and only the year of
 * the date of birth. The OTP goes to the e-HRMS number and createUser reads the real values on the server.
 */
export const MASKED_PHONE = /^\*{6}\d{4}$/

const LOOKUP_TIMEOUT_MS = 15000

// Sample records in the shape of the UPkSK ANM API (made-up people, not real ANMs), for building
// and reviewing the form before UP shares the API. Each code demonstrates one outcome; names carry the
// trailing and double spaces e-HRMS sends, to show the cleaning.
const MOCK_RECORDS: Record<string, Omit<IEhrmsRecord, 'ehrmsCode'>> = {
  '1234567': {
    phone: '******3210', name: 'SUNITA  VERMA  ', dob: '**/**/1988', serviceType: 'Contractual',
    district: 'AGRA', block: 'Barauli Ahir', facilityType: 'SC', facilityName: 'NAGLA DEV SC', facilityCode: 'FC9001',
  },
  '123456': {
    phone: '******0001', name: 'REKHA  ', dob: '**/**/1985', serviceType: 'Regular',
    district: 'ALIGARH', block: 'Khair', facilityType: 'PHC', facilityName: 'Phc Khair', facilityCode: 'FC9002',
  },
  // No mobile number in e-HRMS: the ANM types one.
  '1000003': {
    phone: '', name: 'KM MEENA YADAV', dob: '**/**/1990', serviceType: 'Regular',
    district: 'AMBEDKAR NAGAR', block: 'Akbarpur', facilityType: 'SC', facilityName: 'SC Rampur', facilityCode: 'FC9003',
  },
}
const MOCK_UNAVAILABLE = '9999999'

/** Trim, turn tabs/newlines/control characters into spaces, and collapse runs of spaces. */
export function cleanEhrmsText(value: unknown): string {
  if (value === null || value === undefined) {
    return ''
  }
  // eslint-disable-next-line no-control-regex
  return String(value).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Masked or valid mobile number as sent; anything else is dropped, so the ANM types her number instead. */
function cleanEhrmsPhone(value: unknown): string {
  const phone = cleanEhrmsText(value)
  if (MASKED_PHONE.test(phone)) {
    return phone
  }
  const digits = phone.replace(/\D/g, '').slice(-10)
  return VALID_PHONE.test(digits) ? digits : ''
}

export function cleanEhrmsRecord(raw: Partial<IEhrmsRecord>, ehrmsCode: string): IEhrmsRecord {
  return {
    ehrmsCode: cleanEhrmsText(ehrmsCode),
    phone: cleanEhrmsPhone(raw.phone),
    name: cleanEhrmsText(raw.name),
    dob: cleanEhrmsText(raw.dob),
    serviceType: cleanEhrmsText(raw.serviceType),
    district: cleanEhrmsText(raw.district),
    block: cleanEhrmsText(raw.block),
    facilityType: cleanEhrmsText(raw.facilityType),
    facilityName: cleanEhrmsText(raw.facilityName),
    facilityCode: cleanEhrmsText(raw.facilityCode),
  }
}

/**
 * Turns a cleaned record into a result: 'incomplete' when any required field is empty. A missing mobile
 * number does not count: the ANM types one on the form.
 */
export function toLookupResult(record: IEhrmsRecord): IEhrmsLookupResult {
  const missingFields = EHRMS_REQUIRED_FIELDS.filter(field => !record[field])
  return missingFields.length ? { status: 'incomplete', record, missingFields } : { status: 'found', record }
}

/**
 * Previews run on localhost, or anywhere with ?ehrmsMock=1; ?ehrmsMock=0 uses the real lookup on
 * localhost too. The preview never sends an OTP and never creates an account, so it is safe on a deployed build.
 */
export function isEhrmsMockEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  const params = new URLSearchParams(window.location.search)
  const flag = params.get('ehrmsMock')
  if (flag === '0' || flag === '1') {
    return flag === '1'
  }
  return window.location.hostname === 'localhost'
}

@Injectable({ providedIn: 'root' })
export class EhrmsLookupService {
  private readonly http = inject(HttpClient)
  readonly isMock = isEhrmsMockEnabled()

  /** Never errors: every failure resolves to a result the form can show. */
  lookup(ehrmsCode: string): Observable<IEhrmsLookupResult> {
    const code = cleanEhrmsText(ehrmsCode)
    const source$ = this.isMock ? this.mockLookup(code) : this.remoteLookup(code)
    return source$.pipe(
      timeout(LOOKUP_TIMEOUT_MS),
      catchError(() => of<IEhrmsLookupResult>({ status: 'unavailable' }))
    )
  }

  private remoteLookup(code: string): Observable<IEhrmsLookupResult> {
    // uiproxy (6.0.19) reads up_ehrms_anm, loaded from UP's ANMDetails API (IP-allow-listed, no CORS).
    return this.http.post<any>(API_END_POINTS.upsmfEhrmsLookup, { ehrmsCode: code }).pipe(
      map(res => {
        const status: EhrmsLookupStatus = res?.status
        if (status === 'found' || status === 'incomplete') {
          return toLookupResult(cleanEhrmsRecord(res.record || {}, code))
        }
        // uiproxy 6.0.20 no longer sends alreadyRegistered (a registered ANM updates her profile);
        // 6.0.19 still does, so it is still shown until that release is replaced.
        if (status === 'notFound' || status === 'alreadyRegistered') {
          return { status }
        }
        return { status: 'unavailable' as EhrmsLookupStatus }
      }),
      catchError(err => of<IEhrmsLookupResult>({ status: err?.status === 404 ? 'notFound' : 'unavailable' }))
    )
  }

  private mockLookup(code: string): Observable<IEhrmsLookupResult> {
    return of(code).pipe(
      delay(700),
      mergeMap(value => {
        if (value === MOCK_UNAVAILABLE) {
          return throwError(() => new Error('e-HRMS unavailable (preview)'))
        }
        const raw = MOCK_RECORDS[value]
        return of(raw ? toLookupResult(cleanEhrmsRecord(raw, value)) : { status: 'notFound' as EhrmsLookupStatus })
      })
    )
  }
}
