import { Injectable } from '@angular/core'
import { HttpClient, HttpContext } from '@angular/common/http'
import { NSQuiz } from './quiz.model'
import { BehaviorSubject, Observable } from 'rxjs'
import { get, filter, toLower } from 'lodash-es'
import { IndexedDBService } from 'src/app/services/online-indexed-db.service'
import { ConfigurationsService, LoggerService } from '@ws-widget/utils'
import { API_END_POINTS } from '../../../../../../../src/app/constants/apiConstants'
import { SKIP_RETRY } from '../../../../../../../src/app/services/app-retry-interceptor.service'
import { secureRandomInt } from 'library/ws-widget/utils/src/lib/helpers/functions/secureRandom'


@Injectable({
  providedIn: 'root',
})

export class QuizService {
  questionState: any
  public updateMtf = new BehaviorSubject<any>(undefined)
  public updateMtf$ = this.updateMtf.asObservable()
  constructor(
    private readonly http: HttpClient,
    private readonly configservice: ConfigurationsService,
    private readonly onlineIndexedDbService: IndexedDBService,
    private readonly logger: LoggerService
  ) {

  }
  submitQuizV2(req: any): Observable<NSQuiz.IQuizSubmitResponse> {
    this.logger.log(req, 'req')
    this.onlineIndexedDbService.getRecordFromTable('userEnrollCourse', req.userId, req.courseId).subscribe(
      record => this.onRecordFetched(record, req),
      error => this.onRecordFetchError(error, req),
    )

    // No automatic retry: a submit is not safe to repeat (see SKIP_RETRY).
    return this.http.post<NSQuiz.IQuizSubmitResponse>(API_END_POINTS.ASSESSMENT_SUBMIT_V2, req, {
      context: new HttpContext().set(SKIP_RETRY, true),
    })
  }

  private onRecordFetched(record: any, req: any) {
    this.logger.log(record, '36')

    const cUrl = window.location.href
    this.logger.log(cUrl.split('/'))
    const id = cUrl.split('/')[5]
    this.logger.log(id)
    this.onlineIndexedDbService.deleteRecordByKey('userEnrollCourse', req.courseId).subscribe(
      (message: any) => this.onRecordDeleted(message, req),
      (error: any) => this.logger.error('Error deleting record:', error),
    )
  }

  private onRecordDeleted(message: any, req: any) {
    this.logger.log('Record deleted successfully', message)
    this.insertProgressData(req, this.onProgressInsertedAfterDelete.bind(this))
  }

  private onProgressInsertedAfterDelete(dat: any) {
    this.logger.log('Data inserted successfully2', dat)
  }

  private onRecordFetchError(error: any, req: any) {
    this.logger.log(error, '63')
    this.insertProgressData(req, dat => this.logger.log('Data inserted successfully1', dat))
  }

  private insertProgressData(req: any, onSuccess: (dat: any) => void, onError?: (error: any) => void) {
    this.onlineIndexedDbService.insertProgressData(
      this.configservice.userProfile!.userId, req.courseId, req.contentId, 'userEnrollCourse', window.location.href, req,
    ).subscribe(
      (dat: any) => onSuccess(dat),
      (error: any) => {
        if (onError) {
          onError(error)
        } else {
          this.logger.error('Error inserting progress data:', error)
        }
      },
    )
  }
  competencySubmitQuizV2(req: NSQuiz.IQuizSubmitRequest): Observable<NSQuiz.IQuizSubmitResponse> {
    return this.http.post<NSQuiz.IQuizSubmitResponse>(API_END_POINTS.COMPETENCY_ASSESSMENT_SUBMIT_V2, req, {
      context: new HttpContext().set(SKIP_RETRY, true),
    })
  }

  updatePassbook(passbookBody: any) {
    return this.http.patch(`${API_END_POINTS.UPDATE_PASSBOOK}`, passbookBody)
  }

  // ASHA-home extra flow: record a self-assessment attempt against the learner path.
  updateAshaAssessment(req: any): Observable<any> {
    return this.http.post<any>(API_END_POINTS.UPDATE_ASHA_PROGRESS, req)
  }
  createAssessmentSubmitRequest(
    identifier: string,
    title: string,
    quiz: NSQuiz.IQuiz,
    questionAnswerHash: { [questionId: string]: any[] },
  ): NSQuiz.IQuizSubmitRequest {
    const quizWithAnswers = {
      ...quiz,
      identifier,
      title,
    }
    quizWithAnswers.questions.forEach((question, index) => {
      if (
        question.questionType === undefined ||
        question.questionType === 'mcq-mca' ||
        question.questionType === 'mcq-sca'
      ) {
        return question.options.map(option => {
          if (questionAnswerHash[question.questionId]) {
            option.userSelected = questionAnswerHash[question.questionId].includes(option.optionId)
          } else {
            option.userSelected = false
          }
          return option
        })
      } else if (question.questionType === 'fitb') {
        for (let i = 0; i < question.options.length; i += 1) {
          if (questionAnswerHash[question.questionId]) {
            question.options[i].response = questionAnswerHash[question.questionId][0].split(',')[i]
          }
        }
      } else if (question.questionType === 'mtf') {
        question.options = this.resolveMtfOptions(quizWithAnswers, questionAnswerHash, index)
      }
      return question
    })
    return quizWithAnswers
  }

  /**
    * An MTF answer is stored as `[jsPlumb connections[]]` until `checkMtfAnswer` resolves it on Next/Check.
    * Those connections reference the jsPlumb instance, which references them back, so an MTF question that
    * reaches submit unresolved (or any MTF in quiz.component, which never resolves) put a circular structure
    * into the request and `JSON.stringify` threw. Resolve it here so the payload only holds plain options.
    */
  private resolveMtfOptions(quiz: NSQuiz.IQuiz, questionAnswerHash: any, index: number) {
    const stored = questionAnswerHash[quiz.questions[index].questionId]
    if (!Array.isArray(stored) || !Array.isArray(stored[0])) {
      return stored
    }
    return this.checkMtfAnswer(quiz, { ...questionAnswerHash, qslideIndex: index }).answer
  }

  /* check each question is it correct or wrong */
  checkAnswer(
    quiz: NSQuiz.IQuiz,
    questionAnswerHash: any,
  ) {
    const userSelectedAnswer: any = quiz.questions[questionAnswerHash['qslideIndex']]
    userSelectedAnswer['isCorrect'] = false
    userSelectedAnswer.options.forEach((option: any) => {
      if (option.isCorrect) {
        userSelectedAnswer['answer'] = option.text
      }
      if (questionAnswerHash[get(userSelectedAnswer, 'questionId')]) {
        option.userSelected = questionAnswerHash[userSelectedAnswer.questionId].includes(option.optionId)
      } else {
        option.userSelected = false
      }
    })
    if (filter(userSelectedAnswer.options, 'isCorrect')[0].userSelected) {
      userSelectedAnswer['isCorrect'] = true
    }
    // The creator's hint for each option the learner picked, shown on the result screen.
    userSelectedAnswer['hint'] = userSelectedAnswer.options
      .filter((option: any) => option.userSelected && option.hint)
      .map((option: any) => option.hint)
      .join('')
    // After a wrong answer, also explain the right one: hints of correct options not picked.
    userSelectedAnswer['correctHint'] = userSelectedAnswer['isCorrect']
      ? ''
      : userSelectedAnswer.options
        .filter((option: any) => option.isCorrect && !option.userSelected && option.hint)
        .map((option: any) => option.hint)
        .join('')
    userSelectedAnswer['isExplanation'] = false
    if (quiz.questions[questionAnswerHash['qslideIndex']].
      questionType === 'fitb') {
      if (toLower(filter(userSelectedAnswer.options, 'text')[0].text) === questionAnswerHash[userSelectedAnswer.questionId][0]) {
        userSelectedAnswer['isCorrect'] = true
      } else {
        userSelectedAnswer['isCorrect'] = false
      }
    }
    return userSelectedAnswer
  }
  shuffle(array: any[] | (string | undefined)[]) {
    let currentIndex = array.length
    let temporaryValue
    let randomIndex

    // While there remain elements to shuffle...
    while (0 !== currentIndex) {
      // Pick a remaining element...
      randomIndex = secureRandomInt(currentIndex)
      currentIndex -= 1

      // And swap it with the current element.
      temporaryValue = array[currentIndex]
      array[currentIndex] = array[randomIndex]
      array[randomIndex] = temporaryValue
    }
    return array
  }
  checkMtfAnswer(quiz: NSQuiz.IQuiz, questionAnswerHash: any) {
    const userSelectedAnswer: any = quiz.questions[questionAnswerHash['qslideIndex']]
    // The hash entry is `[jsPlumb connections[]]` on first answer, but callers overwrite it with
    // `userAnswer.answer` (a flat array of option objects) after this runs — so `[0]` is not
    // always an array.
    const stored = questionAnswerHash[userSelectedAnswer.questionId]
    const first = Array.isArray(stored) ? stored[0] : undefined
    // Already resolved by an earlier call (e.g. Next pressed again while `qslideIndex` still points
    // here). Re-resolving would find no connections and wipe every `response`, so keep it as is.
    if (Array.isArray(stored) && stored.length && !Array.isArray(first)) {
      userSelectedAnswer['answer'] = stored
      userSelectedAnswer['isExplanation'] = true
      return userSelectedAnswer
    }
    const connections: any[] = Array.isArray(first) ? first : []
    // Resolve each option to the box the learner actually connected it to, for the Response
    // column of the review table. Two bugs used to leave this permanently blank:
    //
    // 1. The guard tested `connections[i]`, indexing the connection list by option position,
    //    so when fewer pairs were connected than there are options every row past that count
    //    was blanked even if it had been answered.
    // 2. It compared `source.innerText` against `option.text` directly. innerText returns the
    //    *rendered* text, and CSS collapses runs of whitespace — option text in the authored
    //    content frequently contains double spaces, so the two never matched.
    const normalize = (value: string) => (value || '').replaceAll(/\s+/g, ' ').trim()
    userSelectedAnswer.options.forEach((option: any) => {
      const connection = connections.find(
        (item: any) => item && item.source && normalize(item.source.innerText) === normalize(option.text)
      )
      option.response = connection ? connection.target.innerText : ''
    })
    const matchHintDisplay: any = []
    quiz.questions[questionAnswerHash['qslideIndex']].options.forEach(option => (option.matchForView = option.match))
    const array = quiz.questions[questionAnswerHash['qslideIndex']].options.map(elem => elem.match)
    const arr = this.shuffle(array)
    for (let i = 0; i < quiz.questions[questionAnswerHash['qslideIndex']].options.length; i += 1) {
      quiz.questions[questionAnswerHash['qslideIndex']].options[i].matchForView = arr[i]
    }
    const matchHintDisplayLocal = [...quiz.questions[questionAnswerHash['qslideIndex']].options]
    matchHintDisplayLocal.forEach(element => {
      element.text = normalize(element.text)
      element.matchForView = normalize(element.matchForView)
      element.match = normalize(element.match)
      element.response = normalize(element.response)
      // A pair is correct only when the learner connected something and it equals the expected match
      element.isCorrect = !!element.response && toLower(element.response) === toLower(element.match)
      matchHintDisplay.push(element)
    })
    userSelectedAnswer['answer'] = matchHintDisplay
    userSelectedAnswer['isExplanation'] = true
    return userSelectedAnswer
  }
  sanitizeAssessmentSubmitRequest(requestData: NSQuiz.IQuizSubmitRequest): NSQuiz.IQuizSubmitRequest {
    requestData.questions = requestData.questions
      ?.filter(question => question.options !== undefined) // remove questions without options
      .map(question => {
        question.question = ''
        question.options?.forEach(option => {
          option.hint = ''
          option.text = (question.questionType === 'fitb' || question.questionType === 'mtf')
            ? option.text
            : ''
        })
        return question
      })
    return requestData
  }

}
