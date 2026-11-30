import { of, throwError } from 'rxjs'
import { MobileDashboardService } from './mobile-dashboard.service'
import { API_END_POINTS } from 'src/app/constants/apiConstants'

describe('MobileDashboardService', () => {
  let service: MobileDashboardService
  let mockHttp: any
  let mockPlaylistSvc: any
  let mockCompetencyConfig: any

  const buildPlaylist = (overrides: any = {}) => [{
    playlistId: 'COMPETENCY_PLAYLIST',
    role: ['ASHA'],
    language: 'en',
    dataSource: {
      payload: [
        {
          comp1: {
            id: 1,
            name: 'Communication',
            additionalProperties: {
              competencyLevelDescription: [
                {
                  level: 1,
                  name: 'Beginner',
                  description: 'd1',
                  'lang-hi-name': 'शुरुआती',
                  'lang-hi-description': 'विवरण',
                  course: [{ id: 'c1', lang: 'en' }],
                },
                { level: 2, levelName: 'Intermediate', course: [{ id: 'c2', lang: 'en' }] },
              ],
            },
          },
        },
      ],
    },
    ...overrides,
  }]

  const buildV2Playlist = (overrides: any = {}) => [{
    playlistId: 'COMPETENCY_PLAYLIST',
    role: ['ASHA'],
    language: 'hi',
    dataSource: {
      payload: [
        {
          id: 100,
          area: 'Management',
          code: 'C1',
          name: 'गर्भावस्था की पहचान',
          type: 'competency',
          level: 'INITIATE',
          levels: [
            { name: 'Understands anatomy', level: 1, courseId: 'do_1', description: 'desc1' },
            { name: 'Identifies pregnancy', level: 2, courseId: 'do_2', description: 'desc2' },
          ],
        },
      ],
    },
    ...overrides,
  }]

  const buildLevels = () => [
    { competencyId: 1, name: 'Beginner', competencyName: 'Communication', level: 1, course: 'c1' },
    { competencyId: 1, name: 'Intermediate', competencyName: 'Communication', level: 2, course: 'c1' },
    { competencyId: 2, name: 'Beginner', competencyName: 'Nutrition', level: 1, course: 'c2' },
  ]

  // getAshaData only emits cards when the search call yields at least one course that maps
  // back to a requested competency; otherwise it short-circuits to the empty response.
  // This builds the minimal search payload that keeps that path open.
  const searchResultFor = (competencyIds: number[]) => of({
    result: {
      content: competencyIds.map(id => ({
        identifier: `course-${id}`,
        name: `Course ${id}`,
        competencies_v1: `[{"competencyId": ${id}}]`,
      })),
    },
  })

  beforeEach(() => {
    mockHttp = {
      post: jest.fn().mockReturnValue(of(null)),
      get: jest.fn().mockReturnValue(of(null)),
    }
    mockPlaylistSvc = { orgDetails: jest.fn().mockReturnValue('') }
    mockCompetencyConfig = { setPassbookDoIds: jest.fn() }
    service = new MobileDashboardService(mockHttp, mockPlaylistSvc, mockCompetencyConfig)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('should create', () => {
    expect(service).toBeTruthy()
  })

  describe('getCompetencyInfo', () => {
    it('returns null when there is no COMPETENCY_PLAYLIST item', () => {
      expect(service.getCompetencyInfo([], 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')).toBeNull()
      expect(service.getCompetencyInfo([{ playlistId: 'OTHER' }], 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')).toBeNull()
    })

    it('returns null when the user designation is not in the playlist roles', () => {
      expect(service.getCompetencyInfo(buildPlaylist(), 'org1', 'ANM', 'COMPETENCY_PLAYLIST')).toBeNull()
    })

    it('matches the designation case-insensitively', () => {
      const result = service.getCompetencyInfo(buildPlaylist(), 'org1', 'asha', 'COMPETENCY_PLAYLIST')
      expect(result).not.toBeNull()
      expect(result!.isUserDesignationInRoles).toBe(true)
    })

    it('returns null when the playlist has no competencies payload', () => {
      const playlist = buildPlaylist({ dataSource: { payload: [] } })
      expect(service.getCompetencyInfo(playlist, 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')).toBeNull()
    })

    it('extracts competencyIds and flattened levels from the legacy (v1) keyed-object payload', () => {
      const result = service.getCompetencyInfo(buildPlaylist(), 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')!
      expect(result.competencyIds).toEqual([1])
      expect(result.competencyLevels).toHaveLength(2)
      expect(result.competencyLevels[0]).toEqual({
        competencyId: 1,
        name: 'Beginner',
        competencyName: 'Communication',
        level: 1,
        levelName: 'Beginner',
        description: 'd1',
        course: 'c1',
      })
      expect(result.competencyLevels[1].name).toBe('Intermediate')
      expect(result.competencyLevels[1].course).toBe('c2')
    })

    it('picks the course id matching the playlist language when the legacy course array has multiple entries', () => {
      const playlist = buildPlaylist({ language: 'hi' })
      playlist[0].dataSource.payload[0].comp1.additionalProperties.competencyLevelDescription[0].course = [
        { id: 'course-en', lang: 'en' },
        { id: 'course-hi', lang: 'hi' },
      ]
      const result = service.getCompetencyInfo(playlist, 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')!
      expect(result.competencyLevels[0].course).toBe('course-hi')
    })

    it('extracts competencyIds and flattened levels from the current (v2) flat payload', () => {
      const result = service.getCompetencyInfo(buildV2Playlist(), 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')!
      expect(result.competencyIds).toEqual([100])
      expect(result.competencyLevels).toHaveLength(2)
      expect(result.competencyLevels[0]).toEqual({
        competencyId: 100,
        name: 'Understands anatomy',
        competencyName: 'गर्भावस्था की पहचान',
        level: 1,
        levelName: 'Understands anatomy',
        description: 'desc1',
        course: 'do_1',
      })
      expect(result.competencyLevels[1].course).toBe('do_2')
    })

    it('falls back to item.payload when dataSource is missing', () => {
      const playlist = buildPlaylist()
      const item: any = { ...playlist[0], dataSource: undefined, payload: playlist[0].dataSource.payload }
      const result = service.getCompetencyInfo([item], 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')
      expect(result).not.toBeNull()
      expect(result!.competencyIds).toEqual([1])
    })

    it('skips malformed entries that match neither payload shape', () => {
      const playlist = buildPlaylist({ dataSource: { payload: [{ comp1: { name: 'no id or levels' } }] } })
      expect(service.getCompetencyInfo(playlist, 'org1', 'ASHA', 'COMPETENCY_PLAYLIST')).toBeNull()
    })
  })

  describe('getAshaData - passbookDoIds gating', () => {
    const run = (cb: () => void) =>
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(() => cb())

    beforeEach(() => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 2]))
    })

    it('passes the search identifiers when enablePassbookDoIds is on', done => {
      mockPlaylistSvc.orgDetails.mockReturnValue({ passbookConfig: { enablePassbookDoIds: true } })
      run(() => {
        expect(mockCompetencyConfig.setPassbookDoIds).toHaveBeenCalledWith(['course-1', 'course-2'])
        done()
      })
    })

    it('passes [] when enablePassbookDoIds is off', done => {
      mockPlaylistSvc.orgDetails.mockReturnValue({ passbookConfig: { enablePassbookDoIds: false } })
      run(() => {
        expect(mockCompetencyConfig.setPassbookDoIds).toHaveBeenCalledWith([])
        done()
      })
    })

    it('passes [] when the form config has not loaded yet', done => {
      mockPlaylistSvc.orgDetails.mockReturnValue('')
      run(() => {
        expect(mockCompetencyConfig.setPassbookDoIds).toHaveBeenCalledWith([])
        done()
      })
    })

    it('passes [] when passbookConfig is missing from orgData', done => {
      mockPlaylistSvc.orgDetails.mockReturnValue({})
      run(() => {
        expect(mockCompetencyConfig.setPassbookDoIds).toHaveBeenCalledWith([])
        done()
      })
    })

    it('dedupes identifiers and drops entries without one', done => {
      mockPlaylistSvc.orgDetails.mockReturnValue({ passbookConfig: { enablePassbookDoIds: true } })
      mockHttp.post.mockReturnValue(of({ result: { content: [
        { identifier: 'a', competencies_v1: '[{"competencyId": 1}]' },
        { identifier: 'a', competencies_v1: '[{"competencyId": 1}]' },
        { competencies_v1: '[{"competencyId": 2}]' },
      ] } }))
      run(() => {
        expect(mockCompetencyConfig.setPassbookDoIds).toHaveBeenCalledWith(['a'])
        done()
      })
    })
  })

  describe('getAshaData - duplicate learnerpath records (real attempt vs placeholder)', () => {
    const PLACEHOLDER_STAMP = '2026-11-30T07:24:57.607'
    // Mirrors the real payload for competency 222: per level a real attempt (batchid set,
    // attemptcount 1) plus a placeholder (batchid null, attemptcount 0, datetime null, 'Pass').
    const pair = (level: number, realStatus: string) => [
      {
        competencyid: '222', competencylevel: level, contentType: 'selfAssessment', courseid: 'sa-222',
        batchid: 'b1', attemptcount: 1, datetime: '2026-11-25T08:49:10.879',
        passFailStatus: realStatus, completionpercentage: realStatus === 'Pass' ? 100 : 0,
      },
      {
        competencyid: '222', competencylevel: level, contentType: 'selfAssessment', courseid: 'sa-222',
        batchid: null, attemptcount: 0, datetime: null, lastCompletedTime: PLACEHOLDER_STAMP,
        passFailStatus: 'Pass', completionpercentage: 100,
      },
    ]
    const run = (data: any[], levels: any[], done: jest.DoneCallback, assert: (res: any) => void) => {
      mockHttp.post.mockReturnValue(of({
        result: { content: [{ identifier: 'sa-222', name: 'Partograph', competencies_v1: '[{"competencyId": 222}]' }] },
      }))
      mockHttp.get.mockReturnValue(of({ data }))
      service.getAshaData('en', levels as any, ['222'], 'u1', [{ id: 222, name: 'Partograph' }]).subscribe(res => {
        assert(res)
        done()
      })
    }

    it('does not mark a levelless competency complete when level 5\'s real attempt failed', done => {
      const data = [1, 2, 3, 4].flatMap(l => pair(l, 'Pass')).concat(pair(5, 'Fail'))
      run(data, [], done, res => {
        const card = res.ashaData[0]
        expect(card.progress).toHaveLength(5)
        expect(card.progress.find((p: any) => p.levelId === 5).passFailStatus).toBe('Fail')
        expect(res.completedCourses).toHaveLength(0)
        expect(res.inProgressCourses).toHaveLength(1)
        expect(res.inProgressCourses[0].completedLevels).toBe(4)
      })
    })

    it('moves the competency to completed once every level\'s real attempt passed', done => {
      const data = [1, 2, 3, 4, 5].flatMap(l => pair(l, 'Pass'))
      run(data, [], done, res => {
        expect(res.completedCourses).toHaveLength(1)
        expect(res.inProgressCourses).toHaveLength(0)
      })
    })

    it('applies the same rule when the competency has mapped levels', done => {
      const levels = [1, 2, 3, 4, 5].map(l => ({ competencyId: 222, name: `L${l}`, competencyName: 'Partograph', level: l, course: `lc-${l}` }))
      const data = [1, 2, 3, 4].flatMap(l => pair(l, 'Pass')).concat(pair(5, 'Fail'))
      run(data, levels, done, res => {
        expect(res.completedCourses).toHaveLength(0)
        const sa = res.ashaData[0].progress.filter((p: any) => p.contentType === 'selfAssessment')
        expect(sa.find((p: any) => p.levelId === 5).passFailStatus).toBe('Fail')
      })
    })

    it('trusts a placeholder when no real attempt exists for that level', done => {
      const data = [pair(1, 'Pass')[1]]
      run(data, [], done, res => {
        expect(res.ashaData[0].progress).toHaveLength(1)
        expect(res.ashaData[0].progress[0].passFailStatus).toBe('Pass')
      })
    })

    it('keeps a level cleared when an earlier real attempt failed and a later one passed', done => {
      const data = [
        { ...pair(1, 'Fail')[0], datetime: '2026-11-20T00:00:00' },
        { ...pair(1, 'Pass')[0], datetime: '2026-11-21T00:00:00' },
      ]
      run(data, [], done, res => {
        expect(res.ashaData[0].progress).toHaveLength(1)
        expect(res.ashaData[0].progress[0].passFailStatus).toBe('Pass')
      })
    })
  })

  describe('getAshaData', () => {
    it('returns empty result without HTTP calls when there are no competency ids', done => {
      service.getAshaData('en', buildLevels(), [], 'u1').subscribe(res => {
        expect(res).toEqual({ ashaData: [], completedCourses: [], inProgressCourses: [] })
        expect(mockHttp.post).not.toHaveBeenCalled()
        done()
      })
    })

    it('returns empty result when there are no levels and no competency list to build cards from', done => {
      service.getAshaData('en', [], ['1'], 'u1').subscribe(res => {
        expect(res).toEqual({ ashaData: [], completedCourses: [], inProgressCourses: [] })
        done()
      })
    })

    it('renders a card for a competency with empty levels, with content from the broad search', done => {
      mockHttp.post.mockReturnValue(searchResultFor([100]))
      service.getAshaData('en', [], ['100'], 'u1', [{ id: '100', name: 'Pregnancy' }]).subscribe(res => {
        expect(mockHttp.post).toHaveBeenCalled()
        expect(res.ashaData).toHaveLength(1)
        expect(res.ashaData[0].competencyID).toBe('100')
        expect(res.ashaData[0].contentId).toBe('course-100')
        expect(res.ashaData[0].levels).toEqual([])
        expect(res.ashaData[0].progress).toEqual([])
        done()
      })
    })

    it('keeps levelless and levelled competencies together', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 100]))
      service.getAshaData('en', buildLevels(), ['1', '2', '100'], 'u1', [
        { id: 100, name: 'Pregnancy' }, { id: 1, name: 'Communication' }, { id: 2, name: 'Nutrition' },
      ]).subscribe(res => {
        expect(res.ashaData.map((c: any) => c.competencyID)).toEqual(['1', '2', '100'])
        expect(res.ashaData.find((c: any) => c.competencyID === '100').levels).toEqual([])
        expect(res.ashaData.find((c: any) => c.competencyID === '1').levels).toHaveLength(2)
        done()
      })
    })

    it('returns the empty response when the search call yields no courses', done => {
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res).toEqual({ ashaData: [], completedCourses: [], inProgressCourses: [] })
        done()
      })
    })

    it('returns the empty response when no search result maps to a requested competency', done => {
      mockHttp.post.mockReturnValue(searchResultFor([99]))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res).toEqual({ ashaData: [], completedCourses: [], inProgressCourses: [] })
        done()
      })
    })

    it('builds one card per playlist competency once the search yields a match', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 2]))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.ashaData).toHaveLength(2)
        const [first, second] = res.ashaData
        expect(first.competencyID).toBe('1')
        expect(first.isAsha).toBe('true')
        expect(first.levels).toHaveLength(2)
        expect(first.levels[0].competencyName).toBeUndefined()
        expect(second.competencyID).toBe('2')
        expect(res.completedCourses).toEqual([])
        expect(res.inProgressCourses).toHaveLength(2)
        done()
      })
    })

    it('keeps a playlist card unenriched when the search only matches a sibling competency', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1]))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.ashaData).toHaveLength(2)
        const untouched = res.ashaData.find((c: any) => c.competencyID === '2')
        expect(untouched.title).toBe('Nutrition')
        expect(untouched.contentId).toBe('c2')
        done()
      })
    })

    it('calls the search and progress endpoints with the expected arguments', done => {
      service.getAshaData('hi', buildLevels(), ['1', '2'], 'user-42').subscribe(() => {
        expect(mockHttp.post).toHaveBeenCalledWith(
          API_END_POINTS.SEARCH_V7PUBLIC,
          expect.objectContaining({
            request: expect.objectContaining({
              filters: expect.objectContaining({ lang: 'hi', competency: [true] }),
            }),
          })
        )
        expect(mockHttp.get).toHaveBeenCalledWith(API_END_POINTS.GET_ASHA_PROGRESS('user-42'))
        done()
      })
    })

    it('enriches card titles and batch info from search results without reducing count', done => {
      mockHttp.post.mockReturnValue(of({
        result: {
          content: [{
            identifier: 'c1',
            name: 'Course One',
            contentType: 'Course',
            batches: [{ batchId: 'b1' }],
            posterImage: 'img.png',
            childNodes: ['x', 'y'],
            lang: 'en',
          }],
        },
      }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.ashaData).toHaveLength(2)
        const enriched = res.ashaData.find((c: any) => c.competencyID === '1')
        expect(enriched.title).toBe('Course One')
        expect(enriched.batchId).toBe('b1')
        expect(enriched.thumbnail).toBe('img.png')
        expect(enriched.childContent).toBe(2)
        expect(enriched.levels).toHaveLength(2)
        done()
      })
    })

    it('resolves the competency id from competencies_v1 when no level references the course', done => {
      mockHttp.post.mockReturnValue(of({
        result: {
          content: [{
            identifier: 'unknown-course',
            name: 'Fallback Course',
            competencies_v1: '[{"competencyId": 2}]',
          }],
        },
      }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        const enriched = res.ashaData.find((c: any) => c.competencyID === '2')
        expect(enriched.title).toBe('Fallback Course')
        done()
      })
    })

    it('ignores search results whose competency is not in the requested ids', done => {
      mockHttp.post.mockReturnValue(of({
        result: {
          content: [
            { identifier: 'course-1', name: 'Course 1', competencies_v1: '[{"competencyId": 1}]' },
            { identifier: 'other', name: 'Other Course', competencies_v1: '[{"competencyId": 99}]' },
          ],
        },
      }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.ashaData.map((c: any) => c.competencyID)).toEqual(['1', '2'])
        expect(res.ashaData.map((c: any) => c.title)).not.toContain('Other Course')
        done()
      })
    })

    it('drops a search result whose competencies_v1 payload is malformed json', done => {
      mockHttp.post.mockReturnValue(of({
        result: {
          content: [
            { identifier: 'course-1', name: 'Course 1', competencies_v1: '[{"competencyId": 1}]' },
            { identifier: 'broken', name: 'Broken Course', competencies_v1: 'not-json' },
          ],
        },
      }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.ashaData.map((c: any) => c.title)).not.toContain('Broken Course')
        done()
      })
    })

    it('reads search content from the top-level content key when result.content is absent', done => {
      mockHttp.post.mockReturnValue(of({
        content: [{ identifier: 'course-1', name: 'Top Level Course', competencies_v1: '[{"competencyId": 1}]' }],
      }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        const enriched = res.ashaData.find((c: any) => c.competencyID === '1')
        expect(enriched.title).toBe('Top Level Course')
        done()
      })
    })

    it('expands a passed course across every level that course covers', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 2]))
      mockHttp.get.mockReturnValue(of({
        data: [{ competencyid: 1, competencylevel: 1, passFailStatus: 'Pass', contentType: 'course', attemptcount: 2 }],
      }))
      // course c1 covers levels 1 and 2 of competency 1
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        const card = res.ashaData.find((c: any) => c.competencyID === '1')
        const passedLevels = card.progress
          .filter((p: any) => p.passFailStatus === 'Pass')
          .map((p: any) => p.levelId)
          .sort()
        expect(passedLevels).toEqual([1, 2])
        expect(card.progress.every((p: any) => p.completionpercentage === 100)).toBe(true)
        done()
      })
    })

    it('keeps non-course progress records alongside expanded course progress', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 2]))
      mockHttp.get.mockReturnValue(of({
        data: [
          { competencyid: 2, competencylevel: 1, passFailStatus: 'Fail', contentType: 'selfAssessment' },
        ],
      }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        const card = res.ashaData.find((c: any) => c.competencyID === '2')
        expect(card.progress).toHaveLength(1)
        expect(card.progress[0]).toEqual(expect.objectContaining({
          levelId: 1,
          passFailStatus: 'Fail',
          contentType: 'selfAssessment',
        }))
        done()
      })
    })

    it('points contentId at the self-assessment course when one exists in progress', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 2]))
      mockHttp.get.mockReturnValue(of({
        data: [
          { competencyid: 1, competencylevel: 1, passFailStatus: 'Pass', contentType: 'selfAssessment', courseid: 'sa-course' },
        ],
      }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        const card = res.ashaData.find((c: any) => c.competencyID === '1')
        expect(card.contentId).toBe('sa-course')
        done()
      })
    })

    it('moves a competency with all five levels passed into completedCourses', done => {
      const levels = [1, 2, 3, 4, 5].map(level => ({
        competencyId: 3,
        name: `Level ${level}`,
        competencyName: 'Hygiene',
        level,
        course: [{ id: `c3-${level}`, lang: 'en' }],
      }))
      mockHttp.post.mockReturnValue(searchResultFor([3]))
      mockHttp.get.mockReturnValue(of({
        data: [1, 2, 3, 4, 5].map(level => ({
          competencyid: 3, competencylevel: level, passFailStatus: 'Pass', contentType: 'course',
        })),
      }))
      service.getAshaData('en', levels, ['3'], 'u1').subscribe(res => {
        expect(res.completedCourses).toHaveLength(1)
        expect(res.completedCourses[0].totalPercentage).toBe(100)
        expect(res.completedCourses[0].completedLevels).toBe(5)
        expect(res.inProgressCourses).toEqual([])
        done()
      })
    })

    it('sorts in-progress cards by competencyID and expands only the first', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 2]))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.inProgressCourses.map((c: any) => c.competencyID)).toEqual(['1', '2'])
        expect(res.inProgressCourses[0].expand).toBe(true)
        expect(res.inProgressCourses[1].expand).toBe(false)
        done()
      })
    })

    it('recovers with playlist-only cards when result processing throws', done => {
      // content with a truthy length but no .map forces the map() operator to throw
      mockHttp.post.mockReturnValue(of({ result: { content: { length: 1 } } }))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.ashaData).toHaveLength(2)
        expect(res.ashaData[0].title).toBe('Communication')
        done()
      })
    })

    it('swallows endpoint errors and emits the empty response', done => {
      // Each request carries its own catchError, so a failure yields null rather than
      // erroring the forkJoin — leaving no search courses and therefore no cards.
      mockHttp.post.mockReturnValue(throwError(() => new Error('search down')))
      mockHttp.get.mockReturnValue(throwError(() => new Error('progress down')))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res).toEqual({ ashaData: [], completedCourses: [], inProgressCourses: [] })
        done()
      })
    })

    it('emits playlist-only cards when the progress call fails but the search succeeds', done => {
      mockHttp.post.mockReturnValue(searchResultFor([1, 2]))
      mockHttp.get.mockReturnValue(throwError(() => new Error('progress down')))
      service.getAshaData('en', buildLevels(), ['1', '2'], 'u1').subscribe(res => {
        expect(res.ashaData).toHaveLength(2)
        expect(res.ashaData.every((c: any) => c.progress.length === 0)).toBe(true)
        done()
      })
    })
  })
})
