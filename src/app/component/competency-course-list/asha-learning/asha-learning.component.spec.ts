jest.mock('../../../../../library/ws-widget/collection/src/public-api', () => ({
  WidgetContentService: class {},
}))

import { DefaultUrlSerializer } from '@angular/router'
import { of } from 'rxjs'
import { AshaLearningComponent } from './asha-learning.component'

describe('AshaLearningComponent', () => {
  let comp: AshaLearningComponent
  let mockRouter: any
  let mockTranslate: any
  let mockContentSvc: any
  let mockLogger: any

  const buildData = (progress: any[] = [], overrides: any = {}) => ({
    competencyID: '1',
    title: 'Communication',
    contentId: 'root-course',
    lang: 'en',
    levels: [1, 2, 3, 4, 5].map(level => ({
      competencyId: 1,
      level,
      course: `course-${level}`,
    })),
    progress,
    ...overrides,
  })

  const adminProgress = [{ levelId: 1, contentType: 'admin', passFailStatus: 'Pass' }]

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined)
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    mockRouter = { navigate: jest.fn() }
    mockTranslate = {
      instant: jest.fn((key: string) => key),
      getCurrentLang: jest.fn().mockReturnValue('en'),
    }
    mockContentSvc = {
      setAshaCardData: jest.fn(),
      setAshaData: jest.fn(),
      getFilteredCourseSearchResults: jest.fn().mockReturnValue(of({ result: { content: [] } })),
    }
    mockLogger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() }
    comp = new AshaLearningComponent(mockRouter, mockTranslate, mockContentSvc, mockLogger)
    comp.ashaData = buildData()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('should create', () => {
    expect(comp).toBeTruthy()
  })

  it('ngOnInit applies the expand input', () => {
    comp.expand = true
    comp.ngOnInit()
    expect(comp.isExpanded).toBe(true)
  })

  it('ngOnChanges recomputes level style and next-level info when ashaData changes', () => {
    const styleSpy = jest.spyOn(comp, 'getLevelStyle')
    comp.ngOnChanges({ ashaData: {} } as any)
    expect(styleSpy).toHaveBeenCalled()
    expect(comp.nextLevelInfo).toEqual({ highestLevelEntries: [], label: 'START_SELF_ASSESSMENT' })
  })

  it('toggleExpand flips the expanded state', () => {
    comp.toggleExpand()
    expect(comp.isExpanded).toBe(true)
    comp.toggleExpand()
    expect(comp.isExpanded).toBe(false)
  })

  describe('isAdminGrantedProgress / getEarnedProgress', () => {
    it('is false without progress', () => {
      expect(comp.isAdminGrantedProgress()).toBe(false)
    })

    it('is true when every entry is admin granted', () => {
      comp.ashaData = buildData(adminProgress)
      expect(comp.isAdminGrantedProgress()).toBe(true)
    })

    it('is false for mixed progress and getEarnedProgress drops admin entries', () => {
      comp.ashaData = buildData([
        ...adminProgress,
        { levelId: 1, contentType: 'course', passFailStatus: 'Pass' },
      ])
      expect(comp.isAdminGrantedProgress()).toBe(false)
      expect(comp.getEarnedProgress()).toEqual([{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }])
    })
  })

  describe('getNextLevelEntriesAndLabel', () => {
    it('suggests the self assessment when there is no progress', () => {
      const result = comp.getNextLevelEntriesAndLabel(comp.ashaData)
      expect(result).toEqual({ highestLevelEntries: [], label: 'START_SELF_ASSESSMENT' })
    })

    it('suggests the self assessment when progress is admin granted', () => {
      comp.ashaData = buildData(adminProgress)
      const result = comp.getNextLevelEntriesAndLabel(comp.ashaData)
      expect(result.label).toBe('START_SELF_ASSESSMENT')
    })

    it('suggests the course after a failed self assessment', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Fail' }])
      const result = comp.getNextLevelEntriesAndLabel(comp.ashaData)
      expect(result.label).toBe('START_COURSE')
      expect(result.highestLevelEntries).toHaveLength(1)
    })

    it('suggests re-assess after a failed self assessment when the level has no mapped course', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Fail' }], { levels: [1, 2, 3, 4, 5].map(level => ({ competencyId: 1, level, course: '' })) })
      expect(comp.getNextLevelEntriesAndLabel(comp.ashaData).label).toBe('RE_ASSESS')
    })

    it('suggests re-assess when levels are missing from the data', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Fail' }], { levels: undefined })
      expect(comp.getNextLevelEntriesAndLabel(comp.ashaData).label).toBe('RE_ASSESS')
    })

    it('suggests the self assessment when the level\'s course entry has no mapped course', () => {
      comp.ashaData = buildData(
        [
          { levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Pass' },
          { levelId: 2, contentType: 'course', passFailStatus: 'Fail' },
        ],
        { levels: [{ competencyId: 1, level: 1, course: 'course-1' }, { competencyId: 1, level: 2, course: '' }] }
      )
      expect(comp.getNextLevelEntriesAndLabel(comp.ashaData).label).toBe('START_SELF_ASSESSMENT')
    })

    it('suggests the self assessment for a course entry when the competency has no levels', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Fail' }], { levels: [] })
      expect(comp.getNextLevelEntriesAndLabel(comp.ashaData).label).toBe('START_SELF_ASSESSMENT')
    })

    it('falls back to the highest completed level after a passed self assessment', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Pass' }])
      const result = comp.getNextLevelEntriesAndLabel(comp.ashaData)
      expect(result.label).toBe('START_SELF_ASSESSMENT')
    })

    it('suggests the course when the next incomplete level holds a course entry', () => {
      comp.ashaData = buildData([
        { levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Pass' },
        { levelId: 2, contentType: 'course', passFailStatus: 'Fail' },
      ])
      const result = comp.getNextLevelEntriesAndLabel(comp.ashaData)
      expect(result.label).toBe('START_COURSE')
    })
  })

  describe('levels in the self-assessment query params', () => {
    // Round-trips through Angular's real URL serializer, which is what destroyed the array before.
    const throughUrl = (queryParams: any) => {
      const serializer = new DefaultUrlSerializer()
      const tree = serializer.parse('/app/user/self-assessment')
      tree.queryParams = queryParams
      return serializer.parse(serializer.serialize(tree)).queryParams
    }

    it('keeps every level object (with its course) intact after navigation and read-back', () => {
      const data = buildData([], { levels: [1, 2, 3].map(level => ({ competencyId: 7, level, course: [{ lang: 'en', id: `do_${level}` }] })) })
      const original = JSON.parse(JSON.stringify(data.levels))
      comp.ashaData = data
      comp.startSelfAssesment(data, { stopPropagation: jest.fn() } as any)
      const sent = mockRouter.navigate.mock.calls[0][1].queryParams
      expect(typeof sent.levels).toBe('string')
      const readBack = throughUrl(sent).levels
      expect(JSON.parse(readBack)).toEqual(original)
      expect(readBack).not.toContain('[object Object]')
    })

    it('does not mutate the original data', () => {
      const data = buildData()
      comp.startSelfAssesment(data, { stopPropagation: jest.fn() } as any)
      expect(Array.isArray(data.levels)).toBe(true)
      expect(data.levels[0]).toEqual({ competencyId: 1, level: 1, course: 'course-1' })
    })

    it('does not double-encode an already stringified levels value or invent one when absent', () => {
      expect(comp.selfAssessmentQueryParams({ levels: '[{"level":1}]' }).levels).toBe('[{"level":1}]')
      expect('levels' in comp.selfAssessmentQueryParams({ competencyID: '1' })).toBe(false)
    })
  })

  describe('startSelfAssesment', () => {
    const makeEvent = () => ({ stopPropagation: jest.fn() }) as any

    it('stores the card data and stops event propagation', () => {
      const event = makeEvent()
      const data = buildData()
      comp.ashaData = data
      comp.startSelfAssesment(data, event)
      expect(event.stopPropagation).toHaveBeenCalled()
      expect(mockContentSvc.setAshaCardData).toHaveBeenCalledWith(data)
    })

    it('navigates to the self assessment when progress is admin granted', () => {
      const data = buildData(adminProgress)
      comp.ashaData = data
      comp.startSelfAssesment(data, makeEvent())
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/app/user/self-assessment'], { queryParams: { ...data, levels: JSON.stringify(data.levels) } })
    })

    it('navigates to the self assessment when there is no progress', () => {
      const data = buildData()
      comp.startSelfAssesment(data, makeEvent())
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/app/user/self-assessment'], { queryParams: { ...data, levels: JSON.stringify(data.levels) } })
    })

    it('navigates to the self assessment after a passed assessment with no course progress', () => {
      const data = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Pass' }])
      comp.ashaData = data
      comp.startSelfAssesment(data, makeEvent())
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/app/user/self-assessment'], { queryParams: { ...data, levels: JSON.stringify(data.levels) } })
    })

    it('fetches and navigates to the next incomplete level course after a passed course', () => {
      mockContentSvc.getFilteredCourseSearchResults.mockReturnValue(of({
        result: { content: [{ identifier: 'course-2', batches: [{ batchId: 'b2' }] }] },
      }))
      const data = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }])
      comp.ashaData = data
      comp.startSelfAssesment(data, makeEvent())
      expect(comp.btnName).toBe('Continue')
      expect(mockContentSvc.getFilteredCourseSearchResults).toHaveBeenCalledWith('course-2')
      expect(mockContentSvc.setAshaData).toHaveBeenCalledWith(expect.objectContaining({
        isAsha: true,
        batchid: 'b2',
        contentid: 'course-2',
        competencylevel: 2,
        competencyid: '1',
        competencyName: 'Communication',
      }))
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/app/toc/course-2/overview'], {
        queryParams: {
          primaryCategory: 'Course',
          batchId: 'b2',
          competencyid: '1',
          levelId: 2,
          courseid: 'root-course',
          isAsha: true,
        },
      })
    })

    it('does nothing when every level is already cleared', () => {
      const data = buildData([1, 2, 3, 4, 5].map(level => ({
        levelId: level, contentType: 'course', passFailStatus: 'Pass',
      })))
      comp.ashaData = data
      comp.startSelfAssesment(data, makeEvent())
      expect(mockContentSvc.getFilteredCourseSearchResults).not.toHaveBeenCalled()
      expect(mockRouter.navigate).not.toHaveBeenCalled()
    })

    it('goes to the self assessment instead of searching when no course maps to the level', () => {
      const data = buildData(
        [{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }],
        {
          levels: [
            { competencyId: 1, level: 1, course: 'course-1' },
            { competencyId: 1, level: 2, course: null },
          ],
        }
      )
      comp.ashaData = data
      comp.startSelfAssesment(data, makeEvent())
      expect(mockContentSvc.getFilteredCourseSearchResults).not.toHaveBeenCalled()
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/app/user/self-assessment'], { queryParams: { ...data, levels: JSON.stringify(data.levels) } })
    })

    it('goes to the self assessment for a competency with no levels at all', () => {
      const data = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }], { levels: [] })
      comp.ashaData = data
      comp.startSelfAssesment(data, makeEvent())
      expect(mockContentSvc.getFilteredCourseSearchResults).not.toHaveBeenCalled()
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/app/user/self-assessment'],
        { queryParams: { ...data, levels: JSON.stringify(data.levels), startLevel: 2 } }
      )
    })
  })

  describe('self-assessment start level (no-levels competency)', () => {
    const sa = (levelId: number, passFailStatus = 'Pass', contentType = 'selfAssessment') => ({ levelId, contentType, passFailStatus })

    it('[positive] levels 1 and 2 passed -> resume at level 3', () => {
      expect(comp.getSelfAssessmentStartLevel({ levels: [], progress: [sa(1), sa(2)] })).toBe(3)
    })

    it('[positive] first unpassed level, not the highest passed + 1', () => {
      expect(comp.getSelfAssessmentStartLevel({ levels: [], progress: [sa(1), sa(3)] })).toBe(2)
    })

    it('[negative] a failed level is not passed', () => {
      expect(comp.getSelfAssessmentStartLevel({ levels: [], progress: [sa(1), sa(2, 'Fail')] })).toBe(2)
    })

    it('[negative] admin-granted rows do not move the start level', () => {
      expect(comp.getSelfAssessmentStartLevel({ levels: [], progress: [sa(1, 'Pass', 'admin')] })).toBe(1)
    })

    it('[negative] no progress or every level passed -> 1', () => {
      expect(comp.getSelfAssessmentStartLevel({ levels: [], progress: [] })).toBe(1)
      expect(comp.getSelfAssessmentStartLevel({ levels: [], progress: [1, 2, 3, 4, 5].map(l => sa(l)) })).toBe(1)
    })

    it('[negative] a competency with mapped levels is unchanged (BNRC)', () => {
      expect(comp.getSelfAssessmentStartLevel({ levels: [{ level: 1 }], progress: [sa(1), sa(2)] })).toBe(1)
    })

    it('[positive] query params carry startLevel only when it is above 1', () => {
      expect(comp.selfAssessmentQueryParams({ levels: [], progress: [sa(1), sa(2)] }).startLevel).toBe(3)
      expect(comp.selfAssessmentQueryParams({ levels: [], progress: [] }).startLevel).toBeUndefined()
      expect(comp.selfAssessmentQueryParams({ levels: [{ level: 1 }], progress: [sa(1)] }).startLevel).toBeUndefined()
    })
  })

  describe('getCourseId', () => {
    it('returns the course id matching the competency, level, and language', () => {
      expect(comp.getCourseId('1', '3', comp.ashaData)).toBe('course-3')
    })

    it('returns the course id regardless of ashaData language', () => {
      mockTranslate.getCurrentLang.mockReturnValue('hi')
      const data = buildData([], { lang: undefined })
      expect(comp.getCourseId('1', '3', data)).toBe('course-3')
    })

    it('resolves a V1 [{ lang, id }] course array by language, null when the language has no entry', () => {
      const data = buildData([], {
        lang: 'hi',
        levels: [{ competencyId: 1, level: 1, course: [{ lang: 'en', id: 'c-en' }, { lang: 'hi', id: 'c-hi' }] }],
      })
      expect(comp.getCourseId('1', '1', data)).toBe('c-hi')
      expect(comp.getCourseId('1', '1', { ...data, lang: 'ta' })).toBeNull()
    })

    it('returns null for an empty course array, empty course or missing levels', () => {
      const data = buildData([], { levels: [{ competencyId: 1, level: 1, course: [] }, { competencyId: 1, level: 2, course: '' }] })
      expect(comp.getCourseId('1', '1', data)).toBeNull()
      expect(comp.getCourseId('1', '2', data)).toBeNull()
      expect(comp.getCourseId('1', '1', { levels: undefined })).toBeNull()
    })

    it('returns null when nothing matches', () => {
      expect(comp.getCourseId('99', '3', comp.ashaData)).toBeNull()
    })
  })

  describe('getNavigationData', () => {
    it('prefers content matching both course id and language', () => {
      const res = [
        { identifier: 'other', lang: 'en' },
        { identifier: 'course-2', lang: 'en' },
      ]
      expect(comp.getNavigationData(res, 2)).toEqual({ identifier: 'course-2', lang: 'en' })
    })

    it('falls back to a course id match alone', () => {
      const res = [{ identifier: 'course-2', lang: 'ta' }]
      expect(comp.getNavigationData(res, 2)).toEqual({ identifier: 'course-2', lang: 'ta' })
    })

    it('returns null when ashaData is missing', () => {
      comp.ashaData = undefined
      expect(comp.getNavigationData([{ identifier: 'course-2' }], 2)).toBeNull()
    })

    it('returns undefined when nothing matches', () => {
      expect(comp.getNavigationData([{ identifier: 'other', lang: 'en' }], 2)).toBeUndefined()
    })
  })

  describe('getCompletionPercentage', () => {
    it('returns 0 and keeps the button for admin granted progress', () => {
      comp.ashaData = buildData(adminProgress)
      expect(comp.getCompletionPercentage()).toBe(0)
      expect(comp.showBtn).toBe(true)
    })

    it('returns 0 and keeps the button when there is no progress', () => {
      expect(comp.getCompletionPercentage()).toBe(0)
      expect(comp.showBtn).toBe(true)
    })

    it('returns the pass percentage across five levels', () => {
      comp.ashaData = buildData([
        { levelId: 1, contentType: 'course', passFailStatus: 'Pass' },
        { levelId: 2, contentType: 'course', passFailStatus: 'Pass' },
        { levelId: 3, contentType: 'course', passFailStatus: 'Fail' },
      ])
      expect(comp.getCompletionPercentage()).toBe(40)
      expect(comp.showBtn).toBe(true)
    })

    it('hides the button at 100 percent', () => {
      comp.ashaData = buildData([1, 2, 3, 4, 5].map(level => ({
        levelId: level, contentType: 'course', passFailStatus: 'Pass',
      })))
      expect(comp.getCompletionPercentage()).toBe(100)
      expect(comp.showBtn).toBe(false)
    })
  })

  describe('getLevelStyle', () => {
    it('resets everything for admin granted progress', () => {
      comp.ashaData = buildData(adminProgress)
      comp.getLevelStyle()
      expect(comp.completedLevels).toEqual([])
      expect(comp.failedLevels).toEqual([])
      expect(comp.currentLevel).toBe(0)
    })

    it('maps pass and fail entries and points at the next level', () => {
      comp.ashaData = buildData([
        { levelId: 1, contentType: 'course', passFailStatus: 'Pass' },
        { levelId: 2, contentType: 'course', passFailStatus: 'Pass' },
        { levelId: 3, contentType: 'course', passFailStatus: 'Fail' },
      ])
      comp.getLevelStyle()
      expect(comp.completedLevels).toEqual([1, 2])
      expect(comp.failedLevels).toEqual([3])
      expect(comp.currentLevel).toBe(2)
    })

    it('sets currentLevel to the total when every level is complete', () => {
      comp.ashaData = buildData([1, 2, 3, 4, 5].map(level => ({
        levelId: level, contentType: 'course', passFailStatus: 'Pass',
      })))
      comp.getLevelStyle()
      expect(comp.currentLevel).toBe(5)
    })
  })

  describe('getLevelNote', () => {
    it('returns the default note without progress', () => {
      expect(comp.getLevelNote()).toBe('LEVEL_NOTE')
    })

    it('returns the default note for admin granted progress', () => {
      comp.ashaData = buildData(adminProgress)
      expect(comp.getLevelNote()).toBe('LEVEL_NOTE')
    })

    it('congratulates when every level is passed', () => {
      comp.ashaData = buildData([1, 2, 3, 4, 5].map(level => ({
        levelId: level, contentType: 'course', passFailStatus: 'Pass',
      })))
      expect(comp.getLevelNote()).toBe('YOU_CLEAR_ALL_LEVELS')
      expect(mockTranslate.instant).toHaveBeenCalledWith('YOU_CLEAR_ALL_LEVELS')
    })

    it('asks to clear the course after a failed course', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Fail' }])
      expect(comp.getLevelNote()).toBe('NOTE_CLEAR_COURSE')
      expect(mockTranslate.instant).toHaveBeenCalledWith('NOTE_CLEAR_COURSE', { nextLevel: 1 })
    })

    it('asks to clear the assessment after a failed assessment', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Fail' }])
      expect(comp.getLevelNote()).toBe('NOTE_CLEAR_ASSESSMENT')
    })

    it('asks to retry the assessment when the failed level has no mapped course', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Fail' }], { levels: [1, 2, 3, 4, 5].map(level => ({ competencyId: 1, level, course: '' })) })
      expect(comp.getLevelNote()).toBe('NOTE_RETRY_ASSESSMENT')
      expect(mockTranslate.instant).toHaveBeenCalledWith('NOTE_RETRY_ASSESSMENT', { nextLevel: 1 })
    })

    // Only a later level has progress, so no entry exists for level 1: the open level 1 has its own course,
    // so the note points at it (not at "completed + 1", and not at a hardcoded level).
    it('points at the open level 1 course when only level 3 was passed and level 1 has a mapped course', () => {
      comp.ashaData = buildData([{ levelId: 3, contentType: 'course', passFailStatus: 'Pass' }])
      expect(comp.getLevelNote()).toBe('COMPLETE_LEVEL_COURSE')
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_COURSE', { nextLevel: 1 })
    })

    it('describes the open level (what Start acts on) when it has no mapped course, not a higher passed level', () => {
      comp.ashaData = buildData(
        [{ levelId: 3, contentType: 'course', passFailStatus: 'Pass' }],
        { levels: [1, 2, 3, 4, 5].map(level => ({ competencyId: 1, level, course: level === 3 ? 'course-3' : '' })) }
      )
      expect(comp.getLevelNote()).toBe('CLEAR_LEVEL_ASSESSMENT')
      expect(mockTranslate.instant).toHaveBeenCalledWith('CLEAR_LEVEL_ASSESSMENT', { nextLevel: 1 })
    })

    it('points at the next level after a passed course', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }])
      expect(comp.getLevelNote()).toBe('COMPLETE_LEVEL_COURSE')
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_COURSE', { nextLevel: 2 })
    })

    it('keeps the course-completion note for a passed course entry that has a mapped course', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }])
      expect(comp.getLevelNote()).toBe('COMPLETE_LEVEL_COURSE')
    })

    it('uses the assessment-completion note for a passed course entry with no mapped course', () => {
      comp.ashaData = buildData(
        [{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }],
        { levels: [{ competencyId: 1, level: 1, course: null }] }
      )
      expect(comp.getLevelNote()).toBe('COMPLETE_LEVEL_ASSESSMENT')
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_ASSESSMENT', { nextLevel: 2 })
    })

    it('uses the assessment-completion note when no level entry matches the progress level', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }], { levels: [] })
      expect(comp.getLevelNote()).toBe('COMPLETE_LEVEL_ASSESSMENT')
    })

    it('points at the next level after a passed assessment', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Pass' }])
      expect(comp.getLevelNote()).toBe('COMPLETE_LEVEL_ASSESSMENT')
    })
  })

  // Levels with a course only on the listed level numbers (the rest have none).
  const levelsWithCourses = (courseLevels: number[]) => [1, 2, 3, 4, 5].map(level => ({
    competencyId: 1, level, course: courseLevels.includes(level) ? `course-${level}` : '',
  }))
  const mockCourseSearch = () => mockContentSvc.getFilteredCourseSearchResults.mockReturnValue(of({
    result: { content: [{ identifier: 'found', batches: [{ batchId: 'b1' }] }] },
  }))
  const clickStart = () => comp.startSelfAssesment(comp.ashaData, { stopPropagation: jest.fn() } as any)

  describe('failed assessment note carries the level', () => {
    it('[positive] NOTE_RETRY_ASSESSMENT names the failed level when it has no mapped course', () => {
      comp.ashaData = buildData(
        [{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Fail' }],
        { levels: levelsWithCourses([2, 3, 4, 5]) }
      )
      expect(comp.getLevelNote()).toBe('NOTE_RETRY_ASSESSMENT')
      expect(mockTranslate.instant).toHaveBeenCalledWith('NOTE_RETRY_ASSESSMENT', { nextLevel: 1 })
    })

    it('[positive] reflects a different failed level number (not hardcoded to 1)', () => {
      comp.ashaData = buildData(
        [
          { levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Pass' },
          { levelId: 2, contentType: 'selfAssessment', passFailStatus: 'Fail' },
        ],
        { levels: levelsWithCourses([1, 3, 4, 5]) }
      )
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('NOTE_RETRY_ASSESSMENT', { nextLevel: 2 })
    })

    it('[negative] keeps NOTE_CLEAR_ASSESSMENT when the failed level has a mapped course', () => {
      comp.ashaData = buildData([{ levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Fail' }])
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('NOTE_CLEAR_ASSESSMENT', { nextLevel: 1 })
    })
  })

  describe('levels completed out of order', () => {
    it('[positive] only level 2 passed: the note points at the open level 1 course, not level 3', () => {
      comp.ashaData = buildData([{ levelId: 2, contentType: 'course', passFailStatus: 'Pass' }])
      expect(comp.getLevelNote()).toBe('COMPLETE_LEVEL_COURSE')
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_COURSE', { nextLevel: 1 })
    })

    it('[positive] only level 2 passed: Start opens the level 1 course', () => {
      mockCourseSearch()
      comp.ashaData = buildData([{ levelId: 2, contentType: 'course', passFailStatus: 'Pass' }])
      clickStart()
      expect(mockContentSvc.getFilteredCourseSearchResults).toHaveBeenCalledWith('course-1')
    })

    it('[positive] levels 2 and 4 passed, level 1 open -> still level 1', () => {
      comp.ashaData = buildData([
        { levelId: 2, contentType: 'course', passFailStatus: 'Pass' },
        { levelId: 4, contentType: 'course', passFailStatus: 'Pass' },
      ])
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_COURSE', { nextLevel: 1 })
    })

    it('[negative] only level 5 passed does not claim every level is cleared', () => {
      comp.ashaData = buildData(
        [{ levelId: 5, contentType: 'course', passFailStatus: 'Pass', completionpercentage: 100 }],
        { levels: levelsWithCourses([5]) }
      )
      comp.getLevelNote()
      expect(mockTranslate.instant).not.toHaveBeenCalledWith('YOU_CLEAR_ALL_LEVELS')
      expect(mockTranslate.instant).toHaveBeenCalledWith('CLEAR_LEVEL_ASSESSMENT', { nextLevel: 1 })
    })

    it('[negative] levels 3 and 5 passed (no course on level 1): note describes open level 1, as Start does', () => {
      comp.ashaData = buildData(
        [
          { levelId: 3, contentType: 'course', passFailStatus: 'Pass' },
          { levelId: 5, contentType: 'course', passFailStatus: 'Pass', completionpercentage: 100 },
        ],
        { levels: levelsWithCourses([3, 4, 5]) }
      )
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('CLEAR_LEVEL_ASSESSMENT', { nextLevel: 1 })
      expect(mockTranslate.instant).not.toHaveBeenCalledWith('YOU_CLEAR_ALL_LEVELS')
    })

    it('[negative] no course on the open level 1: Start opens the self-assessment, the label stays', () => {
      comp.ashaData = buildData(
        [{ levelId: 2, contentType: 'course', passFailStatus: 'Pass' }],
        { levels: levelsWithCourses([2, 3, 4, 5]) }
      )
      clickStart()
      expect(mockContentSvc.getFilteredCourseSearchResults).not.toHaveBeenCalled()
      expect(mockRouter.navigate.mock.calls[0][0]).toEqual(['/app/user/self-assessment'])
    })

    it('[negative] in order: level 1 course passed -> level 2 course (note and Start unchanged)', () => {
      mockCourseSearch()
      comp.ashaData = buildData([{ levelId: 1, contentType: 'course', passFailStatus: 'Pass' }])
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_COURSE', { nextLevel: 2 })
      clickStart()
      expect(mockContentSvc.getFilteredCourseSearchResults).toHaveBeenCalledWith('course-2')
    })

    it('[negative] levels 1 and 3 passed, level 2 open -> level 2 (closest lower passed level + 1)', () => {
      mockCourseSearch()
      comp.ashaData = buildData([
        { levelId: 1, contentType: 'course', passFailStatus: 'Pass' },
        { levelId: 3, contentType: 'course', passFailStatus: 'Pass' },
      ])
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_COURSE', { nextLevel: 2 })
      clickStart()
      expect(mockContentSvc.getFilteredCourseSearchResults).toHaveBeenCalledWith('course-2')
    })

    it('[negative] the open level has its own failed course row -> unchanged (that level)', () => {
      comp.ashaData = buildData([
        { levelId: 1, contentType: 'course', passFailStatus: 'Fail' },
        { levelId: 2, contentType: 'course', passFailStatus: 'Pass' },
      ])
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('NOTE_CLEAR_COURSE', { nextLevel: 1 })
    })
  })

  describe('PPH: level 1 passed by self-assessment, level 4 by course, level 2 open with a course', () => {
    const pph = [
      { levelId: 1, contentType: 'selfAssessment', passFailStatus: 'Pass' },
      { levelId: 4, contentType: 'course', passFailStatus: 'Pass' },
    ]

    it('[positive] Start Course opens the level 2 course (not the self-assessment)', () => {
      mockCourseSearch()
      comp.ashaData = buildData(pph)
      clickStart()
      expect(mockContentSvc.getFilteredCourseSearchResults).toHaveBeenCalledWith('course-2')
    })

    it('[positive] label is START_COURSE and the note says to complete the level 2 course', () => {
      comp.ashaData = buildData(pph)
      expect(comp.getSkippedLevelWithCourse()).toBe(2)
      expect(comp.getNextLevelEntriesAndLabel(comp.ashaData).label).toBe('START_COURSE')
      comp.getLevelNote()
      expect(mockTranslate.instant).toHaveBeenCalledWith('COMPLETE_LEVEL_COURSE', { nextLevel: 2 })
    })

    it('[negative] in order: only level 1 passed by self-assessment -> still the self-assessment', () => {
      comp.ashaData = buildData([pph[0]])
      expect(comp.getSkippedLevelWithCourse()).toBeNull()
      expect(comp.getNextLevelEntriesAndLabel(comp.ashaData).label).toBe('START_SELF_ASSESSMENT')
      clickStart()
      expect(mockRouter.navigate.mock.calls[0][0]).toEqual(['/app/user/self-assessment'])
    })

    it('[negative] the higher level was passed by self-assessment, not a course -> no skipped level', () => {
      comp.ashaData = buildData([pph[0], { levelId: 4, contentType: 'selfAssessment', passFailStatus: 'Pass' }])
      expect(comp.getSkippedLevelWithCourse()).toBeNull()
    })

    it('[negative] level 2 has no course mapped -> existing behaviour (self-assessment on click)', () => {
      comp.ashaData = buildData(pph, { levels: levelsWithCourses([1, 3, 4, 5]) })
      expect(comp.getSkippedLevelWithCourse()).toBeNull()
      clickStart()
      expect(mockContentSvc.getFilteredCourseSearchResults).not.toHaveBeenCalled()
      expect(mockRouter.navigate.mock.calls[0][0]).toEqual(['/app/user/self-assessment'])
    })

    it('[negative] anm_meghalaya (no levels at all) with the same progress keeps the self-assessment flow', () => {
      comp.ashaData = buildData(pph, { levels: [] })
      expect(comp.getSkippedLevelWithCourse()).toBeNull()
      clickStart()
      expect(mockRouter.navigate.mock.calls[0][0]).toEqual(['/app/user/self-assessment'])
    })

    it('[negative] level 2 already has its own progress (failed assessment) -> existing behaviour', () => {
      mockCourseSearch()
      comp.ashaData = buildData([...pph, { levelId: 2, contentType: 'selfAssessment', passFailStatus: 'Fail' }])
      expect(comp.getSkippedLevelWithCourse()).toBeNull()
      clickStart()
      expect(mockContentSvc.getFilteredCourseSearchResults).toHaveBeenCalledWith('course-2')
    })
  })
})
