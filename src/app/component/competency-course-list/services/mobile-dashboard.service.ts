import { Injectable } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { forkJoin, Observable, of } from 'rxjs'
import { catchError, map } from 'rxjs/operators'
import { API_END_POINTS } from 'src/app/constants/apiConstants'
import _ from 'lodash-es'
import { PlaylistService } from 'src/app/services/playlist.service'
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

    return forkJoin({
      searchResult: this.http.post<SearchResult>(API_END_POINTS.SEARCH_V7PUBLIC, searchPayload).pipe(catchError(() => of(null))),
      progress: this.http.get<{ data: ProgressRecord[] }>(API_END_POINTS.GET_ASHA_PROGRESS(userId)).pipe(catchError(() => of(null))),
    }).pipe(
      map(({ searchResult, progress }) => {
        // Enrich titles from search results — never reduces count
        const rawCourses: any[] = searchResult?.result?.content || searchResult?.content || []
        this.syncPassbookDoIds(rawCourses)
        const named = rawCourses.length
          ? this.getFormattedCompetencyCoursesWithFilter(rawCourses, competencyLevels, competencyIds)
          : []

        if (named.length > 0) {
          named.forEach((n: any) => {
            const key = String(n.competencyID)
            if (competencyMap.has(key)) {
              const existing = competencyMap.get(key)
              competencyMap.set(key, {
                ...existing,
                ...n,
                competencyID: existing.competencyID,
                levels: existing.levels,
              })
            }
          })
          const enrichedCourses = Array.from(competencyMap.values())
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
  private syncPassbookDoIds(courses: any[]): void {
    const enabled = _.get(this.playlistService.orgDetails(), 'passbookConfig.enablePassbookDoIds')
    const ids = enabled ? _.uniq(_.map(courses, 'identifier').filter(Boolean)) : []
    this.competencyConfigService.setPassbookDoIds(ids)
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
          try {
            competencyID = JSON.parse(course.competencies_v1 || '[]')[0]?.competencyId
          } catch {
            competencyID = undefined
          }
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
    // Real attempts win over placeholder records for the same level (see pickAuthoritative).
    const rawProgress: ProgressRecord[] = this.pickAuthoritative(
      (progressRecords || [])
        .filter(p => {
          const pid = p.competencyid ?? p.competencyId ?? ''
          return String(pid).toLowerCase() === courseKey
        })
        .map(p => ({ ...p, levelId: p.levelId ?? p.competencylevel }))
    )

    if (!course.levels?.length) {
      // Self-assessment-only competency: no level courses to expand, but the learner's
      // self-assessment records still drive the card (levels cleared, current level, completion).
      return this.withSelfAssessmentCourse(course, rawProgress, this.normalizeProgress(rawProgress, course))
    }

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

    inProgressCourses.sort((a, b) => String(a.competencyID).localeCompare(String(b.competencyID)))
    inProgressCourses.forEach((c, i) => { c.expand = i === 0 })

    return { ashaData: courses, completedCourses, inProgressCourses }
  }
}
