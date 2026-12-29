import { ChangeDetectorRef, Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild, AfterViewInit, HostListener } from '@angular/core'
import { MatSnackBar } from '@angular/material/snack-bar'
import { SafeResourceUrl } from '@angular/platform-browser'
import { ActivatedRoute, Router } from '@angular/router'
import { NsContent, WidgetContentService } from '@ws-widget/collection'
import { ConfigurationsService, EventService, LoggerService, SafeResourceUrlService, TelemetryService } from '@ws-widget/utils'
import { TFetchStatus } from '@ws-widget/utils/src/public-api'
import { MobileAppsService } from '../../../../../../../src/app/services/mobile-apps.service'
import { SCORMAdapterService } from './SCORMAdapter/scormAdapter'
import { take } from 'rxjs/operators'
import { ViewerUtilService } from '../../../../../../../project/ws/viewer/src/lib/viewer-util.service'
import { Subscription } from 'rxjs'
@Component({
    standalone: false,
    selector: 'viewer-plugin-html',
    templateUrl: './html.component.html',
    styleUrls: ['./html.component.scss'],
    
})
export class HtmlComponent implements OnChanges, OnDestroy, AfterViewInit {

  @ViewChild('iframeElem', { static: false }) iframeElem!: ElementRef<HTMLIFrameElement>
  @ViewChild('mobileOpenInNewTab', { read: ElementRef, static: false }) mobileOpenInNewTab !: ElementRef<HTMLAnchorElement>
  @Input() htmlContent: NsContent.IContent | null = null
  iframeUrl: SafeResourceUrl | null = null

  showIframeSupportWarning = false
  showIsLoadingMessage = false
  showUnBlockMessage = false
  pageFetchStatus: TFetchStatus | 'artifactUrlMissing' = 'fetching'
  // False until the content frame reports load (or error); a skeleton covers the blank frame
  // until then. SCORM packages often take several seconds and the box used to sit empty and white.
  iframeLoaded = false
  isUserInIntranet = false
  intranetUrlPatterns: string[] | undefined = []
  isIntranetUrl = false
  progress = 100
  iframeName = `piframe_${Date.now()}`
  urlContains = ''
  mimeType = ''
  contentData: any
  ent = false
  scormInitializedIds = new Set<string>()
  currentProcessingContentId: string | null = null
  contentHistorySubscription: Subscription | null = null
  // Stored bound reference so removeEventListener can match the one added in the constructor
  private readonly boundReceiveMessage = this.receiveMessage.bind(this)
  private progressInterval: any = null
  @HostListener('window:blur', [])
  onBlur(): void {
    if (this.urlContains.includes('youtube') && this.htmlContent !== null) {
      const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?
        this.activatedRoute.snapshot.queryParams.collectionId : this.htmlContent.identifier
      const batchId = this.activatedRoute.snapshot.queryParams.batchId ?
        this.activatedRoute.snapshot.queryParams.batchId : this.htmlContent.identifier

      this.telemetrySvc.start('youtube', 'youtube-start', 'player')

      setTimeout(() => {
        const completionPercentage = 100
        const data2 = {
          current: 10,
          max_size: 10,
          mime_type: this.mimeType,
          completionPercentage: completionPercentage,
          status: 2,
        }
        // @ts-ignore: Object is possibly 'null'.
        this.viewerSvc.realTimeProgressUpdateV3(this.htmlContent.identifier, data2, collectionId, batchId).subscribe(
          () => { /* success - fire and forget */ },
          error => { this.logger.warn('Progress update failed:', error) }
        )
        // Pre-calculate telemetry and send message without waiting for API response
        const telemetryData = {
          contentId: this.htmlContent?.identifier,
          completionPercentage: completionPercentage,
          status: 2,
          mimeType: 'youtube',
          batchId: batchId,
        }
        this.viewerSvc.generateInteractTelemetry('progress-update-success', telemetryData)
        const result = { contentId: this.htmlContent?.identifier, ...data2, type: 'youtube' }
        this.contentSvc.changeMessage(result)
      }, 50)
      const courseID = this.activatedRoute.snapshot.queryParams.collectionId ?
        this.activatedRoute.snapshot.queryParams.collectionId : this.htmlContent.identifier
      if (this.htmlContent) {
        const data1: any = {
          "id": this.htmlContent.identifier,
          "type": "youtube",
          "version": "",
          "rollup": {
            "l1": collectionId || courseID,
            "l2": this.htmlContent.identifier,
          },
        }
        const extras: any = {
          values: [{
            courseID: courseID,
            contentId: this.htmlContent.identifier,
            name: this.htmlContent.name,
            moduleId: this.getModuleId(courseID, this.htmlContent.parent),
          }],
        }
        this.telemetrySvc.end('youtube', 'youtube-close', 'player', data1, extras)
      }
    }
  }

  constructor(
    private readonly safeResourceUrlSvc: SafeResourceUrlService,
    public mobAppSvc: MobileAppsService,
    private readonly scormAdapterService: SCORMAdapterService,
    private readonly router: Router,
    private readonly configSvc: ConfigurationsService,
    private readonly snackBar: MatSnackBar,
    private readonly events: EventService,
    private readonly contentSvc: WidgetContentService,
    private readonly viewerSvc: ViewerUtilService,
    private readonly activatedRoute: ActivatedRoute,
    private readonly telemetrySvc: TelemetryService,
    private readonly logger: LoggerService,
    private readonly cdr: ChangeDetectorRef
  ) {
    (window as any).API = this.scormAdapterService
    window.addEventListener('message', this.boundReceiveMessage)
  }

  ngAfterViewInit() {

    this.scormAdapterService.contentId = this.htmlContent!.identifier
    this.scormAdapterService.htmlName = this.htmlContent!.name
    this.scormAdapterService.parent = this.htmlContent!.parent ? this.htmlContent!.parent : undefined
  }

  ngOnDestroy() {
    window.removeEventListener('message', this.boundReceiveMessage)
    if (this.progressInterval) {
      clearInterval(this.progressInterval)
      this.progressInterval = null
    }
    // Cleanup tracking and subscriptions
    if (this.contentHistorySubscription) {
      this.contentHistorySubscription.unsubscribe()
    }
    this.scormInitializedIds.clear()
    this.currentProcessingContentId = null
  }

  executeForms() {
    if (this.urlContains.includes('docs.google') && this.htmlContent !== null) {
      const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?
        this.activatedRoute.snapshot.queryParams.collectionId : this.htmlContent.identifier
      const batchId = this.activatedRoute.snapshot.queryParams.batchId ?
        this.activatedRoute.snapshot.queryParams.batchId : this.htmlContent.identifier
      setTimeout(() => {
        const completionPercentage = 100
        const data2 = {
          current: 10,
          max_size: 10,
          mime_type: this.mimeType,
          completionPercentage: completionPercentage,
          status: 2,
        }
        // @ts-ignore: Object is possibly 'null'.
        this.viewerSvc.realTimeProgressUpdateV3(this.htmlContent.identifier, data2, collectionId, batchId).subscribe(
          () => { /* success - fire and forget */ },
          error => { this.logger.warn('Progress update failed:', error) }
        )
        // Pre-calculate telemetry and send message without waiting for API response
        const telemetryData = {
          contentId: this.htmlContent?.identifier,
          completionPercentage: completionPercentage,
          status: 2,
          mimeType: 'docs.google',
          batchId: batchId,
        }
        this.viewerSvc.generateInteractTelemetry('progress-update-success', telemetryData)
        const result = { contentId: this.htmlContent?.identifier, ...data2, type: 'docs.google' }
        this.contentSvc.changeMessage(result)
      }, 50)

      const courseID = this.activatedRoute.snapshot.queryParams.collectionId ?
        this.activatedRoute.snapshot.queryParams.collectionId : this.htmlContent.identifier
      if (this.htmlContent) {
        const data1: any = {
          "id": this.htmlContent.identifier,
          "type": "docs.google",
          "version": "",
          "rollup": {
            "l1": collectionId || courseID,
            "l2": this.htmlContent.identifier,
          },
        }
        const extras: any = {
          values: [{
            courseID: courseID,
            contentId: this.htmlContent.identifier,
            name: this.htmlContent.name,
            moduleId: this.getModuleId(courseID, this.htmlContent.parent),
          }],
        }
        this.telemetrySvc.end('docs.google', 'docs.google-close', 'player', data1, extras)
      }

    }
  }


  mergeProgressDetails(obj1: any, obj2: any) {
    // Create a new object to store the merged results
    const mergedObj = { ...obj1 }

    // Loop through the keys in obj2
    for (const key in obj2) {
      if (obj2.hasOwnProperty(key)) {
        // Whether the key exists in obj1 or not, take the latest value from obj2
        mergedObj[key] = obj2[key]
      }
    }

    return mergedObj
  }
  ngOnChanges() {
    // CRITICAL: Guard must be at the VERY START - prevents ANY processing if already processing this content
    if (this.isDuplicateProcessing()) {
      return
    }

    this.processHtmlContentChange()
    this.maybeStartDocsGoogleTelemetry()
    this.maybeInitializeScorm()
    this.updateIframeAndContentState()
    this.cdr.detectChanges()
  }

  private isDuplicateProcessing(): boolean {
    return !!(this.htmlContent && this.htmlContent.identifier && this.currentProcessingContentId === this.htmlContent.identifier)
  }

  private processHtmlContentChange() {
    if (!(this.htmlContent && this.htmlContent.identifier)) {
      return
    }

    // Mark this content as being processed - PREVENT re-entry
    this.currentProcessingContentId = this.htmlContent.identifier

    // Unsubscribe from any previous subscription to prevent duplicate API calls
    if (this.contentHistorySubscription) {
      this.contentHistorySubscription.unsubscribe()
      this.contentHistorySubscription = null
    }

    this.scormAdapterService.contentId = this.htmlContent.identifier
    this.scormAdapterService.htmlName = this.htmlContent.name
    this.scormAdapterService.parent = this.htmlContent.parent ? this.htmlContent.parent : undefined

    // Skip fetchContentHistoryV2 for SCORM - let SCORM adapter handle it
    if (this.htmlContent.mimeType !== 'application/vnd.ekstep.html-archive') {
      this.fetchAndProcessContentHistory(this.htmlContent)
    }

    this.urlContains = this.htmlContent.artifactUrl
    this.sendPlayerViewTelemetry(this.htmlContent)
  }

  private fetchAndProcessContentHistory(htmlContent: NsContent.IContent) {
    let userId
    if (this.configSvc.userProfile) {
      userId = this.configSvc.userProfile.userId || ''
    }
    const req: NsContent.IContinueLearningDataReq = {
      request: {
        userId,
        batchId: this.activatedRoute.snapshot.queryParams.batchId,
        courseId: this.activatedRoute.snapshot.queryParams.collectionId || '',
        contentIds: [htmlContent.identifier],
        fields: ['progressdetails'],
      },
    }
    this.logger.log(req, 'req')
    // Store subscription to allow cleanup if needed
    this.contentHistorySubscription = this.contentSvc.fetchContentHistoryV2(req).pipe(
      take(1)
    ).subscribe(
      data => this.handleContentHistoryResponse(htmlContent, data)
    )
  }

  private handleContentHistoryResponse(htmlContent: NsContent.IContent, data: any) {
    void (async () => {
      // Only process if we're still handling this content
      if (this.currentProcessingContentId === htmlContent.identifier && this.htmlContent && data) {
        this.logger.log(this.htmlContent.identifier)
        this.contentData = await data['result']['contentList'].find((obj: any) => obj.contentId === this.htmlContent!.identifier)
        if (this.contentData && this.contentData.completionPercentage === 100 &&
          this.htmlContent.mimeType !== 'application/vnd.ekstep.html-archive' && this.htmlContent.mimeType !== 'text/x-url') {
          this.sendHtmlCompletionProgress(this.htmlContent)
        }
      }
    })()
  }

  private sendHtmlCompletionProgress(htmlContent: NsContent.IContent) {
    const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?
      this.activatedRoute.snapshot.queryParams.collectionId : htmlContent.identifier
    const batchId = this.activatedRoute.snapshot.queryParams.batchId ?
      this.activatedRoute.snapshot.queryParams.batchId : htmlContent.identifier

    const completionPercentage = 100
    const data1 = {
      current: 1,
      max_size: 1,
      mime_type: this.mimeType,
      completionPercentage: completionPercentage,
      status: 2,
    }
    this.logger.log('here')
    this.viewerSvc
      .realTimeProgressUpdateV3(htmlContent.identifier, data1, collectionId, batchId).subscribe(
        () => { /* success - fire and forget */ },
        error => { this.logger.warn('Progress update failed:', error) }
      )
    // Pre-calculate telemetry and send message without waiting for API response
    const telemetryData = {
      contentId: htmlContent.identifier,
      completionPercentage: completionPercentage,
      status: 2,
      mimeType: 'html',
      batchId: batchId,
    }
    this.viewerSvc.generateInteractTelemetry('progress-update-success', telemetryData)
    const result = { contentId: htmlContent.identifier, ...data1, type: 'html' }
    this.contentSvc.changeMessage(result)
  }

  private sendPlayerViewTelemetry(htmlContent: NsContent.IContent) {
    const courseId = this.activatedRoute.snapshot.queryParams.collectionId ?
      this.activatedRoute.snapshot.queryParams.collectionId : htmlContent.identifier
    const obj = {
      "id": htmlContent.identifier,
      "type": "docs.google",
      "version": "",
      "rollup": {
        "l1": courseId,
        "l2": htmlContent.identifier,
      },
    }
    const extras: any = {
      values: [{
        resourceID: htmlContent.identifier,
        courseID: courseId,
        moduleID: this.getModuleId(courseId, htmlContent.parent),
      }],
    }
    this.telemetrySvc.end('player', 'view', 'player', obj, extras)
  }

  private maybeStartDocsGoogleTelemetry() {
    if (this.urlContains.includes('docs.google') && this.htmlContent !== null) {
      this.telemetrySvc.start('docs.google', 'docs.google-start', 'player')
      this.executeForms()
    }
  }

  private maybeInitializeScorm() {
    if (!(this.htmlContent && this.htmlContent.identifier && this.htmlContent.mimeType === 'application/vnd.ekstep.html-archive')) {
      return
    }
    // Only initialize SCORM if NOT ALREADY PROCESSED FOR THIS CONTENT ID
    // The guard at the start of ngOnChanges should prevent this from running multiple times
    if (this.scormInitializedIds.has(this.htmlContent.identifier)) {
      return
    }
    // Mark as initializing to prevent duplicate calls
    this.scormInitializedIds.add(this.htmlContent.identifier)

    localStorage.setItem('contentId', window.location.href)

    // Initialize SCORM directly without fetching history - adapter handles its own communication
    const scorminit = this.scormAdapterService.LMSInitialize()
    this.logger.log(scorminit, 'scorminit')
    this.telemetrySvc.start('scorm', 'scorm-start', 'player')
    this.sendScormCloseTelemetry(this.htmlContent)
  }

  private sendScormCloseTelemetry(htmlContent: NsContent.IContent) {
    const courseID = this.activatedRoute.snapshot.queryParams.collectionId ?
      this.activatedRoute.snapshot.queryParams.collectionId : htmlContent.identifier
    const data: any = {
      "id": htmlContent.identifier,
      "type": "scrom",
      "version": "",
      "rollup": {
        "l1": courseID,
        "l2": htmlContent.identifier,
      },
    }
    const extras: any = {
      values: [{
        courseID: courseID,
        contentId: htmlContent.identifier,
        name: htmlContent.name,
        moduleId: this.getModuleId(courseID, htmlContent.parent),
      }],
    }
    this.telemetrySvc.end('scorm', 'scorm-close', 'player', data, extras)
  }

  private updateIframeAndContentState() {
    this.iframeLoaded = false
    this.isIntranetUrl = false
    this.progress = 100
    this.pageFetchStatus = 'fetching'
    this.showIframeSupportWarning = false
    this.intranetUrlPatterns = this.configSvc.instanceConfig
      ? this.configSvc.instanceConfig.intranetIframeUrls
      : []

    if (this.htmlContent && this.htmlContent.artifactUrl) {
      this.handleArtifactUrlContent(this.htmlContent)
    } else if (this.htmlContent && this.htmlContent.artifactUrl === '') {
      this.iframeUrl = null
      this.pageFetchStatus = 'artifactUrlMissing'
    } else {
      this.iframeUrl = null
      this.pageFetchStatus = 'error'
    }
  }

  private handleArtifactUrlContent(htmlContent: NsContent.IContent) {
    let iframeSupport: boolean | string | null = htmlContent.isIframeSupported
    if (htmlContent.artifactUrl.startsWith('http://') && htmlContent.isExternal) {
      htmlContent.isIframeSupported = 'No'
    }
    if (typeof iframeSupport !== 'boolean') {
      iframeSupport = htmlContent.isIframeSupported.toLowerCase()
      if (iframeSupport === 'no') {
        this.handleIframeUnsupported()
      } else if (iframeSupport === 'maybe') {
        this.showIframeSupportWarning = true
      } else {
        this.showIframeSupportWarning = false
        this.maybeSendXUrlCompletionProgress(htmlContent)
      }
    }

    this.applyIntranetUrlPatterns(htmlContent)

    this.showIsLoadingMessage = false

    if (htmlContent.isIframeSupported !== 'No') {
      setTimeout(
        () => {
          if (this.pageFetchStatus === 'fetching' && !this.urlContains.includes('docs.google')) {
            this.showIsLoadingMessage = true
          }
        },
        3000,
      )
    }

    this.resolveContentUrl(htmlContent)
  }

  private handleIframeUnsupported() {
    this.showIframeSupportWarning = true
    setTimeout(
      () => {
        this.openInNewTab()
      },
      3000,
    )
    this.progressInterval = setInterval(
      () => {
        this.progress -= 1
        if (this.progress <= 0) {
          clearInterval(this.progressInterval)
          this.progressInterval = null
        }
      },
      30,
    )
  }

  private maybeSendXUrlCompletionProgress(htmlContent: NsContent.IContent) {
    if (!(htmlContent.mimeType === 'text/x-url' && (!this.contentData || this.contentData.completionPercentage === 0))) {
      return
    }
    const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?
      this.activatedRoute.snapshot.queryParams.collectionId : htmlContent.identifier
    const batchId = this.activatedRoute.snapshot.queryParams.batchId ?
      this.activatedRoute.snapshot.queryParams.batchId : htmlContent.identifier

    this.telemetrySvc.start('html/x-url', 'html/x-url-start', 'player')

    const completionPercentage = 100
    const data1 = {
      current: 1,
      max_size: 1,
      mime_type: htmlContent.mimeType,
      completionPercentage: completionPercentage,
      status: 2,
    }

    setTimeout(() => {
      if (this.htmlContent) {
        this.viewerSvc
          .realTimeProgressUpdateV3(htmlContent.identifier, data1, collectionId, batchId).subscribe(
            () => { /* success - fire and forget */ },
            error => { this.logger.warn('Progress update failed:', error) }
          )
        // Pre-calculate telemetry and send message without waiting for API response
        const telemetryData = {
          contentId: htmlContent.identifier,
          completionPercentage: completionPercentage,
          status: 2,
          mimeType: 'html',
          batchId: batchId,
        }
        this.viewerSvc.generateInteractTelemetry('progress-update-success', telemetryData)
        const result = { contentId: htmlContent.identifier, ...data1, type: 'html' }
        this.contentSvc.changeMessage(result)
      }
    }, 50)

    const courseID = this.activatedRoute.snapshot.queryParams.collectionId ?
      this.activatedRoute.snapshot.queryParams.collectionId : htmlContent.identifier
    const data2: any = {
      "id": htmlContent.identifier,
      "type": "html/x-url",
      "version": "",
      "rollup": {
        "l1": collectionId || courseID,
        "l2": htmlContent.identifier,
      },
    }
    const extras: any = {
      values: [{
        courseID: courseID,
        contentId: htmlContent.identifier,
        name: htmlContent.name,
        moduleId: this.getModuleId(courseID, htmlContent.parent),
      }],
    }
    this.telemetrySvc.end('html/x-url', 'html/x-url-close', 'player', data2, extras)
  }

  private applyIntranetUrlPatterns(htmlContent: NsContent.IContent) {
    if (this.intranetUrlPatterns && this.intranetUrlPatterns.length) {
      this.intranetUrlPatterns.forEach(iup => {
        if (htmlContent.artifactUrl && htmlContent.artifactUrl.startsWith(iup)) {
          this.isIntranetUrl = true
        }
      })
    }
  }

  private resolveContentUrl(htmlContent: NsContent.IContent) {
    if (htmlContent.mimeType === 'application/vnd.ekstep.html-archive') {
      this.mimeType = htmlContent.mimeType
      if (htmlContent.status !== 'Live') {
        this.resolveScormArtifactViaHierarchy(htmlContent)
      } else {
        this.resolveScormArtifactStreaming(htmlContent)
      }
      this.maybeSendLmsCloseTelemetry(htmlContent)
    } else {
      this.mimeType = htmlContent.mimeType
      this.iframeUrl = this.safeResourceUrlSvc.trust(
        htmlContent.artifactUrl)
    }
  }

  private resolveScormArtifactViaHierarchy(htmlContent: NsContent.IContent) {
    if (htmlContent.artifactUrl) {
      this.contentSvc
        .fetchHierarchyContent(htmlContent.identifier)
        .toPromise()
        .then((res: any) => {

          let url = res['result']['content']['streamingUrl']
          if (res['result']['content']['entryPoint']) {
            url = url + res['result']['content']['entryPoint']

          }
          this.iframeUrl = this.safeResourceUrlSvc.trust(url)
        })
        .catch((err: any) => {
          /* tslint:disable-next-line */
          this.logger.log(err)
        })
    }
  }

  private resolveScormArtifactStreaming(htmlContent: NsContent.IContent) {
    if (htmlContent.artifactUrl) {
      let streamingUrl = htmlContent.streamingUrl

      // Log the original URL for debugging
      this.logger.log('[SCORM] Original streamingUrl:', streamingUrl)

      // Extract the path part after the domain for all URLs and use proxy
      if (streamingUrl.includes('https://static.sphere.aastrika.org')) {
        // CDN domain: extract path after 'https://static.sphere.aastrika.org' (35 chars)
        streamingUrl = streamingUrl.substring(35)
      } else if (streamingUrl.includes('https://sunbirdcontent-stage.s3-ap-south-1.amazonaws.com')) {
        // S3 stage domain: extract path after domain (56 chars)
        streamingUrl = streamingUrl.substring(56)
      } else {
        // Fallback for other S3 or cloud domains
        streamingUrl = streamingUrl.substring(50)
      }

      // Ensure path starts with /
      if (!streamingUrl.startsWith('/')) {
        streamingUrl = '/' + streamingUrl
      }

      const entryPoint = htmlContent.entryPoint || ''
      const newUrl = `/apis/proxies/v8/getContents${streamingUrl}${entryPoint}`
      this.logger.log('[SCORM] Using proxy URL:', newUrl, { streamingUrl, entryPoint })
      this.iframeUrl = this.safeResourceUrlSvc.trust(newUrl)
    }
  }

  private maybeSendLmsCloseTelemetry(htmlContent: NsContent.IContent) {
    if (!(htmlContent.entryPoint && htmlContent.entryPoint.includes('lms') === false)) {
      return
    }
    this.telemetrySvc.start('html/lms', 'html/lms-start', 'player')

    const data1 = {
      current: 1,
      max_size: 1,
      mime_type: this.mimeType,
    }
    this.logger.log('timeout', this.contentData, data1)
    setTimeout(() => {
    }, 50)

    const courseID = this.activatedRoute.snapshot.queryParams.collectionId ?
      this.activatedRoute.snapshot.queryParams.collectionId : htmlContent.identifier
    const data2: any = {
      "id": htmlContent.identifier,
      "type": "html/lms",
      "version": "",
      "rollup": {
        "l1": courseID,
        "l2": htmlContent.identifier,
      },
    }
    const extras: any = {
      values: [{
        courseID: courseID,
        contentId: htmlContent.identifier,
        name: htmlContent.name,
        moduleId: this.getModuleId(courseID, htmlContent.parent),
      }],
    }
    this.telemetrySvc.end('html/lms', 'html/lms-close', 'player', data2, extras)
  }

  backToDetailsPage() {
    this.router.navigate(
      [`/app/toc/${this.htmlContent ? this.htmlContent.identifier : ''}/overview`],
      { queryParams: { primaryCategory: this.htmlContent ? this.htmlContent.primaryCategory : '' } })
  }

  raiseTelemetry(data: any) {
    if (this.htmlContent) {
      /* tslint:disable-next-line */
      this.logger.log(this.htmlContent.identifier)
      // Build the object from known fields only. This listener receives every window postMessage, and
      // spreading the raw payload leaked the SCORM package's own fields (e.g. type 'preview:lessonChange'
      // and its lesson id as data) into the telemetry object.
      this.events.raiseInteractTelemetry(data.event, 'scrom', 'scrom-content', {
        id: this.htmlContent.identifier,
        version: '',
        rollup: {},
      }, { values: [{ contentId: this.htmlContent.identifier }] })
    }
  }
  receiveMessage(msg: any) {
    if (msg.data) {
      this.raiseTelemetry(msg.data)
    } else {
      this.raiseTelemetry({
        event: msg.message,
        id: msg.id,
      })
    }
  }

  openInNewTab() {
    if (this.htmlContent) {
      const collectionId = this.activatedRoute.snapshot.queryParams.collectionId ?
        this.activatedRoute.snapshot.queryParams.collectionId : this.htmlContent.identifier
      const batchId = this.activatedRoute.snapshot.queryParams.batchId ?
        this.activatedRoute.snapshot.queryParams.batchId : this.htmlContent.identifier

      this.telemetrySvc.start('html/open-in-newtab', 'html/open-in-newtab-start', 'player')

      const completionPercentage = 100
      const data1 = {
        current: 1,
        max_size: 1,
        mime_type: this.mimeType,
        completionPercentage: completionPercentage,
        status: 2,
      }

      setTimeout(() => {
        if (this.htmlContent) {
          this.viewerSvc
            .realTimeProgressUpdateV3(this.htmlContent.identifier, data1, collectionId, batchId).subscribe(
              () => { /* success - fire and forget */ },
              error => { this.logger.warn('Progress update failed:', error) }
            )
          // Pre-calculate telemetry and send message without waiting for API response
          const telemetryData = {
            contentId: this.htmlContent?.identifier,
            completionPercentage: completionPercentage,
            status: 2,
            mimeType: 'html',
            batchId: batchId,
          }
          this.viewerSvc.generateInteractTelemetry('progress-update-success', telemetryData)
          const result = {
            contentList: [{ contentId: this.htmlContent?.identifier, completionPercentage: completionPercentage, status: 2 }],
            type: 'html',
          }
          this.contentSvc.changeMessage(result)
        }
      }, 50)

      const courseID = this.activatedRoute.snapshot.queryParams.collectionId ?
        this.activatedRoute.snapshot.queryParams.collectionId : this.htmlContent.identifier
      if (this.htmlContent) {
        const data2: any = {
          "id": this.htmlContent.identifier,
          "type": "html/open-in-newtab",
          "version": "",
          "rollup": {
            "l1": collectionId || courseID,
            "l2": this.htmlContent.identifier,
          },
        }
        const extras: any = {
          values: [{
            courseID: this.activatedRoute.snapshot.queryParams.collectionId ?
              this.activatedRoute.snapshot.queryParams.collectionId : this.htmlContent.identifier,
            contentId: this.htmlContent.identifier,
            name: this.htmlContent.name,
            moduleId: this.getModuleId(courseID, this.htmlContent.parent),
          }],
        }
        this.telemetrySvc.end('html/open-in-newtab', 'html/open-in-newtab-close', 'player', data2, extras)
      }
      if (this.mobAppSvc && this.mobAppSvc.isMobile) {
        setTimeout(
          () => {
            this.mobileOpenInNewTab.nativeElement.click()
          },
          0,
        )
      } else {
        const width = window.outerWidth
        const height = window.outerHeight
        const isWindowOpen = window.open(
          this.htmlContent.artifactUrl,
          '_blank',
          `toolbar=yes,
             scrollbars=yes,
             resizable=yes,
             menubar=no,
             location=no,
             addressbar=no,
             top=${(15 * height) / 100},
             left=${(2 * width) / 100},
             width=${(65 * width) / 100},
             height=${(70 * height) / 100}`,
        )
        if (isWindowOpen === null) {
          const msg = 'The pop up window has been blocked by your browser, please unblock to continue.'
          this.snackBar.open(msg)
        }
      }
    }
  }
  dismiss() {
    this.showIframeSupportWarning = false
    this.isIntranetUrl = false
  }

  onIframeLoadOrError(evt: 'load' | 'error', iframe?: HTMLIFrameElement, event?: any) {
    this.iframeLoaded = true
    if (evt === 'error') {
      this.pageFetchStatus = evt
    }
    if (evt === 'load' && iframe && iframe.contentWindow) {
      if (event && iframe.onload) {
        iframe.onload(event)
      }
      iframe.onload = (data => {
        if (data.target) {
          this.pageFetchStatus = 'done'
          this.showIsLoadingMessage = false
        }
      })
    }
  }

  getModuleId(courseID: any, parent: any): string | null {
    const moduleID: string | null = parent && parent !== courseID ? parent : null
    return moduleID
  }
}
