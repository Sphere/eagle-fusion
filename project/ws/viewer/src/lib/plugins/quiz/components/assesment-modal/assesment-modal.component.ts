import { AfterViewInit, ChangeDetectorRef, Component, Inject, NgZone, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core'
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog'
import { MatSnackBar } from '@angular/material/snack-bar'
import { ActivatedRoute } from '@angular/router'
import { firstValueFrom, interval, Subject, Subscription } from 'rxjs'
import { first, map, takeUntil, timeout } from 'rxjs/operators'
import { NSQuiz } from '../../quiz.model'
import { QuizService } from '../../quiz.service'
declare let $: any
import { round, forEach, isNull, cloneDeep } from 'lodash'
import { NsContent, WidgetContentService } from '@ws-widget/collection'
import { ViewerDataService } from '../../../../viewer-data.service'
import {
  ValueService,
  ConfigurationsService,
  TelemetryService,
  EventService,
  LoggerService,
} from '@ws-widget/utils'
import { ViewerUtilService } from '../../../../viewer-util.service'
import { PlayerStateService } from '../../../../player-state.service'
import { ViewAnswerComponent } from '../view-answer/view-answer.component'
import { PlaylistService } from '../../../../../../../../../src/app/services/playlist.service'
import { TranslateService } from '@ngx-translate/core'
import { HttpClient } from '@angular/common/http'

/**
 * Resources whose last submit was blocked by the question check. A second mismatch in a row
 * for the same resource is let through: the reload after the first block fixes a stale
 * attempt, so a repeat means the file and the served quiz differ, and the learner must not
 * be stuck in a loop.
 */
const questionMismatchBlocked = new Set<string>()

@Component({
  standalone: false,
  selector: 'viewer-assesment-modal',
  templateUrl: './assesment-modal.component.html',
  styleUrls: ['./assesment-modal.component.scss'],
  // tslint:disable-next-line:use-component-view-encapsulation
  encapsulation: ViewEncapsulation.None,

})
export class AssesmentModalComponent implements OnInit, AfterViewInit, OnDestroy {
  isXSmall$ = this.valueSvc.isXSmall$
  showSubmit = false
  timeLeft = 0
  startTime = 0
  tabIndex = 0
  isIdeal = false
  totalQuestion = 0
  activeIndex = 0
  numCorrectAnswers = 0
  numIncorrectAnswers = 0
  numUnanswered = 0
  passPercentage = 0
  result = 0
  progressbarValue = 0
  isCompleted = false
  isCompetencyComplted = false
  fetchingResultsStatus: NSQuiz.FetchStatus = 'none'
  /** True from the first Submit until the attempt fails; blocks double-clicks and re-taps while the request is in flight. */
  submitInProgress = false
  questionAnswerHash: any = {}
  timerSubscription: Subscription | null = null
  tabActive = false
  disableNext = false
  diablePrevious = true
  assesmentActive = true
  disableContinue = false
  isCompetency = false
  competencyLevelId = ''
  proficiencyLevel = ''
  competencyId = ''
  // ASHA-home self-assessment flow (extra flow on top of the existing competency flow)
  isAshaHome: any = false
  // false only when the forwarded `levels` param is present and no level has a course mapped
  hasMappedCourse = true
  nextCompetencyLevel = 0
  isShownGrif = false
  courseID: any
  progress = 40
  public unsubscribe = new Subject<void>()

  constructor(
    public dialogRef: MatDialogRef<AssesmentModalComponent>,
    @Inject(MAT_DIALOG_DATA) public assesmentdata: any,
    public quizService: QuizService,
    public route: ActivatedRoute,
    private readonly valueSvc: ValueService,
    private readonly snackBar: MatSnackBar,
    public viewerDataSvc: ViewerDataService,
    private readonly configSvc: ConfigurationsService,
    private readonly telemetrySvc: TelemetryService,
    private readonly viewerSvc: ViewerUtilService,
    public playerStateService: PlayerStateService,
    private readonly contentSvc: WidgetContentService,
    private readonly events: EventService,
    private readonly dialog: MatDialog,
    private readonly logger: LoggerService,
    private readonly plylsSvc: PlaylistService,
    private readonly translate: TranslateService,
    private readonly ngZone: NgZone,
    private readonly cdr: ChangeDetectorRef,
    private readonly http: HttpClient,
  ) { }

  ngOnInit() {
    this.logger.log("this.viewerDataSvc.resource", this.viewerDataSvc.resource)
    this.logger.log(this.assesmentdata)
    this.telemetrySvc.getTelemetryConfig()
    this.telemetrySvc.impression('assessment-page-loaded', 'popup-details', 'assessment-modal', { id: this.assesmentdata.generalData.identifier, type: 'application/json', version: "", rollup: { l1: this.assesmentdata.generalData.collectionId } })
    this.timeLeft = this.assesmentdata.questions.timeLimit
    this.startTime = Date.now()
    this.timer(this.timeLeft)
    this.questionAnswerHash = {}
    this.totalQuestion = Object.keys(this.assesmentdata.questions.questions).length
    this.progressbarValue += 100 / this.totalQuestion
    this.proficiencyLevel = this.assesmentdata.generalData.name
      .replace('Proficency', 'Proficiency').split('Proficiency')[1]
    this.isCompetency = this.route.snapshot.queryParams.competency
    this.isAshaHome = this.route.snapshot.queryParams.isAsha
    this.hasMappedCourse = this.computeHasMappedCourse(this.route.snapshot.queryParams.levels)
    // **CRITICAL**: Check current progress before sending update to avoid resetting completed assessments
    this.updateProgress()
  }
  private computeHasMappedCourse(levelsParam: any): boolean {
    if (!levelsParam) return true
    try {
      const levels = typeof levelsParam === 'string' ? JSON.parse(levelsParam) : levelsParam
      if (!Array.isArray(levels)) return true
      // `course` is a resolved id string or a V1 [{ lang, id }] array — an empty array is not a mapping
      return levels.some((lvl: any) => (Array.isArray(lvl?.course) ? lvl.course.some((c: any) => !!c?.id) : !!lvl?.course))
    } catch {
      return true
    }
  }

  updateProgress() {
    // **CRITICAL**: Check if currentProgress was already provided by parent component
    const parentProgress = this.assesmentdata?.currentProgress
    if (parentProgress && parentProgress.completionPercentage > 0) {
      // Parent already has progress data - assessment is in progress, don't reset it
      this.logger.log('Assessment already in progress with', parentProgress.completionPercentage, '% completion - skipping init progress update')
      return
    }

    // If no parent progress, fetch current progress first - only send 0% if assessment hasn't been started yet
    const collectionId = this.assesmentdata.generalData.collectionId
    const batchId = this.route.snapshot.queryParams.batchId
    let userId = ''
    if (this.configSvc.userProfile) {
      userId = this.configSvc.userProfile.userId || ''
    }

    // Fetch current progress to check if assessment is already started/completed
    const req: any = {
      request: {
        userId,
        batchId: batchId || undefined,
        courseId: collectionId,
        contentIds: [this.assesmentdata.generalData?.identifier],
        fields: ['progressdetails'],
      },
    }

    this.contentSvc.fetchContentHistoryV2(req).subscribe(
      (data: any) => {
        // Check if this assessment already has progress recorded
        const currentProgress = data?.result?.contentList?.find((item: any) =>
          item.contentId === this.assesmentdata.generalData?.identifier
        )

        // **CRITICAL**: Only send 0% progress if assessment hasn't been started yet
        // If already in progress (completionPercentage > 0), don't reset it
        if (!currentProgress || currentProgress.completionPercentage === 0 || currentProgress.completionPercentage === undefined) {
          // Assessment is new or not started - safe to send 0%
          const realTimeProgressRequest = {
            content_type: 'Resource',
            current: ['0'],
            max_size: 0,
            mime_type: NsContent.EMimeTypes.APPLICATION_JSON,
            user_id_type: 'uuid',
            completionPercentage: 0,
            // In progress. buildProgressUpdateReq reads `statusOverride`, not `status`; without it
            // getStatus() returns 2 for every application/json update and the attempt is recorded
            // as completed before the learner answers anything.
            statusOverride: 1,
          }

          this.viewerSvc.realTimeProgressUpdateV3(
            this.assesmentdata.generalData?.identifier,
            realTimeProgressRequest,
            collectionId,
            batchId
          ).subscribe(
            () => { /* success - fire and forget */ },
            error => { this.logger.warn('Progress init failed:', error) }
          )
        } else {
          // Assessment already has progress - don't reset it
          this.logger.log('Assessment already in progress with', currentProgress.completionPercentage, '% completion - skipping init progress update')
        }
      },
      error => {
        this.logger.warn('Failed to fetch current progress:', error)
        // On error, don't send any progress update to avoid overwriting existing data
      }
    )
  }
  ngAfterViewInit() {
    const object = {
      "id": this.assesmentdata.generalData.identifier,
      "type": "application/json",
      "version": "",
      "rollup": {
        "l1": this.assesmentdata.generalData.collectionId,
        "l2": this.assesmentdata.generalData.identifier,
      },
    }
    this.telemetrySvc.start('application/json', 'assessment-start', 'player', object)
    if (this.assesmentdata.questions.questions[0].questionType === 'mtf') {
      this.updateQuestionType(true)
    }
  }

  /**
   * Check if View Answers button should be shown based on resource property and organization
   *
   * Logic:
   * - If isCorrectAnswerPopUp resource key is present and true: Show View Answers for all organizations
   * - If isCorrectAnswerPopUp resource key is NOT present/falsy:
   *   - Don't show for restricted orgs (from S3 config)
   *   - Show for all other organizations
   */
  canShowViewAnswers(): boolean {
    const orgData = this.plylsSvc.orgDetails()
    const isDisplayAnswer = orgData?.assessmentConfig?.isCorrectAnswerPopUp ?? false

    const resource = this.viewerDataSvc.resource
    const isCorrectAnswerPopUp = resource?.isCorrectAnswerPopUp
    if (isCorrectAnswerPopUp === false) {
      return false
    }

    const generalConfig = this.assesmentdata?.generalData?.isCorrectAnswerPopUp
    const shouldCheckPopup = generalConfig !== undefined ? generalConfig : isDisplayAnswer
    if (!shouldCheckPopup) {
      return false
    }
    if (this.result === 100 || this.result < this.passPercentage) {
      return false
    }
    return true
  }

  closePopup() {
    if (this.isCompetency) {
      if (this.isAshaHome) {
        this.dialogRef.close({
          event: 'CLOSE',
          asha: this.route.snapshot.queryParams.isAsha,
        })
      } else {
        this.dialogRef.close({
          event: 'CLOSE',
          competency: this.route.snapshot.queryParams.competency,
        })
      }
    } else {
      if (this.isCompleted && this.progress >= this.passPercentage) {
        this.dialogRef.close({ event: 'DONE' })
      } else {
        this.dialogRef.close({ event: 'CLOSE' })
      }
    }
    const data: any = {
      courseID: this.assesmentdata.generalData.collectionId,
      contentId: this.assesmentdata.generalData.identifier,
      name: this.assesmentdata.generalData.name,
      moduleId: this.viewerDataSvc.resource!.parent
        ? this.viewerDataSvc.resource!.parent
        : undefined,
    }

    this.telemetrySvc.start(
      'assessment',
      'assessment-close-start',
      this.assesmentdata.generalData.identifier
    )
    this.telemetrySvc.end(
      'assessment',
      'assessment-close-end',
      this.assesmentdata.generalData.identifier,
      data
    )
  }

  closeDone() {
    this.dialogRef.close({
      event: this.route.snapshot.queryParams.isAsha ? 'DONE_ASHA' : 'DONE',
      asha: this.route.snapshot.queryParams.isAsha || this.isAshaHome,
    })
  }

  async retakeQuiz() {
    if (this.canShowViewAnswers()) {
      const questionsWithAnswers = await this.buildQuestionsWithAnswers()
      this.dialog.open(ViewAnswerComponent, {
        width: '90vw',
        maxWidth: '800px',
        maxHeight: '90vh',
        panelClass: 'view-answer-dialog',
        data: {
          questions: questionsWithAnswers,
          userInput: this.questionAnswerHash,
        },
      })
    } else {
      this.dialogRef.close({ event: 'RETAKE_QUIZ' })
    }
  }

  /**
   * Fetches the answer key from the resource's artifact and returns a COPY of this attempt's
   * questions with the correct-answer options from the file (matched by questionId) — the
   * user's answer set has isCorrect always false, so it can't drive the view-answers dialog
   * on its own. Questions with no match in the fetched set are returned as they are.
   *
   * Works on a copy: the attempt's question objects are shared with the quiz plugin, and
   * writing the answer key into them would carry isCorrect: true into a later submit.
   */
  private async buildQuestionsWithAnswers(): Promise<any[]> {
    const quizQuestions = (await this.fetchArtifactQuestions()) || []
    const questions: any[] = cloneDeep(this.assesmentdata.questions.questions || [])
    questions.forEach((question: any) => {
      const matchedQuestion = quizQuestions.find((qq: any) => qq.questionId === question.questionId)
      if (matchedQuestion) {
        question.options = cloneDeep(matchedQuestion.options)
      }
    })
    return questions
  }

  /** Questions in this resource's artifact file, or null when the file cannot be read. */
  private async fetchArtifactQuestions(): Promise<any[] | null> {
    const artifactUrl = this.assesmentdata?.generalData?.artifactUrl
    if (!artifactUrl) {
      return null
    }
    try {
      const quizJSON: any = await firstValueFrom(this.http.get<any>(artifactUrl).pipe(timeout(10000)))
      return Array.isArray(quizJSON?.questions) ? quizJSON.questions : null
    } catch (_err) {
      return null
    }
  }

  /**
   * False only when the artifact file was read and this attempt holds a question the file
   * does not have, or one whose option count differs: the attempt was loaded for another
   * resource. If the file cannot be read the submit is allowed, so a network blip never
   * blocks a learner.
   */
  private async questionsMatchArtifact(): Promise<boolean> {
    const fileQuestions = await this.fetchArtifactQuestions()
    if (!fileQuestions || !fileQuestions.length) {
      return true
    }
    const byId = new Map<string, any>()
    fileQuestions.forEach((q: any) => byId.set(q.questionId, q))
    const attemptQuestions: any[] = this.assesmentdata?.questions?.questions || []
    return attemptQuestions.every((q: any) => {
      const fileQuestion = byId.get(q.questionId)
      if (!fileQuestion) {
        return false
      }
      const attemptOptions = Array.isArray(q.options) ? q.options.length : 0
      const fileOptions = Array.isArray(fileQuestion.options) ? fileQuestion.options.length : 0
      return attemptOptions === fileOptions
    })
  }

  CompetencyDashboard() {
    this.dialogRef.close({
      event: 'FAILED_COMPETENCY',
      competency: this.route.snapshot.queryParams.competency,
    })
  }
  viewCourses() {
    this.dialogRef.close({
      event: 'VIEW_COURSES',
      competency: this.route.snapshot.queryParams.competency,
      competencyId: this.competencyId,
      competencyLevel: this.competencyLevelId,
    })
  }
  nextCompetency() {
    this.dialogRef.close({
      event: 'NEXT_COMPETENCY',
      competency: this.route.snapshot.queryParams.competency,
    })
  }
  // ── ASHA-home extra flow navigation ──────────────────────────────────────────
  goToAshaHome() {
    this.dialogRef.close({
      event: 'FAILED_ASHA',
      asha: this.route.snapshot.queryParams.isAsha,
    })
  }
  viewAshaCourses() {
    this.dialogRef.close({
      event: 'VIEW_ASHA_COURSES',
      asha: this.route.snapshot.queryParams.isAsha,
      competencyId: this.competencyId,
      competencyLevel: this.competencyLevelId,
      courseid: this.courseID,
      lang: this.route.snapshot.queryParams.lang,
    })
  }
  getConicGradient(value: number): string {
    return `
      radial-gradient(closest-side, white 79%, transparent 80% 100%),
      conic-gradient(rgba(206, 154, 57, 1) ${value}%, rgba(247, 238, 221, 1) 0)
    `
  }

  timer(data: any) {
    if (data > -1) {
      this.ngZone.runOutsideAngular(() => {
        this.timerSubscription = interval(100)
          .pipe(
            map(
              () =>
                this.startTime + this.assesmentdata.questions.timeLimit - Date.now(),
            ),
          )
          .subscribe(_timeRemaining => {
            this.timeLeft -= 0.1
            if (this.timeLeft < 0) {
              this.ngZone.run(() => {
                const data: any = {
                  id: this.assesmentdata.generalData.identifier,
                  type: 'application/json',
                  version: '',
                  rollup: {
                    l1: this.assesmentdata.generalData.collectionId,
                    l2: this.assesmentdata.generalData.identifier,
                  },
                }
                const extras: any = {
                  values: [{
                    courseID: this.assesmentdata.generalData.collectionId,
                    contentId: this.assesmentdata.generalData.identifier,
                    name: this.assesmentdata.generalData.name,
                    moduleId: this.viewerDataSvc.resource!.parent ? this.viewerDataSvc.resource!.parent : undefined,
                  }],
                }
                this.telemetrySvc.end('application/json', 'assessment-auto-submit', 'player', data, extras)
                this.isIdeal = true
                this.timeLeft = 0
                if (this.timerSubscription) {
                  this.timerSubscription.unsubscribe()
                }
                this.tabIndex = 1
                this.tabActive = true
                this.assesmentActive = false
              })
            } else {
              this.cdr.markForCheck()
            }
          })
      })
    }
  }

  fillSelectedItems(question: NSQuiz.IQuestion, optionId: string, qindex: number) {
    if (
      this.questionAnswerHash[question.questionId] &&
      question.multiSelection
    ) {
      const questionIndex = this.questionAnswerHash[question.questionId].indexOf(optionId)
      if (questionIndex === -1) {
        this.questionAnswerHash[question.questionId].push(optionId)
      } else {
        this.questionAnswerHash[question.questionId].splice(questionIndex, 1)
      }
      if (!this.questionAnswerHash[question.questionId].length) {
        delete this.questionAnswerHash[question.questionId]
      }
    } else {
      this.questionAnswerHash[question.questionId] = [optionId]
    }
    this.generateInteractTelemetry("", question, qindex)
    this.questionAnswerHash['qslideIndex'] = qindex
  }

  generateInteractTelemetry(
    status?: string,
    question?: NSQuiz.IQuestion,
    qindex?: number
  ) {
    const value = new Map()
    value["id"] = this.assesmentdata?.generalData?.identifier
    value["type"] = "application/json"
    value["version"] = ""
    value["rollup"] = { l1: this.assesmentdata?.generalData?.collectionId, l2: this.assesmentdata?.generalData?.identifier }
    const extras: any = {
      values: [{
        courseID: this.assesmentdata?.generalData?.collectionId,
        questionType: question ? question.questionType : "",
        identifier: this.assesmentdata?.generalData?.identifier,
        questionId: question ? question.questionId : "",
        qindex: question ? qindex : "",
      }],
    }
    this.events.raiseInteractTelemetry(status ? 'TOUCH' : 'select-option', status
      ? status === "next"
        ? 'next-question-clicked'
        : 'previous-question-clicked'
      : 'answer-clicked',
      'player',
      value, extras
    )
  }

  proceedToSubmit() {
    this.submitQuiz()
  }

  private openSnackbar(primaryMsg: string, duration = 5000) {
    this.snackBar.open(primaryMsg, 'X', {
      duration,
    })
  }

  async submitQuiz() {
    if (this.submitInProgress) {
      return
    }
    this.submitInProgress = true
    this.ngOnDestroy()
    this.fetchingResultsStatus = 'fetching'
    const resourceId: string = this.assesmentdata?.generalData?.identifier || ''
    if (await this.questionsMatchArtifact()) {
      questionMismatchBlocked.delete(resourceId)
    } else if (questionMismatchBlocked.has(resourceId)) {
      questionMismatchBlocked.delete(resourceId)
      this.logger.warn('Assessment questions still differ from the artifact after a reload; submitting', resourceId)
    } else {
      // The questions on screen belong to another resource. Do not record them under this
      // resource's id: send the learner back to the overview, which loads this resource afresh.
      questionMismatchBlocked.add(resourceId)
      this.logger.warn('Assessment questions do not match the artifact of', resourceId)
      this.fetchingResultsStatus = 'none'
      this.submitInProgress = false
      this.openSnackbar(this.translate.instant('QUIZ_QUESTIONS_MISMATCH_ERR'))
      this.dialogRef.close({ event: 'RETAKE_QUIZ' })
      return
    }
    try {
      if (!this.assesmentdata.questions.isAssessment) {
        this.calculateResults()
      }

      const submitQuizJson = JSON.parse(JSON.stringify(this.assesmentdata.questions))
      this.fetchingResultsStatus = 'fetching'
      const requestData: NSQuiz.IQuizSubmitRequest = this.quizService.createAssessmentSubmitRequest(
        this.assesmentdata.generalData.identifier,
        this.assesmentdata.generalData.name,
        {
          ...submitQuizJson,
          timeLimit: this.assesmentdata.questions.timeLimit * 1000,
        },
        this.questionAnswerHash,
      )

      const sanitizedRequestData: NSQuiz.IQuizSubmitRequest = this.quizService.sanitizeAssessmentSubmitRequest(requestData)
      sanitizedRequestData['artifactUrl'] = this.assesmentdata.generalData.artifactUrl
      sanitizedRequestData['contentId'] = this.assesmentdata.generalData.identifier
      sanitizedRequestData['courseId'] = this.assesmentdata.generalData.collectionId
      sanitizedRequestData['batchId'] = this.route.snapshot.queryParams.batchId
      sanitizedRequestData['userId'] = localStorage.getItem('userUUID')
      if (this.route.snapshot.queryParams.competency) {
        this.submitCompetencyQuizV2(sanitizedRequestData)
      } else {
        this.submitQuizV2(sanitizedRequestData)
      }
    } catch (err) {
      // Never leave Submit disabled after a failure the learner can retry.
      this.logger.error('Assessment submit could not be built', err)
      this.openSnackbar(this.translate.instant('SUBMIT_ERR'))
      this.fetchingResultsStatus = 'error'
      this.submitInProgress = false
    }
  }
  submitQuizV2(sanitizedRequestData: any) {
    this.quizService.submitQuizV2(sanitizedRequestData).subscribe(
      (res: NSQuiz.IQuizSubmitResponse) => {
        const data: any = {
          id: this.assesmentdata.generalData.identifier,
          type: "application/json",
          version: "",
          "rollup": {
            "l1": this.assesmentdata.generalData.collectionId,
            "l2": this.assesmentdata.generalData.identifier,
          },
        }
        const extras: any = {
          values: [{
            courseID: this.assesmentdata.generalData.collectionId,
            contentId: this.assesmentdata.generalData.identifier,
            name: this.assesmentdata.generalData.name,
            moduleId: this.viewerDataSvc.resource!.parent ? this.viewerDataSvc.resource!.parent : undefined,
          }],
        }
        this.telemetrySvc.end('application/json', 'assessment-submit', 'player', data, extras)
        window.scrollTo(0, 0)
        if (this.assesmentdata.questions.isAssessment) {
          this.isIdeal = true
        }
        this.fetchingResultsStatus = 'done'
        this.numCorrectAnswers = res.correct
        this.numIncorrectAnswers = res.inCorrect
        this.numUnanswered = res.blank
        /* tslint:disable-next-line:max-line-length */
        this.passPercentage = this.assesmentdata.generalData.collectionId === 'lex_auth_0131241730330624000' ? 70 : res.passPercent // NQOCN Course ID
        this.result = round(res.result)
        this.tabIndex = 1
        this.tabActive = true
        this.assesmentActive = false
        this.cdr.detectChanges()
        this.logger.log(this.result, this.passPercentage)
        if (this.result >= this.passPercentage) {
          this.isCompleted = true
        }
        if (this.viewerDataSvc.gatingEnabled && !this.isCompleted) {
          this.disableContinue = true
        }
      },
      (_error: any) => {
        this.openSnackbar(this.translate.instant("SUBMIT_ERR"))
        this.fetchingResultsStatus = 'error'
        this.submitInProgress = false
      },
    )
  }
  submitCompetencyQuizV2(sanitizedRequestData: any) {
    this.quizService.competencySubmitQuizV2(sanitizedRequestData).subscribe(
      (res: NSQuiz.IQuizSubmitResponse) => this.handleCompetencyQuizSubmitSuccess(res, sanitizedRequestData),
      (_error: any) => {
        this.openSnackbar(this.translate.instant("SUBMIT_ERR"))
        this.fetchingResultsStatus = 'error'
        this.submitInProgress = false
      },
    )
  }

  private handleCompetencyQuizSubmitSuccess(res: NSQuiz.IQuizSubmitResponse, sanitizedRequestData: any): void {
    this.raiseCompetencySubmitTelemetry()
    this.applyQuizResult(res)

    this.isCompetency = this.route.snapshot.queryParams.competency
    this.isAshaHome = this.route.snapshot.queryParams.isAsha
    if (this.viewerDataSvc.gatingEnabled && !this.isCompleted) {
      this.disableContinue = true
    }

    const { competency_meta_data, competencyLevelId } = this.loadCompetencyMetaData()
    this.competencyId = competency_meta_data.competencyId
    const userId = this.getCurrentUserId()

    if (this.isCompetencyComplted) {
      this.recordCompetencyCompletion(userId, competency_meta_data, competencyLevelId)
    }
    // ASHA-home extra flow: record the self-assessment result (pass or fail) against
    // the learner path so the ASHA home progress (level highlight / next action)
    // reflects this attempt. Runs for ASHA users regardless of pass/fail.
    if (this.isAshaHome) {
      this.recordAshaAssessmentResult(userId, sanitizedRequestData)
    }
  }

  private raiseCompetencySubmitTelemetry(): void {
    const data1: any = {
      id: this.assesmentdata.generalData.identifier,
      type: "competency",
      version: "",
      "rollup": {
        "l1": this.assesmentdata.generalData.collectionId,
        "l2": this.assesmentdata.generalData.identifier,
      },
    }
    const extras: any = {
      values: [{
        courseID: this.assesmentdata.generalData.collectionId,
        contentId: this.assesmentdata.generalData.identifier,
        name: this.assesmentdata.generalData.name,
        moduleId: this.viewerDataSvc.resource!.parent ? this.viewerDataSvc.resource!.parent : undefined,
      }],
    }
    this.telemetrySvc.end('competency', 'competency-submit', 'player', data1, extras)
  }

  private applyQuizResult(res: NSQuiz.IQuizSubmitResponse): void {
    window.scrollTo(0, 0)
    if (this.assesmentdata.questions.isAssessment) {
      this.isIdeal = true
    }
    this.fetchingResultsStatus = 'done'
    this.numCorrectAnswers = res.correct
    this.numIncorrectAnswers = res.inCorrect
    this.numUnanswered = res.blank
    /* tslint:disable-next-line:max-line-length */
    this.passPercentage = this.assesmentdata.generalData.collectionId === 'lex_auth_0131241730330624000' ? 70 : res.passPercent // NQOCN Course ID
    this.result = round(res.result)
    this.tabIndex = 1
    this.tabActive = true
    this.assesmentActive = false
    this.cdr.detectChanges()
    if (this.result >= this.passPercentage) {
      this.isCompleted = true
      this.isCompetencyComplted = true
      this.isShownGrif = true
      setTimeout(() => {
        this.isShownGrif = false
        this.cdr.detectChanges()
      }, 4000)
    } else {
      this.disableNext = true
    }
  }

  private loadCompetencyMetaData(): { competency_meta_data: any; competencyLevelId: any } {
    const data = localStorage.getItem('competency_meta_data')
    let competency_meta_data: any
    let competencyLevelId
    if (data) {
      competency_meta_data = JSON.parse(data)[0]
      forEach(JSON.parse(data), (item: any) => {
        if (item.competencyIds) {
          competencyLevelId = this.getCompetencyId(item.competencyIds)
          this.competencyLevelId = competencyLevelId ?? ''
        }
      })
    }
    return { competency_meta_data, competencyLevelId }
  }

  private getCurrentUserId(): string {
    let userId = ''
    if (this.configSvc.userProfile) {
      userId = this.configSvc.userProfile.userId || ''
    }
    return userId
  }

  private recordCompetencyCompletion(userId: string, competency_meta_data: any, competencyLevelId: any): void {
    const formatedData = {
      request: {
        userId,
        typeName: 'competency',
        competencyDetails: [
          {
            competencyId: competency_meta_data.competencyId,
            additionalParams: {
              competencyName: competency_meta_data.competencyName,
            },
            acquiredDetails: {
              acquiredChannel: 'selfAssessment',
              competencyLevelId,
              // effectiveDate: "2023-02-09 9:46:12",
              additionalParams: {
                competencyName: competency_meta_data.competencyName,
                courseId: this.assesmentdata.generalData.collectionId,
                ResourseId: this.assesmentdata.generalData.identifier,
              },
            },
          },
        ],
      },
    }
    const passbookTelemetryData = {
      competencyId: competency_meta_data.competencyId?.toString(),
      competencyLevelId,
      courseId: this.assesmentdata.generalData.collectionId,
      contentId: this.assesmentdata.generalData.identifier,
      passbookEntry: formatedData.request.competencyDetails[0],
    }
    this.generatePassbookTelemetry('passbook-update-initiated', passbookTelemetryData)
    this.quizService.updatePassbook(formatedData).subscribe({
      next: () => this.generatePassbookTelemetry('passbook-update-success', passbookTelemetryData),
      error: (err: any) => {
        this.logger.error('Update passbook failed:', err)
        this.generatePassbookTelemetry('passbook-update-failed', {
          ...passbookTelemetryData,
          errorMessage: err?.error?.params?.errmsg || err?.message || '',
        })
      },
    })
    this.updateNextResourses()
  }

  // Passbook update telemetry: 'passbook-update-initiated' before the PATCH, then 'passbook-update-success'
  // or 'passbook-update-failed' once it responds. Same object shape as the competency-submit event.
  private generatePassbookTelemetry(mode: string, passbookTelemetryData: Record<string, any>): void {
    const { courseId, contentId } = passbookTelemetryData
    this.telemetrySvc.interact(
      'passbook',
      mode,
      'player',
      { id: contentId, type: 'competency', version: '', rollup: { l1: courseId, l2: contentId } },
      undefined,
      { values: [passbookTelemetryData] },
    )
  }

  private recordAshaAssessmentResult(userId: string, sanitizedRequestData: any): void {
    this.courseID = sanitizedRequestData.courseId
    const ashaReq = {
      userid: userId,
      courseid: sanitizedRequestData.courseId,
      batchid: sanitizedRequestData.batchId,
      contentid: sanitizedRequestData.contentId,
      competencylevel: this.competencyLevelId,
      completionpercentage: this.result >= this.passPercentage ? 100 : 0,
      contentType: 'selfAssessment',
      competencyid: this.competencyId,
    }
    this.quizService.updateAshaAssessment(ashaReq).subscribe(
      (ashaRes: any) => { this.logger.log('asha assessment updated', ashaRes) },
      (err: any) => { this.logger.warn('asha assessment update failed', err) },
    )
  }

  getCompetencyId(data: any) {
    let id
    forEach(data, (item: any) => {
      if (item.identifier === this.assesmentdata.generalData.identifier) {
        id = item.competencyId.toString()
        this.nextCompetencyLevel = item.competencyId + 1
      }
    })
    return id
  }
  calculateResults() {
    const correctAnswers = this.assesmentdata.questions.map(
      (question: NSQuiz.IQuestion) => {
        return {
          questionType: question.questionType,
          questionId: question.questionId,
          correctOptions: question.options
            .filter(option => option.isCorrect)
            .map(option =>
              question.questionType === 'fitb' ? option.text : option.optionId,
            ),
          correctMtfOptions: question.options
            .filter(option => option.isCorrect)
            .map(option =>
              question.questionType === 'mtf' ? option : undefined,
            ),
        }
      },
    )
    this.numCorrectAnswers = 0
    this.numIncorrectAnswers = 0
    correctAnswers.forEach((answer: any) => {
      this.scoreAnswer(answer)
    })
    this.numUnanswered =
      this.assesmentdata.questions.length -
      this.numCorrectAnswers -
      this.numIncorrectAnswers
  }

  private scoreAnswer(answer: any) {
    const correctOptions = answer.correctOptions
    const correctMtfOptions = answer.correctMtfOptions
    const selectedOptions: any =
      this.questionAnswerHash[answer.questionId] ?? []

    if (
      answer.questionType === 'fitb' &&
      this.questionAnswerHash[answer.questionId] &&
      this.questionAnswerHash[answer.questionId][0]
    ) {
      this.scoreFitbAnswer(correctOptions, this.questionAnswerHash[answer.questionId][0])
    } else if (answer.questionType === 'mtf') {
      this.scoreMtfAnswer(correctMtfOptions, selectedOptions)
    } else {
      this.scoreDefaultAnswer(correctOptions, selectedOptions)
    }
  }

  private scoreFitbAnswer(correctOptions: any[], rawSelectedOptions: string) {
    const selectedOptions: any = rawSelectedOptions.split(',') ?? []
    let correctFlag = true
    let unTouched = false
    if (selectedOptions.length < 1) {
      unTouched = true
    }
    if (correctOptions.length !== selectedOptions.length) {
      correctFlag = false
    }
    if (correctFlag && !unTouched) {
      for (let i = 0; i < correctOptions.length; i += 1) {
        if (
          correctOptions[i].trim().toLowerCase() !==
          selectedOptions[i].trim().toLowerCase()
        ) {
          correctFlag = false
        }
      }
    }
    this.applyScoreFlag(correctFlag, unTouched)
  }

  private scoreMtfElement(element: any, correctMtfOptions: any[]): boolean {
    const b = element.sourceId
    if (!correctMtfOptions) {
      return true
    }
    const option = correctMtfOptions[(b.slice(-1) as number) - 1] ?? { match: '' }
    const match = option.match
    if (match && match.trim() === element.target.innerHTML.trim()) {
      element.setPaintStyle({
        stroke: '#357a38',
      })
      return true
    }
    element.setPaintStyle({
      stroke: '#f44336',
    })
    return false
  }

  private scoreMtfAnswer(correctMtfOptions: any[], selectedOptions: any) {
    let unTouched = false
    let correctFlag = true
    if (selectedOptions.length < 1 || selectedOptions[0].length < 1) {
      unTouched = true
    } else if (selectedOptions[0].length < correctMtfOptions.length) {
      correctFlag = false
    }
    if (selectedOptions && selectedOptions[0]) {
      (selectedOptions[0] as any[]).forEach(element => {
        if (!this.scoreMtfElement(element, correctMtfOptions)) {
          correctFlag = false
        }
      })
    }
    this.applyScoreFlag(correctFlag, unTouched)
  }

  private scoreDefaultAnswer(correctOptions: any[], selectedOptions: any) {
    if (
      correctOptions.sort((a, b) => a.localeCompare(b)).join(',') === selectedOptions.sort((a, b) => a.localeCompare(b)).join(',')
    ) {
      this.numCorrectAnswers += 1
    } else if (selectedOptions.length > 0) {
      this.numIncorrectAnswers += 1
    }
  }

  private applyScoreFlag(correctFlag: boolean, unTouched: boolean) {
    if (correctFlag && !unTouched) {
      this.numCorrectAnswers += 1
    } else if (!unTouched) {
      this.numIncorrectAnswers += 1
    }
  }

  updateNextResourses() {
    const realTimeProgressRequest = {
      content_type: 'Resource',
      current: ['0'],
      max_size: 0,
      mime_type: NsContent.EMimeTypes.APPLICATION_JSON,
      user_id_type: 'uuid',
      // Unlock the next resource as "in progress" (1), not "completed" (2): without these,
      // calculatePercent/getStatus treat an application/json update as complete, and the server
      // never lowers a status, so the next level would stay marked done without being attempted.
      completionPercentage: 0,
      statusOverride: 1,
    }
    this.playerStateService.playerState.pipe(first(), takeUntil(this.unsubscribe)).subscribe((data: any) => {
      if (!isNull(data.nextResource)) {
        // **CRITICAL**: Fire-and-forget pattern - do not read/parse API response
        // Send telemetry and changeMessage with pre-calculated data like video player does
        this.viewerSvc.realTimeProgressUpdateV3(data.nextContentId, realTimeProgressRequest, this.assesmentdata.generalData.collectionId, this.route.snapshot.queryParams.batchId).subscribe(
          () => {
            // Success - send telemetry and message with pre-calculated data (don't parse response)
            const messageData = {
              contentList: [{
                contentId: data.nextContentId,
                completionPercentage: 0,
                status: 1,
              }],
              type: 'application/json',
            }
            this.viewerSvc.generateInteractTelemetry('progress-update-success', {
              contentId: data.nextContentId,
              completionPercentage: 0,
              status: 1,
              mimeType: 'application/json',
              batchId: this.route.snapshot.queryParams.batchId || '',
            })
            this.contentSvc.changeMessage(messageData)
          },
          error => { this.logger.warn('Next resource progress update failed:', error) }
        )
      }
    })
  }
  nextQuestion() {
    // tslint:disable-next-line:max-line-length
    this.generateInteractTelemetry(
      "next",
      this.assesmentdata.questions.questions[
      this.questionAnswerHash["qslideIndex"]
      ]
    )
    if (this.assesmentdata.questions.questions[this.questionAnswerHash['qslideIndex']] && this.assesmentdata.questions.questions[this.questionAnswerHash['qslideIndex']].questionType === 'mtf') {
      const submitQuizJson = JSON.parse(JSON.stringify(this.assesmentdata.questions))
      let userAnswer: any = {}
      userAnswer = this.quizService.checkMtfAnswer(submitQuizJson, this.questionAnswerHash)
      this.questionAnswerHash[userAnswer.questionId] = userAnswer.answer
    }
    this.disableNext = true
    this.progressbarValue += 100 / this.totalQuestion
    if (
      this.quizService.questionState.active_slide_index
      === (this.quizService.questionState.slides.length - 1)) {
      this.disableNext = true
      this.showSubmit = true
      this.proceedToSubmit()
      this.updateQuestionType(false)

      return
    }
    const oldSlide = this.quizService.questionState.slides[this.quizService.questionState.active_slide_index]
    $(oldSlide).fadeOut('fast', () => {
      $(oldSlide).hide()

      for (let i = 0; i < this.quizService.questionState.slides.length; i += 1) {
        const slide = this.quizService.questionState.slides[i]
        $(slide).hide()
      }
      this.quizService.questionState.active_slide_index += 1
      const newSlide = this.quizService.questionState.slides[this.quizService.questionState.active_slide_index]
      $(newSlide).fadeIn(800, () => {
        $(newSlide).show()
        this.disableNext = false
        if (this.quizService.questionState.active_slide_index > 0) {
          this.diablePrevious = false
        }
      })
    })
    // tslint:disable-next-line: max-line-length
    if (this.assesmentdata.questions.questions[this.quizService.questionState.active_slide_index + 1].questionType === 'mtf') {
      this.updateQuestionType(true)
    } else {
      this.updateQuestionType(false)
    }

  }
  updateQuestionType(status: any) {
    this.quizService.updateMtf.next(status)
  }
  previousQuestion() {
    if (this.disableNext === true) {
      this.disableNext = false
    }
    this.diablePrevious = true
    this.generateInteractTelemetry("back")
    this.progressbarValue -= 100 / this.totalQuestion
    if (this.quizService.questionState.active_slide_index === 0) {
      return
    }

    const oldSlide = this.quizService.questionState.slides[this.quizService.questionState.active_slide_index]
    $(oldSlide).fadeOut('fast', () => {
      $(oldSlide).hide()
      this.diablePrevious = true
      for (let i = 0; i < this.quizService.questionState.slides.length; i += 1) {
        const slide = this.quizService.questionState.slides[i]
        $(slide).hide()
      }
      this.quizService.questionState.active_slide_index -= 1
      const newSlide = this.quizService.questionState.slides[this.quizService.questionState.active_slide_index]
      $(newSlide).fadeIn(800, () => {
        $(newSlide).show()
        this.diablePrevious = false
        if (this.quizService.questionState.active_slide_index === 0) {
          this.diablePrevious = true
        }
      })
    })
    if (this.assesmentdata.questions.questions[this.quizService.questionState.active_slide_index - 1].questionType === 'mtf') {
      this.updateQuestionType(true)
    } else {
      this.updateQuestionType(false)
    }
  }

  ngOnDestroy() {
    if (this.timerSubscription) {
      this.timerSubscription.unsubscribe()
    }
    this.startTime = 0
    this.timeLeft = 0
  }

  getCorrectAnswerPopUp(): boolean {
    const config = JSON.parse(localStorage.getItem('private') || '{}')
    const isDisplayAnswer = config?.orgData?.assessmentConfig?.isCorrectAnswerPopUp ?? false

    const generalConfig = this.assesmentdata?.generalData?.isCorrectAnswerPopUp
    const shouldCheckPopup = generalConfig !== undefined ? generalConfig : isDisplayAnswer
    if (!shouldCheckPopup) {
      return false
    }
    if (this.result === 100 || this.result < this.passPercentage) {
      return false
    }
    return true
  }


}
