import { Injectable } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { forkJoin, Observable, of } from 'rxjs'
import { catchError, map } from 'rxjs/operators'
import { API_END_POINTS } from 'src/app/constants/apiConstants'
import _ from 'lodash-es'
import { PlaylistService } from 'src/app/services/playlist.service'
import { parseCompetencies } from '@ws/app/src/lib/routes/app-toc/utils/competency.util'
import { ConfigService as CompetencyConfigService } from 'src/app/routes/competency/services/config.service'
import {
  CompetencyInfo,
  CompetencyLevel,
  Course,
  SearchResult,
  ProgressRecord,
  CompetencyCourse,
  AshaDataResponse,
  AshaProgress,
  Role,
} from './mobile-dashboard.model'

@Injectable({ providedIn: 'root' })
export class MobileDashboardService {

  constructor(
    private readonly http: HttpClient,
    private readonly playlistService: PlaylistService,
    private readonly competencyConfigService: CompetencyConfigService,
  ) { }

  getCompetencyInfo(
    competencyHomeData: Role[],
    _rootOrgId: string,
    designation: string,
    playlistConfigId?: string
  ): CompetencyInfo | null {
    const item = competencyHomeData.find(p => p.playlistId === playlistConfigId)
    if (!item) return null

    const rolesInPlaylist: string[] = (item.role || []).map((r: string) => r.toLowerCase())
    const isUserDesignationInRoles = rolesInPlaylist.includes(designation.toLowerCase())
    if (!isUserDesignationInRoles) return null

    const rawCompetencies: any[] = item.dataSource?.payload || item?.payload || []
    if (!rawCompetencies.length) return null
    const competencies = rawCompetencies
      .map(raw => this.normalizeCompetency(raw, item.language))
      .filter((c): c is { id: any, name: any, levels: any[] } => !!c)
    if (!competencies.length) return null

    const competencyIds: string[] = _.flatMap(competencies, compObj => compObj.id)
    const competencyLevels: any[] = competencies.flatMap((compObj: any) => {
      return compObj.levels.map((l: any) => ({
        competencyId: compObj.id,
        // The level keeps its OWN name; the competency name is carried separately
        // (competencyName) only so the card title can be derived, then stripped.
        name: l.name || l.levelName,
        competencyName: compObj.name,
        level: l.level,
        levelName: l.name || l.levelName,
        description: l.description,
        course: l.course || '',
      }))
    })

    return {
      competencyIds,
      competencyLevels,
      competencies: competencies.map(c => ({ id: c.id, name: c.name })),
      isUserDesignationInRoles,
    }
  }

  private normalizeCompetency(raw: any, lang?: string): { id: any, name: any, levels: any[] } | null {
    if (!raw || typeof raw !== 'object') return null

    if (Array.isArray(raw.levels)) {
      return {
        id: raw.id,
        name: raw.name,
        levels: raw.levels.map((l: any) => ({
          name: l.name,
          levelName: l.name,
          level: l.level,
          description: l.description,
          course: l.courseId,
        })),
      }
    }

    const inner = raw.additionalProperties ? raw : Object.values(raw)[0] as any
    const levelDescs: any[] = inner?.additionalProperties?.competencyLevelDescription
    if (!inner?.id || !Array.isArray(levelDescs)) return null

    return {
      id: inner.id,
      name: inner.name,
      levels: levelDescs.map((l: any) => {
        const courses: any[] = Array.isArray(l.course) ? l.course : []
        const matched = courses.find((c: any) => c?.lang === lang) || courses[0]
        return {
          name: l.name,
          levelName: l.name || l.levelName,
          level: l.level,
          description: l.description,
          course: matched?.id,
        }
      }),
    }
  }

  getAshaData(
    lang: string,
    competencyLevels: CompetencyLevel[],
    competencyIds: string[],
    userId: string,
    competencies: { id: any, name: any }[] = []
  ): Observable<AshaDataResponse> {
    const empty: AshaDataResponse = { ashaData: [], completedCourses: [], inProgressCourses: [] }

    // Only "no competencies at all" is empty. A competency whose levels are empty has no course
    // mapped (self-assessment only) and still gets a card.
    if (!competencyIds.length) return of(empty)

    // Build all competencies from playlist — guarantees count stays at 16.
    // Seed from the competency list first so levelless competencies get a card too.
    const competencyMap = new Map<string, CompetencyCourse>()
    for (const comp of competencies) {
      competencyMap.set(String(comp.id), {
        title: comp.name,
        competencyID: String(comp.id),
        contentId: '',
        batchId: '',
        isAsha: 'true',
        levels: [],
      })
    }
    for (const level of competencyLevels) {
      const key = String(level.competencyId)
      if (competencyMap.has(key) && !competencyMap.get(key).title) {
        competencyMap.get(key).title = level.competencyName || level.name
      }
      if (!competencyMap.has(key)) {
        competencyMap.set(key, {
          title: level.competencyName || level.name,
          competencyID: String(level.competencyId),
          contentId: level.course || '',
          batchId: '',
          isAsha: 'true',
          levels: [],
        })
      }
      // Strip the helper competencyName so card levels keep only their own fields.
      const cleanLevel = { ...level }
      delete cleanLevel.competencyName
      competencyMap.get(key).levels.push(cleanLevel)
    }

    // The Learning Plan follows the playlist sequence; competencyIds is in playlist order.
    competencyIds.forEach((id, index) => {
      const card = competencyMap.get(String(id))
      if (card) card.playlistOrder = index
    })

    const courses = Array.from(competencyMap.values())
    if (!courses.length) return of(empty)

    const searchPayload = {
      request: {
        filters: {
          primaryCategory: ['Course'],
          contentType: ['Course'],
          status: ['Live'],
          competency: [true],
          lang,
        },
      },
      sort: [{ lastUpdatedOn: 'desc' }],
    }

    // Passbook entries and self-assessment progress keep the course id of the language they were taken in,
    // but the search above only returns the current language. One extra search without the language filter
    // supplies the other languages' ids — only when something needs them (flag on, or a no-levels card), so
    // orgs with levels send nothing new.
    const needsAllLanguages = this.isPassbookDoIdsEnabled() || courses.some(c => !c.levels?.length)
    const allLanguagesPayload = {
      ...searchPayload,
      // Explicit limit + only the fields used here, so the extra languages/versions are not cut off by the
      // default page size.
      request: {
        filters: _.omit(searchPayload.request.filters, 'lang'),
        fields: ['identifier', 'lang', 'competencies_v1'],
        limit: 500,
      },
    }

    return forkJoin({
      allLanguagesResult: needsAllLanguages
        ? this.http.post<SearchResult>(API_END_POINTS.SEARCH_V7PUBLIC, allLanguagesPayload).pipe(catchError(() => of(null)))
        : of(null),
      searchResult: this.http.post<SearchResult>(API_END_POINTS.SEARCH_V7PUBLIC, searchPayload).pipe(catchError(() => of(null))),
      progress: this.http.get<{ data: ProgressRecord[] }>(API_END_POINTS.GET_ASHA_PROGRESS(userId)).pipe(catchError(() => of(null))),
    }).pipe(
      map(({ allLanguagesResult, searchResult, progress }) => {
        // Enrich titles from search results — never reduces count
        const rawCourses: any[] = searchResult?.result?.content || searchResult?.content || []
        const allLanguageCourses: any[] = allLanguagesResult?.result?.content || allLanguagesResult?.content || []
        this.syncPassbookDoIds([...rawCourses, ...allLanguageCourses])
        const courseIdsByCompetency = this.collectCourseIdsByCompetency(
          allLanguageCourses.length ? allLanguageCourses : rawCourses
        )
        const named = rawCourses.length
          ? this.getFormattedCompetencyCoursesWithFilter(rawCourses, competencyLevels, competencyIds)
          : []

        if (named.length > 0) {
          const levelless = new Set<string>()
          named.forEach((n: any) => {
            const key = String(n.competencyID)
            if (competencyMap.has(key)) {
              const existing = competencyMap.get(key)
              // A no-levels card takes the FIRST (newest) course of its competency — the same one
              // collectCourseIdsByCompetency() picks — so the card and its self-assessment ids agree.
              if (!existing.levels?.length) {
                if (levelless.has(key)) return
                levelless.add(key)
              }
              competencyMap.set(key, {
                ...existing,
                ...n,
                competencyID: existing.competencyID,
                levels: existing.levels,
              })
            }
          })
          const enrichedCourses = this.withSelfAssessmentCourseIds(
            Array.from(competencyMap.values()),
            courseIdsByCompetency
          )
          const withProgress = this.mergeProgressData(enrichedCourses, progress?.data || [])
          return this.setCoursesState(withProgress)
        }

        return empty
      }),
      catchError(() => {
        const withProgress = this.mergeProgressData(courses, [])
        return of(this.setCoursesState(withProgress))
      })
    )
  }

  // Gated by orgData.passbookConfig.enablePassbookDoIds from the form config: when on, the competency
  // library's passbook is limited to the content found by this competency search. Off, unset, or form
  // config not loaded yet (orgDetails() is '') -> [], i.e. the library shows everything.
  private isPassbookDoIdsEnabled(): boolean {
    return !!_.get(this.playlistService.orgDetails(), 'passbookConfig.enablePassbookDoIds')
  }

  // `courses` is the current-language search plus the all-language search, so a self-assessment taken in
  // another language stays visible in the passbook. The config service adds to the stored list; [] still
  // clears it (flag off).
  private syncPassbookDoIds(courses: any[]): void {
    const ids = this.isPassbookDoIdsEnabled() ? _.uniq(_.map(courses, 'identifier').filter(Boolean)) : []
    this.competencyConfigService.setPassbookDoIds(ids)
  }

  // competencyId -> the card course of that competency in each language. Per language only the FIRST course
  // tagged with a competency is taken (the search is newest-first and the card uses the first match), so
  // another course self-tagged with the same competency never counts as the card's.
  private collectCourseIdsByCompetency(courses: any[]): Map<string, string[]> {
    const byCompetency = new Map<string, string[]>()
    const seen = new Set<string>()
    for (const course of courses || []) {
      const identifier = course?.identifier
      const competencyId = parseCompetencies(course?.competencies_v1)[0]?.competencyId
      if (typeof identifier !== 'string' || !identifier || competencyId === undefined || competencyId === null) continue
      const key = String(competencyId)
      const langKey = `${course.lang || course.language || ''}|${key}`
      if (seen.has(langKey)) continue
      seen.add(langKey)
      byCompetency.set(key, _.uniq([...(byCompetency.get(key) || []), identifier]))
    }
    return byCompetency
  }

  private withSelfAssessmentCourseIds(cards: CompetencyCourse[], idsByCompetency: Map<string, string[]>): CompetencyCourse[] {
    return cards.map(card => {
      const ids = idsByCompetency.get(String(card.competencyID))
      return ids?.length
        ? { ...card, selfAssessmentCourseIds: _.uniq([card.contentId, ...ids].filter(Boolean)) }
        : card
    })
  }

  private getFormattedCompetencyCoursesWithFilter(
    courses: Course[],
    competencyLevels: CompetencyLevel[],
    competencyIds: string[]
  ): CompetencyCourse[] {
    const uniqueIds = competencyIds.map(String)
    return courses
      .map(course => {
        const matchedLevel = competencyLevels.find(l =>
          (l.course == course.identifier)
        )
        let competencyID = matchedLevel?.competencyId
        if (competencyID === undefined || competencyID === null) {
          competencyID = parseCompetencies(course.competencies_v1)[0]?.competencyId
        }
        if (competencyID === undefined || competencyID === null || !uniqueIds.includes(String(competencyID))) {
          return null
        }
        const levels = competencyLevels.filter(l => String(l.competencyId) === String(competencyID))
        const batchId = course.batches?.[0]?.batchId || ''
        return {
          title: course.name,
          contentId: course.identifier,
          contentType: course.contentType,
          subTitle: course.subTitle || '',
          description: course.description || '',
          creator: course.creator || '',
          duration: course.duration || 0,
          batchId,
          thumbnail: course.posterImage || course.appIcon || '',
          childContent: (course.childNodes || course.children || []).length,
          competencyID,
          levels,
          lang: course.lang || course.language,
          isAsha: 'true',
        }
      })
      .filter(Boolean)
  }

  private mergeProgressData(courses: CompetencyCourse[], progressRecords: ProgressRecord[]): CompetencyCourse[] {
    const merged = courses.map(course => this.mergeCourseProgress(course, progressRecords))
    return _.sortBy(merged, (item: any) => Number(item.competencyID))
  }

  private mergeCourseProgress(course: CompetencyCourse, progressRecords: ProgressRecord[]): CompetencyCourse {
    const courseKey = String(course.competencyID || '').toLowerCase()
    // The API returns 'competencylevel' as the level field; normalize to numeric 'levelId'.
    const competencyRecords: ProgressRecord[] = (progressRecords || [])
      .filter(p => {
        const pid = p.competencyid ?? p.competencyId ?? ''
        return String(pid).toLowerCase() === courseKey
      })
      .map(p => ({ ...p, levelId: p.levelId ?? p.competencylevel }))

    if (!course.levels?.length) {
      // Self-assessment-only competency: no level courses to expand. Only self-assessment rows on the card's
      // own course (in any language) move progress — course completions, or other courses tagged with the
      // same competency, must not. Filter BEFORE picking one record per level, otherwise a row from another
      // course could displace this card's own row. The card keeps the course the search gave it.
      const own = this.pickAuthoritative(this.ownSelfAssessmentRecords(competencyRecords, course))
      // A card without a course of its own (not published in this language) points at the course the
      // learner's progress was recorded on, so Start still has something to open. A card WITH its own course
      // always keeps it: the learner must get the assessment in the language they are using.
      const contentId = course.contentId || own.find(p => p.courseid)?.courseid || course.selfAssessmentCourseIds?.[0] || ''
      return { ...course, contentId, progress: this.normalizeProgress(own, course) }
    }

    // Real attempts win over placeholder records for the same level (see pickAuthoritative).
    const rawProgress: ProgressRecord[] = this.pickAuthoritative(competencyRecords)

    // Map every course id (across all languages) to the level numbers it appears in
    // (mirrors mobile groupLevelsByCourse — iterates ALL courses, not just course[0]).
    const courseGroups = this.buildCourseGroupsByCourseId(course)
    const completedCourseIds = this.findCompletedCourseIds(rawProgress, course)
    const finalProgress = this.buildFinalProgressMap(course, rawProgress, courseGroups, completedCourseIds)

    const nonCourseProgress = rawProgress.filter(p => p.contentType?.toLowerCase() !== 'course')
    const mergedProgress = [...nonCourseProgress, ...Array.from(finalProgress.values())]
    const deduped = _.uniqBy(mergedProgress, (p: ProgressRecord) => `${p.levelId}-${p.contentType}-${p.passFailStatus}`)

    // Slim each record to the normalized shape the card/UI expects.
    const progress = this.normalizeProgress(deduped, course)

    return this.withSelfAssessmentCourse(course, rawProgress, progress)
  }

  // Self-assessment rows on the card's own course or the same competency's card course in another language,
  // plus admin-granted rows.
  private ownSelfAssessmentRecords(records: ProgressRecord[], course: CompetencyCourse): ProgressRecord[] {
    const allowed = new Set(
      [course.contentId, ...(course.selfAssessmentCourseIds || [])].filter(id => typeof id === 'string' && id !== '')
    )
    if (!allowed.size) return []
    return records.filter(p => {
      const type = p.contentType?.toLowerCase()
      // Admin-granted levels are not tied to a course, so they always count.
      if (type === 'admin') return true
      return typeof p.courseid === 'string' && allowed.has(p.courseid) && type === 'selfassessment'
    })
  }

  private normalizeProgress(records: ProgressRecord[], course: CompetencyCourse): AshaProgress[] {
    return records.map((p: ProgressRecord): AshaProgress => ({
      attemptcount: p.attemptcount ?? 0,
      competencyId: p.competencyId ?? p.competencyid ?? course.competencyID,
      completionpercentage: p.completionpercentage ?? 0,
      contentType: p.contentType,
      levelId: Number(p.levelId ?? p.competencylevel),
      passFailStatus: p.passFailStatus,
    }))
  }

  // One authoritative record per (level, content type). The API can return a real attempt
  // (batchid set / attemptcount > 0) alongside a placeholder (batchid null, attemptcount 0,
  // datetime null, status 'Pass', bulk-stamped lastCompletedTime) for the same level. A real
  // attempt always wins over a placeholder; among real attempts a Pass wins (a level cleared once
  // stays cleared), otherwise the most recent. Placeholders count only when nothing real exists.
  private pickAuthoritative(records: ProgressRecord[]): ProgressRecord[] {
    const isReal = (p: ProgressRecord) => !!p.batchid || (p.attemptcount ?? 0) > 0
    const stamp = (p: ProgressRecord) => Date.parse(p.datetime || p.lastCompletedTime || '') || 0
    const groups = new Map<string, ProgressRecord[]>()
    for (const p of records) {
      const key = `${p.levelId}|${(p.contentType || '').toLowerCase()}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(p)
    }
    // Every group has at least one record, so list[0] is a safe seed; ties still keep the earlier one
    const latest = (list: ProgressRecord[]) => list.reduce((a, b) => (stamp(b) > stamp(a) ? b : a), list[0])
    return Array.from(groups.values()).map(list => {
      const real = list.filter(isReal)
      const pool = real.length ? real : list
      const passed = pool.filter(p => p.passFailStatus === 'Pass')
      return latest(passed.length ? passed : pool)
    })
  }

  private withSelfAssessmentCourse(course: CompetencyCourse, rawProgress: ProgressRecord[], progress: AshaProgress[]): CompetencyCourse {
    // The self-assessment lives in its OWN course (the courseid on a selfAssessment progress
    // record), NOT the per-level learning course. Point contentId there so the guard fetches
    // the course that holds the assessment quiz. Fall back to the existing contentId when
    // there's no self-assessment progress yet.
    const selfAssessmentCourseId = rawProgress
      .find((p: any) => p.contentType?.toLowerCase() === 'selfassessment' && p.courseid)?.courseid

    return {
      ...course,
      ...(selfAssessmentCourseId ? { contentId: selfAssessmentCourseId } : {}),
      progress,
    }
  }

  private buildCourseGroupsByCourseId(course: CompetencyCourse): Map<string, string[]> {
    const courseGroups = new Map<string, string[]>()
    for (const level of course.levels) {
      const courseId = level.course // Direct courseId from new structure
      if (courseId) {
        if (!courseGroups.has(courseId)) {
          courseGroups.set(courseId, [])
        }
        courseGroups.get(courseId)!.push(String(level.level))
      }
    }
    return courseGroups
  }

  private findCompletedCourseIds(rawProgress: ProgressRecord[], course: CompetencyCourse): Set<string> {
    // Identify completed courses (a Pass on a 'course' content type) by their level.
    const completedCourseIds = new Set<string>()
    rawProgress.forEach(p => {
      if (p.passFailStatus === 'Pass' && p.contentType?.toLowerCase() === 'course') {
        const matchingLevel = course.levels.find((l: any) => String(l.level) === String(p.levelId))
        const levelCourseId = matchingLevel?.course // Use courseId from new structure
        if (levelCourseId) {
          completedCourseIds.add(levelCourseId)
        }
      }
    })
    return completedCourseIds
  }

  private buildFinalProgressMap(
    course: CompetencyCourse,
    rawProgress: ProgressRecord[],
    courseGroups: Map<string, string[]>,
    completedCourseIds: Set<string>,
  ): Map<string, ProgressRecord> {
    // Keep original per-level progress, then expand each completed course across all the
    // levels that course covers. NO sequential inference (matches mobile) — only the
    // levels actually tied to a completed course are marked Pass.
    const finalProgress = new Map<string, ProgressRecord>()
    rawProgress.forEach(p => finalProgress.set(String(p.levelId), p))

    completedCourseIds.forEach(completedCourseId => {
      const baseProgress = rawProgress.find(p => {
        const lvl = course.levels.find((l: any) => String(l.level) === String(p.levelId))
        return lvl?.course === completedCourseId && p.passFailStatus === 'Pass'
      })
        ; (courseGroups.get(completedCourseId) || []).forEach(levelNum => {
          finalProgress.set(levelNum, {
            levelId: Number(levelNum),
            competencyId: course.competencyID,
            completionpercentage: 100,
            passFailStatus: 'Pass',
            attemptcount: baseProgress?.attemptcount || 1,
            contentType: 'course',
          })
        })
    })
    return finalProgress
  }

  private setCoursesState(courses: CompetencyCourse[]): AshaDataResponse {
    const TOTAL_LEVELS = 5
    const completedCourses: CompetencyCourse[] = []
    const inProgressCourses: CompetencyCourse[] = []

    courses.forEach(course => {
      const completedLevels = new Set(
        (course.progress || []).filter((p: ProgressRecord) => p.passFailStatus === 'Pass').map((p: ProgressRecord) => p.levelId)
      ).size
      const totalPercentage = Math.min((completedLevels / TOTAL_LEVELS) * 100, 100)
      const enriched = { ...course, completedLevels, totalPercentage }
      if (totalPercentage === 100) completedCourses.push(enriched)
      else inProgressCourses.push(enriched)
    })

    // Learning Plan follows the playlist sequence; progress never reorders it. Cards without a playlist
    // position go after, by id as before.
    const orderOf = (c: CompetencyCourse) => (_.isNumber(c.playlistOrder) ? c.playlistOrder : Number.MAX_SAFE_INTEGER)
    inProgressCourses.sort((a, b) =>
      orderOf(a) - orderOf(b) || String(a.competencyID).localeCompare(String(b.competencyID))
    )
    inProgressCourses.forEach((c, i) => { c.expand = i === 0 })

    return { ashaData: courses, completedCourses, inProgressCourses }
  }
}
