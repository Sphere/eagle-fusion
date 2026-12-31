import { AfterViewInit, Component, ElementRef, Input, OnDestroy, OnInit, ViewChild } from '@angular/core'
import { ActivatedRoute } from '@angular/router'
import { NsWidgetResolver, WidgetBaseComponent } from '@ws-widget/resolver'
import { EventService, ConfigurationsService, TelemetryService, ValueService, LoggerService } from '@ws-widget/utils'
import videoJs from 'video.js'
import { take } from 'rxjs/operators'
import { ViewerUtilService } from '../../../../../../project/ws/viewer/src/lib/viewer-util.service'
import { ROOT_WIDGET_CONFIG } from '../collection.config'
import { IWidgetsPlayerMediaData } from '../_models/player-media.model'
import {
  fireRealTimeProgressFunction,
  // saveContinueLearningFunction,
  telemetryEventDispatcherFunction,
  videoInitializer,
  videoJsInitializer,
} from '../_services/videojs-util'
import { NsContent } from '../_services/widget-content.model'
import { WidgetContentService } from '../_services/widget-content.service'
import { ViewerDataService } from 'project/ws/viewer/src/lib/viewer-data.service'
import { PlayerVideoPopupComponent } from '../player-video-popup/player-video-popup-component'
import { MatDialog } from '@angular/material/dialog'
import 'videojs-markers'
import { PlaylistService } from '../../../../../../src/app/services/playlist.service'

const videoJsOptions: videoJs.PlayerOptions = {
  controls: true,
  autoplay: false,
  preload: 'auto',
  fluid: false,
  techOrder: ['html5'],
  playbackRates: [0.75, 0.85, 1, 1.25, 2, 3],
  poster: '',
  html5: {
    hls: {
      overrideNative: true,
    },
    nativeVideoTracks: false,
    nativeAudioTracks: false,
    nativeTextTracks: false,
  },
  nativeControlsForTouch: false,
}

/**
 * `videoQuestions` arrives as a JSON string from the legacy platform but as the saved
 * array from Sunbird Spark. Anything else yields no questions.
 */
export function parseVideoQuestions(raw: unknown): any[] {
  if (Array.isArray(raw)) {
    return raw
  }
  if (typeof raw !== 'string' || raw.trim() === '') {
    return []
  }
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

@Component({
    standalone: false,
    selector: 'ws-widget-player-video',
    templateUrl: './player-video.component.html',
    styleUrls: ['./player-video.component.scss'],
    
})
export class PlayerVideoComponent extends WidgetBaseComponent
  implements
  OnInit,
  AfterViewInit,
  OnDestroy,
  NsWidgetResolver.IWidgetData<IWidgetsPlayerMediaData> {
  @Input() widgetData!: IWidgetsPlayerMediaData
  @ViewChild('videoTag', { static: false }) videoTag!: ElementRef<HTMLVideoElement>
  @ViewChild('realvideoTag', { static: false }) realvideoTag!: ElementRef<HTMLVideoElement>
  private player: videoJs.Player | null = null
  private dispose: (() => void) | null = null
  contentData: any
  popupShown = false
  progressData: any
  private contentHistoryResponse: any = null  // Cache full progress response for messaging
  private lastSentProgressPercentage = -1  // Track last sent progress to avoid duplicates
  private lastProgressIdentifier: string | null = null  // Detect video navigation to reset tracking
  // A video already complete when opened: only a viewing that plays from below 90% to the end is a new
  // completion (sent once); reopening at the saved end position is not.
  private replayOfCompleted = false
  private replayPlayedFromStart = false
  private replayCompletionSent = false
  videoQuestions!: {
    timestamp: { hours: 0, minutes: 0, seconds: 0 },
    timestampInSeconds: 0,
    question: [ // Ensure 'question' is used here
      {
        text: '',
        options: [{ text: '', optionId: '', isCorrect: false, answerInfo: '' }]
      }
    ]
  }
  videojsEventNames = {
    disposing: 'disposing',
    ended: 'ended',
    exitfullscreen: 'exitfullscreen',
    fullscreen: 'fullscreen',
    mute: 'mute',
    pause: 'pause',
    play: 'play',
    ready: 'ready',
    seeked: 'seeked',
    unmute: 'unmute',
    volumechange: 'volumechange',
    loadeddata: 'loadeddata',
  }
  videoStates: {
    [videoId: string]: { popupTriggered: Set<number>, currentMilestone: number | null, lastTime: number, popupOpen: boolean }
  } = {}
  popupTriggered = false
  isResumeStarted = false
  constructor(
    private readonly eventSvc: EventService,
    private readonly contentSvc: WidgetContentService,
    private readonly viewerSvc: ViewerUtilService,
    private readonly activatedRoute: ActivatedRoute,
    private readonly configSvc: ConfigurationsService,
    private readonly telemetrySvc: TelemetryService,
    public readonly viewerDataSvc: ViewerDataService,
    private readonly dialog: MatDialog,
    private readonly valueSvc: ValueService,
    private readonly logger: LoggerService,
    private readonly plylsSvc: PlaylistService
  ) {
    super()
  }

  ngOnInit() { this.logger.log("videoDatas", this.widgetData, this.contentData) }


  ngAfterViewInit(): void {
    this.getCurrentTime().then(() => {
      this.widgetData = {
        ...this.widgetData,
      }

      this.fetchContent().then(() => {
        this.logger.log("this.widgetData.videoQuestions", this.widgetData)

        if (this.widgetData.url) {
          if (this.widgetData.isVideojs) {
            this.initializePlayer()
            // Set up time-update listeners using the already-created player
            if (this.player) {
              this.setupVideoQuestionListeners(this.player)
            }
          } else {
            // For native video, set up listeners before init (no double-init issue)
            if (this.realvideoTag) {
              this.addTimeUpdateListener(this.realvideoTag.nativeElement)
            }
            this.initializeVPlayer()
          }
        }
      })
    })
  }


  async getCurrentTime() {
    let userId
    if (this.configSvc.userProfile) {
      userId = this.configSvc.userProfile.userId || ''
    }
    const batchId = this.activatedRoute.snapshot.queryParams.batchId ?? this.widgetData.identifier
    const req: NsContent.IContinueLearningDataReq = {
      request: {
        userId,
        batchId,
        courseId: this.activatedRoute.snapshot.queryParams.collectionId ?? '',
        contentIds: this.widgetData.identifier ? [this.widgetData.identifier] : [],
        fields: ['progressdetails'],
      },
    }
    const data = await this.contentSvc.fetchContentHistoryV2(req).toPromise()
    if (data?.result?.contentList?.length) {
      const contentData = data.result.contentList.find((obj: any) => obj.contentId === this.widgetData.identifier)
      if (contentData?.progressdetails?.current) {
        this.progressData = contentData
        // Parse the resume point to a number — progressdetails.current is an array like ["69.613"]
        const currentVal = Array.isArray(contentData.progressdetails.current)
          ? contentData.progressdetails.current[0]
          : contentData.progressdetails.current
        this.widgetData.resumePoint = Number.parseFloat(currentVal) || 0
        this.logger.log("Updated resume point:", this.widgetData.resumePoint)
      }
    }
  }

  addTimeUpdateListener(videoElement: HTMLVideoElement): void {
    const player = videoJs(videoElement, {
      ...videoJsOptions,
      poster: this.widgetData.posterImage,
      autoplay: this.widgetData.autoplay ?? false,
    })
    this.setupVideoQuestionListeners(player)
  }

  /**
   * Set up video question milestone listeners on an existing videojs player.
   * Separated from addTimeUpdateListener to avoid double-initializing the player.
   */
  setupVideoQuestionListeners(player: videoJs.Player): void {
    const videoId = player.id() || 'default'
    if (this.videoStates[videoId]) {
      return // Already listening; a second registration would fire every question twice.
    }
    const state = (this.videoStates[videoId] = {
      popupTriggered: new Set<number>(), // Milestones already shown in this pass
      currentMilestone: null as number | null,
      lastTime: 0,
      popupOpen: false as boolean,
    })

    player.on(this.videojsEventNames.play, () => {
      this.openFullscreen(player) // Open video in fullscreen mode on mobile
    })

    // A question fires when playback CROSSES its timestamp (previous tick < t <= this tick).
    // The old check polled every 500ms for an exact rounded second, so at 2x/3x speed the
    // poll often stepped over it, and each popup re-registered the listener and reset the
    // record of shown questions, so the same question could reopen.
    player.on('timeupdate', () => {
      if (player.isDisposed()) { return }
      const now = player.currentTime()
      const previous = state.lastTime
      state.lastTime = now
      const milestones = this.widgetData.videoQuestions
      if (!Array.isArray(milestones) || milestones.length === 0) { return }
      for (const milestone of milestones) {
        // Seeking back before a question shows it again on the next pass.
        if (now < Number(milestone.timestampInSeconds)) {
          state.popupTriggered.delete(Number(milestone.timestampInSeconds))
        }
      }
      // A jump of more than a few seconds is a seek (or the resume point), not playback.
      const isPlayback = now >= previous && now - previous <= PlayerVideoComponent.MAX_PLAYBACK_STEP
      if (state.popupOpen || !isPlayback) { return }
      const due = milestones.find((milestone: any) => {
        const at = Number(milestone.timestampInSeconds)
        return at > previous && at <= now && !state.popupTriggered.has(at)
          && Array.isArray(milestone.question) && milestone.question.length > 0
      })
      if (due) {
        const at = Number(due.timestampInSeconds)
        player.pause()
        this.logger.log('Popup triggered for milestone:', at)
        state.popupTriggered.add(at)
        state.currentMilestone = at
        state.popupOpen = true
        this.openPopup(due.question, player, videoId)
      }
    })
  }

  /** Largest gap between two timeupdate ticks that still counts as playback (3x speed ~1s). */
  private static readonly MAX_PLAYBACK_STEP = 3

  /**
   * On phones, starting playback opens the video full screen. The breakpoint is read once per play:
   * a standing subscription re-ran on every resize or rotation, gained one more subscriber per play,
   * and after the page was left called requestFullscreen on the disposed player
   * ("Invalid target for null#one"). video.js handles the vendor-prefixed fullscreen APIs itself.
   */
  openFullscreen(player: videoJs.Player): void {
    this.valueSvc.isXSmall$.pipe(take(1)).subscribe(isXSmall => {
      if (!isXSmall || player.isDisposed() || player.isFullscreen()) {
        return
      }
      // Rejects when the browser refuses (e.g. no user gesture); playback simply carries on inline.
      Promise.resolve(player.requestFullscreen()).catch(err => this.logger.warn('[PlayerVideo] fullscreen refused', err))
    })
  }
  openPopup(questions: any, videoElement: videoJs.Player, videoId?: string): void {
    const confirmdialog = this.dialog.open(PlayerVideoPopupComponent, {
      width: '640px',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: 'first-tabbable',
      ariaLabelledBy: 'vq-title',
      data: { questions },
      panelClass: 'quiz-modal-container',
    })

    const resume = () => {
      if (videoId && this.videoStates[videoId]) {
        this.videoStates[videoId].popupOpen = false
      }
      videoElement.play()
      this.onTimeUpdate()
    }
    if (confirmdialog) {
      confirmdialog.afterClosed().subscribe(() => {
        this.logger.log('Popup closed')
        resume()
      })
    } else {
      resume()
    }
  }

  ngOnDestroy() {
    if (this.player) {
      this.player.dispose()
    }
    if (this.dispose) {
      this.dispose()
    }
  }
  private initializeVPlayer() {
    this.logger.log("initializeVPlayer")
    const dispatcher: telemetryEventDispatcherFunction = event => {
      if (this.widgetData.identifier) {
        this.eventSvc.dispatchEvent(event)
      }
    }
    const fireRProgress: fireRealTimeProgressFunction = (identifier, data) => {
      const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?? this.widgetData.identifier
      const batchId = this.activatedRoute.snapshot.queryParams.batchId ?? this.widgetData.identifier
      if (this.widgetData.identifier) {
        // Call the API but don't block on response - v3 doesn't return contentList
        this.viewerSvc
          .realTimeProgressUpdateV3(identifier, data, collectionId, batchId)
          .subscribe(
            () => {
              this.logger.log('VPlayer progress update sent successfully', { identifier })
            },
            error => {
              this.logger.error('VPlayer progress update error:', { identifier, error })
            }
          )
      }
    }

    if (this.widgetData.resumePoint && this.widgetData.resumePoint !== 0) {
      this.realvideoTag.nativeElement.currentTime = this.widgetData.resumePoint
    }
    let enableTelemetry = false
    if (!this.widgetData.disableTelemetry && typeof (this.widgetData.disableTelemetry) !== 'undefined') {
      enableTelemetry = true
    }
    this.dispose = videoInitializer(
      this.realvideoTag.nativeElement,
      dispatcher,
      fireRProgress,
      this.widgetData.passThroughData,
      ROOT_WIDGET_CONFIG.player.video,
      enableTelemetry,
      this.widgetData,
      this.widgetData.mimeType,
    ).dispose
  }

  /** A completed video watched again: one completion when this viewing reaches the end, nothing before it. */
  private async sendReplayCompletion(identifier: string, data: Record<string, unknown>, percent: number, collectionId: string,
    batchId: string | undefined): Promise<void> {
    if (percent < 90) {
      this.replayPlayedFromStart = true
      return
    }
    if (percent >= 95 && this.replayPlayedFromStart && !this.replayCompletionSent) {
      this.replayCompletionSent = true
      data.current = data.max_size
      await this.updateVideoProgress(identifier, data, 100, collectionId, batchId)
    }
  }

  private async processVideoProgressUpdate(identifier: string, data: any, batchId: any, collectionId: any): Promise<void> {
    try {
      // Reset tracking state when navigating to a new video in a reused component instance
      if (this.lastProgressIdentifier !== null && this.lastProgressIdentifier !== identifier) {
        this.lastSentProgressPercentage = -1
        this.contentHistoryResponse = null
        this.replayOfCompleted = false
        this.replayPlayedFromStart = false
        this.replayCompletionSent = false
      }
      this.lastProgressIdentifier = identifier

      // Ensure we have contentHistoryResponse - fetch if needed
      if (!this.contentHistoryResponse || !this.contentHistoryResponse.contentList || this.contentHistoryResponse.contentList.length === 0) {
        await this.fetchAndCacheContentHistory(identifier, batchId, collectionId)
      }

      // **CRITICAL**: If resource is already 100% complete, don't send lower percentages on replay
      // Initialize lastSentProgressPercentage from cached completion if it's 100%
      if (this.lastSentProgressPercentage === -1 && this.contentHistoryResponse) {
        const cachedItem = this.contentHistoryResponse.contentList.find((item: any) => item.contentId === identifier)
        if (cachedItem && cachedItem.completionPercentage === 100) {
          // Already marked complete - set tracking to 100 to prevent sending lower percentages
          this.lastSentProgressPercentage = 100
          this.replayOfCompleted = true
          this.logger.log('Resource already 100% complete, skipping progress updates for replay', { identifier })
        }
      }

      // Calculate progress percentage
      const temp = data.current
      const latest = Number.parseFloat(temp[temp.length - 1] ?? '0')
      const percentMilis = (latest / data.max_size) * 100
      let percent = Number.parseFloat(percentMilis.toFixed(2))

      // **CRITICAL: Force 100% for video near completion to ensure full green tick**
      // Use 95% threshold to catch values like 97.9% that are essentially complete
      if (this.replayOfCompleted) {
        await this.sendReplayCompletion(identifier, data, percent, collectionId, batchId)
        return
      }

      if (percent >= 95) {
        percent = 100
        data.current = data.max_size
      }

      // Prevent duplicate updates (only skip if exact same percentage sent)
      if (percent === this.lastSentProgressPercentage) {
        this.logger.log('Exact same progress, skipping duplicate', { percent })
        return
      }

      // Prevent backwards progress
      if (percent < this.lastSentProgressPercentage) {
        this.logger.log('Progress decreased, skipping', { percent, lastSent: this.lastSentProgressPercentage })
        return
      }

      // Send update for every 5% milestone (5, 10, 15, 20... 100)
      const currentMilestone = Math.floor(percent / 5) * 5
      const lastMilestone = Math.floor(this.lastSentProgressPercentage / 5) * 5

      // Check if we've reached a new 5% milestone
      const isNewMilestone = currentMilestone > lastMilestone
      const isCompletion = percent === 100
      const isFirstProgress = this.lastSentProgressPercentage === -1 && percent > 0

      if (isNewMilestone || isCompletion || isFirstProgress) {
        this.logger.log('Sending progress update at milestone', { percent, milestone: currentMilestone, isNewMilestone, isCompletion, isFirstProgress })
        await this.updateVideoProgress(identifier, data, percent, collectionId, batchId)
      }
    } catch (error) {
      this.logger.error('Error in fireRProgress:', error)
    }
  }

  private initializePlayer() {
    const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?? this.widgetData.identifier
    const batchId = this.activatedRoute.snapshot.queryParams.batchId ?? this.widgetData.identifier
    this.logger.log("initializePlayer")

    // **CRITICAL**: Pre-fetch and cache content history before player ready
    // This ensures fireRProgress has complete data on first call to prevent minimal fallback
    this.fetchAndCacheContentHistory(this.widgetData.identifier, batchId, collectionId).catch(err => {
      this.logger.warn('Initial cache fetch failed, fireRProgress will fetch on demand:', err)
    })

    const dispatcher: telemetryEventDispatcherFunction = event => {
      if (this.widgetData.identifier) {
        this.eventSvc.dispatchEvent(event)
      }
    }
    const fireRProgress: fireRealTimeProgressFunction = (identifier, data) => {
      void this.processVideoProgressUpdate(identifier, data, batchId, collectionId)
    }

    let enableTelemetry = false
    if (!this.widgetData.disableTelemetry && typeof (this.widgetData.disableTelemetry) !== 'undefined') {
      enableTelemetry = true
    }
    const config = this.plylsSvc.orgDetails()
    const isSeekingEnable: boolean = config?.videoConfig?.isSeekingEnable ?? true
    const initObj = videoJsInitializer(
      this.videoTag.nativeElement,
      {
        ...videoJsOptions,
        poster: this.widgetData.posterImage,
        autoplay: this.widgetData.autoplay ?? false,
      },
      dispatcher,
      fireRProgress,
      this.widgetData.passThroughData,
      ROOT_WIDGET_CONFIG.player.video,
      this.widgetData.resumePoint ?? 0,
      enableTelemetry,
      this.widgetData,
      this.widgetData.mimeType,
      isSeekingEnable
    )
    this.logger.log("this.widgetData.resumePoint ", this.widgetData.resumePoint)
    this.player = initObj.player
    this.dispose = initObj.dispose
    initObj.player.ready(() => {
      if (Array.isArray(this.widgetData.subtitles)) {
        this.widgetData.subtitles.filter((u: any) => u?.url).forEach((u, index) => {
          initObj.player.addRemoteTextTrack(
            {
              default: index === 0,
              kind: 'captions',
              label: u.label,
              srclang: u.srclang,
              src: u.url,
            },
            false,
          )
        })
      }
      if (this.widgetData.url) {
        initObj.player.src(this.widgetData.url)
      }
    })
  }
  async onTimeUpdate() {
    try {
      const percentage = (this.videoTag.nativeElement.currentTime / this.videoTag.nativeElement.duration) * 100

      // Ensure we have contentHistoryResponse - fetch if needed
      const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?? this.widgetData.identifier
      const batchId = this.activatedRoute.snapshot.queryParams.batchId ?? this.widgetData.identifier

      if (!this.contentHistoryResponse || !this.contentHistoryResponse.contentList || this.contentHistoryResponse.contentList.length === 0) {
        await this.fetchAndCacheContentHistory(this.widgetData.identifier, batchId, collectionId)
      }

      if (this.progressData && this.progressData.completionPercentage < percentage) {
        const data = {
          current: this.videoTag.nativeElement.currentTime,
          max_size: this.videoTag.nativeElement.duration,
          mime_type: this.widgetData.mimeType,
        }

        // Prevent duplicate updates and backwards progress
        if (percentage <= this.lastSentProgressPercentage) {
          this.logger.log('Progress not increased, skipping update', { percentage, lastSent: this.lastSentProgressPercentage })
          return
        }

        // Ensure 100% is sent for video completion
        let finalPercentage = percentage
        if (percentage >= 95) {  // Lower threshold to catch near-completion values like 97.9%
          data.current = data.max_size
          finalPercentage = 100  // Force 100% for completion
        }

        // Update progress on video
        if (finalPercentage >= 95 && this.widgetData.identifier) {
          // Video is finished, ensure 100% is sent
          await this.updateVideoProgress(this.widgetData.identifier, data, 100, collectionId, batchId)
        } else if (this.widgetData.identifier) {
          // Regular progress update
          await this.updateVideoProgress(this.widgetData.identifier, data, finalPercentage, collectionId, batchId)
        }
      }
    } catch (error) {
      this.logger.error('Error in onTimeUpdate:', error)
    }
  }
  async fetchContent() {
    try {
      const content = await this.contentSvc
        .fetchContent(this.widgetData.identifier || '', 'minimal', [], this.widgetData.primaryCategory)
        .toPromise()

      if (content?.result?.content?.videoQuestions) {
        const videoQuestions = content.result.content.videoQuestions
        this.logger.log("videoQuestions", videoQuestions)

        // Spark returns the saved array as-is; the legacy platform returned a JSON string.
        // JSON.parse on an array threw, so learners silently lost every question.
        this.widgetData.videoQuestions = parseVideoQuestions(videoQuestions)
      }

      this.logger.log("this.widgetData.videoQuestions", this.widgetData.videoQuestions)

      if (content.artifactUrl && content.artifactUrl.indexOf('/content-store/') > -1) {
        this.widgetData.url = content.artifactUrl
        this.widgetData.posterImage = content.appIcon
        await this.contentSvc.setS3Cookie(this.widgetData.identifier || '').toPromise()
      }
    } catch (error) {
      this.logger.error("Error fetching content or parsing videoQuestions:", error)
      this.widgetData.videoQuestions = [] // Set to an empty array in case of error
    }
  }

  onEventTrigger(event: 'start' | 'pause' | 'end') {
    if (event === 'start') {
      if (!this.isResumeStarted) {
        this.isResumeStarted = true
        this.onVideoPlay()
      } else {
        this.onVideoPause('start')
      }
    } else if (event === 'pause') {
      this.onVideoPause('pause')
    } else if (event === 'end') {
      this.onVideoEnded()
    }
  }

  onVideoPlay() {
    this.logger.log("Video play event")
    this.telemetrySvc.start("video/mp4", 'start', 'player', {
      "id": this.widgetData.identifier,
      "type": "video/mp4",
      "version": "",
      "rollup": {
        "l1": this.activatedRoute.snapshot.queryParams.collectionId ?? this.widgetData.identifier,
        "l2": this.widgetData.identifier,
      },
    })
  }

  onVideoPause(event: string) {
    this.logger.log("Video pause event")
    this.telemetrySvc.interact('video/mp4', event, 'player', {
      id: this.widgetData.identifier,
      type: 'video/mp4',
      version: '',
      rollup: {
        l1: this.activatedRoute.snapshot.queryParams.collectionId ?? this.widgetData.identifier,
        l2: this.widgetData.identifier,
      },
    })
  }

  onVideoEnded() {
    this.logger.log("Video ended event")
    this.telemetrySvc.end('video/mp4', 'ended', 'player', {
      id: this.widgetData.identifier,
      type: 'video/mp4',
      version: '',
      rollup: {
        l1: this.activatedRoute.snapshot.queryParams.collectionId ?? this.widgetData.identifier,
        l2: this.widgetData.identifier,
      },
    })
  }

  /**
   * Fetch and cache content history with full response for progress messaging
   * **CRITICAL**: This ensures TOC always receives complete data structure with all required fields
   */
  private async fetchAndCacheContentHistory(identifier: string, batchId: string | undefined, collectionId: string): Promise<void> {
    return new Promise(resolve => {
      let userId
      if (this.configSvc.userProfile) {
        userId = this.configSvc.userProfile.userId || ''
      }
      const req: NsContent.IContinueLearningDataReq = {
        request: {
          userId,
          batchId: batchId || undefined,  // Ensure batchId is included if available
          courseId: collectionId,
          // **CRITICAL**: Do NOT filter by contentIds - fetch FULL course contentList with all resources
          // This ensures TOC receives complete context, not just the single video item
          contentIds: [],  // Empty array = fetch entire course contentList
          // **CRITICAL**: Remove fields filter to get COMPLETE response with completionPercentage
          // Without this, other items won't have completionPercentage and will default to 0
          fields: [],  // Empty = get all fields including completionPercentage, batchId, courseId, etc.
        },
      }
      this.contentSvc.fetchContentHistoryV2(req).subscribe(
        data => {
          if (data && data['result']) {
            // Store full response for later messaging to TOC
            this.contentHistoryResponse = data['result']
            // Cache single item contentData
            if (data['result']['contentList'] && data['result']['contentList'].length > 0) {
              this.contentData = data['result']['contentList'].find((obj: any) => obj.contentId === identifier)
              this.logger.log('✓ Cached complete content history:', {
                identifier,
                hasContentList: !!this.contentHistoryResponse.contentList,
                itemCount: this.contentHistoryResponse.contentList?.length,
              })
            }
          }
          resolve()
        },
        error => {
          this.logger.error('Error fetching content history:', error)
          resolve()
        }
      )
    })
  }

  /**
   * Update video progress and send message to TOC
   */
  private async updateVideoProgress(identifier: string, data: Record<string, unknown>, percent: number, collectionId: string, batchId: string | undefined): Promise<void> {
    try {
      // **CRITICAL**: Determine status based on completion percentage
      // Status: 0 = not started, 1 = in progress, 2 = completed
      const status = percent === 100 ? 2 : percent > 0 ? 1 : 0

      // **CRITICAL**: Add completionPercentage to data object BEFORE API call
      // This ensures the server receives and stores the correct percentage value
      const dataWithCompletion = {
        ...data,
        completionPercentage: percent,
        status: status,
      }

      this.viewerSvc.realTimeProgressUpdateV3(identifier, dataWithCompletion, collectionId, batchId).subscribe(
        (response: any) => {
          void (async () => {
          try {
            this.logger.log('Video progress update successful:', { identifier, percent, status, calcPercent: ((data.current as number) / (data.max_size as number) * 100).toFixed(2) })
            this.logger.log("message passed", response)
            // Priority 1: Use cached contentHistoryResponse if available (most reliable)
            if (this.contentHistoryResponse && this.contentHistoryResponse.contentList && this.contentHistoryResponse.contentList.length > 0) {
              // **CRITICAL**: Ensure ALL items have completionPercentage field (never undefined)
              // This prevents TOC's updateKeyIfMatch from wiping out existing values
              const updatedContentList = this.contentHistoryResponse.contentList.map((item: any) => {
                if (item.contentId === identifier) {
                  const finalStatus = percent === 100 ? 2 : status
                  return {
                    ...item,
                    completionPercentage: percent,
                    status: finalStatus,
                    batchId: item.batchId,
                    courseId: item.courseId,
                    lastAccessTime: new Date().toISOString(),
                  }
                } else {
                  return {
                    ...item,
                    completionPercentage: item.completionPercentage ?? 0,
                    status: item.status ?? 0,
                  }
                }
              })
              // If this video was never watched before, it won't be in contentHistoryResponse.contentList
              // Add it so the TOC can show the progress circle
              if (!updatedContentList.find((item: any) => item.contentId === identifier)) {
                updatedContentList.push({
                  contentId: identifier,
                  completionPercentage: percent,
                  status: percent === 100 ? 2 : status,
                  batchId: batchId || '',
                  courseId: collectionId,
                  lastAccessTime: new Date().toISOString(),
                })
              }
              const messageData = { ...this.contentHistoryResponse, contentList: updatedContentList, type: 'Video' }
              this.logger.log('Sending cached data to TOC:', { percent, contentId: identifier, completionPercentage: percent, itemCount: updatedContentList.length, hasAllFields: updatedContentList.every((i: any) => i.completionPercentage !== undefined) })
              this.viewerSvc.generateInteractTelemetry('progress-update-success', { contentId: identifier, completionPercentage: percent, status, mimeType: 'video/mp4', batchId: batchId || '' })
              this.logger.log("messageDData1111", messageData)
              this.contentSvc.changeMessage(messageData)
              this.lastSentProgressPercentage = percent
              return
            }

            // Priority 2: Use API response contentList if available (more complete than minimal)
            if (response && response.result && response.result.contentList && response.result.contentList.length > 0) {
              // **CRITICAL**: Update status for the matching item in API response
              // Ensure consistency: status should be 1 for in-progress (0-100%), 2 for completed (100%)
              const updatedContentList = response.result.contentList.map((item: any) => {
                if (item.contentId === identifier) {
                  return {
                    ...item,
                    completionPercentage: percent,
                    status: status,  // Use calculated status (1 for in-progress, 2 for completion)
                  }
                }
                return item
              })
              const messageData = { ...response.result, contentList: updatedContentList, type: 'Video' }
              this.logger.log('Sending API response data to TOC:', { percent, itemCount: updatedContentList.length })
              this.viewerSvc.generateInteractTelemetry('progress-update-success', { contentId: identifier, completionPercentage: percent, status, mimeType: 'video/mp4', batchId: batchId || '' })
              this.logger.log("messageDData2222", messageData)
              this.contentSvc.changeMessage(messageData)
              this.lastSentProgressPercentage = percent
              return
            }

            // Priority 3: Only create minimal structure if we truly have no cached data
            // **CRITICAL**: This should be rare - prefer cached/API response for complete data structure
            this.logger.warn('WARNING: Using minimal fallback structure - TOC may lose complete progress data', { identifier, percent })
            const messageData = {
              contentList: [{
                contentId: identifier,
                completionPercentage: percent,
                status: status,
              }],
              type: 'Video',
            }
            this.viewerSvc.generateInteractTelemetry('progress-update-success', { contentId: identifier, completionPercentage: percent, status, mimeType: 'video/mp4', batchId: batchId || '' })
            this.logger.log("messageDData3333", messageData)
            this.contentSvc.changeMessage(messageData)
            this.lastSentProgressPercentage = percent
          } catch (error) {
            this.logger.error('Error processing progress update response:', error)
            // Even on error, ensure lastSentProgressPercentage is updated to prevent loop
            this.lastSentProgressPercentage = percent
          }
          })()
        },
        error => {
          this.logger.error('Error updating video progress API call:', error)
          // Still update tracking even on API error to prevent infinite retry
          this.lastSentProgressPercentage = percent
          // Send telemetry of error but don't block progress
          this.viewerSvc.generateInteractTelemetry('progress-update-error', { contentId: identifier, error: error.message, batchId: batchId || '' })
        }
      )
    } catch (error) {
      this.logger.error('Error in updateVideoProgress:', error)
    }
  }
}

