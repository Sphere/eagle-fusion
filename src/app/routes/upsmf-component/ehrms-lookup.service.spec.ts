import { TestBed, fakeAsync, tick } from '@angular/core/testing'
import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'

import {
  EhrmsLookupService,
  IEhrmsLookupResult,
  IEhrmsRecord,
  cleanEhrmsRecord,
  cleanEhrmsText,
  isEhrmsMockEnabled,
  splitEhrmsName,
  toLookupResult,
} from './ehrms-lookup.service'
import { API_END_POINTS } from '../../constants/apiConstants'

const record = (overrides: Partial<IEhrmsRecord> = {}): IEhrmsRecord => ({
  ehrmsCode: '1234567',
  phone: '******3210',
  name: 'SUNITA VERMA',
  dob: '**/**/1988',
  serviceType: 'Contractual',
  district: 'AGRA',
  block: 'Barauli Ahir',
  facilityType: 'SC',
  facilityName: 'NAGLA DEV SC',
  facilityCode: 'FC9001',
  ...overrides,
})

/** jsdom runs on localhost; only the query string changes between tests. */
const setQuery = (query: string) => window.history.replaceState({}, '', `/uttarpradesh/register${query}`)

describe('ehrms-lookup helpers', () => {
  describe('splitEhrmsName', () => {
    it('uses the first word as first name and the rest as last name', () => {
      expect(splitEhrmsName('ASHA KUMARI DEVI')).toEqual({ firstName: 'ASHA', lastName: 'KUMARI DEVI' })
    })

    it('leaves the last name empty for a one-word name', () => {
      expect(splitEhrmsName('RAMKALI')).toEqual({ firstName: 'RAMKALI', lastName: '' })
    })

    it('drops a leading title, with or without a dot', () => {
      expect(splitEhrmsName('KM POOJA YADAV')).toEqual({ firstName: 'POOJA', lastName: 'YADAV' })
      expect(splitEhrmsName('Smt. Rekha')).toEqual({ firstName: 'Rekha', lastName: '' })
    })

    it('keeps a title-like word when nothing follows it', () => {
      expect(splitEhrmsName('KM')).toEqual({ firstName: 'KM', lastName: '' })
    })

    it('collapses the extra spaces e-HRMS sends', () => {
      expect(splitEhrmsName('  SANTRA   BHAIDA  ')).toEqual({ firstName: 'SANTRA', lastName: 'BHAIDA' })
    })
  })

  describe('cleanEhrmsText', () => {
    it('returns an empty string for null and undefined', () => {
      expect(cleanEhrmsText(null)).toBe('')
      expect(cleanEhrmsText(undefined)).toBe('')
    })

    it('turns tabs and newlines into single spaces', () => {
      expect(cleanEhrmsText('A\tB\n C')).toBe('A B C')
    })
  })

  describe('cleanEhrmsRecord', () => {
    it('keeps a masked phone as sent by the lookup route', () => {
      expect(cleanEhrmsRecord({ phone: '******3210' }, '1234567').phone).toBe('******3210')
    })

    it('reduces a full phone to its last ten digits', () => {
      expect(cleanEhrmsRecord({ phone: '+91 98765 43210' }, '1234567').phone).toBe('9876543210')
    })

    it('trims the e-HRMS code', () => {
      expect(cleanEhrmsRecord({}, ' 1234567 ').ehrmsCode).toBe('1234567')
    })
  })

  describe('toLookupResult', () => {
    it('is found when every field is present, with a masked phone', () => {
      expect(toLookupResult(record())).toEqual({ status: 'found', record: record() })
    })

    it('accepts a full valid mobile number', () => {
      expect(toLookupResult(record({ phone: '9876543210' })).status).toBe('found')
    })

    it('lists empty fields as missing', () => {
      const result = toLookupResult(record({ serviceType: '', block: '' }))
      expect(result.status).toBe('incomplete')
      expect(result.missingFields).toEqual(['serviceType', 'block'])
    })

    it('does not count a missing phone: the ANM types one', () => {
      expect(toLookupResult(record({ phone: '' }))).toEqual({ status: 'found', record: record({ phone: '' }) })
    })
  })

  describe('isEhrmsMockEnabled', () => {
    afterEach(() => setQuery(''))

    it('uses sample data on localhost by default', () => {
      setQuery('')
      expect(isEhrmsMockEnabled()).toBe(true)
    })

    it('uses the real lookup on localhost with ?ehrmsMock=0', () => {
      setQuery('?ehrmsMock=0')
      expect(isEhrmsMockEnabled()).toBe(false)
    })

    it('uses sample data with ?ehrmsMock=1', () => {
      setQuery('?ehrmsMock=1')
      expect(isEhrmsMockEnabled()).toBe(true)
    })
  })
})

describe('EhrmsLookupService', () => {
  const create = (query: string) => {
    setQuery(query)
    TestBed.resetTestingModule()
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] })
    return { service: TestBed.inject(EhrmsLookupService), http: TestBed.inject(HttpTestingController) }
  }

  afterEach(() => setQuery(''))

  describe('real lookup (?ehrmsMock=0)', () => {
    let service: EhrmsLookupService
    let http: HttpTestingController
    let result: IEhrmsLookupResult | undefined

    beforeEach(() => {
      ({ service, http } = create('?ehrmsMock=0'))
      result = undefined
    })

    afterEach(() => http.verify())

    it('posts the trimmed code and returns the cleaned record', () => {
      service.lookup(' 1234567 ').subscribe(res => (result = res))
      const req = http.expectOne(API_END_POINTS.upsmfEhrmsLookup)
      expect(req.request.method).toBe('POST')
      expect(req.request.body).toEqual({ ehrmsCode: '1234567' })
      req.flush({ status: 'found', record: { ...record(), name: ' SUNITA  VERMA ' } })
      expect(result).toEqual({ status: 'found', record: record() })
    })

    it('recomputes missing fields for an incomplete record', () => {
      service.lookup('1234567').subscribe(res => (result = res))
      http.expectOne(API_END_POINTS.upsmfEhrmsLookup).flush({ status: 'incomplete', record: record({ serviceType: '' }) })
      expect(result?.status).toBe('incomplete')
      expect(result?.missingFields).toEqual(['serviceType'])
    })

    it('passes alreadyRegistered through (older uiproxy releases still send it)', () => {
      service.lookup('1234567').subscribe(res => (result = res))
      http.expectOne(API_END_POINTS.upsmfEhrmsLookup).flush({ status: 'alreadyRegistered' })
      expect(result).toEqual({ status: 'alreadyRegistered' })
    })

    it('maps an HTTP 404 to notFound', () => {
      service.lookup('11111').subscribe(res => (result = res))
      http.expectOne(API_END_POINTS.upsmfEhrmsLookup).flush({ status: 'notFound' }, { status: 404, statusText: 'Not Found' })
      expect(result).toEqual({ status: 'notFound' })
    })

    it('maps a server error to unavailable', () => {
      service.lookup('1234567').subscribe(res => (result = res))
      http.expectOne(API_END_POINTS.upsmfEhrmsLookup).flush({ status: 'unavailable' }, { status: 500, statusText: 'Error' })
      expect(result).toEqual({ status: 'unavailable' })
    })

    it('maps an unknown status to unavailable', () => {
      service.lookup('1234567').subscribe(res => (result = res))
      http.expectOne(API_END_POINTS.upsmfEhrmsLookup).flush({ status: 'something' })
      expect(result).toEqual({ status: 'unavailable' })
    })
  })

  describe('sample data (localhost)', () => {
    let service: EhrmsLookupService
    let http: HttpTestingController

    beforeEach(() => {
      ({ service, http } = create(''))
    })

    afterEach(() => http.verify())

    it('is in preview mode and never calls the API', fakeAsync(() => {
      let result: IEhrmsLookupResult | undefined
      expect(service.isMock).toBe(true)
      service.lookup('1234567').subscribe(res => (result = res))
      tick(700)
      expect(result?.status).toBe('found')
      expect(result?.record?.phone).toBe('******3210')
    }))

    it('finds a sample record without a phone, leaving the phone for the ANM to type', fakeAsync(() => {
      let result: IEhrmsLookupResult | undefined
      service.lookup('1000003').subscribe(res => (result = res))
      tick(700)
      expect(result?.status).toBe('found')
      expect(result?.record?.phone).toBe('')
    }))

    it('returns notFound for an unknown code and unavailable for the outage code', fakeAsync(() => {
      const results: IEhrmsLookupResult[] = []
      service.lookup('11111').subscribe(res => results.push(res))
      service.lookup('9999999').subscribe(res => results.push(res))
      tick(700)
      expect(results).toEqual([{ status: 'notFound' }, { status: 'unavailable' }])
    }))
  })
})
