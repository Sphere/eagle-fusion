import { Component, ElementRef, OnInit, ViewChild, OnDestroy, effect } from '@angular/core'
import { UntypedFormControl, UntypedFormGroup, Validators } from '@angular/forms'
import { ActivatedRoute } from '@angular/router'
import { ConfigurationsService, LoggerService, ValueService } from '../../../../../library/ws-widget/utils/src/public-api'
import { UserProfileService } from '../../../../../project/ws/app/src/lib/routes/user-profile/services/user-profile.service'
import { MatSnackBar } from '@angular/material/snack-bar'
import { DateAdapter, MAT_DATE_FORMATS } from '@angular/material/core'
import { constructReq, getDateFromText } from '../request-util'
import { AppDateAdapter, APP_DATE_FORMATS, changeformat } from '../../../../../project/ws/app/src/lib/routes/user-profile/services/format-datepicker'
import { UserAgentResolverService } from 'src/app/services/user-agent.service'
import { WidgetContentService } from '../../../../../library/ws-widget/collection/src/public-api'
import { DEFAULT_LANGUAGE, LanguageService } from '../../../services/language.service'
import { TranslateService } from '@ngx-translate/core'
@Component({
  standalone: false,
  selector: 'ws-work-info-edit',
  templateUrl: './work-info-edit.component.html',
  styleUrls: ['./work-info-edit.component.scss'],
  providers: [
    { provide: DateAdapter, useClass: AppDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: APP_DATE_FORMATS },
  ],

})
export class WorkInfoEditComponent implements OnInit, OnDestroy {
  maxDate = new Date()
  minDate = new Date(1900, 1, 1)
  workInfoForm: UntypedFormGroup
  userProfileData!: any
  userID = ''
  showbackButton = false
  showLogOutIcon = false
  workLog: any
  change: any
  userlang: any
  /** False until the profile has loaded: the fields show as shimmer and take no input until then. */
  profileLoaded = false

  @ViewChild('toastSuccess', { static: true }) toastSuccess!: ElementRef<any>
  constructor(
    private readonly configSvc: ConfigurationsService,
    private readonly userProfileSvc: UserProfileService,
    private readonly snackBar: MatSnackBar,
    private readonly route: ActivatedRoute,
    private readonly valueSvc: ValueService,
    private readonly UserAgentResolverService: UserAgentResolverService,
    private readonly contentSvc: WidgetContentService,
    private readonly languageSvc: LanguageService,
    private readonly logger: LoggerService,
    private readonly translate: TranslateService
  ) {
    this.workInfoForm = new UntypedFormGroup({
      organizationName: new UntypedFormControl('', [Validators.required]),
      designation: new UntypedFormControl('', [Validators.required]),
      // Optional, as the template shows them: they had been commented out here while their inputs
      // stayed on the page, so they were unbound ("Cannot find control") and never saved.
      location: new UntypedFormControl(''),
      doj: new UntypedFormControl(''),
    })
    effect(() => {
      if (this.valueSvc.isMobile()) {
        this.showbackButton = true
        this.showLogOutIcon = false
      } else {
        this.showbackButton = false
        this.showLogOutIcon = false
      }
    })
  }

  ngOnInit() {
    this.change = this.contentSvc.workMessage.subscribe((data: any) => {
      void (async () => {
        this.logger.log(data, 'here')
        this.workLog = await data
        const check = sessionStorage.getItem('work')
        this.logger.log(check)
        if (this.workLog) {
          this.getUserDetails()
        }
      })()
    })
    this.workLog = sessionStorage.getItem('work') || null
    this.getUserDetails()
  }

  updateForm() {
    if (this.userProfileData && this.userProfileData.professionalDetails && this.userProfileData.professionalDetails.length > 0) {
      const organisation = this.userProfileData.professionalDetails[0]
      this.workInfoForm.patchValue({
        organizationName: organisation.name,
        designation: organisation.designation,
        location: organisation.location || '',
        // Saved as dd-mm-yyyy (changeformat); the date picker needs a Date.
        doj: organisation.doj ? getDateFromText(organisation.doj) : '',
      })
    }
  }

  /** Opened for editing: from the profile page's message ({ edit: true }) or a stored 'true'. */
  private get isEditing(): boolean {
    return this.workLog === 'true' || this.workLog?.edit === true
  }

  getUserDetails() {
    if (this.configSvc.userProfile) {
      this.userProfileSvc.getUserdetailsFromRegistry(this.configSvc.unMappedUser.id).subscribe(
        (data: any) => {
          if (data) {
            this.logger.log(data.profileDetails.profileReq)
            this.userProfileData = data.profileDetails.profileReq
            this.userlang = data
            // workLog is null when the page is opened directly; `.edit` on it threw here.
            if (this.isEditing) {
              this.logger.log('true')
              this.updateForm()
            } else {
              this.workInfoForm.reset()
            }
            this.route.queryParams.subscribe(isEdit => {
              if (isEdit.isEdit) {
                this.updateForm()
              }
            })
          }
          this.profileLoaded = true
        },
        () => {
          this.profileLoaded = true
        })
    } else {
      this.profileLoaded = true
    }
  }

  /**
   * Takes the form group: constructReq reads `form.value.<field>`. The template used to pass
   * workInfoForm.value (a plain object, no `.value`), so every field fell back to the stored
   * profile and Save re-sent the old values.
   */
  onSubmit(formGroup: UntypedFormGroup) {
    const values = { ...formGroup.value }
    if (values.doj) {
      values.doj = changeformat(new Date(values.doj))
    }
    const form = { value: values }
    // ✅ Use LanguageService instead of checking location.href
    const local = (this.configSvc.unMappedUser && this.configSvc.unMappedUser!.profileDetails && this.configSvc.unMappedUser!.profileDetails!.preferences && this.configSvc.unMappedUser!.profileDetails!.preferences!.language !== undefined) ? this.configSvc.unMappedUser.profileDetails.preferences.language : this.languageSvc.getCurrentLanguage() || 'en'
    if (this.configSvc.userProfile) {
      this.userID = this.configSvc.userProfile.userId || ''
    }
    const userAgent = this.UserAgentResolverService.getUserAgent()
    const userCookie = this.UserAgentResolverService.generateCookie()
    let profileRequest = constructReq(form, this.userProfileData, userAgent, userCookie)
    profileRequest.profileReq.personalDetails["profileLocation"] = 'sphere-web/work-info-edit'
    const obj = {

      preferences: {
        language: local || DEFAULT_LANGUAGE,
      },
      userSource: this.configSvc.unMappedUser?.profileDetails?.userSource || null,
      // personalDetails: profileRequest.profileReq.personalDetails,
    }
    profileRequest = { ...profileRequest, ...obj }

    const reqUpdate = {
      request: {
        userId: this.userID,
        profileDetails: { ...profileRequest, profileLocation: 'sphere-web/work-info-edit' },
        // tcStatus is a top-level field the general.guard checks for the new-tnc
        // redirect - carry it forward on every update. this.userlang is the raw
        // registry response; older records may lack the field, default to 'false'.
        tcStatus: this.userlang?.tcStatus === 'true' ? 'true' : 'false',
      },
    }
    this.userProfileSvc.updateProfileDetails(reqUpdate).subscribe(
      (res: any) => {
        if (res) {
          this.workInfoForm.reset()
          this.openSnackbar(this.translate.instant("USER_UPDATE_SUCCESS"))
          // Back to the list inside the profile page, the way the education form does it. This used
          // to navigate to /app/workinfo-list, a route that needs inputs only the profile page
          // supplies, so a successful save left the learner on a blank page.
          this.userProfileSvc._updateuser.next('true')
          this.contentSvc.changeWork({ type: 'work', edit: 'save' })
        }
      })
  }

  private openSnackbar(primaryMsg: string, duration = 5000) {
    this.snackBar.open(primaryMsg, 'X', {
      duration,
    })
  }
  ngOnDestroy() {
    if (this.change) {
      this.change.unsubscribe()
    }
  }

}
