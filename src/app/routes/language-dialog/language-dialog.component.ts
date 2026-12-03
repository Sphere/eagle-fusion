import { Component, Inject, OnInit } from '@angular/core'
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog'
import { LoggerService } from '../../../../library/ws-widget/utils/src/public-api'
import { PlaylistService } from '../../services/playlist.service'
import { DEFAULT_LANGUAGE_OPTIONS } from '../../services/language.service'

@Component({
    standalone: false,
    selector: 'ws-language-dialog',
    templateUrl: './language-dialog.component.html',
    styleUrls: ['./language-dialog.component.scss'],
    
})
export class LanguageDialogComponent implements OnInit {

  preferredLanguageList: any[] = []
  languageCheckbox = false
  preferredLanguage = ''

  constructor(
    public dialogRef: MatDialogRef<LanguageDialogComponent>,
    private readonly logger: LoggerService,
    @Inject(MAT_DIALOG_DATA) public selectedData: any,
    private readonly playlistSvc?: PlaylistService,
  ) {
  }

  ngOnInit() {
    const options = this.playlistSvc?.languageOptions() ?? DEFAULT_LANGUAGE_OPTIONS
    this.preferredLanguageList = options.map(option => ({ id: option.code, lang: option.name }))
    this.preferredLanguage = this.selectedData.selected
    this.languageCheckbox = this.selectedData.checkbox
  }

  chooseLanguage(data: any) {
    // tslint:disable-next-line:no-console
    this.logger.log(data)
    this.dialogRef.close(data)
  }
  multiLanguage(data: any) {
    // tslint:disable-next-line:no-console
    this.logger.log(data)
    this.dialogRef.close(data)
  }

  onNgModelChange(event: any) {
    // tslint:disable-next-line:no-console
    this.logger.log(event)
    this.preferredLanguage = event
  }
}
