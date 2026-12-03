import { Injectable } from '@angular/core'
import { ConfigurationsService, LoggerService } from '@ws-widget/utils'
import { PlaylistService } from 'src/app/services/playlist.service'
import { DEFAULT_LANGUAGE } from '../../../services/language.service'
@Injectable({
  providedIn: 'root',
})
export class ConfigService {
  userProfileData: any
  constructor(
    public readonly configSvc: ConfigurationsService,
    private readonly logger: LoggerService,
    private readonly playlistService: PlaylistService,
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
      ...this.libConfigPatch(existing),
    }))
  }

  // Merges into the stored competency config so userName, profileData, etc. are untouched.
  // Empty array = the competency library shows everything (its default).
  setPassbookDoIds(passbookDoIds: string[]): void {
    localStorage.setItem('competency', JSON.stringify({
      ...this.getStoredConfig(),
      passbookDoIds: passbookDoIds || [],
      ...this.libConfigPatch(this.getStoredConfig()),
    }))
  }

  // Forwards orgData.competencyLibConfig (Form Config) for the library's optional UI flags, e.g. showViewCourse.
  // Form Config can load after setConfig() runs, so setPassbookDoIds() refreshes it too. An org without the block,
  // or Form Config not loaded yet, leaves whatever is stored untouched, so the library keeps its default behaviour.
  private libConfigPatch(existing: any): { competencyLibConfig?: any } {
    let fromOrg: any
    try {
      fromOrg = this.playlistService.orgDetails()?.['competencyLibConfig']
    } catch {
      fromOrg = undefined
    }
    const value = fromOrg ?? existing?.competencyLibConfig
    return value ? { competencyLibConfig: value } : {}
  }

  private getStoredConfig(): any {
    try {
      return JSON.parse(localStorage.getItem('competency') || '{}')
    } catch {
      return {}
    }
  }

}
