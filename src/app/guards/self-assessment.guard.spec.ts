jest.mock('../../../library/ws-widget/collection/src/public-api', () => ({
  WidgetContentService: class {
    fetchContent = jest.fn()
    fetchCourseBatches = jest.fn()
    enrollUserToBatch = jest.fn()
    fetchContentHistoryV2 = jest.fn()
    getFirstChildInHierarchy = jest.fn()
  },
}))

jest.mock('../../../library/ws-widget/utils/src/public-api', () => ({
  ConfigurationsService: class { userProfile = null },
}))

jest.mock('@ws-widget/collection', () => ({
  viewerRouteGenerator: jest.fn().mockReturnValue({ url: '/viewer/do_1', queryParams: {} }),
}))

import { of } from 'rxjs'
import { SelfAssessmentGuard } from './self-assessment.guard'

const flushPromises = () => new Promise<void>(resolve => setTimeout(resolve, 0))

const setDesignation = (cfg: any, designation: string) => {
  cfg.unMappedUser = { profileDetails: { profileReq: { professionalDetails: [{ designation }] } } }
}

describe('SelfAssessmentGuard', () => {
  let guard: SelfAssessmentGuard
  let mockContentSvc: any
  let mockConfigSvc: any
  let mockRouter: any
  let mockTranslate: any
  let mockLogger: any
  let mockPlaylistService: any

  beforeEach(() => {
    localStorage.clear()
    jest.spyOn(console, 'log').mockImplementation(() => undefined)
    mockContentSvc = {
      fetchContent: jest.fn(),
      fetchCourseBatches: jest.fn(),
      enrollUserToBatch: jest.fn(),
      fetchContentHistoryV2: jest.fn(),
      getFirstChildInHierarchy: jest.fn(),
      fetchUserBatchList: jest.fn(),
      getFilteredCourseSearchResults: jest.fn(),
    }
    mockConfigSvc = { userProfile: null }
    mockRouter = { navigate: jest.fn() }
    mockTranslate = { getCurrentLang: jest.fn().mockReturnValue('en') }
    mockLogger = { log: jest.fn(), error: jest.fn(), warn: jest.fn(), info: jest.fn() }
    mockPlaylistService = { getPlaylistConfig: jest.fn().mockResolvedValue([]) }
    guard = new SelfAssessmentGuard(
      mockContentSvc, mockConfigSvc as any, mockRouter, mockTranslate, mockLogger, mockPlaylistService
    )
  })

  afterEach(() => {
    jest.restoreAllMocks()
    localStorage.clear()
  })

  it('should create', () => {
    expect(guard).toBeTruthy()
  })

  it('resumeData defaults to null', () => {
    expect(guard.resumeData).toBeNull()
  })

  it('eventData defaults to null', () => {
    expect(guard.eventData).toBeNull()
  })

  describe('canActivate', () => {
    it('navigates to public/home and returns false when userProfile is null', () => {
      mockConfigSvc.userProfile = null
      const route: any = { queryParams: {} }
      const result = guard.canActivate(route)
      expect(mockRouter.navigate).toHaveBeenCalledWith(['public/home'])
      expect(result).toBe(false)
    })

    it('returns false when userProfile is set but queryParams is null', () => {
      mockConfigSvc.userProfile = { userId: 'u1' }
      const route: any = { queryParams: null }
      const result = guard.canActivate(route)
      expect(result).toBe(false)
    })

    it('returns false (from selfAssessment) when queryParams are present', () => {
      mockConfigSvc.userProfile = { userId: 'u1' }
      mockContentSvc.fetchContent.mockReturnValue(of({}))
      mockContentSvc.fetchUserBatchList.mockReturnValue(of([]))
      mockContentSvc.fetchCourseBatches.mockReturnValue(of({}))
      jest.spyOn(guard, 'navigateToplayer').mockReturnValue(false)
      const route: any = { queryParams: { contentId: 'do_123' } }
      const result = guard.canActivate(route)
      expect(result).toBe(false)
    })
  })

  describe('enrollUser', () => {
    it('calls contentSvc.enrollUserToBatch with the passed contentId as courseId', () => {
      mockConfigSvc.userProfile = { userId: 'user-99' }
      const batchData = [{ batchId: 'batch-1' }]
      guard.enrollUser(batchData, 'course-1')
      expect(guard.batchId).toBe('batch-1')
      expect(mockContentSvc.enrollUserToBatch).toHaveBeenCalledWith({
        request: {
          userId: 'user-99',
          courseId: 'course-1',
          batchId: 'batch-1',
        },
      })
    })

    it('uses empty string for userId when userProfile is null', () => {
      mockConfigSvc.userProfile = null
      guard.enrollUser([{ batchId: 'b1' }], 'c1')
      expect(mockContentSvc.enrollUserToBatch).toHaveBeenCalledWith(
        expect.objectContaining({ request: expect.objectContaining({ userId: '' }) }),
      )
    })
  })

  describe('routeNavigation', () => {
    it('navigates with merged queryParams when resumeDataLink is set', () => {
      guard['resumeDataLink'] = { url: '/viewer/do_1', queryParams: { mode: 'play' } }
      guard.routeNavigation('batch-99', 'RESUME')
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/viewer/do_1'],
        {
          queryParams: expect.objectContaining({
            batchId: 'batch-99',
            viewMode: 'RESUME',
            competency: 'true',
            mode: 'play',
          }),
        },
      )
    })

    it('navigates with the asha params when the course is an asha course', () => {
      guard['resumeDataLink'] = { url: '/viewer/do_1', queryParams: { mode: 'play' } }
      guard.isAshaCourses = true
      guard.competencyId = '5'
      guard.language = 'hi'
      guard.levelsDetaisl = '[]'
      guard.routeNavigation('batch-1', 'START')
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/viewer/do_1'],
        {
          queryParams: expect.objectContaining({
            batchId: 'batch-1',
            viewMode: 'START',
            isAsha: true,
            competencyId: '5',
            lang: 'hi',
            levels: '[]',
          }),
        },
      )
    })
  })

  describe('getContent', () => {
    it('calls contentSvc.fetchContent with eventData.contentId', () => {
      guard.eventData = { contentId: 'do_456' }
      guard.getContent()
      expect(mockContentSvc.fetchContent).toHaveBeenCalledWith('do_456')
    })
  })

  describe('getCourseBatch', () => {
    it('calls contentSvc.fetchCourseBatches with correct filter', () => {
      guard.eventData = { contentId: 'do_789' }
      guard.getCourseBatch()
      expect(mockContentSvc.fetchCourseBatches).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            filters: expect.objectContaining({ courseId: 'do_789' }),
          }),
        }),
      )
    })
  })

  describe('selfAssessment levels', () => {
    const run = (levels: any, eventOverrides: any = {}) => {
      mockContentSvc.fetchContent.mockReturnValue(of({ result: { content: { children: [], competencies_v1: null } } }))
      mockContentSvc.fetchUserBatchList.mockReturnValue(of([{ contentId: 'do_1', batchId: 'b1' }]))
      mockConfigSvc.userProfile = mockConfigSvc.userProfile || { userId: 'user-1' }
      jest.spyOn(guard, 'navigateToplayer').mockReturnValue(false)
      guard.selfAssessment({ contentId: 'do_1', levels, ...eventOverrides })
    }
    const levels = [1, 2].map(level => ({ competencyId: 7, level, course: `do_${level}` }))

    it('uses a levels JSON string from the query params as-is (no double encoding)', () => {
      run(JSON.stringify(levels))
      expect(JSON.parse(guard.levelsDetaisl)).toEqual(levels)
    })

    it('still stringifies a real array from any other caller', () => {
      run(levels)
      expect(JSON.parse(guard.levelsDetaisl)).toEqual(levels)
    })

    it('REGRESSION: Dashboard flow (no event.levels) looks levels up from the playlist by competencyID, language and designation', async () => {
      mockConfigSvc.userProfile = { userId: 'user-1', rootOrgId: 'org1' }
      setDesignation(mockConfigSvc, 'ANM_MEGHALAYA')
      mockTranslate.getCurrentLang.mockReturnValue('en')
      const matchingLevels = [{ level: '1', course: 'do_course_1' }]
      mockPlaylistService.getPlaylistConfig.mockResolvedValue([
        {
          playlistId: 'COMPETENCY_PLAYLIST_V2',
          language: 'en',
          role: ['ANM_MEGHALAYA'],
          dataSource: {
            type: 'competency',
            payload: [
              { id: '100', levels: matchingLevels },
              { id: '101', levels: [] },
            ],
          },
        },
      ])
      run(undefined, { competencyID: '100' })

      await flushPromises()

      expect(JSON.parse(guard.levelsDetaisl)).toEqual(matchingLevels)
    })

    it('REGRESSION: Dashboard flow resolves to [] when the matched competency has no mapped courses at all', async () => {
      mockConfigSvc.userProfile = { userId: 'user-1', rootOrgId: 'org1' }
      setDesignation(mockConfigSvc, 'ANM_MEGHALAYA')
      mockPlaylistService.getPlaylistConfig.mockResolvedValue([
        {
          playlistId: 'COMPETENCY_PLAYLIST_V2',
          language: 'en',
          role: ['ANM_MEGHALAYA'],
          dataSource: { type: 'competency', payload: [{ id: '100', levels: [] }] },
        },
      ])
      run(undefined, { competencyID: '100' })

      await flushPromises()

      expect(guard.levelsDetaisl).toBe('[]')
    })
  })

  describe('selfAssessment', () => {
    it('stores competency metadata and resolves the batch from the enrolled list', () => {
      mockContentSvc.fetchContent.mockReturnValue(of({
        result: {
          content: {
            children: [{ identifier: 'child-1', index: 1 }],
            competencies_v1: JSON.stringify([{ id: 'comp1' }]),
          },
        },
      }))
      mockContentSvc.fetchUserBatchList.mockReturnValue(of([{ contentId: 'do_123', batchId: 'b1' }]))
      mockConfigSvc.userProfile = { userId: 'user-1' }
      const navSpy = jest.spyOn(guard, 'navigateToplayer').mockReturnValue(false)
      const result = guard.selfAssessment({ contentId: 'do_123', contentType: 'Course', lang: 'hi', isAsha: 'true' })
      expect(result).toBe(false)
      expect(mockContentSvc.fetchContent).toHaveBeenCalledWith('do_123')
      expect(guard.language).toBe('hi')
      expect(guard.isAshaCourses).toBe(true)
      const stored = JSON.parse(localStorage.getItem('competency_meta_data') || '[]')
      expect(stored[0]).toEqual({ id: 'comp1' })
      expect(stored[1].competencyIds).toEqual([{ identifier: 'child-1', competencyId: 1 }])
      expect(navSpy).toHaveBeenCalledWith({ batchId: 'b1' })
    })

    it('enrols the user through the batch-list endpoint when not already enrolled', () => {
      mockContentSvc.fetchContent.mockReturnValue(of({ result: { content: { children: [], competencies_v1: null } } }))
      mockContentSvc.fetchUserBatchList.mockReturnValue(of([]))
      mockContentSvc.fetchCourseBatches.mockReturnValue(of({ content: [{ batchId: 'b9' }] }))
      mockContentSvc.enrollUserToBatch.mockReturnValue(of({ batchId: 'b9' }))
      mockConfigSvc.userProfile = { userId: 'user-1' }
      const navSpy = jest.spyOn(guard, 'navigateToplayer').mockReturnValue(false)
      const result = guard.selfAssessment({ contentId: 'do_456', contentType: 'Course' })
      expect(result).toBe(false)
      expect(guard.language).toBe('en')
      expect(mockContentSvc.enrollUserToBatch).toHaveBeenCalledWith({
        request: { userId: 'user-1', courseId: 'do_456', batchId: 'b9' },
      })
      expect(navSpy).toHaveBeenCalledWith({ batchId: 'b9' })
    })

    it('skips enrolment when the batch list carries no batch id', () => {
      mockContentSvc.fetchContent.mockReturnValue(of({}))
      mockContentSvc.fetchUserBatchList.mockReturnValue(of([]))
      mockContentSvc.fetchCourseBatches.mockReturnValue(of({ content: [] }))
      mockConfigSvc.userProfile = { userId: 'user-1' }
      const navSpy = jest.spyOn(guard, 'navigateToplayer').mockReturnValue(false)
      guard.selfAssessment({ contentId: 'do_789', contentType: 'Course' })
      expect(mockContentSvc.enrollUserToBatch).not.toHaveBeenCalled()
      expect(navSpy).toHaveBeenCalledWith({ batchId: undefined })
    })
  })

  describe('getEnrolledCourseList / getFilteredCourseSearchResults', () => {
    it('fetches the user batch list with the profile userId', () => {
      mockConfigSvc.userProfile = { userId: 'user-1' }
      guard.getEnrolledCourseList()
      expect(mockContentSvc.fetchUserBatchList).toHaveBeenCalledWith('user-1')
    })

    it('delegates course search to the content service', () => {
      guard.getFilteredCourseSearchResults('do_1')
      expect(mockContentSvc.getFilteredCourseSearchResults).toHaveBeenCalledWith('do_1')
    })
  })

  describe('navigateToplayer', () => {
    it('should call routeNavigation with START when contentList is empty', () => {
      mockContentSvc.fetchContentHistoryV2 = jest.fn().mockReturnValue(of({ result: { contentList: [] } }))
      mockContentSvc.getFirstChildInHierarchy = jest.fn().mockReturnValue({ identifier: 'child1', mimeType: 'application/json' })
      guard.eventData = { contentId: 'do_123', contentType: 'Course' }
      guard.content = { children: [] }
      guard['resumeDataLink'] = null
      const routeNavSpy = jest.spyOn(guard, 'routeNavigation')
      guard.navigateToplayer({ batchId: 'batch-1' })
      expect(mockContentSvc.fetchContentHistoryV2).toHaveBeenCalled()
    })

    it('should call routeNavigation with RESUME when contentList has items', () => {
      const contentList = [{ contentId: 'child1', progressdetails: { mimeType: 'application/json' } }]
      mockContentSvc.fetchContentHistoryV2 = jest.fn().mockReturnValue(of({ result: { contentList } }))
      guard.eventData = { contentId: 'do_123', contentType: 'Course' }
      guard['resumeDataLink'] = null
      const routeNavSpy = jest.spyOn(guard, 'routeNavigation')
      guard.navigateToplayer({ batchId: 'batch-2' })
      expect(mockContentSvc.fetchContentHistoryV2).toHaveBeenCalled()
    })
  })

  describe('levels lookup review follow-ups', () => {
    const playlist = (levels: any[], language = 'en') => ({
      language,
      role: ['ANM_MEGHALAYA'],
      dataSource: { type: 'competency', payload: [{ id: '100', levels }] },
    })
    const run = async (playlists: any, event: any = {}) => {
      mockConfigSvc.userProfile = { userId: 'u1' }
      setDesignation(mockConfigSvc, 'ANM_MEGHALAYA')
      if (playlists instanceof Error) mockPlaylistService.getPlaylistConfig.mockRejectedValue(playlists)
      else mockPlaylistService.getPlaylistConfig.mockResolvedValue(playlists)
      mockContentSvc.fetchContent.mockReturnValue(of({ result: { content: { children: [] } } }))
      mockContentSvc.fetchUserBatchList.mockReturnValue(of([{ contentId: 'do_1', batchId: 'b1' }]))
      jest.spyOn(guard, 'navigateToplayer').mockReturnValue(false)
      guard.selfAssessment({ contentId: 'do_1', competencyID: '100', lang: 'en', ...event })
      await flushPromises()
    }

    it('[positive] a V2 level keeps its course (courseId is forwarded as course)', async () => {
      await run([playlist([{ level: 1, courseId: 'do_113' }])])
      expect(JSON.parse(guard.levelsDetaisl)).toEqual([{ level: 1, courseId: 'do_113', course: 'do_113' }])
    })

    it('[positive] a matched competency with no levels still gives []', async () => {
      await run([playlist([])])
      expect(guard.levelsDetaisl).toBe('[]')
    })

    it('[negative] a competency that is not found sends no levels (modal keeps its default)', async () => {
      await run([{ language: 'en', role: ['ANM_MEGHALAYA'], dataSource: { type: 'competency', payload: [{ id: '999', levels: [] }] } }])
      expect(guard.levelsDetaisl).toBeUndefined()
    })

    it('[negative] a playlist only stored in another language sends no levels', async () => {
      await run([playlist([{ level: 1, courseId: 'do_1' }], 'hi')], { lang: 'en' })
      expect(guard.levelsDetaisl).toBeUndefined()
    })

    it('[positive] designation is matched case-insensitively', async () => {
      setDesignation(mockConfigSvc, 'anm_meghalaya')
      mockPlaylistService.getPlaylistConfig.mockResolvedValue([playlist([{ level: 1, courseId: 'do_9' }])])
      mockConfigSvc.userProfile = { userId: 'u1' }
      mockContentSvc.fetchContent.mockReturnValue(of({ result: { content: { children: [] } } }))
      mockContentSvc.fetchUserBatchList.mockReturnValue(of([{ contentId: 'do_1', batchId: 'b1' }]))
      jest.spyOn(guard, 'navigateToplayer').mockReturnValue(false)
      guard.selfAssessment({ contentId: 'do_1', competencyID: '100', lang: 'en' })
      await flushPromises()
      expect(JSON.parse(guard.levelsDetaisl)).toHaveLength(1)
    })

    it('[negative] a playlist for another designation sends no levels', async () => {
      await run([{ ...playlist([{ level: 1, courseId: 'do_1' }]), role: ['ASHA'] }])
      expect(guard.levelsDetaisl).toBeUndefined()
    })

    it('[negative] system roles are not used: a user with only system roles gets no levels', async () => {
      mockConfigSvc.userRoles = new Set(['public'])
      await run([playlist([{ level: 1, courseId: 'do_1' }])])
      // run() sets a designation, so clear it to model a profile without one
      mockConfigSvc.unMappedUser = null
      guard.levelsDetaisl = undefined
      mockPlaylistService.getPlaylistConfig.mockClear()
      guard.selfAssessment({ contentId: 'do_1', competencyID: '100', lang: 'en' })
      await flushPromises()
      expect(guard.levelsDetaisl).toBeUndefined()
      expect(mockPlaylistService.getPlaylistConfig).not.toHaveBeenCalled()
    })

    it('[negative] a failing lookup sends no levels', async () => {
      await run(new Error('boom'))
      expect(guard.levelsDetaisl).toBeUndefined()
    })
  })

  describe('startFromFirstResource - resume at a level', () => {
    const level = (index: number) => ({ identifier: `quiz-${index}`, index, mimeType: 'application/json', children: [] })
    const run = (eventData: any) => {
      guard.eventData = { contentId: 'do_en', contentType: 'Course', ...eventData }
      guard.content = { identifier: 'do_en', children: [1, 2, 3, 4, 5].map(level) }
      mockContentSvc.getFirstChildInHierarchy.mockImplementation((c: any) => c)
      guard['startFromFirstResource']('b1')
      return mockContentSvc.getFirstChildInHierarchy.mock.calls[0][0]
    }

    it('[positive] startLevel 3 opens this course at its level 3 resource', () => {
      expect(run({ startLevel: '3' }).identifier).toBe('quiz-3')
    })

    it('[negative] no startLevel starts from the course, as before', () => {
      expect(run({}).identifier).toBe('do_en')
    })

    it('[negative] startLevel 1 starts from the course', () => {
      expect(run({ startLevel: 1 }).identifier).toBe('do_en')
    })

    it('[negative] a startLevel with no matching child falls back to the course', () => {
      guard.eventData = { contentId: 'do_en', startLevel: 9 }
      guard.content = { identifier: 'do_en', children: [level(1)] }
      mockContentSvc.getFirstChildInHierarchy.mockClear()
      guard['startFromFirstResource']('b1')
      expect(mockContentSvc.getFirstChildInHierarchy.mock.calls[0][0].identifier).toBe('do_en')
    })
  })

  describe('first resource follows the authored index (real getFirstChildInHierarchy)', () => {
    const quiz = (id: string, index?: number) => ({
      identifier: id, index, contentType: 'Resource', mimeType: 'application/json', children: [],
    })

    const startWith = (children: any[], startLevel?: number) => {
      const servicePath = '../../../library/ws-widget/collection/src/lib/_services/widget-content.service'
      const { WidgetContentService: Real } = jest.requireActual(servicePath)
      mockContentSvc.getFirstChildInHierarchy = jest.fn(function (content: any) {
        return Real.prototype.getFirstChildInHierarchy.call(mockContentSvc, content)
      })
      guard.eventData = { contentId: 'do_course', contentType: 'Course', startLevel }
      guard.content = { identifier: 'do_course', contentType: 'Course', children }
      guard['startFromFirstResource']('b1')
      return mockContentSvc.getFirstChildInHierarchy.mock.results[0].value.identifier
    }

    it('[positive] children returned in the wrong order: navigates to the resource with index 1', () => {
      expect(startWith([quiz('l3', 3), quiz('l1', 1), quiz('l2', 2)])).toBe('l1')
    })

    it('[positive] nested units: navigates to the first resource of the lowest-index unit', () => {
      const unit = (id: string, index: number, children: any[]) => ({ identifier: id, index, contentType: 'CourseUnit', children })
      expect(startWith([unit('u2', 2, [quiz('b', 1)]), unit('u1', 1, [quiz('y', 2), quiz('x', 1)])])).toBe('x')
    })

    it('[positive] startLevel still opens the child whose index is that level, whatever the array order', () => {
      expect(startWith([quiz('l3', 3), quiz('l1', 1), quiz('l2', 2)], 2)).toBe('l2')
    })

    it('[negative] children without index keep the old first-child behaviour', () => {
      expect(startWith([quiz('first'), quiz('second')])).toBe('first')
    })
  })
})
