import { Component, OnInit, Input } from '@angular/core'
import { NsWidgetResolver, WidgetBaseComponent } from '../../../../resolver/src/public-api'
import { NsError } from './error-resolver.model'
import { ConfigurationsService } from '../../../../utils/src/public-api'
import { ErrorResolverService } from './error-resolver.service'
import { ActivatedRoute } from '@angular/router'
@Component({
    standalone: false,
    selector: 'ws-widget-error-resolver',
    templateUrl: './error-resolver.component.html',
    styleUrls: ['./error-resolver.component.scss'],
    
})
export class ErrorResolverComponent extends WidgetBaseComponent
  implements OnInit, NsWidgetResolver.IWidgetData<NsError.IWidgetErrorResolver> {
  @Input() widgetData!: NsError.IWidgetErrorResolver

  errorType: Record<NsError.TErrorType, NsError.TErrorType> = {
    accessForbidden: 'accessForbidden',
    contentUnavailable: 'contentUnavailable',
    featureDisabled: 'featureDisabled',
    featureUnavailable: 'featureUnavailable',
    internalServer: 'internalServer',
    notFound: 'notFound',
    serviceUnavailable: 'serviceUnavailable',
    somethingsWrong: 'somethingsWrong',
  }
  constructor(
    private readonly configService: ConfigurationsService,
    private readonly errorResolverSvc: ErrorResolverService,
    private readonly activateRoute: ActivatedRoute,
  ) {
    super()
  }

  ngOnInit() {
    void (async () => {
      if (!this.widgetData) {
        this.widgetData = {
          errorType: this.activateRoute.snapshot.data.errorType,
        }
        this.initialize()
      } else {
        this.initialize()
      }
    })()
  }

  private async initialize() {
    if (this.widgetData && !this.widgetData.errorData && this.configService.instanceConfig) {
      // The error config only supplies the illustration (and an optional support mail); each error
      // screen carries its own message. When the config is missing (the server answers the SPA's
      // index.html, so parsing fails) or lacks this error type, render the screen without the image
      // instead of an empty page, and do not let the failed request escape as an uncaught rejection.
      let errorData: NsError.TAllErrorConfig | undefined
      try {
        const config: NsError.IErrorConfig = await this.errorResolverSvc.getErrorConfig(
          this.widgetData.errorDataPath ||
          this.configService.instanceConfig.defaultFeatureConfigs.error,
        )
        errorData = config ? this.getErrorData(config) : undefined
      } catch {
        errorData = undefined
      }
      this.widgetData.errorData = errorData || ({} as NsError.TAllErrorConfig)
    }
  }

  private getErrorData(data: NsError.IErrorConfig): NsError.TAllErrorConfig {
    switch (this.widgetData.errorType) {
      case 'accessForbidden':
        return data.accessForbidden
      case 'contentUnavailable':
        return data.contentUnavailable
      case 'featureDisabled':
        return data.featureDisabled
      case 'featureUnavailable':
        return data.featureUnavailable
      case 'internalServer':
        return data.internalServer
      case 'notFound':
        return data.notFound
      case 'serviceUnavailable':
        return data.serviceUnavailable
      case 'somethingsWrong':
        return data.somethingsWrong
    }
  }
}
