import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core'
import { Subscription } from 'rxjs'
import { HttpClient } from '@angular/common/http'
import { NsContent, WidgetContentService } from '@ws-widget/collection'
import { NSQuiz } from '../../plugins/quiz/quiz.model'
import { ActivatedRoute } from '@angular/router'
import { WsEvents, EventService } from '@ws-widget/utils'
import { ViewerUtilService } from '../../viewer-util.service'

@Component({
  standalone: false,
  selector: 'viewer-quiz',
  templateUrl: './quiz.component.html',
  styleUrls: ['./quiz.component.scss'],

})
export class QuizComponent implements OnInit, OnDestroy {
  private dataSubscription: Subscription | null = null
  isFetchingDataComplete = false
  forPreview = window.location.href.includes('/author/')
  isErrorOccured = false
  quizData: NsContent.IContent | null = null
  oldData: NsContent.IContent | null = null
  alreadyRaised = false
  quizJson: NSQuiz.IQuiz = QuizComponent.emptyQuiz()
  /** Incremented per route emission so a slow load for a previous resource cannot overwrite the current one. */
  private loadToken = 0

  private static emptyQuiz(): NSQuiz.IQuiz {
    return {
      timeLimit: 0,
      questions: [],
      isAssessment: false,
      passPercentage: 60,
    }
  }

  constructor(
    private readonly activatedRoute: ActivatedRoute,
    private readonly http: HttpClient,
    private readonly contentSvc: WidgetContentService,
    private readonly eventSvc: EventService,
    private readonly viewSvc: ViewerUtilService,
    private readonly cdr: ChangeDetectorRef,
  ) { }

  ngOnInit() {
    this.dataSubscription = this.activatedRoute.data.subscribe(
      data => {
        void (async () => {
          // Tear down the quiz plugin for each new resource: without this,
          // isFetchingDataComplete stays true across navigation, the plugin is reused, and
          // its overview can open on a stale snapshot (e.g. the previous resource's
          // subtitle/name) before the new inputs finish binding. Resetting forces a fresh
          // recreate once BOTH quizData (name) and quizJson are ready in the finally block.
          const token = ++this.loadToken
          this.isFetchingDataComplete = false
          // Never carry the previous resource's questions into the next one: if this load
          // fails, the plugin must start from an empty quiz and fetch its own questions.
          this.quizJson = QuizComponent.emptyQuiz()
          this.cdr.detectChanges()
          try {
            this.quizData = data.content.data
            if (this.alreadyRaised && this.oldData) {
              this.raiseEvent(WsEvents.EnumTelemetrySubType.Unloaded, this.oldData)
            }
            if (this.quizData && this.quizData.artifactUrl.indexOf('content-store') >= 0) {
              await this.setS3Cookie(this.quizData.identifier)
            }
            if (this.quizData) {
              const quizJson = await this.transformQuiz(this.quizData)
              if (token !== this.loadToken) {
                return
              }
              if (quizJson) {
                this.quizJson = quizJson
              }
            }
            if (this.quizData) {
              this.oldData = this.quizData
              this.alreadyRaised = true
              this.raiseEvent(WsEvents.EnumTelemetrySubType.Loaded, this.quizData)
            }
          } catch (_e) {
            // transformQuiz can fail if the quiz artifact URL is unreachable; keep going so the quiz shell renders
          } finally {
            // A newer navigation owns the view now; let its load finish the render.
            if (token === this.loadToken) {
              this.isFetchingDataComplete = true
              this.cdr.detectChanges()
            }
          }
        })()
      },
      () => { },
    )
  }

  ngOnDestroy() {
    void (async () => {
      if (this.quizData) {
        this.raiseEvent(WsEvents.EnumTelemetrySubType.Unloaded, this.quizData)
      }
      if (this.dataSubscription) {
        this.dataSubscription.unsubscribe()
      }
    })()
  }

  raiseEvent(state: WsEvents.EnumTelemetrySubType, data: NsContent.IContent) {
    if (this.forPreview) {
      return
    }
    const event = {
      eventType: WsEvents.WsEventType.Telemetry,
      eventLogLevel: WsEvents.WsEventLogLevel.Info,
      from: 'quiz',
      to: '',
      data: {
        state,
        type: WsEvents.WsTimeSpentType.Player,
        mode: WsEvents.WsTimeSpentMode.Play,
        content: data,
        identifier: data ? data.identifier : null,
        mimeType: NsContent.EMimeTypes.QUIZ,
        url: data ? data.artifactUrl : null,
      },
    }
    this.eventSvc.dispatchEvent(event)
  }

  private async transformQuiz(content: NsContent.IContent): Promise<NSQuiz.IQuiz | undefined> {
    if (this.activatedRoute.snapshot.queryParams.competency) {
      const artifactUrl = this.buildCompetencyArtifactUrl(content)
      const quizJSON = await this.fetchAndNormalizeQuiz(artifactUrl)
      if (!quizJSON) {
        return undefined
      }
      if (!quizJSON.hasOwnProperty('passPercentage') || quizJSON.passPercentage === 0) {
        quizJSON.passPercentage = 60
      }
      this.viewSvc.competencyAsessment.next(true)
      return quizJSON
    } {
      const artifactUrl = this.forPreview
        ? this.viewSvc.getAuthoringUrl(content.artifactUrl)
        : this.viewSvc.getCompetencyAuthoringUrl(content.artifactUrl.split('/content')[1])
      const res = await this.fetchAndNormalizeQuiz(artifactUrl)
      if (!res) {
        return undefined
      }
      res.isAssessment = content.isAssessment ?? true
      return res
    }
  }

  private buildCompetencyArtifactUrl(content: NsContent.IContent): string {
    let artifactUrl = this.viewSvc.getCompetencyAuthoringUrl(content.artifactUrl.split('/content')[1]
    )
    if (artifactUrl.includes('/hi/')) {
      artifactUrl = artifactUrl.replace('hi/', '')
    }
    if (window.location.origin.indexOf('http://localhost:') === -1) {
      artifactUrl = `${window['env']['azureHost']}/${artifactUrl}`
    }
    return artifactUrl
  }

  private async fetchAndNormalizeQuiz(artifactUrl: string): Promise<NSQuiz.IQuiz> {
    let quizJSON: NSQuiz.IQuiz = await this.http
      .get<any>(artifactUrl || '')
      .toPromise()
      .catch((_err: any) => {
      })
    if (this.forPreview && quizJSON) {
      quizJSON = this.viewSvc.replaceToAuthUrl(quizJSON)
    }
    if (quizJSON && quizJSON.questions) {
      this.normalizeQuestionTypes(quizJSON.questions)
    }
    return quizJSON
  }

  private normalizeQuestionTypes(questions: NSQuiz.IQuestion[]): void {
    questions.forEach((question: NSQuiz.IQuestion) => {
      if (question.multiSelection && question.questionType === undefined) {
        question.questionType = 'mcq-mca'
      } else if (!question.multiSelection && question.questionType === undefined) {
        question.questionType = 'mcq-sca'
      }
    })
  }
  private async setS3Cookie(contentId: string) {
    await this.contentSvc
      .setS3Cookie(contentId)
      .toPromise()
      .catch(() => {
      })
    return
  }
}
