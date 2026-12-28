import { AfterViewInit, ChangeDetectorRef, Component, Inject, NgZone, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core'
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog'
import { MatSnackBar } from '@angular/material/snack-bar'
import { ActivatedRoute } from '@angular/router'
import { interval, Subject, Subscription } from 'rxjs'
import { map } from 'rxjs/operators'
import { NSQuiz } from '../../quiz.model'
import { QuizService } from '../../quiz.service'
declare let $: any
import { LoggerService, ValueService } from '@ws-widget/utils'
import { round } from 'lodash'
import { TranslateService } from '@ngx-translate/core'
@Component({
    standalone: false,
    selector: 'viewer-quiz-modal',
    templateUrl: './quiz-modal.component.html',
    styleUrls: ['./quiz-modal.component.scss'],
    encapsulation: ViewEncapsulation.None,
    
})
export class QuizModalComponent implements OnInit, AfterViewInit, OnDestroy {
  isXSmall$ = this.valueSvc.isXSmall$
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
  fetchingResultsStatus: NSQuiz.FetchStatus = 'none'
  /** True from the first submit until it fails; a double-click on the last Next must not submit twice. */
  submitInProgress = false
  questionAnswerHash: any = {}
  timerSubscription: Subscription | null = null
  dialog: any
  tabActive = false
  userAnswer: any
  showAnswer = false
  disableSubmit = true
  disableContinue = false
  /*
* to unsubscribe the observable
*/
  public unsubscribe = new Subject<void>()
  // tslint:disable-next-line: allow-leading-underscore
  public activeSlideIndex = 0

  viewState: NSQuiz.TQuizViewMode = 'initial'
  constructor(
    public dialogRef: MatDialogRef<QuizModalComponent>,
    @Inject(MAT_DIALOG_DATA) public assesmentdata: any,
    public quizService: QuizService,
    public route: ActivatedRoute,
    private readonly valueSvc: ValueService,
    private readonly snackBar: MatSnackBar,
    private readonly logger: LoggerService,
    private readonly translate: TranslateService,
    private readonly ngZone: NgZone,
    private readonly cdr: ChangeDetectorRef,
  ) {

  }
  ngAfterViewInit() {
    this.logger.log(this.assesmentdata, 'qui')
    if (this.assesmentdata.questions.questions[0].questionType === 'mtf') {
      this.updateQuestionType(true)
    }
  }
  updateQuestionType(status: any) {
    this.quizService.updateMtf.next(status)
  }
  ngOnInit() {
    this.timeLeft = this.assesmentdata.questions.timeLimit
    this.startTime = Date.now()
    this.timer(this.timeLeft)
    this.totalQuestion = Object.keys(this.assesmentdata.questions.questions).length
    this.questionAnswerHash = {}
  }

  closePopup() {
    this.dialogRef.close({ event: 'CLOSE' })
  }
  closeDone() {
    // Report DONE only once the server has accepted the submission.
    // `fetchingResultsStatus` becomes 'done' inside the submitQuizV2 success callback,
    // so it proves the score was recorded; `isCompleted` is set before the request is
    // even made and proves nothing. Marking the content complete with no recorded
    // score makes course completion fire ahead of the score, and the certificate is
    // then generated with an empty maxScore.
    if (this.fetchingResultsStatus !== 'done') {
      this.dialogRef.close({ event: 'CLOSE' })
      return
    }
    this.dialogRef.close({ event: 'DONE' })
  }
  retakeQuiz() {
    this.dialogRef.close({ event: 'RETAKE_QUIZ' })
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
                this.isIdeal = true
                this.timeLeft = 0
                if (this.timerSubscription) {
                  this.timerSubscription.unsubscribe()
                }
                this.tabIndex = 1
                this.tabActive = true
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
    this.questionAnswerHash['qslideIndex'] = qindex
    this.disableSubmit = false
  }

  proceedToSubmit() {
    this.submitQuiz()
  }

  private openSnackbar(primaryMsg: string, duration = 5000) {
    this.snackBar.open(primaryMsg, 'X', {
      duration,
    })
  }

  submitQuiz() {
    if (this.submitInProgress) {
      return
    }
    this.submitInProgress = true
    this.ngOnDestroy()
    this.isCompleted = true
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
    this.quizService.submitQuizV2(sanitizedRequestData).subscribe(
      (res: NSQuiz.IQuizSubmitResponse) => {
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
        this.cdr.detectChanges()
        this.logger.log(this.result, this.passPercentage)
        this.logger.log(this.result)
        if (this.result >= 0) {
          this.disableContinue = false
        }
      },
      (_error: any) => {
        this.openSnackbar(this.translate.instant("SUBMIT_ERR"))
        this.fetchingResultsStatus = 'error'
        this.submitInProgress = false
      },
    )

  }

  calculateResults() {
    const correctAnswers = this.assesmentdata.questions.questions.map(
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

  checkAnswer() {
    // tslint:disable-next-line: max-line-length
    if (this.assesmentdata.questions.questions[this.questionAnswerHash['qslideIndex']] && this.assesmentdata.questions.questions[this.questionAnswerHash['qslideIndex']].questionType === 'mtf') {
      const submitQuizJson = JSON.parse(JSON.stringify(this.assesmentdata.questions))
      this.userAnswer = {}
      this.userAnswer = this.quizService.checkMtfAnswer(submitQuizJson, this.questionAnswerHash)
      this.tabIndex = 2
      this.questionAnswerHash[this.userAnswer.questionId] = this.userAnswer.answer
      this.updateQuestionType(false)
    } else {
      const submitQuizJson = JSON.parse(JSON.stringify(this.assesmentdata.questions))
      this.userAnswer = {}
      this.userAnswer = this.quizService.checkAnswer(submitQuizJson, this.questionAnswerHash)
      this.tabIndex = 2
      this.updateQuestionType(false)
    }

  }
  nextQuestion() {

    this.progressbarValue += 100 / this.totalQuestion
    if (
      this.questionAnswerHash['qslideIndex']
      === (this.quizService.questionState.slides.length - 1)) {
      this.proceedToSubmit()
      return
    }
    if (this.fetchingResultsStatus !== 'error') {
      this.tabIndex = 0
    }
    this.disableSubmit = true
    const oldSlide = this.quizService.questionState.slides[this.questionAnswerHash['qslideIndex']]
    $(oldSlide).fadeOut('fast', () => {
      $(oldSlide).hide()
      for (let i = 0; i < this.quizService.questionState.slides.length; i += 1) {
        const slide = this.quizService.questionState.slides[i]
        $(slide).hide()
      }
      this.activeSlideIndex += 1
      const newSlide = this.quizService.questionState.slides[this.questionAnswerHash['qslideIndex'] + 1]
      $(newSlide).fadeIn('fast', () => {
        $(newSlide).show()
      })
    })
    setTimeout(() => {
      // tslint:disable-next-line: max-line-length
      if (this.assesmentdata.questions.questions[this.questionAnswerHash['qslideIndex'] + 1] && this.assesmentdata.questions.questions[this.questionAnswerHash['qslideIndex'] + 1].questionType === 'mtf') {
        this.updateQuestionType(true)
      } else {
        this.updateQuestionType(false)
      }
    }, 500)
  }
  previousQuestion() {
    this.progressbarValue -= 100 / this.totalQuestion
    if (this.quizService.questionState.active_slide_index === 0) {
      return
    }
    const oldSlide = this.quizService.questionState.slides[this.quizService.questionState.active_slide_index]
    $(oldSlide).fadeOut('fast', () => {
      $(oldSlide).hide()
      for (let i = 0; i < this.quizService.questionState.slides.length; i += 1) {
        const slide = this.quizService.questionState.slides[i]
        $(slide).hide()
      }
      this.quizService.questionState.active_slide_index -= 1
      const newSlide = this.quizService.questionState.slides[this.quizService.questionState.active_slide_index]
      $(newSlide).fadeIn('fast', () => {
        $(newSlide).show()
      })
    })
  }

  ngOnDestroy() {
    if (this.timerSubscription) {
      this.timerSubscription.unsubscribe()
    }
    this.startTime = 0
    this.timeLeft = 0
  }

}
