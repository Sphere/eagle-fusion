import { Component, OnInit, Input, EventEmitter, Output } from '@angular/core'
import { Router } from '@angular/router'
import { delay, mergeMap } from 'rxjs/operators'
import { of } from 'rxjs'
import { ConfigurationsService } from '../../../../library/ws-widget/utils/src/lib/services/configurations.service'
import { UserProfileService } from '../../../../project/ws/app/src/lib/routes/user-profile/services/user-profile.service'
import { SignupService } from '../signup/signup.service'
import { forEach, get } from 'lodash'
import { Title } from '@angular/platform-browser'
import { LoggerService, TelemetryService } from '../../../../library/ws-widget/utils/src/public-api'

@Component({
  standalone: false,
  selector: 'ws-mobile-course-view',
  templateUrl: './mobile-course-view.component.html',
  styleUrls: ['./mobile-course-view.component.scss'],

})
export class MobileCourseViewComponent implements OnInit {

  @Input() courseData: any = {}
  @Input() enableConfig = false
  @Input() cnePoints: any = false
  @Input() showProgress = false
  @Input() displayConfig = {
    displayType: 'card-badges',
    showProgress: false,
    backGroundColor: 'String',
    badges: {
      orgIcon: true,
      certification: true,
      isCertified: false,
    },
  }
  displayStyle = 'none'
  isLoggedIn = false
  imgLoaded = false
  /** The image failed: keep a plain placeholder instead of the browser broken-image icon. */
  imgFailed = false
  @Input() programData: any
  @Output() programClick = new EventEmitter()
  constructor(private readonly router: Router,
    private readonly configSvc: ConfigurationsService,
    private readonly userProfileSvc: UserProfileService,
    private readonly signUpSvc: SignupService,
    private readonly titleService: Title,
    private readonly telemetrySvc: TelemetryService,
    private readonly logger: LoggerService
  ) { }
  cometencyData: { name: any; levels: string }[] = []
  ngOnInit() {
    if (this.configSvc.userProfile) {
      if (sessionStorage.getItem('cURL')) {
        sessionStorage.removeItem('cURL')
      }
      this.isLoggedIn = true
    } else {
      this.isLoggedIn = false
    }
    if (this.courseData?.competencies_v1 && Object.keys(this.courseData.competencies_v1).length > 0) {

      forEach(JSON.parse(this.courseData.competencies_v1), (value: any) => {
        if (value.level) {
          this.cometencyData.push(
            {
              name: value.competencyName,
              levels: ` Level ${value.level}`,
            }
          )
        }
        return this.cometencyData
      })
    }
  }
  login(data: any) {
    const name = `${data.name} - Aastrika`
    this.titleService.setTitle(name)
    const slug = this.slugify(data.name)
    const courseId = data.identifier

    this.router.navigate(['/public/toc/overview', courseId, slug], {
      state: {
        tocData: data,
      },
    })
    localStorage.setItem('tocData', JSON.stringify(data))
    localStorage.setItem(`url_before_login`, `app/toc/${courseId}/overview`)
  }
  showPopup() {
    this.displayStyle = 'block'
  }
  closePopup() {
    this.displayStyle = 'none'
  }
  orgLogin() {
    this.router.navigateByUrl('public/login')
  }
  orgCreateAccount() {
    const cachedOrgConfig = this.configSvc.orgSelectiveCourseConfig
    const urlParams = new URLSearchParams(window.location.search)
    const orgNameFromUrl = urlParams.get('org')?.trim()

    // If no org data available, stay safe
    if (!cachedOrgConfig && !orgNameFromUrl) {
      this.logger.warn('No organization data found for signup')
      this.router.navigateByUrl('/app/create-account')
      return
    }

    // Determine state code and org name
    const stateCode = cachedOrgConfig?.stateCode || 'TN'
    const orgName = cachedOrgConfig?.orgName || orgNameFromUrl || 'UnknownOrg'

    // Determine user role (can also come from org config if needed)
    const role = cachedOrgConfig?.signupRole || 'TNNMC-Student'

    // Construct dynamic URL
    const path = `/app/create-account/${encodeURIComponent(stateCode)}/${encodeURIComponent(orgName)}/${encodeURIComponent(role)}`

    this.logger.log('Navigating to:', path)
    this.router.navigateByUrl(path)

  }
  slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replaceAll('&', 'and')
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replace(/^-{1,1000}/, '')          // Remove starting hyphens
      .replace(/-{1,1000}$/, '')          // Remove ending hyphens
  }
  redirectPage(course: any) {
    this.telemetrySvc.interact('clicked', 'course-clicked', 'web-course-card', { id: course.identifier, type: 'course', version: "", rollup: { l1: course.identifier } })
    if (this.isLoggedIn) {
      this.navigateToToc(course.identifier)
    } else {
      const currentRoute = this.router.url
      localStorage.setItem('tocData', JSON.stringify(course))
      const url = `/app/toc/${course.identifier}/overview`
      localStorage.setItem(`url_before_login`, url)
      if (currentRoute.includes('org-selective-course')) {
        this.showPopup()
      } else {
        this.login(course)
      }
    }
  }

  // For opening Course Page
  navigateToToc(contentIdentifier: any) {
    const url = `/app/toc/${contentIdentifier}/overview`
    if (this.configSvc.userProfile === null) {
      this.signUpSvc.keyClockLogin()
      localStorage.setItem(`url_before_login`, url)
      this.router.navigateByUrl('app/login')
    } else {
      if (this.configSvc.unMappedUser) {
        sessionStorage.setItem('cURL', location.href)
        this.userProfileSvc.getUserdetailsFromRegistry(this.configSvc.unMappedUser.id).pipe(delay(500), mergeMap((data: any) => {
          return of(data)
        })).subscribe((userDetails: any) => {
          const profileReq = get(userDetails, 'profileDetails.profileReq')

          if (this.userProfileSvc.isBackgroundDetailsFilled(profileReq)) {
            this.router.navigateByUrl(url)
          } else {
            const courseUrl = `/app/toc/${contentIdentifier}/overview`
            this.router.navigate(['/app/about-you'], { queryParams: { redirect: courseUrl } })
          }
        })
      }
    }

  }

  onProgramClick() {
    this.logger.log('[1] card clicked, programData:', this.programData)
    this.programClick.emit(this.programData)
  }
}
