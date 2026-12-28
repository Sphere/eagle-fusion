import { PlayerStateService } from '../../player-state.service'
import { Component, Input, OnInit, ElementRef, ViewChild } from '@angular/core'
import { NsContent } from '@ws-widget/collection'
import { ActivatedRoute } from '@angular/router'
import { ValueService, ConfigurationsService } from '@ws-widget/utils'

@Component({
    standalone: false,
    selector: 'viewer-pdf-container',
    templateUrl: './pdf.component.html',
    styleUrls: ['./pdf.component.scss'],
    
})
export class PdfComponent implements OnInit {
  @Input() isFetchingDataComplete = false
  @Input() pdfData: NsContent.IContent | null = null
  @Input() forPreview = false
  @Input() widgetResolverPdfData: any = {
    widgetType: 'player',
    widgetSubType: 'playerPDF',
    widgetData: {
      pdfUrl: '',
      identifier: '',
      disableTelemetry: false,
      hideControls: true,
    },
  }
  @Input() isPreviewMode = false
  isTypeOfCollection = false
  isRestricted = false
  viewerDataServiceSubscription: any
  currentCompletionPercentage: number | null = null
  collectionType: any
  @ViewChild('navpdf', { static: false }) navpdf!: ElementRef
  isSmall = false
  collectionIdentifier: any

  constructor(private readonly activatedRoute: ActivatedRoute, private readonly configSvc: ConfigurationsService,
    private readonly viewerDataSvc: PlayerStateService, private readonly valueSvc: ValueService) {
  }

  ngOnInit() {
    this.valueSvc.isXSmall$.subscribe(isXSmall => {
      this.isSmall = isXSmall
    })
    if (this.configSvc.restrictedFeatures) {
      this.isRestricted =
        !this.configSvc.restrictedFeatures.has('disscussionForum')
    }

    this.isTypeOfCollection = this.activatedRoute.snapshot.queryParams.collectionType ? true : false
    this.collectionType = this.activatedRoute.snapshot.queryParams.collectionType

    this.viewerDataServiceSubscription = this.viewerDataSvc.playerState.subscribe(data => {
      this.currentCompletionPercentage = data.currentCompletionPercentage
    })

    const collectionId = this.activatedRoute.snapshot.queryParams.collectionId
    this.collectionIdentifier = collectionId
    this.isProgressCheck()
  }
  isProgressCheck(): boolean {
    if (typeof this.currentCompletionPercentage === 'undefined' || this.currentCompletionPercentage !== 100) {
      return false
    }
    return true
  }
}
