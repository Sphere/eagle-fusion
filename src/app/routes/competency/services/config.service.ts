import { Injectable } from '@angular/core'
import { ConfigurationsService, LoggerService } from '@ws-widget/utils'
import { DEFAULT_LANGUAGE } from '../../../services/language.service'
@Injectable({
  providedIn: 'root',
})
export class ConfigService {
  userProfileData: any
  constructor(
    public readonly configSvc: ConfigurationsService,
    private readonly logger: LoggerService,
  ) {
  }

  setConfig(profileData: any, profileDetails: any) {
    this.logger.log(profileDetails)
    const config = {
      userName: (this.configSvc.nodebbUserProfile && this.configSvc.nodebbUserProfile.username) || '',
      profileData: (profileData.professionalDetails),
      language: (this.configSvc.unMappedUser && this.configSvc.unMappedUser!.profileDetails && this.configSvc.unMappedUser!.profileDetails!.preferences && this.configSvc.unMappedUser!.profileDetails!.preferences!.language !== undefined) ? this.configSvc.unMappedUser.profileDetails.preferences.language : localStorage.getItem('language') || DEFAULT_LANGUAGE,
      id: this.configSvc.unMappedUser.id,
      hostPath: this.configSvc.hostPath,
    }

    // Keep passbookDoIds: it is written by setPassbookDoIds() from the course search, which runs
    // independently of this call, so a fresh setConfig must not wipe it.
    const existing = this.getStoredConfig()
    localStorage.setItem('competency', JSON.stringify({
      ...config,
      passbookDoIds: existing?.passbookDoIds || [],
    }))
  }

  // Merges into the stored competency config so userName, profileData, etc. are untouched.
  // Empty array = the competency library shows everything (its default).
  setPassbookDoIds(passbookDoIds: string[]): void {
    localStorage.setItem('competency', JSON.stringify({
      ...this.getStoredConfig(),
      passbookDoIds: passbookDoIds || [],
    }))
  }

  private getStoredConfig(): any {
    try {
      return JSON.parse(localStorage.getItem('competency') || '{}')
    } catch {
      return {}
    }
  }

}
