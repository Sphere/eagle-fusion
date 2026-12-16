import { Component, Input, OnChanges, OnInit, SimpleChanges } from '@angular/core'
import { Router } from '@angular/router'
import { TranslateService } from '@ngx-translate/core'
import * as _ from 'lodash-es'
import { WidgetContentService } from '../../../../../library/ws-widget/collection/src/public-api'
import { LoggerService } from '@ws-widget/utils'

@Component({
  standalone: false,
  selector: 'app-asha-learning',
  templateUrl: './asha-learning.component.html',
  styleUrls: ['./asha-learning.component.scss'],
})
export class AshaLearningComponent implements OnInit, OnChanges {
  @Input() ashaData
  @Input() expand
  @Input() inProgressCoursesCount?: number
  isExpanded: boolean = false
  btnName: string = "Start"
  levels = [1, 2, 3, 4, 5]
  showBtn = true
  completedLevels: number[] = []
  failedLevels: number[] = []
  currentLevel = 0
  nextLevelInfo: any
  constructor(
    private readonly router: Router,
    private readonly translate: TranslateService,
    private readonly contentSvc: WidgetContentService,
    private readonly logger: LoggerService
  ) { }

  ngOnInit() {
    this.isExpanded = this.expand
  }

  // getLevelStyle/getNextLevelEntriesAndLabel are synchronous — computing them here
  // (inside the CD pass) instead of after an `await` keeps the initial render in sync,
  // and re-runs when the parent refreshes the ashaData input.
  ngOnChanges(changes: SimpleChanges) {
    if (changes.ashaData) {
      this.getLevelStyle()
      this.nextLevelInfo = this.getNextLevelEntriesAndLabel(this.ashaData)
    }
  }

  toggleExpand() {
    this.isExpanded = !this.isExpanded
  }
  isAdminGrantedProgress(): boolean {
    if (!this.ashaData?.progress?.length) return false

    return _.every(
      this.ashaData?.progress,
      (entry: any) => entry.contentType === 'admin'
    )
  }
  getEarnedProgress(): any[] {
    return _.reject(this.ashaData?.progress || [], { contentType: 'admin' })
  }
  /**
   * The first open level (1-5) when a HIGHER level was already passed through its course and the open
   * level has no progress yet but has its own course — e.g. level 1 passed by self-assessment, level 4
   * by its course, level 2 open with a course -> 2. The label and the note use it; the Start action
   * already opens the first incomplete level's course (startNextLevelCourse). null when progress is in
   * order, the higher level was passed by self-assessment, the open level already has progress, or no
   * course is mapped to it (the existing rules apply then — including the anm_meghalaya placeholder).
   */
  getSkippedLevelWithCourse(data: any = this.ashaData): number | null {
    const earned = this.getEarnedProgress()
    const passedEntries = earned.filter((entry: any) => entry.passFailStatus === 'Pass')
    const passed = passedEntries.map((entry: any) => Number(entry.levelId))
    const open = this.levels.find(level => !passed.includes(level))
    if (open === undefined) return null
    const higherPassedByCourse = passedEntries.some(
      (entry: any) => Number(entry.levelId) > open && entry.contentType === 'course'
    )
    if (!higherPassedByCourse) return null
    if (earned.some((entry: any) => Number(entry.levelId) === open)) return null
    return this.getCourseId(data?.competencyID, String(open), data) ? open : null
  }

  getNextLevelEntriesAndLabel(data: any): {
    highestLevelEntries: any[]
    label: string
  } {
    if (!data?.progress?.length || this.isAdminGrantedProgress()) {
      return { highestLevelEntries: [], label: 'START_SELF_ASSESSMENT' }
    }
    // A level skipped below a higher passed one continues with its course (see getSkippedLevelWithCourse()).
    if (this.getSkippedLevelWithCourse(data) !== null) {
      return { highestLevelEntries: [], label: 'START_COURSE' }
    }
    const earnedProgress = this.getEarnedProgress()
    const completedLevels = earnedProgress
      .filter((entry: any) => entry.passFailStatus === 'Pass')
      .map((entry: any) => entry.levelId)

    const allLevels = _.uniq(earnedProgress.map((entry: any) => entry.levelId)).sort((a: number, b: number) => a - b)
    const nextIncompleteLevel = allLevels.find((level: number) => !completedLevels.includes(level))

    let highestLevelEntries = _.filter(earnedProgress, { levelId: nextIncompleteLevel })

    if (_.isEmpty(highestLevelEntries)) {
      const fallbackLevel = completedLevels.length > 0 ? Math.max(...completedLevels) : allLevels[0]
      highestLevelEntries = _.filter(earnedProgress, { levelId: fallbackLevel })
    }

    const { contentType, passFailStatus } = highestLevelEntries[0] || {}
    let label = ''
    if (contentType === 'selfAssessment') {
      if (passFailStatus === 'Pass') {
        label = 'START_SELF_ASSESSMENT'
      } else {
        // A failed level with no mapped course can only be retried by re-assessing.
        label = this.hasCourseForLevel(data, highestLevelEntries[0]?.levelId) ? 'START_COURSE' : 'RE_ASSESS'
      }
    } else if (contentType === 'course') {
      // No course mapped to this level in the playlist config -> nothing to start; the click
      // handler routes to the self-assessment in that case, so the label says so.
      label = this.hasCourseForLevel(data, highestLevelEntries[0]?.levelId) ? 'START_COURSE' : 'START_SELF_ASSESSMENT'
    }

    return { highestLevelEntries, label }
  }

  // Router query params stringify an array with String(), so `levels` ([{ competencyId, level, course }])
  // would reach the URL as ["[object Object]", ...] and the course mapping would be lost for good.
  // Send it as one JSON string instead (SelfAssessmentGuard reads it back as-is). Built as a new
  // object so `data.levels` stays a real array for the course lookups in this component.
  selfAssessmentQueryParams(data: any): any {
    if (!data) return data
    const params = { ...data }
    if (Array.isArray(data.levels)) params.levels = JSON.stringify(data.levels)
    const startLevel = this.getSelfAssessmentStartLevel(data)
    if (startLevel > 1) params.startLevel = startLevel
    return params
  }

  /**
   * The level a self-assessment-only (no-levels) competency should resume at: the first level not yet passed.
   * Progress can come from another language's course, but each language's course holds its own assessments, so
   * the guard opens THIS language's course at this level instead of its first one. 1 when nothing is passed or
   * the card has levels (those use their own courses).
   */
  getSelfAssessmentStartLevel(data: any): number {
    if (data?.levels?.length) return 1
    const passed = (data?.progress || [])
      .filter((entry: any) => entry.contentType !== 'admin' && entry.passFailStatus === 'Pass')
      .map((entry: any) => Number(entry.levelId))
    return this.levels.find(level => !passed.includes(level)) ?? 1
  }

  private navigateToSelfAssessment(data: any): void {
    this.router.navigate(['/app/user/self-assessment'], { queryParams: this.selfAssessmentQueryParams(data) })
  }

  startSelfAssesment(data: any, event: Event) {
    event.stopPropagation()
    this.contentSvc.setAshaCardData(data)
    if (this.isAdminGrantedProgress()) {
      this.navigateToSelfAssessment(data)
      return
    }

    const earnedProgress = this.getEarnedProgress()
    if (!data?.progress?.length) {
      this.navigateToSelfAssessment(data)
      return
    }
    this.continueAshaProgress(data, earnedProgress)
  }

  private continueAshaProgress(data: any, earnedProgress: any[]): void {
    this.btnName = "Continue"
    const completedLevels = earnedProgress
      .filter((entry: any) => entry.passFailStatus === 'Pass')
      .map((entry: any) => entry.levelId)

    const allLevels = [1, 2, 3, 4, 5]
    const nextIncompleteLevel: number | null = allLevels
      .filter(level => !completedLevels.includes(level))
      .reduce((min: number | null, level: number) => (min === null || level < min ? level : min), null)

    const highestLevelEntry = this.findHighestLevelEntry(earnedProgress, completedLevels, nextIncompleteLevel)
    const { contentType, passFailStatus } = highestLevelEntry || {}

    // Any completed course means the learner is progressing via courses, so the next step
    // is a course (not a self-assessment) even if the current focus entry is a passed
    // self-assessment — e.g. level 1 self-assessment cleared + level 3/4 course done.
    const hasCourseProgress = earnedProgress.some(
      (e: any) => e.contentType === 'course' && e.passFailStatus === 'Pass'
    )

    if (contentType === 'selfAssessment' && passFailStatus === 'Pass' && !hasCourseProgress) {
      this.navigateToSelfAssessment(data)
      return
    }
    this.startNextLevelCourse(data, nextIncompleteLevel)
  }

  private findHighestLevelEntry(earnedProgress: any[], completedLevels: number[], nextIncompleteLevel: number | null): any {
    let highestLevelEntries = earnedProgress.filter((entry: any) => entry.levelId === nextIncompleteLevel)

    if (!highestLevelEntries.length) {
      const lowerDone = completedLevels.filter((l: number) => l < (nextIncompleteLevel ?? Infinity))
      const fallback = lowerDone.length > 0 ? Math.max(...lowerDone) : Math.min(...completedLevels)
      highestLevelEntries = earnedProgress.filter((entry: any) => entry.levelId === fallback)
    }

    return highestLevelEntries.find((e: any) => e.passFailStatus === 'Pass' && e.contentType === 'course') ||
      highestLevelEntries[0]
  }

  private startNextLevelCourse(data: any, nextIncompleteLevel: number | null): void {
    // Levels are sequential, so always start the FIRST incomplete level's course. This
    // handles a stray completed higher level (e.g. level 5 course done while 1-4 aren't
    // → start level 1) and course-progress cases (→ resume at the next pending level),
    // and avoids an invalid level id (e.g. 6) that would 400 the getCourses search.
    const nextLevelId = nextIncompleteLevel
    if (!nextLevelId) {
      // Every level is cleared — nothing to start (the button is hidden at 100%).
      return
    }

    const identifier: any = this.getCourseId(data.competencyID, String(nextLevelId), data)
    if (!identifier) {
      // No course mapped to this level — self-assessment only. Don't search for a course that
      // doesn't exist (an empty identifier would 400 the search).
      this.navigateToSelfAssessment(data)
      return
    }

    this.contentSvc.getFilteredCourseSearchResults(identifier).subscribe((res) => {
      this.navigateToNextLevelCourse(res, data, nextLevelId)
    })
  }

  private navigateToNextLevelCourse(res: any, data: any, nextLevelId: number): void {
    const navigationdata = res.result.content[0]
    const batchId = navigationdata.batches?.[0]?.batchId

    const ashaData = {
      isAsha: true,
      batchid: batchId,
      contentid: navigationdata.identifier,
      competencylevel: nextLevelId,
      completionpercentage: 0,
      progress: "course",
      competencyid: data.competencyID,
      competencyName: data.title
    }

    this.contentSvc.setAshaData(ashaData)

    // Navigate to the course page
    this.router.navigate([`/app/toc/${navigationdata.identifier}/overview`], {
      queryParams: {
        primaryCategory: "Course",
        batchId: batchId,
        competencyid: data.competencyID,
        levelId: nextLevelId,
        courseid: data.contentId,
        isAsha: true,
      },
    })
  }

  private hasCourseForLevel(data: any, levelId: any): boolean {
    return !!this.getCourseId(String(data?.competencyID), String(levelId), data)
  }

  private getLevelEntry(competencyId: any, levelId: any, ashaData: any): any {
    const levels = ashaData?.levels
    if (!Array.isArray(levels)) return null
    return levels.find((lvl: any) => lvl?.competencyId != null
      && lvl.competencyId.toString() == competencyId
      && lvl.level == levelId) || null
  }

  // The playlist config (ashaData.levels) is the source of truth for "does this level have a
  // course" — a progress record's contentType only says what was recorded for a past attempt.
  // `course` is a resolved id string, or a V1 [{ lang, id }] array matched on the card language.
  getCourseId(competencyId: string, levelId: string, ashaData: any): string | null {
    const level = this.getLevelEntry(competencyId, levelId, ashaData)
    if (!level) return null
    const course = level.course
    if (typeof course === 'string') return course || null
    if (Array.isArray(course)) {
      return course.find((c: any) => c?.lang === ashaData?.lang)?.id || null
    }
    return null
  }

  getNavigationData(res, levelId) {
    this.logger.log("Input data:", res) // Debugging the input array
    const matchedContent = this.findMatchedNavigationContent(res, levelId)

    // Check if a match was found
    if (matchedContent) {
      this.logger.log('Matched content:', matchedContent)
    } else {
      this.logger.log('No match found for levelId:', levelId)
    }

    return matchedContent
  }

  private findMatchedNavigationContent(res: any, levelId: any): any {
    // Ensure ashaData and its properties exist
    if (!this.ashaData || !this.ashaData.levels || !this.ashaData.lang) {
      this.logger.error("ashaData or ashaData properties are undefined.")
      return null
    }
    // Iterate through each content in res
    return res.find(content => this.navigationContentMatchesLevel(content, levelId))
  }

  private navigationContentMatchesLevel(content: any, levelId: any): boolean {
    // First priority: Check if both courseIdMatches and languageMatches are true
    for (const level of this.ashaData.levels) {
      if (level.level == levelId) {
        const courseIdMatches = level.course === content.identifier
        const languageMatches = content.lang === this.ashaData.lang

        this.logger.log("Checking course:", level.course, content.identifier, content.lang, this.ashaData.lang)

        if (courseIdMatches && languageMatches) {
          this.logger.log("Both matched:", level.course, content.identifier)
          return true // Return immediately as we've found the desired match
        }
      }
    }

    // If no match was found, look for courseIdMatches condition alone
    for (const level of this.ashaData.levels) {
      if (level.level == levelId) {
        const courseIdMatches = level.course === content.identifier
        if (courseIdMatches) {
          this.logger.log("Only courseIdMatches:", level.course, content.identifier)
          return true // Return immediately as we've found the match
        }
      }
    }

    return false // No match for this content
  }

  getCompletionPercentage(): number {
    if (this.isAdminGrantedProgress()) {
      this.showBtn = true
      return 0
    }
    // Check if progress data exists; if not, set showBtn to true and return 0
    if (!this.ashaData?.progress || this.ashaData.progress.length === 0) {
      this.showBtn = true
      return 0
    }

    const completedLevels = _.filter(this.getEarnedProgress(), { passFailStatus: 'Pass' }).length
    const totalPercentage = (completedLevels / 5) * 100 // Assuming 5 levels total
    this.showBtn = totalPercentage === 100 ? false : true
    return totalPercentage
  }

  getLevelStyle() {
    if (this.isAdminGrantedProgress()) {
      this.completedLevels = []
      this.failedLevels = []
      this.currentLevel = 0
      return                     // stop here, don't calculate further
    }

    const progress = this.getEarnedProgress()
    this.completedLevels = progress
      .filter((entry: any) => entry.passFailStatus === "Pass")
      .map((entry: any) => entry.levelId)

    this.failedLevels = progress
      .filter((entry: any) => entry.passFailStatus === "Fail")
      .map((entry: any) => entry.levelId)

    const nextLevel = this.levels.find(level => !this.completedLevels.includes(level))

    this.currentLevel = nextLevel ? this.levels.indexOf(nextLevel) : this.levels.length
  }

  getLevelNote() {
    // Check if ashaData and progress exist
    if (!this.ashaData?.progress || !Array.isArray(this.ashaData.progress) || !this.ashaData.progress.length) {
      return this.translate.instant("LEVEL_NOTE")
    }
    if (this.isAdminGrantedProgress()) {
      return this.translate.instant("LEVEL_NOTE")
    }
    const earnedProgress = this.getEarnedProgress()
    if (!earnedProgress.length) {
      return this.translate.instant('LEVEL_NOTE')
    }
    const completedLevels = earnedProgress
      .filter((entry: any) => entry.passFailStatus === "Pass")
      .map((entry: any) => entry.levelId)

    const nextIncompleteLevel = this.findNextIncompleteLevel(completedLevels)
    // If all levels are completed
    if (nextIncompleteLevel === null) {
      return this.translate.instant("YOU_CLEAR_ALL_LEVELS")
    }

    // A level skipped below a higher course pass: point at that level's course.
    const skippedLevel = this.getSkippedLevelWithCourse()
    if (skippedLevel !== null) {
      return this.translate.instant('COMPLETE_LEVEL_COURSE', { nextLevel: skippedLevel })
    }

    // A higher level passed out of order while the open level below it has no progress but has its own
    // course: point at that open level, not "completed + 1".
    const openLevelHasNoEntry = !earnedProgress.some((entry: any) => entry.levelId === nextIncompleteLevel)
    const noLowerCompleted = !completedLevels.some((level: number) => level < nextIncompleteLevel)
    if (openLevelHasNoEntry && noLowerCompleted && this.hasCourseForLevel(this.ashaData, nextIncompleteLevel)) {
      return this.translate.instant('COMPLETE_LEVEL_COURSE', { nextLevel: nextIncompleteLevel })
    }

    const selectedEntry = this.selectLevelNoteEntry(earnedProgress, completedLevels, nextIncompleteLevel)
    return this.buildLevelNoteMessage(selectedEntry, nextIncompleteLevel)
  }

  private findNextIncompleteLevel(completedLevels: number[]): number | null {
    const allLevels = [1, 2, 3, 4, 5]
    // Find the next incomplete level
    return allLevels
      .filter(level => !completedLevels.includes(level))
      .reduce((min, level) => (min === null || level < min ? level : min), null)
  }

  private selectLevelNoteEntry(earnedProgress: any[], completedLevels: number[], nextIncompleteLevel: number): any {
    // Filter entries for the next incomplete level
    let nextLevelEntries = earnedProgress.filter((entry: any) => entry.levelId === nextIncompleteLevel)

    // If no entries exist for the next incomplete level, fallback to the closest lower completed level
    if (nextLevelEntries.length === 0) {
      // Only a completed level BELOW the open one can anchor the note. When a higher level was passed out of
      // order there is none: the note then describes the open level itself (see buildLevelNoteMessage()), which
      // is the level the Start button acts on.
      const lowerCompletedLevels = completedLevels.filter(level => level < nextIncompleteLevel)
      const fallbackLevel = lowerCompletedLevels.length > 0 ? Math.max(...lowerCompletedLevels) : null
      nextLevelEntries = earnedProgress.filter((entry: any) => entry.levelId === fallbackLevel)
    }

    // Select the highest priority entry
    return nextLevelEntries.find(
      (entry: any) => entry.passFailStatus === "Pass" && entry.contentType === "course"
    ) || nextLevelEntries[0]
  }

  private buildLevelNoteMessage(selectedEntry: any, nextIncompleteLevel: number): string {
    if (selectedEntry) {
      return this.buildLevelNoteForSelectedEntry(selectedEntry, selectedEntry.contentType, selectedEntry.levelId)
    }
    // No progress entry to anchor the note on: point at the open level, asking for a course only when the
    // playlist maps one there — otherwise the level is cleared through its self-assessment.
    const key = this.hasCourseForLevel(this.ashaData, nextIncompleteLevel) ? 'CLEAR_LEVEL_COURSE' : 'CLEAR_LEVEL_ASSESSMENT'
    return this.translate.instant(key, { nextLevel: nextIncompleteLevel })
  }

  private buildFailedAssessmentNote(levelId: any): string {
    if (this.hasCourseForLevel(this.ashaData, levelId)) {
      return this.translate.instant("NOTE_CLEAR_ASSESSMENT", { nextLevel: levelId })
    }
    return this.translate.instant("NOTE_RETRY_ASSESSMENT", { nextLevel: levelId })
  }

  private buildLevelNoteForSelectedEntry(selectedEntry: any, contentType: any, levelId: any): string {
    if (
      selectedEntry.levelId === 5 &&
      selectedEntry.passFailStatus === "Pass" &&
      selectedEntry.completionpercentage === 100
    ) {
      return this.translate.instant("YOU_CLEAR_ALL_LEVELS")
    }

    if (selectedEntry.passFailStatus === "Fail") {
      return contentType === "course"
        ? this.translate.instant("NOTE_CLEAR_COURSE", { nextLevel: levelId })
        : this.buildFailedAssessmentNote(levelId)
    }
    if (selectedEntry.passFailStatus === "Pass") {
      // contentType 'course' is only trusted when the playlist actually maps a course to this level
      const hasCourse = !!this.getCourseId(this.ashaData?.competencyID, levelId, this.ashaData)
      return contentType === "course" && hasCourse
        ? this.translate.instant("COMPLETE_LEVEL_COURSE", { nextLevel: levelId + 1 })
        : this.translate.instant("COMPLETE_LEVEL_ASSESSMENT", { nextLevel: levelId + 1 })
    }
    return undefined
  }
}
