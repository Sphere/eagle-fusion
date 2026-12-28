import { Component, OnInit, OnDestroy, effect } from '@angular/core'
import { ActivatedRoute, Data, Router } from '@angular/router'
import {
  Subscription,
  of,
} from 'rxjs'
import { NsTnc } from '../../models/tnc.model'
import { LoggerService, ConfigurationsService, ValueService, TelemetryService } from '@ws-widget/utils'
import { NsWidgetResolver } from '@ws-widget/resolver'
import { ROOT_WIDGET_CONFIG, NsError } from '@ws-widget/collection'
import { TncAppResolverService } from '../../services/tnc-app-resolver.service'
import { TncPublicResolverService } from '../../services/tnc-public-resolver.service'
import { UserProfileService } from '../../../../project/ws/app/src/lib/routes/user-profile/services/user-profile.service'
import { UntypedFormGroup, UntypedFormControl } from '@angular/forms'
import { HttpClient } from '@angular/common/http'
import { SignupService } from '../signup/signup.service'
import { delay, mergeMap } from 'rxjs/operators'
import { UserAgentResolverService } from 'src/app/services/user-agent.service'
import { get } from 'lodash'
import { MatDialog } from '@angular/material/dialog'
import { CreateAccountDialogComponent } from '../create-account-modal/create-account-dialog.component'
import { constructReq } from '../profile-view/request-util'
import { API_END_POINTS } from '../../constants/apiConstants'
import { isEkshamataPortal } from '../../constants/portal'

@Component({
  standalone: false,
  selector: 'ws-new-tnc',
  templateUrl: './new-tnc.component.html',
  styleUrls: ['./new-tnc.component.scss'],

})
export class NewTncComponent implements OnInit, OnDestroy {
  /** Ekshamata shows the Aastrika Foundation logo in the mobile header; it was always the Sphere logo. */
  readonly isEkshamata = isEkshamataPortal()
  tncData: NsTnc.ITnc | null = null
  routeSubscription: Subscription | null = null
  isAcceptInProgress = false
  errorInAccepting = false
  isPublic = false
  result: any
  userId = ''
  createUserForm!: UntypedFormGroup
  showAcceptbtn = true
  lang: any
  termsAccepted: any
  shouldScrollToBottom = false // Set this to enable/disable scrolling
  tncAcceptedBtn = false
  showTnc = false
  showTerms = ''
  errorWidget: NsWidgetResolver.IRenderConfigWithTypedData<NsError.IWidgetErrorResolver> = {
    widgetType: ROOT_WIDGET_CONFIG.errorResolver._type,
    widgetSubType: ROOT_WIDGET_CONFIG.errorResolver.errorResolver,
    widgetData: {
      errorType: 'internalServer',
    },
  }
  userData: any
  isXSmall$ = false
  langDialog: any
  userProfileData!: any

  constructor(
    private readonly activatedRoute: ActivatedRoute,
    private readonly router: Router,
    private readonly loggerSvc: LoggerService,
    private readonly configSvc: ConfigurationsService,
    private readonly tncProtectedSvc: TncAppResolverService,
    private readonly tncPublicSvc: TncPublicResolverService,
    private readonly userProfileSvc: UserProfileService,
    private readonly http: HttpClient,
    private readonly signupService: SignupService,
    private readonly UserAgentResolverService: UserAgentResolverService,
    private readonly valueSvc: ValueService,
    public readonly dialog: MatDialog,
    private readonly telemetrySvc: TelemetryService
  ) {
    effect(() => {
      this.isXSmall$ = this.valueSvc.isMobile() ? true : false
    })
  }

  ngOnInit(): void {
    this.routeSubscription = this.activatedRoute.data.subscribe((response: Data) => {
      if (response.tnc.data) {
        this.tncData = response.tnc.data
        this.isPublic = response.isPublic || false
      } else {
        this.router.navigate(['error-service-unavailable'])
      }
    })
    this.loggerSvc.log("this.configSvc.unMappedUser", this.configSvc.unMappedUser)

    // Initialize form first
    this.signupService.fetchStartUpDetails().then(result => {
      this.result = result
      this.createUserForm = this.createTncFormFields()
      this.checkTncAcceptanceStatus()
    })
  }

  private checkTncAcceptanceStatus(): void {
    if (this.configSvc.unMappedUser) {
      this.userProfileSvc.getUserdetailsFromRegistry(this.configSvc.unMappedUser.id).subscribe(
        (userDetails: any) => {
          this.userData = userDetails
          this.loggerSvc.log("this.userData", this.userData)
          // Check if tcStatus is undefined (not accepted yet)
          const tcStatus = userDetails.tcStatus
          this.showAcceptbtn = tcStatus === undefined || tcStatus === null || tcStatus !== 'true'
          this.loggerSvc.log("TNC Accepted:", tcStatus, "Show Button:", this.showAcceptbtn)
        },
        (error: any) => {
          this.loggerSvc.error('Error fetching user details:', error)
          this.showAcceptbtn = true // Show button if there's an error fetching details
        }
      )
    } else {
      // If unMappedUser is not available, check result.userId
      if (this.result && this.result.userId) {
        this.showAcceptbtn = true
      }
    }
  }
  handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') {
      this.help()
      event.preventDefault()
    }
  }
  help() {
    this.langDialog = this.dialog.open(CreateAccountDialogComponent, {
      panelClass: 'language-modal',
      width: '345px',
      height: '335px',
      data: {
        selected: "help",
      },
    })
  }
  tncChecked() {
    this.tncAcceptedBtn = !this.tncAcceptedBtn
  }
  handleScrollToBottom(isAtBottom: boolean): void {
    this.loggerSvc.log(isAtBottom)
    if (isAtBottom) {
      this.loggerSvc.log('Scrolled to the bottom of the page!')
      this.shouldScrollToBottom = true
    } else {
      this.shouldScrollToBottom = false
    }
  }
  showTncPage(name: string) {
    this.showTnc = true
    this.showTerms = name
  }
  backToTncHome() {
    this.showTnc = false
  }
  handleScroll(isScrolled: boolean): void {
    this.loggerSvc.log('User is scrolling within the div!', isScrolled)
    if (isScrolled) {
      this.loggerSvc.log('Scrolled to the bottom of the page!')
      this.shouldScrollToBottom = true
    } else {
      this.shouldScrollToBottom = false
    }
  }
  createTncFormFields() {
    return new UntypedFormGroup({
      tncAccepted: new UntypedFormControl(''),
      firstname: new UntypedFormControl('', []),
      middlename: new UntypedFormControl('', []),
      surname: new UntypedFormControl('', []),
      mobile: new UntypedFormControl('', []),
      telephone: new UntypedFormControl('', []),
      primaryEmail: new UntypedFormControl('', []),
      primaryEmailType: new UntypedFormControl('', []),
      dob: new UntypedFormControl('', []),
      regNurseRegMidwifeNumber: new UntypedFormControl('', []),
      osName: new UntypedFormControl('', []),
      browserName: new UntypedFormControl('', []),
      userCookie: new UntypedFormControl('', []),
    })
  }

  ngOnDestroy() {
    if (this.routeSubscription) {
      this.routeSubscription.unsubscribe()
    }
  }

  getTnc(locale: string) {
    let dpData: NsTnc.ITncUnit
    if (this.tncData) {
      dpData = this.tncData.termsAndConditions.filter(term => term.name === 'Data Privacy')[0]
      const tncTerm = this.tncData.termsAndConditions.filter(term => term.name === 'Generic T&C')[0]
      if (locale === tncTerm.language) {
        return
      }
      if (this.isPublic) {
        this.tncPublicSvc.getPublicTnc().subscribe(data => {
          this.assignTncData(dpData, data)
        })
      } else {
        this.tncProtectedSvc.getTnc(locale).subscribe(data => {
          this.assignTncData(dpData, data)
        })
      }
    }
  }
  private assignTncData(dpData: NsTnc.ITncUnit, data: NsTnc.ITnc) {
    data.termsAndConditions[1] = { ...dpData }
    if (this.tncData) {
      this.tncData = {
        ...data,
      }
    }
  }

  getDp(locale: string) {
    let tncData: NsTnc.ITncUnit
    if (this.tncData) {
      tncData = this.tncData.termsAndConditions.filter(term => term.name === 'Generic T&C')[0]
      const dpTerm = this.tncData.termsAndConditions.filter(term => term.name === 'Data Privacy')[0]
      if (locale === dpTerm.language) {
        return
      }
      if (this.isPublic) {
        this.tncPublicSvc.getPublicTnc().subscribe(data => {
          this.assignDp(tncData, data)
        })
      } else {
        this.tncProtectedSvc.getTnc(locale).subscribe(data => {
          this.assignDp(tncData, data)
        })
      }
    }
  }
  assignDp(tncData: NsTnc.ITncUnit, data: NsTnc.ITnc) {
    data.termsAndConditions[0] = tncData
    if (this.tncData) {
      this.tncData = {
        ...data,
      }
    }
  }

  async gotoLogin() {
    try {
      const url = `${document.baseURI}public/home`
      window.location.href = url
      await this.http.get(API_END_POINTS.LOGOUT_USER).toPromise()
      //sessionStorage.clear()
      sessionStorage.removeItem('login-btn')
      //localStorage.removeItem('preferedLanguage')
      localStorage.removeItem('telemetrySessionId')
      localStorage.removeItem('loginbtn')
      localStorage.removeItem('url_before_login')
      localStorage.removeItem('tocData')
      localStorage.removeItem(`userUUID`)
    } catch (error) { /* ignore storage clear failure */ }
  }

  homePage() {
    if (this.result.userId) {
      location.href = '/page/home'
    }
  }
  acceptTnc() {
    if (!this.tncData) {
      this.errorInAccepting = false
      return
    }

    this.buildTermsAccepted()
    this.isAcceptInProgress = true
    this.logAcceptTncTelemetry()

    this.createUserForm.controls.tncAccepted.setValue('true')
    const userAgent = this.UserAgentResolverService.getUserAgent()
    const userCookie = this.UserAgentResolverService.generateCookie()
    this.loggerSvc.log('userCookie: ', userCookie)
    this.populateUserFormFields(userAgent, userCookie)
    this.resolveAcceptLang()

    if (this.configSvc.unMappedUser) {
      this.userProfileSvc.getUserdetailsFromRegistry(this.configSvc.unMappedUser.id).subscribe(
        (data: any) => {
          void this.handleUserDetailsForAccept(data, userAgent, userCookie)
        })
    }
  }

  private buildTermsAccepted(): void {
    const generalTnc = this.tncData!.termsAndConditions.filter(
      tncUnit => tncUnit.name === 'Generic T&C',
    )[0]
    const dataPrivacy = this.tncData!.termsAndConditions.filter(
      tncUnit => tncUnit.name === 'Data Privacy',
    )[0]
    const termsAccepted: NsTnc.ITermAccepted[] = []
    if (generalTnc) {
      termsAccepted.push({
        acceptedLanguage: generalTnc.language,
        docName: generalTnc.name,
        version: generalTnc.version,
      })
      this.termsAccepted = generalTnc.version
    }
    if (dataPrivacy) {
      termsAccepted.push({
        acceptedLanguage: dataPrivacy.language,
        docName: dataPrivacy.name,
        version: dataPrivacy.version,
      })
    }
  }

  private logAcceptTncTelemetry(): void {
    const tncActorId = this.result?.userId || this.configSvc.userProfile?.userId || ''
    this.telemetrySvc.registrationInteract(
      { id: tncActorId, type: 'User' },
      'create-account',
      { type: 'TOUCH', subtype: 'accept-TNC', id: 'terms-n-conditions', pageid: 'terms-n-conditions', extra: { pos: [] } },
      { id: 'Sphere', type: 'app-name', version: '', rollup: {} },
    )
  }

  private populateUserFormFields(userAgent: any, userCookie: any): void {
    if (!this.configSvc.userProfile) {
      return
    }
    this.userId = this.configSvc.userProfile.userId
    this.createUserForm.controls.primaryEmail.setValue(this.configSvc.userProfile.email || '')
    this.createUserForm.controls.firstname.setValue(this.configSvc.userProfile.firstName || '')
    this.createUserForm.controls.surname.setValue(this.configSvc.userProfile.lastName || '')
    this.createUserForm.controls.regNurseRegMidwifeNumber.setValue('[NA]')
    this.createUserForm.controls.osName.setValue(userAgent.OS || '')
    this.createUserForm.controls.browserName.setValue(userAgent.browserName || '')
    this.createUserForm.controls.userCookie.setValue(userCookie || '')
  }

  private resolveAcceptLang(): void {
    const data = localStorage.getItem('language') || localStorage.getItem('preferedLanguage')
    if (data) {
      try {
        this.lang = JSON.parse(data)
        this.lang = this.lang.id !== 'en' ? this.lang.id : 'en'
      }
      catch {
        this.lang = data
      }
    } else {
      this.lang = 'en'
    }
  }

  private async handleUserDetailsForAccept(
    data: any,
    userAgent: any,
    userCookie: any,
  ): Promise<void> {
    if (!data) {
      return
    }
    this.userProfileData = data.profileDetails.profileReq
    const source = this.UserAgentResolverService.getSource()
    const userSource = source ? JSON.parse(source) : null
    const obj = {
      preferences: {
        language: this.lang,
      },
      ...(userSource ? { userSource } : {}),
    }
    this.loggerSvc.log("this.userProfileData", this.userProfileData)
    let profileRequest = constructReq(this.createUserForm, this.userProfileData, userAgent, userCookie)

    profileRequest = Object.assign(profileRequest, obj)
    profileRequest.profileReq.personalDetails["profileLocation"] = 'sphere-web/new-tnc'
    profileRequest.profileReq.personalDetails["tncAccepted"] = 'true'
    const orgSelectiveConfig = this.configSvc.orgSelectiveCourseConfig
    const rootOrgId = this.configSvc.userProfile?.rootOrgId || this.configSvc.unMappedUser?.rootOrgId
    if (orgSelectiveConfig && orgSelectiveConfig.orgId && orgSelectiveConfig.orgId === rootOrgId) {
      profileRequest.profileReq.personalDetails["dob"] = '01/01/2000'
    }
    const reqUpdate = {
      request: {
        userId: this.result.userId,
        profileDetails: { ...profileRequest, profileLocation: 'sphere-web/new-tnc' },
        tncAcceptedVersion: this.termsAccepted,
        tncAcceptedOn: new Date().getTime(),
        // tcStatus is the top-level field the general.guard checks to decide whether
        // to redirect back to new-tnc - it must be set here (not just tncAccepted,
        // which lives under personalDetails) or the guard will loop the user back.
        tcStatus: 'true',
      },
    }
    this.loggerSvc.log(reqUpdate, 'sss')
    this.loggerSvc.log(this.termsAccepted)
    this.updateUser(reqUpdate)
  }
  updateUser(reqUpdate: any) {
    this.userProfileSvc.updateProfileDetails(reqUpdate).subscribe(data => {
      void (async () => {
        const res = data
        this.loggerSvc.log(res.result.response)
        if (res.result.response === 'SUCCESS') {
          this.telemetrySvc.registrationInteract(
            { id: this.result.userId, type: 'User' },
            'home',
            { type: 'update-profile', subtype: 'success', id: 'profile', pageid: 'profile', extra: { pos: [] } },
            undefined,
            {
              referrer: document.referrer || undefined,
              screenWidth: screen.width,
              screenHeight: screen.height,
              language: navigator.language,
            },
          )
          localStorage.removeItem('utm_source')
          this.configSvc.profileDetailsStatus = true
          this.configSvc.hasAcceptedTnc = true

          const rootOrgId = this.configSvc.userProfile?.rootOrgId || this.configSvc.unMappedUser?.rootOrgId
          const orgSelectiveConfig = this.configSvc.orgSelectiveCourseConfig

          if (this.result.tncStatus) {
            if (this.configSvc.unMappedUser) {
              this.userProfileSvc.getUserdetailsFromRegistry(this.configSvc.unMappedUser.id).pipe(delay(400), mergeMap((userData: any) => {
                return of(userData)
              })).subscribe((userDetails: any) => {
                if (!this.userProfileSvc.isBackgroundDetailsFilled(get(userDetails, 'profileDetails.profileReq'))) {
                  if (localStorage.getItem('url_before_login')) {
                    const courseUrl = localStorage.getItem('url_before_login')
                    this.router.navigate(['/app/about-you'], { queryParams: { redirect: courseUrl } })
                  } else {
                    this.navigateToHome(rootOrgId, orgSelectiveConfig, 'background-incomplete')
                  }
                } else {
                  // Background details are filled - redirect to url_before_login if available
                  const urlBeforeLogin = localStorage.getItem('url_before_login')
                  if (urlBeforeLogin) {
                    this.loggerSvc.log('Redirecting to url_before_login:', urlBeforeLogin)
                    window.location.href = urlBeforeLogin
                  } else {
                    // No url_before_login, redirect to home
                    this.navigateToHome(rootOrgId, orgSelectiveConfig, 'background-complete')
                  }
                }
              })
            }
          } else {
            this.navigateToHome(rootOrgId, orgSelectiveConfig, 'tnc-not-accepted')
          }
        }
      })()
    },
      (err: any) => {
        this.loggerSvc.error('ERROR ACCEPTING TNC:', err)
        this.errorInAccepting = true
        this.isAcceptInProgress = false
      },
    )
  }

  private navigateToHome(rootOrgId: string, orgSelectiveConfig: any, scenario: string) {
    let homePath = '/page/home'
    const queryParams: any = {}

    // Check if user belongs to selective org config
    if (orgSelectiveConfig && orgSelectiveConfig.orgId === rootOrgId) {
      const redirectUrl = orgSelectiveConfig.redirectUrl || '/app/org-selective-course'
      this.loggerSvc.log(`Redirecting to selective org [${scenario}]:`, redirectUrl)

      const urlParts = redirectUrl.split('?')
      homePath = urlParts[0]

      if (urlParts[1]) {
        const params = new URLSearchParams(urlParts[1])
        params.forEach((value, key) => {
          queryParams[key] = value
        })
      }
    } else {
      this.loggerSvc.log(`Redirecting to home [${scenario}]`)
    }

    const cleanPath = homePath.startsWith('/') ? homePath.slice(1) : homePath
    const pathSegments = cleanPath.split('/').filter(Boolean)

    const finalPath = pathSegments.length ? `/${pathSegments.join('/')}` : homePath
    const queryString = Object.keys(queryParams).length
      ? '?' +
      Object.entries(queryParams)
        .map(([key, val]) => `${key}=${encodeURIComponent(val as string)}`)
        .join('&')
      : ''

    this.loggerSvc.log('Reloading page for:', finalPath)
    window.location.assign(`${location.origin}${finalPath}${queryString}`)
  }



}
