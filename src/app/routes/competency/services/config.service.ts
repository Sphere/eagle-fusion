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

  // Adds the ids to the stored passbookDoIds instead of replacing them.
  //
  // The list is built per language (a search returns only its own courses) and a passbook entry keeps the
  // course id of the language it was taken in. Replacing the list on every load dropped the English ids when
  // the user switched to Hindi, so an English self-assessment vanished from the passbook. An empty list still
  // clears it: that is the "flag off / show everything" value. Logout clears all of localStorage.
  setPassbookDoIds(passbookDoIds: string[]): void {
    const ids = (passbookDoIds || []).filter(id => typeof id === 'string' && id !== '')
    localStorage.setItem('competency', JSON.stringify({
      ...this.getStoredConfig(),
      passbookDoIds: ids.length ? Array.from(new Set([...this.getPassbookDoIds(), ...ids])) : [],
      ...this.libConfigPatch(this.getStoredConfig()),
    }))
  }

  // The passbookDoIds currently stored for the competency library.
  getPassbookDoIds(): string[] {
    const stored = this.getStoredConfig()?.passbookDoIds
    return Array.isArray(stored) ? stored.filter((id: any) => typeof id === 'string' && id !== '') : []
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
