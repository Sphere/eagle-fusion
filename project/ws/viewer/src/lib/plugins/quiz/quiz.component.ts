/* eslint-disable  @typescript-eslint/no-non-null-assertion */
import {
  Component,
  ElementRef,
  Input,
  OnChanges, OnDestroy,
  QueryList,
  SimpleChanges,
  ViewChild, ViewChildren,
  inject,
} from '@angular/core'
import { Location } from '@angular/common'
import { MatDialog } from '@angular/material/dialog'
import { MatSidenav } from '@angular/material/sidenav'
import { interval, Subject, Subscription } from 'rxjs'
import { map, takeUntil, first } from 'rxjs/operators'
import { NSQuiz } from './quiz.model'
import { QuestionComponent } from './components/question/question.component'
import { SubmitQuizDialogComponent } from './components/submit-quiz-dialog/submit-quiz-dialog.component'
import { OnConnectionBindInfo } from 'jsplumb'
import { QuizService } from './quiz.service'
import { EventService } from '../../../../../../../library/ws-widget/utils/src/public-api'
import { ViewerUtilService } from './../../viewer-util.service'
import { CompletionOnceService } from 'src/app/services/completion-once.service'
import { ActivatedRoute, Router } from '@angular/router'
import { AssesmentOverviewComponent } from './components/assesment-overview/assesment-overview.component'
import { AssesmentModalComponent } from './components/assesment-modal/assesment-modal.component'
import { AssesmentCloseModalComponent } from './components/assesment-close-modal/assesment-close-modal.component'
import { CloseQuizModalComponent } from './components/close-quiz-modal/close-quiz-modal.component'
import { get, isNull } from 'lodash'
import { QuizModalComponent } from './components/quiz-modal/quiz-modal.component'
import { ViewerDataService } from '../../viewer-data.service'
import { PlayerStateService } from '../../player-state.service'
import { ConfirmmodalComponent } from './confirm-modal-component'
import { CongratulationsPopupComponent } from './components/congratulations-popup/congratulations-popup.component'
import {
  NsContent,
  WidgetContentService,
} from '@ws-widget/collection'
import {
  LoggerService,
  ConfigurationsService,
} from '@ws-widget/utils'
import moment from 'moment'
import _ from 'lodash'
import { MatSnackBar } from '@angular/material/snack-bar'
import { TranslateService } from '@ngx-translate/core'

/** The resource an overview / attempt belongs to, captured when the overview opens. */
interface IQuizResourceSnapshot {
  identifier: string
  artifactUrl: string
  name: string
  collectionId: string
}

/** One attempt: the resource plus the questions fetched for it. */
interface IQuizAttempt extends IQuizResourceSnapshot {
  quiz: any
}
// import { SearchApiService } from '../../../../../app/src/lib/routes/search/apis/search-api.service'
@Component({
  standalone: false,
  selector: 'viewer-plugin-quiz',
  templateUrl: './quiz.component.html',
  styleUrls: ['./quiz.component.scss'],

})
export class QuizComponent implements OnChanges, OnDestroy {
  [x: string]: any

  @Input() identifier = ''
  @Input() artifactUrl = ''
  @Input() name = ''
  @Input() learningObjective = ''
  @Input() complexityLevel = ''
  @Input() duration = 0
  @Input() collectionId = ''
  @Input() viewStateChange: boolean | undefined
  @Input() progressStatus = ''
  @Input() quizJson = {
    timeLimit: 0,
    questions: [
      {
        multiSelection: false,
        question: '',
        questionId: '',
        options: [
          {
            optionId: '',
            text: '',
            isCorrect: false,
          },
        ],
      },
    ],
    isAssessment: false,
    passPercentage: 60,
  }
  @ViewChildren('questionsReference') questionsReference: QueryList<QuestionComponent> | null = null
  @ViewChild('sidenav', { static: false }) sideNav: MatSidenav | null = null
  @ViewChild('submitModal', { static: false }) submitModal: ElementRef | null = null
  currentQuestionIndex = 0
  currentTheme = ''
  fetchingResultsStatus: NSQuiz.FetchStatus = 'none'
  isCompleted = false
  isIdeal = false
  isSubmitted = false
  /** True from the first inline submit until it fails or the quiz restarts; timer expiry and the confirm dialog cannot both submit. */
  private submitInProgress = false
  markedQuestions = new Set([])
  numCorrectAnswers = 0
  numIncorrectAnswers = 0
  numUnanswered = 0
  passPercentage = 0
  questionAnswerHash: { [questionId: string]: string[] } = {}
  result = 0
  sidenavMode = ''
  sidenavOpenDefault = false
  startTime = 0
  submissionState: NSQuiz.TQuizSubmissionState = 'unanswered'
  telemetrySubscription: Subscription | null = null
  timeLeft = 0
  timerSubscription: Subscription | null = null
  viewState: NSQuiz.TQuizViewMode = 'initial'
  paramSubscription: Subscription | null = null
  public dialogOverview: any
  public dialogAssesment: any
  public dialogQuiz: any
  showCompletionMsg = false
  enrolledCourse: any
  castResourceSubscribe: any
  // **CRITICAL**: Store assessment progress to avoid redundant fetches
  private assessmentCurrentProgress: any = null
  /** Attempt pinned when Start was pressed; resume paths reopen this, never the latest inputs. */
  private currentAttempt: IQuizAttempt | null = null
  private overviewTimer: ReturnType<typeof setTimeout> | null = null
  private destroyed = false
  /** Consecutive failed question loads; the overview is reopened for a retry at most MAX_LOAD_RETRIES times. */
  private questionLoadFailures = 0
  private static readonly MAX_LOAD_RETRIES = 3
  private readonly snackBar = inject(MatSnackBar)
  private readonly translate = inject(TranslateService)
  private readonly completionOnce = inject(CompletionOnceService)
  /*
* to unsubscribe the observable
*/
  public unsubscribe = new Subject<void>()
  isAsha = false
  private readonly isAshaSubscription: Subscription
  private readonly isCurrentcardDataSubscribe: Subscription
  overviewData: any = {}
  constructor(
    private readonly events: EventService,
    public dialog: MatDialog,
    private readonly quizSvc: QuizService,
    private readonly viewerSvc: ViewerUtilService,
    public route: ActivatedRoute,
    public location: Location,
    public viewerDataSvc: ViewerDataService,
    public playerStateService: PlayerStateService,
    public router: Router,
    private readonly contentSvc: WidgetContentService,
    private readonly loggerSvc: LoggerService,
    private readonly configSvc: ConfigurationsService,
    private readonly viewSvc: ViewerUtilService
  ) {

  }

  // Same pass mark the overview dialog shows (60% when the quiz file does not set one).
  get introPassPercentage(): number {
    return this.quizJson && this.quizJson.hasOwnProperty('passPercentage') ? this.quizJson.passPercentage : 60
  }

  openOverviewDialog() {
    if (this.destroyed) {
      return
    }
    this.overviewData = {
      learningObjective: this.learningObjective,
      complexityLevel: this.complexityLevel,
      duration: this.duration,
      timeLimit: this.quizJson?.timeLimit,
      noOfQuestions: this.quizJson?.questions.length,
      progressStatus: this.progressStatus,
      isNqocnContent: this.isNqocnContent,
      isAssessment: get(this.quizJson, 'isAssessment'),
      subtitle: this.name,
      passPercentage: (this.quizJson && this.quizJson.hasOwnProperty('passPercentage')) ? this.quizJson?.passPercentage : 60,
    }
    if (!this.dialogOverview) {
      this.dialog.closeAll()
      this.dialogOverview = this.dialog.open(AssesmentOverviewComponent, {
        width: '542px',
        maxWidth: '95vw',
        panelClass: 'overview-modal',
        backdropClass: 'overview-backdrop',
        disableClose: true,
        data: this.overviewData,
      })

      // Pin the resource this overview belongs to. Questions fetched after Start must be
      // submitted under the same identifier they were fetched for.
      const snapshot = this.captureResource()
      this.dialogOverview.afterClosed().pipe(takeUntil(this.unsubscribe)).subscribe(async (result: any) => {
        this.dialogOverview = null
        await this.handleOverviewDialogClose(result, snapshot)
      })
    }
  }

  private captureResource(): IQuizResourceSnapshot {
    return {
      identifier: this.identifier,
      artifactUrl: this.artifactUrl,
      name: this.name,
      collectionId: this.collectionId,
    }
  }

  /** False once the plugin is destroyed or its inputs now point at another resource. */
  private isCurrent(snapshot: IQuizResourceSnapshot): boolean {
    return !this.destroyed
      && !!snapshot.identifier
      && snapshot.identifier === this.identifier
      && snapshot.artifactUrl === this.artifactUrl
  }

  private hasRealQuestions(quiz: any): boolean {
    return Array.isArray(quiz?.questions) && quiz.questions.some((q: NSQuiz.IQuestion) => !!q?.questionId)
  }

  private async handleOverviewDialogClose(result: any, snapshot: IQuizResourceSnapshot): Promise<void> {
    // The overview is also closed without a result: dialog.closeAll() when the next quiz opens,
    // or when the learner moves to another lesson. Reading result.event then threw
    // ("Cannot read properties of undefined (reading 'event')"). No result means no choice was
    // made, so there is nothing to do, which is what the throw ended up doing anyway.
    if (!result) {
      return
    }
    if (result.event !== 'close-overview') {
      if (!this.isCurrent(snapshot)) {
        return
      }
      const res = await this.transformQuiz(snapshot.artifactUrl)
      if (!this.isCurrent(snapshot)) {
        return
      }
      if (!this.hasRealQuestions(res)) {
        this.questionLoadFailures += 1
        this.loggerSvc.warn('Quiz questions could not be loaded for', snapshot.identifier)
        this.snackBar.open(this.translate.instant('QUIZ_LOAD_ERR'), undefined, { duration: 3000 })
        if (this.questionLoadFailures < QuizComponent.MAX_LOAD_RETRIES) {
          this.openOverviewDialog()
        }
        return
      }
      this.questionLoadFailures = 0
      // Build a fresh quiz object for this attempt instead of mutating the @Input object.
      // Metadata (pass %, time limit, isAssessment) comes from the route's load when it
      // succeeded, otherwise from the file just fetched.
      const base = this.hasRealQuestions(this.quizJson)
        ? this.quizJson
        : { ...res, isAssessment: res.isAssessment ?? true, passPercentage: res.passPercentage || 60 }
      this.quizJson = { ...base, questions: res.questions }
      this.currentAttempt = { ...snapshot, quiz: this.quizJson }
      // a new attempt: its result may be sent as a completion once more (result and Done share one)
      this.completionOnce.beginAttempt(this.identifier)
      if (get(this.quizJson, 'isAssessment')) {
        this.openAssesmentDialog(this.currentAttempt)
      } else {
        this.openQuizDialog(this.currentAttempt)
      }
      return
    }
    if (result.competency) {
      this.router.navigate([`/app/user/competency`])
    } else if (result.asha) {
      this.router.navigate([`page/home`])
    } else {
      this.navigateAfterOverviewClose()
    }
  }

  private navigateAfterOverviewClose(): void {
    this.playerStateService.playerState.pipe(first(), takeUntil(this.unsubscribe)).subscribe((data: any) => {
      // 1. Last resource of the course (no next resource): go to the course overview.
      if (isNull(data.nextResource)) {
        this.navigateToCourseOverview()
        return
      }
      // 2. There is a next resource. prevResource does not change the outcome: the first
      //    resource (prevResource null) and any later one (prevResource set) take the same
      //    path, so it is deliberately not checked here.
      // 2a. Gating on and this resource not yet complete: hold the learner on the overview.
      if (this.viewerDataSvc.gatingEnabled && data.currentCompletionPercentage !== 100) {
        this.navigateToCourseOverview()
        return
      }
      // 2b. Gating off, or gating on and the resource complete: move to the next resource.
      this.router.navigate([data.nextResource], { queryParamsHandling: 'preserve' })
    })
  }
  private async transformQuiz(url: string): Promise<NSQuiz.IQuiz | undefined> {
    if (!url || url.indexOf('/content') === -1) {
      return undefined
    }
    const artifactUrl = this.viewSvc.getCompetencyAuthoringUrl(url.split('/content')[1])
    // Runs when the learner presses Start: the file is already in the session cache, so the
    // questions open at once instead of after another download. Each call gets a fresh copy.
    let quizJSON: NSQuiz.IQuiz = await this.viewSvc.getQuizFile(artifactUrl || '')
      .catch((_err: any) => {
      })
    if (quizJSON && quizJSON.questions) {
      quizJSON.questions.forEach((question: NSQuiz.IQuestion) => {
        if (question.multiSelection && question.questionType === undefined) {
          question.questionType = 'mcq-mca'
        } else if (!question.multiSelection && question.questionType === undefined) {
          question.questionType = 'mcq-sca'
        }
      })
    }
    return quizJSON
  }

  scroll(qIndex: number) {
    if (!this.sidenavOpenDefault) {
      if (this.sideNav) {
        this.sideNav.close()
      }
    }
    const questionElement = document.getElementById(`question${qIndex}`)
    if (questionElement) {
      questionElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    // Inputs changed: an attempt pinned to the previous resource no longer applies.
    if (changes.identifier || changes.artifactUrl) {
      this.currentAttempt = null
      this.questionLoadFailures = 0
    }
    if (this.viewState === 'initial') {
      this.clearOverviewTimer()
      this.overviewTimer = setTimeout(() => {
        this.overviewTimer = null
        this.openOverviewDialog()
      }, 500)
    }
    if (this.castResourceSubscribe) {
      this.castResourceSubscribe.unsubscribe()
    }
    this.castResourceSubscribe = this.viewerSvc.castResource.subscribe((content: any) => {
      setTimeout(() => {
        if (content) {
          if (content.type === 'Assessment') {
            this.viewState = 'initial'
          }
          if (content.openOverviewDialog) {
            this.openOverviewDialog()
          }
        }
      }, 0)
    })
    if (this.viewStateChange) {
      this.viewState = 'initial'
    }
    for (const change in changes) {
      if (change === 'quiz') {
        if (
          this.quizJson &&
          this.quizJson.timeLimit
        ) {
          this.quizJson.timeLimit *= 1000
        }
      }
    }
  }

  private clearOverviewTimer(): void {
    if (this.overviewTimer) {
      clearTimeout(this.overviewTimer)
      this.overviewTimer = null
    }
  }

  ngOnDestroy() {
    this.destroyed = true
    this.clearOverviewTimer()
    this.currentAttempt = null
    if (this.castResourceSubscribe) {
      this.castResourceSubscribe.unsubscribe()
    }
    if (this.timerSubscription) {
      this.timerSubscription.unsubscribe()
    }
    if (this.telemetrySubscription) {
      this.telemetrySubscription.unsubscribe()
    }
    // Close this resource's overview so its Start button cannot fire for the next resource.
    if (this.dialogOverview) {
      this.dialogOverview.close()
      this.dialogOverview = null
    }
    this.unsubscribe.next()
    this.unsubscribe.complete()

    this.startTime = 0
    this.timeLeft = 0

    if (this.isAshaSubscription) {
      this.isAshaSubscription.unsubscribe()
    }

    if (this.isCurrentcardDataSubscribe) {
      this.isCurrentcardDataSubscribe.unsubscribe()
    }
  }

  openCongratulationPopup(): Promise<boolean> {
    const dialogRef = this.dialog.open(CongratulationsPopupComponent, {
      panelClass: 'congratulations-dialog',
      data: { collectionId: this.collectionId },
    })
    return dialogRef.afterClosed().toPromise().then((result: any) => {
      return !!result?.completed
    })
  }

  /** The attempt to (re)open: the pinned one if it still matches the inputs, else one built from the inputs. */
  private resolveAttempt(attempt?: IQuizAttempt | null): IQuizAttempt {
    const candidate = attempt || this.currentAttempt
    if (candidate && this.isCurrent(candidate)) {
      return candidate
    }
    return { ...this.captureResource(), quiz: this.quizJson }
  }

  openAssesmentDialog(attempt?: IQuizAttempt | null) {
    const current = this.resolveAttempt(attempt)
    // **CRITICAL**: Fetch current progress before opening modal
    let userId = ''
    if (this.configSvc.userProfile) {
      userId = this.configSvc.userProfile.userId || ''
    }
    const batchId = this.route.snapshot.queryParams.batchId

    const req: any = {
      request: {
        userId,
        batchId: batchId || undefined,
        courseId: current.collectionId,
        contentIds: [current.identifier],
        fields: ['progressdetails'],
      },
    }

    const open = (currentProgress: any, withResourceMeta: boolean) => {
      // The learner may have moved to another resource while progress was loading.
      if (!this.isCurrent(current)) {
        return
      }
      this.dialogAssesment = this.dialog.open(AssesmentModalComponent, {
        panelClass: 'assesment-modal',
        disableClose: true,
        data: {
          questions: current.quiz,
          generalData: {
            identifier: current.identifier,
            artifactUrl: current.artifactUrl,
            name: current.name,
            collectionId: current.collectionId,
            gating: this.viewerDataSvc.gatingEnabled,
            ...(withResourceMeta ? {
              mimeType: this.viewerDataSvc?.resource?.mimeType,
              isCorrectAnswerPopUp: this.viewerDataSvc?.resource?.isCorrectAnswerPopUp || undefined,
            } : {}),
          },
          // **CRITICAL**: Pass existing progress data to modal so it doesn't reset completed assessments
          currentProgress,
        },
      })
      this.handleAssesmentDialogClose()
    }

    this.contentSvc.fetchContentHistoryV2(req).pipe(takeUntil(this.unsubscribe)).subscribe(
      (data: any) => {
        const currentProgress = data?.result?.contentList?.find((item: any) =>
          item.contentId === current.identifier
        )
        // **CRITICAL**: Store the progress for use in close handler to avoid redundant fetch
        this.assessmentCurrentProgress = currentProgress || null
        open(this.assessmentCurrentProgress, true)
      },
      error => {
        this.loggerSvc.warn('Failed to fetch progress before opening assessment:', error)
        // On error, still open modal without progress data
        open(null, false)
      }
    )
  }

  /**
   * Navigate after assessment completion based on gating and resources
   */
  private navigateAfterAssessment(): void {
    const isAsha = this.route.snapshot.queryParams.isAsha === 'true'
    this.playerStateService.playerState.pipe(first(), takeUntil(this.unsubscribe)).subscribe((data: any) => {
      if (isNull(data.nextResource)) {
        // ASHA course completion is surfaced by the TOC's complete-courses modal (opened
        // from the progress update just fired), which stays in the viewer — so don't route
        // to /app/toc here.
        if (isAsha) {
          return
        }
        // Last resource in the course. If this attempt completes the course, show the
        // completion congratulations (same flow as the quiz plugin / mobile app) before
        // routing to the course overview; otherwise route directly.
        this.handleCourseCompletionOrNavigate(data)
      } else {
        // Has next resource
        if (this.viewerDataSvc.gatingEnabled) {
          // If gating is enabled, only navigate if passed (completion 100%)
          if (data.currentCompletionPercentage === 100) {
            this.router.navigate([data.nextResource], { queryParamsHandling: 'preserve' })
          } else if (!isAsha) {
            // Gating enabled but not completed - go to TOC overview (ASHA stays in viewer)
            this.navigateToCourseOverview()
          }
        } else {
          // No gating - always allow navigation to next resource
          this.router.navigate([data.nextResource], { queryParamsHandling: 'preserve' })
        }
      }
    })
  }

  /**
   * On the last resource, mirror the quiz plugin / mobile app behaviour: if the course is
   * now complete, show the congratulations popup + confirmation modal and route to the
   * course overview on confirm. Otherwise (or on any failure) route directly.
   */
  private handleCourseCompletionOrNavigate(data: any): void {
    let userId = ''
    if (this.configSvc.userProfile) {
      userId = this.configSvc.userProfile.userId || ''
    }
    // fresh: completion was just written; an older in-flight list would miss it.
    this.contentSvc.fetchUserBatchList(userId, { fresh: true }).subscribe(
      (courses: NsContent.ICourse[]) => {
        if (courses && courses.length) {
          this.enrolledCourse = courses.find((course: any) => course.courseId === this.collectionId)
        }
        // Show the "recently completed" message only if the course was completed just now.
        if (this.enrolledCourse && this.enrolledCourse.completedOn) {
          const completedDuration = moment.duration(moment(new Date()).diff(moment(this.enrolledCourse.completedOn)))
          this.showCompletionMsg = completedDuration.asMinutes() <= 0.5
        } else {
          this.showCompletionMsg = false
        }
        const courseCompleted =
          (this.enrolledCourse && this.enrolledCourse.completionPercentage === 100) ||
          data.currentCompletionPercentage === 100
        const otherFlowBusy = this.dialog.openDialogs.length > 0 || this.viewerDataSvc.isCourseCompletionFlowActive
        if (courseCompleted && this.contentSvc.showConformation && !otherFlowBusy) {
          this.viewerDataSvc.isCourseCompletionFlowActive = true
          this.openCongratulationPopup().then((isCompleted: boolean) => {
            if (isCompleted) {
              const confirmdialog = this.dialog.open(ConfirmmodalComponent, {
                width: '300px',
                height: '420px',
                panelClass: 'overview-modal',
                disableClose: true,
                data: { request: { courseId: this.collectionId }, message: 'COURSE_COMPLETION_MSG' },
              })
              confirmdialog.afterClosed().subscribe((res: any) => {
                this.viewerDataSvc.isCourseCompletionFlowActive = false
                if (res?.event === 'CONFIRMED') {
                  // Explicit save-and-refresh signal: app-toc-desktop.component.ts consumes this on
                  // the overview page to force a fresh rating-summary fetch for this exact course.
                  this.viewerDataSvc.lastRatingSubmittedCourseId = this.collectionId
                }
                if (res?.event === 'CONFIRMED' || res?.event === 'close-complete') {
                  this.navigateToCourseOverview()
                }
              })
            } else {
              this.viewerDataSvc.isCourseCompletionFlowActive = false
              this.navigateToCourseOverview()
            }
          })
        } else if (!otherFlowBusy) {
          this.navigateToCourseOverview()
        }
      },
      (error: any) => {
        this.loggerSvc.error('CONTENT HISTORY FETCH ERROR >', error)
        this.navigateToCourseOverview()
      }
    )
  }

  private navigateToCourseOverview(): void {
    this.router.navigate([`/app/toc/${this.collectionId}/overview`], {
      queryParams: {
        primaryCategory: 'Course',
        batchId: this.route.snapshot.queryParams.batchId,
      },
    })
  }

  private handleAssesmentDialogClose() {
    this.dialogAssesment.afterClosed().subscribe((result: any) => {
      this.loggerSvc.log(result?.event)
      if (result) {
        if (result.event === "NEXT_COMPETENCY" && result.competency) {
          this.nextCompetency()
        }
        if (result.event === "FAILED_COMPETENCY") {
          this.router.navigate([`/app/user/competency`])
        }
        if (result.event === "VIEW_COURSES") {
          this.viewCompetencyCourses(result)
        }

        if (result.event === "FAILED_ASHA") {
          this.router.navigate([`page/home`])
        }

        if (result.event === "VIEW_ASHA_COURSES") {
          this.navigateToAshaCourses(result)
          // this.viewCompetencyCourses(result)
        }

        if (result.event === "CLOSE") {
          if (result.competency) {
            this.router.navigate([`/app/user/competency`])
          } else if (result.asha) {
            this.router.navigate([`page/home`])
          } else {
            this.closeBtnDialog()
          }
        }

        if (result.event === 'RETAKE_QUIZ') {
          this.openOverviewDialog()
        } else if (result.event === 'DONE' || result.event === 'DONE_ASHA') {
          const Id = this.identifier
          const collectionId = this.collectionId
          const batchId = this.route.snapshot.queryParams.batchId

          // **CRITICAL**: Check if user failed and only update if new result is better than previous
          const userResult = result.result || 0
          const passPercentage = result.passPercentage || 0
          const userFailed = userResult < passPercentage

          if (userFailed) {
            // User failed - use stored progress from modal open to avoid redundant fetch
            const previousCompletion = this.assessmentCurrentProgress?.completionPercentage || 0

            // Update if: first attempt (previousCompletion === 0) OR new result is better than previous
            if (previousCompletion === 0 || userResult > previousCompletion) {
              // A failed attempt is never complete. buildProgressUpdateReq ignores `status` (only
              // `statusOverride` is read; application/json otherwise becomes 2) and turns anything
              // above 95% into 100% + status 2, so cap the percentage and force "in progress".
              const failedPercentage = Math.min(userResult, 95)
              const data2 = {
                current: failedPercentage,
                max_size: 100,
                mime_type: "application/json",
                completionPercentage: failedPercentage,
                statusOverride: 1,
              }
              this.viewerSvc.realTimeProgressUpdateV3(Id, data2, collectionId, batchId).subscribe(
                () => {
                  const messageData = {
                    contentList: [{
                      contentId: Id,
                      completionPercentage: failedPercentage,
                      status: 1,  // Consistent with API call
                    }],
                    type: 'assessment',
                  }
                  this.viewerSvc.generateInteractTelemetry('progress-update-success', {
                    contentId: Id,
                    completionPercentage: failedPercentage,
                    status: 1,  // Consistent with API call
                    mimeType: 'assessment',
                    batchId: batchId || '',
                  })
                  this.contentSvc.changeMessage(messageData)
                  // **CRITICAL**: Navigate after failed attempt
                  this.navigateAfterAssessment()
                },
                error => { this.loggerSvc.warn('Progress update failed:', error) }
              )
            } else {
              this.loggerSvc.log('Skipping progress update: New result not better than previous', { newResult: userResult, previousCompletion })
              // Still navigate even if we skip the update
              this.navigateAfterAssessment()
            }
          } else {
            // User passed - update to 100%
            const data2 = {
              current: 10,
              max_size: 10,
              mime_type: "application/json",
              completionPercentage: 100,
              status: 2,
            }
            // **CRITICAL**: Fire-and-forget pattern - do not read/parse API response
            // Send telemetry and changeMessage with pre-calculated data
            this.viewerSvc.realTimeProgressUpdateV3(Id, data2, collectionId, batchId).subscribe(
              () => {
                const messageData = {
                  contentList: [{
                    contentId: Id,
                    completionPercentage: 100,
                    status: 2,
                  }],
                  type: 'assessment',
                }
                this.viewerSvc.generateInteractTelemetry('progress-update-success', {
                  contentId: Id,
                  completionPercentage: 100,
                  status: 2,
                  mimeType: 'assessment',
                  batchId: batchId || '',
                })
                this.contentSvc.changeMessage(messageData)
                // **CRITICAL**: Navigate after passing
                this.navigateAfterAssessment()
              },
              error => { this.loggerSvc.warn('Progress update failed:', error) }
            )
          }
        }
      }
    })
  }

  navigateToAshaCourses(data) {
    let currentData

    currentData = this.contentSvc.getAshaCardData()

    if (data.competencyId && data.competencyLevel) {
      let identifier: any = this.getCourseId(
        data.competencyId,
        data.competencyLevel,
        currentData
      )

      if (!identifier) {
        // No course mapped to this level (self-assessment only) — nothing to open.
        this.router.navigate([`page/home`])
        return
      }

      this.contentSvc.getFilteredCourseSearchResults(identifier).subscribe((res) => {
        const navigationdata = res.result.content[0]
        let batchId = navigationdata.batches[0].batchId

        let ashaData = {
          isAsha: true,
          userid: this.configSvc.userProfile.userId || "",
          batchid: batchId,
          contentid: navigationdata.identifier,
          competencylevel: data.competencyLevel,
          completionpercentage: 0,
          progress: "course",
          competencyid: data.competencyId,
          competencyName: data?.title,
        }

        this.contentSvc.setAshaData(ashaData)

        this.router.navigate(
          [`/app/toc/${navigationdata.identifier}/overview`],
          {
            queryParams: {
              primaryCategory: "course",
              batchId: batchId,
              competencyid: data.competencyId,
              levelId: data.competencyLevel,
              courseid: data.courseid,
              isAsha: true,
            },
          }
        )
      })
    }
  }

  getCourseId(
    competencyId: string,
    levelId: string,
    ashaData: any
  ): string | null {
    // Iterate over the levels in the ashaData
    for (const level of ashaData?.levels || []) {
      // Check if the competencyId and levelId match
      if (
        String(level?.competencyId) == competencyId &&
        level.level == levelId
      ) {
        // A resolved id string, or a V1 [{ lang, id }] array
        const course = level.course
        if (Array.isArray(course)) {
          const matched = course.find((c: any) => c?.lang === ashaData?.lang) || course[0]
          return matched?.id || null
        }
        return course || null
      }
    }

    // If no match is found, return null
    return null
  }

  nextCompetency() {
    this.viewState = 'answer'
    this.playerStateService.playerState.pipe(first(), takeUntil(this.unsubscribe)).subscribe((data: any) => {
      if (isNull(data.nextResource)) {
        this.router.navigate([`/app/user/competency`])

      } else {
        // Just navigate. The route container resets isFetchingDataComplete, so the next
        // resource recreates the quiz plugin fresh, and that plugin opens its own overview
        // via ngOnChanges with the correct level data. Opening it from here — by resetting
        // viewState/dialogOverview or subscribing to the stale competencyAsessment$
        // (a BehaviorSubject still holding `true`, which fires immediately) — pops a second,
        // stale overview for the previous/completed level before navigation completes.
        this.router.navigate([data.nextResource], { queryParamsHandling: 'preserve' })
      }
      return
    })
  }

  viewCompetencyCourses(data: any) {
    if (data.competencyId && data.competencyLevel) {
      this.router.navigate(['/app/search'], {
        queryParams: {
          q: [
            `${data.competencyId}-${data.competencyLevel}`,
          ], competency: true,
        },
        queryParamsHandling: 'merge',
      })
    }
  }

  /*open quiz dialog*/
  openQuizDialog(attempt?: IQuizAttempt | null) {
    const current = this.resolveAttempt(attempt)
    // **CRITICAL**: Fetch current progress before opening modal
    let userId = ''
    if (this.configSvc.userProfile) {
      userId = this.configSvc.userProfile.userId || ''
    }
    const batchId = this.route.snapshot.queryParams.batchId

    const req: any = {
      request: {
        userId,
        batchId: batchId || undefined,
        courseId: current.collectionId,
        contentIds: [current.identifier],
        fields: ['progressdetails'],
      },
    }

    const open = (currentProgress: any) => {
      // The learner may have moved to another resource while progress was loading.
      if (!this.isCurrent(current)) {
        return
      }
      this.dialogQuiz = this.dialog.open(QuizModalComponent, {
        panelClass: 'quiz-modal',
        disableClose: true,
        data: {
          questions: current.quiz,
          generalData: {
            identifier: current.identifier,
            artifactUrl: current.artifactUrl,
            name: current.name,
            collectionId: current.collectionId,
            gating: this.viewerDataSvc.gatingEnabled,
          },
          // **CRITICAL**: Pass existing progress data to modal so it doesn't reset ongoing quizzes
          currentProgress,
        },
      })
      this.handleQuizDialogClose()
    }

    this.contentSvc.fetchContentHistoryV2(req).pipe(takeUntil(this.unsubscribe)).subscribe(
      (data: any) => {
        const currentProgress = data?.result?.contentList?.find((item: any) =>
          item.contentId === current.identifier
        )
        open(currentProgress || null)
      },
      error => {
        this.loggerSvc.warn('Failed to fetch progress before opening quiz:', error)
        // On error, still open modal without progress data
        open(null)
      }
    )
  }

  private handleQuizDialogClose() {
    this.dialogQuiz.afterClosed().subscribe((result: any) => {
      this.loggerSvc.log(result, 'res')
      if (result) {
        if (result.event === 'CLOSE') {
          this.closeQuizBtnDialog(result.event)
        }

        if (result.event === 'RETAKE_QUIZ') {
          this.closeQuizBtnDialog(result.event)
        } else if (result.event === 'DONE' || result.event === 'DONE_ASHA') {

          const Id = this.identifier
          const collectionId = this.collectionId
          const batchId = this.route.snapshot.queryParams.batchId

          const data2 = {
            current: 10,
            max_size: 10,
            mime_type: "application/json",
            completionPercentage: 100,
            status: 2,
          }
          // **CRITICAL**: Fire-and-forget pattern - do not read/parse API response
          // Send telemetry and changeMessage with pre-calculated data
          this.viewerSvc.realTimeProgressUpdateV3(Id, data2, collectionId, batchId).subscribe(
            () => {
              const messageData = {
                contentList: [{
                  contentId: Id,
                  completionPercentage: 100,
                  status: 2,
                }],
                type: 'quiz',
              }
              this.viewerSvc.generateInteractTelemetry('progress-update-success', {
                contentId: Id,
                completionPercentage: 100,
                status: 2,
                mimeType: 'quiz',
                batchId: batchId || '',
              })
              this.contentSvc.changeMessage(messageData)
            },
            error => { this.loggerSvc.warn('Progress update failed:', error) }
          )

          let userId
          if (this.configSvc.userProfile) {
            userId = this.configSvc.userProfile.userId || ''
          }
          // fresh: this runs right after the progress write above.
          this.contentSvc.fetchUserBatchList(userId, { fresh: true }).subscribe(
            async (courses: NsContent.ICourse[]) => {
              if (this.collectionId) {
                if (courses && courses.length) {
                  this.enrolledCourse = courses.find(course => {
                    const identifier = this.collectionId || ''
                    if (course.courseId !== identifier) {
                      return undefined
                    }
                    return course
                  })
                }
                this.loggerSvc.log(this.enrolledCourse)
                const customerDate = moment(this.enrolledCourse.completedOn)
                const dateNow = moment(new Date())
                const duration = moment.duration(dateNow.diff(customerDate))
                if (this.enrolledCourse && duration.asMinutes() <= 0.5) {
                  this.showCompletionMsg = true
                } else {
                  this.showCompletionMsg = false
                }
                this.playerStateService.playerState.pipe(first(), takeUntil(this.unsubscribe)).subscribe((data: any) => {

                  if (isNull(data.nextResource)) {
                    // tslint:disable-next-line
                    if (this.enrolledCourse && this.enrolledCourse!.completionPercentage === 100
                      && this.contentSvc.showConformation) {
                      const isDialogOpen = this.dialog.openDialogs.length > 0 || this.viewerDataSvc.isCourseCompletionFlowActive
                      if (!isDialogOpen) {
                        this.openCongratulationPopup().then(isCompleted => {
                          if (isCompleted) {
                            const confirmdialog = this.dialog.open(ConfirmmodalComponent, {
                              width: '300px',
                              height: '420px',
                              panelClass: 'overview-modal',
                              disableClose: true,
                              data: { request: data, message: 'COURSE_COMPLETION_MSG' },
                            })

                            confirmdialog.afterClosed().subscribe((res: any) => {
                              this.viewerDataSvc.isCourseCompletionFlowActive = false
                              if (res?.event === 'CONFIRMED') {
                                this.viewerDataSvc.lastRatingSubmittedCourseId = this.collectionId
                                this.router.navigate([`/app/toc/${this.collectionId}/overview`], {
                                  queryParams: {
                                    primaryCategory: 'Course',
                                    batchId: this.route.snapshot.queryParams.batchId,
                                  },
                                })
                              }
                            })
                          } else {
                            this.viewerDataSvc.isCourseCompletionFlowActive = false
                            return
                          }
                        })
                      }

                    }
                  } else {
                    this.router.navigate([data.nextResource], { queryParamsHandling: 'preserve' })
                  }
                  return
                })
              }
            },
            (error: any) => {
              this.loggerSvc.error('CONTENT HISTORY FETCH ERROR >', error)
            },
          )
        }
      }
    })
  }
  closeQuizBtnDialog(event: string) {
    const dialogRef = this.dialog.open(CloseQuizModalComponent, {
      panelClass: 'assesment-close-modal',
      disableClose: true,
      data: {
        type: event,
      },
    })
    dialogRef.afterClosed().subscribe((result: any) => {
      // Optional chaining: the dialog can close without a result (closeAll / navigation).
      if (result?.event === 'CLOSE') {
        dialogRef.close()
        this.dialog.closeAll()
        this.playerStateService.playerState.pipe(first(), takeUntil(this.unsubscribe)).subscribe((data: any) => {
          if (isNull(data.nextResource)) {
            this.router.navigate([`/app/toc/${this.collectionId}/overview`], {
              queryParams: {
                primaryCategory: 'Course',
                batchId: this.route.snapshot.queryParams.batchId,
              },
            })
          } else if (!isNull(data.prevResource)) {
            this.router.navigate([data.prevResource], { queryParamsHandling: 'preserve' })
          }
          return
        })
      } else if (result.event === 'NO') {
        this.openQuizDialog()
      } else if (result.event === 'RETAKE_QUIZ') {
        this.openOverviewDialog()
      }
    })
  }
  closeBtnDialog() {
    const dialogRef = this.dialog.open(AssesmentCloseModalComponent, {
      panelClass: 'assesment-close-modal',
      disableClose: true,
    })
    dialogRef.afterClosed().subscribe((result: any) => {
      // Optional chaining: the dialog can close without a result (closeAll / navigation).
      if (result?.event === 'CLOSE') {
        dialogRef.close()
        this.dialog.closeAll()
        this.playerStateService.playerState.pipe(first(), takeUntil(this.unsubscribe)).subscribe((data: any) => {
          if (isNull(data.nextResource)) {
            this.router.navigate([`/app/toc/${this.collectionId}/overview`], {
              queryParams: {
                primaryCategory: 'Course',
                batchId: this.route.snapshot.queryParams.batchId,
              },
            })
          } else if (!isNull(data.prevResource)) {
            this.router.navigate([data.prevResource], { queryParamsHandling: 'preserve' })
          }

          return
        })
      } else if (result.event === 'NO') {
        this.openOverviewDialog()
      }
    })
  }

  overViewed(event: NSQuiz.TUserSelectionType) {
    if (this.timerSubscription) {
      this.timerSubscription.unsubscribe()
    }
    if (event === 'start') {
      this.startQuiz()
    } else if (event === 'skip') {
    }
  }

  startQuiz() {
    // a new attempt (also reached from Retake): its result may be sent as a completion once more
    this.completionOnce.beginAttempt(this.identifier)
    this.submitInProgress = false
    this.sidenavOpenDefault = true
    setTimeout(() => { this.sidenavOpenDefault = false }, 500)
    this.viewState = 'attempt'
    this.startTime = Date.now()
    this.markedQuestions = new Set([])
    this.questionAnswerHash = {}
    this.currentQuestionIndex = 0
    this.timeLeft = this.quizJson.timeLimit
    if (this.quizJson.timeLimit > -1) {
      this.timerSubscription = interval(100)
        .pipe(
          map(
            () =>
              this.startTime + this.quizJson.timeLimit - Date.now(),
          ),
        )
        .subscribe(_timeRemaining => {
          this.timeLeft -= 0.1
          if (this.timeLeft < 0) {
            this.isIdeal = true
            this.timeLeft = 0
            if (this.timerSubscription) {
              this.timerSubscription.unsubscribe()
            }
            this.submitQuiz()
          }
        })
    }
  }
  reTakeQuiz() {
    this.startQuiz()
  }
  fillSelectedItems(question: NSQuiz.IQuestion, optionId: string) {
    this.raiseTelemetry('mark', optionId, 'click')
    if (this.viewState === 'answer') {
      if (this.questionsReference) {
        this.questionsReference.forEach(questionReference => {
          questionReference.reset()
        })
      }
    }
    this.viewState = 'attempt'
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
  }

  proceedToSubmit() {
    if (this.timeLeft) {
      if (
        Object.keys(this.questionAnswerHash).length !==
        this.quizJson.questions.length
      ) {
        this.submissionState = 'unanswered'
      } else if (this.markedQuestions.size) {
        this.submissionState = 'marked'
      } else {
        this.submissionState = 'answered'
      }
      const dialogRef = this.dialog.open(SubmitQuizDialogComponent, {
        width: '250px',
        data: this.submissionState,
      })

      dialogRef.afterClosed().subscribe(result => {
        if (result) {
          this.submitQuiz()
        }
      })
    }
  }

  submitQuiz() {
    if (this.submitInProgress) {
      return
    }
    this.submitInProgress = true
    this.raiseTelemetry('quiz', null, 'submit')
    this.isSubmitted = true
    // Stop the attempt's timers only. Calling ngOnDestroy() here would mark the plugin destroyed
    // and close its subscriptions while it is still on screen.
    this.stopAttemptTimers()
    this.startTime = 0
    this.timeLeft = 0
    if (!this.quizJson.isAssessment) {
      this.viewState = 'review'
      this.calculateResults()
    } else {
      this.viewState = 'answer'
    }
    const submitQuizJson = JSON.parse(JSON.stringify(this.quizJson))
    this.fetchingResultsStatus = 'fetching'
    const requestData: NSQuiz.IQuizSubmitRequest = this.quizSvc.createAssessmentSubmitRequest(
      this.identifier,
      this.name,
      {
        ...submitQuizJson,
        timeLimit: this.quizJson.timeLimit * 1000,
      },
      this.questionAnswerHash,
    )
    const sanitizedRequestData: NSQuiz.IQuizSubmitRequest = this.quizSvc.sanitizeAssessmentSubmitRequest(requestData)
    sanitizedRequestData['artifactUrl'] = this.artifactUrl
    sanitizedRequestData['contentId'] = this.identifier
    sanitizedRequestData['courseId'] = this.collectionId
    sanitizedRequestData['batchId'] = this.route.snapshot.queryParams.batchId
    sanitizedRequestData['userId'] = localStorage.getItem('userUUID')
    this.quizSvc.submitQuizV2(sanitizedRequestData).subscribe(
      (res: NSQuiz.IQuizSubmitResponse) => {
        window.scrollTo(0, 0)
        if (this.quizJson.isAssessment) {
          this.isIdeal = true
        }
        this.fetchingResultsStatus = 'done'
        this.numCorrectAnswers = res.correct
        this.numIncorrectAnswers = res.inCorrect
        this.numUnanswered = res.blank
        this.passPercentage = this.collectionId === 'lex_auth_0131241730330624000' ? 70 : res.passPercent // NQOCN Course ID
        this.result = res.result
        if (this.result >= 0) {
          this.isCompleted = true
          const Id = this.identifier
          const collectionId = this.collectionId
          const batchId = this.route.snapshot.queryParams.batchId

          const data2 = {
            current: 10,
            max_size: 10,
            mime_type: "application/json",
            completionPercentage: 100,
            status: 2,
          }
          // **CRITICAL**: Fire-and-forget pattern - do not read/parse API response
          // Send telemetry and changeMessage with pre-calculated data
          this.viewerSvc.realTimeProgressUpdateV3(Id, data2, collectionId, batchId).subscribe(
            () => {
              const messageData = {
                contentList: [{
                  contentId: Id,
                  completionPercentage: 100,
                  status: 2,
                }],
                type: 'quiz',
              }
              this.viewerSvc.generateInteractTelemetry('progress-update-success', {
                contentId: Id,
                completionPercentage: 100,
                status: 2,
                mimeType: 'quiz',
                batchId: batchId || '',
              })
              this.contentSvc.changeMessage(messageData)
            },
            error => { this.loggerSvc.warn('Progress update failed:', error) }
          )
        }
      },
      (_error: any) => {
        this.fetchingResultsStatus = 'error'
        this.submitInProgress = false
      },
    )
  }

  private stopAttemptTimers(): void {
    if (this.timerSubscription) {
      this.timerSubscription.unsubscribe()
      this.timerSubscription = null
    }
    if (this.telemetrySubscription) {
      this.telemetrySubscription.unsubscribe()
      this.telemetrySubscription = null
    }
  }

  showAnswers() {
    this.showMtfAnswers()
    this.showFitbAnswers()
    this.viewState = 'answer'
  }

  showMtfAnswers() {
    if (this.questionsReference) {
      this.questionsReference.forEach(questionReference => {
        questionReference.matchShowAnswer()
      })
    }
  }

  showFitbAnswers() {
    if (this.questionsReference) {
      this.questionsReference.forEach(questionReference => {
        questionReference.functionChangeBlankBorder()
      })
    }
  }

  /** Order-independent key for an answer set; sorts a copy so the stored answers are not reordered. */
  private sortedOptionKey(options: string[]): string {
    return [...options].sort((a, b) => String(a).localeCompare(String(b))).join(',')
  }

  calculateResults() {
    const correctAnswers = this.quizJson.questions.map(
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
    correctAnswers.forEach(answer => {
      const correctOptions = answer.correctOptions
      const correctMtfOptions = answer.correctMtfOptions
      let selectedOptions: any =
        this.questionAnswerHash[answer.questionId] || []
      if (
        answer.questionType === 'fitb' &&
        this.questionAnswerHash[answer.questionId] &&
        this.questionAnswerHash[answer.questionId][0]
      ) {
        selectedOptions =
          this.questionAnswerHash[answer.questionId][0].split(',') || []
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
        if (correctFlag && !unTouched) {
          this.numCorrectAnswers += 1
        } else if (!unTouched) {
          this.numIncorrectAnswers += 1
        }
        this.showFitbAnswers()
      } else if (answer.questionType === 'mtf') {
        let unTouched = false
        let correctFlag = true
        if (selectedOptions.length < 1 || selectedOptions[0].length < 1) {
          unTouched = true
        } else if (selectedOptions[0].length < correctMtfOptions.length) {
          correctFlag = false
        }
        if (selectedOptions && selectedOptions[0]) {
          (selectedOptions[0] as any[]).forEach(element => {
            const b = element.sourceId
            if (correctMtfOptions) {
              const option = correctMtfOptions[(b.slice(-1) as number) - 1] || { match: '' }
              const match = option.match
              if (match && match.trim() === element.target.innerHTML.trim()
              ) {
                element.setPaintStyle({
                  stroke: '#357a38',
                })
                this.setBorderColor(element, '#357a38')
              } else {
                element.setPaintStyle({
                  stroke: '#f44336',
                })
                correctFlag = false
                this.setBorderColor(element, '#f44336')
              }
            }
          })
        }
        if (correctFlag && !unTouched) {
          this.numCorrectAnswers += 1
        } else if (!unTouched) {
          this.numIncorrectAnswers += 1
        }
      } else {
        if (
          this.sortedOptionKey(correctOptions) === this.sortedOptionKey(selectedOptions)
        ) {
          this.numCorrectAnswers += 1
        } else if (selectedOptions.length > 0) {
          this.numIncorrectAnswers += 1
        }
      }
    })
    this.numUnanswered =
      this.quizJson.questions.length -
      this.numCorrectAnswers -
      this.numIncorrectAnswers
  }

  setBorderColor(connection: OnConnectionBindInfo, color: string) {
    const connectionSourceId = document.getElementById(connection.sourceId)
    const connectionTargetId = document.getElementById(connection.targetId)
    if (connectionSourceId) {
      connectionSourceId.style.borderColor = color
    }
    if (connectionTargetId) {
      connectionTargetId.style.borderColor = color
    }
  }

  isQuestionAttempted(questionId: string): boolean {
    return !(Object.keys(this.questionAnswerHash).indexOf(questionId) === -1)
  }

  isQuestionMarked(questionId: string) {
    return this.markedQuestions.has(questionId as unknown as never)
  }

  markQuestion(questionId: string) {
    if (this.markedQuestions.has(questionId as unknown as never)) {
      this.markedQuestions.delete(questionId as unknown as never)
    } else {
      this.markedQuestions.add(questionId as unknown as never)
    }
  }

  raiseTelemetry(action: string, optionId: string | null, event: string) {
    if (optionId) {
      this.events.raiseInteractTelemetry(
        action,
        event,
        "quiz",
        {
          id: optionId,
          type: 'quiz',
          version: '',
          rollup: {},
        },
        {
          values: [{
            optionId,
          }],
        }
      )
    } else {
      this.events.raiseInteractTelemetry(action, event, 'quiz', {
        id: this.identifier,
        type: 'quiz',
        version: '',
        rollup: {},
      }, {
        values: [{
          contentId: this.identifier,
        }],
      })
    }
  }
}