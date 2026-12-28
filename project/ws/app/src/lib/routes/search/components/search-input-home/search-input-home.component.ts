import { Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild, ViewEncapsulation } from '@angular/core'
import { UntypedFormControl } from '@angular/forms'
import { ActivatedRoute, Router } from '@angular/router'
import { ConfigurationsService } from '@ws-widget/utils/src/public-api'
import { Observable } from 'rxjs'
import { debounceTime, distinctUntilChanged, startWith, switchMap } from 'rxjs/operators'
import { ISearchAutoComplete } from '../../models/search.model'
import { SearchServService } from '../../services/search-serv.service'

@Component({
  standalone: false,
  selector: 'ws-app-search-input-home',
  templateUrl: './search-input-home.component.html',
  styleUrls: ['./search-input-home.component.scss'],
  encapsulation: ViewEncapsulation.None,

})
export class SearchInputHomeComponent implements OnInit, OnDestroy {
  /**
   * Tablet widths, where the header search box has ~80-180px: the full prompt was cut to "What do y".
   * Phones hide the header box and desktop has room, so only this range gets the short placeholder.
   */
  private readonly compactQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(min-width: 761px) and (max-width: 1099px)')
    : null
  compactPlaceholder = !!this.compactQuery?.matches
  private readonly onCompactChange = (e: MediaQueryListEvent) => { this.compactPlaceholder = e.matches }
  @Input() placeHolder = ''
  @Input() ref = ''
  @Output() closed: EventEmitter<boolean> = new EventEmitter()
  queryControl = new UntypedFormControl(this.activated.snapshot.queryParams.q || '')
  languageSearch: string[] = []
  filteredOptions$: Observable<string[]> = this.queryControl.valueChanges.pipe(
    startWith(this.queryControl.value),
    debounceTime(500),
    distinctUntilChanged(),
    switchMap(() => []),
  )
  @ViewChild('searchInput', { static: false }) searchInputElem: ElementRef<any> = {} as ElementRef<any>
  autoCompleteResults: ISearchAutoComplete[] = []
  searchLocale = this.getActiveLocale()
  lang = ''

  constructor(
    private readonly activated: ActivatedRoute,
    private readonly router: Router,
    private readonly searchServSvc: SearchServService,
    private readonly configSvc: ConfigurationsService,
    private readonly route: ActivatedRoute
  ) {
  }
  autoFilter() {
    if (this.route.snapshot.data.searchPageData) {
      const isAutoCompleteAllowed = this.route.snapshot.data.searchPageData.data.search.isAutoCompleteAllowed
      if (typeof isAutoCompleteAllowed === 'undefined' ||
        (typeof isAutoCompleteAllowed === 'boolean' && isAutoCompleteAllowed)) {
        this.queryControl.valueChanges.pipe(
          debounceTime(200),
          distinctUntilChanged(),
        ).subscribe(q => {
          this.getSearchAutoCompleteResults(q)
        })
      }
    }
  }
  init() {
    // This header box no longer takes focus on load. It sits on every page, so focusing it put a
    // caret in the header, opened the mobile keyboard, moved screen-reader focus, and on results
    // pages opened the suggestion list. The search landing page focuses its own box instead.
    this.activated.queryParamMap.subscribe(queryParam => {
      if (this.router.url.includes('search/learning') && queryParam.has('q')) {
        this.queryControl.setValue(queryParam.get('q') || '')
      } else {
        this.queryControl.setValue('')
      }
    })
    this.languageSearch = this.route?.snapshot?.data?.searchPageData?.data?.search?.languageSearch?.map(
      (u: string) => u.toLowerCase(),
    )
    if (this.languageSearch?.length > 0) {
      this.languageSearch = this.languageSearch?.sort((a: string, b: string) => a.localeCompare(b))
      this.swapRemove(this.languageSearch, this.languageSearch?.indexOf('all'), 0)
      if (this.preferredLanguages && this.preferredLanguages.split(',').length > 1) {
        this.languageSearch?.splice(1, 0, this.preferredLanguages)
      }
    }
  }

  ngOnDestroy() {
    this.compactQuery?.removeEventListener?.('change', this.onCompactChange)
  }

  ngOnInit() {
    this.compactQuery?.addEventListener?.('change', this.onCompactChange)
    this.searchServSvc.getSearchConfig().then(data => {
      this.activated.snapshot.data = {
        searchPageData: { data },
      }
    }).then(() => {
      this.init()
    })
  }

  swapRemove(langArray: string[], from: number, to: number) {
    langArray.splice(to, 0, langArray[from])
    langArray.splice(from + 1, 1)
  }

  getActiveLocale(): string {
    const locale = (this.configSvc.activeLocale && this.configSvc.activeLocale.locals[0]) || 'en'
    return this.searchServSvc.getLanguageSearchIndex(locale)
  }

  get preferredLanguages(): string | null {
    if (this.configSvc.userPreference && this.configSvc.userPreference.selectedLangGroup) {
      let prefLang: string[] | string = this.configSvc.userPreference.selectedLangGroup.split(',').map(lang => {
        return this.searchServSvc.getLanguageSearchIndex(lang || 'en')
      })
      prefLang = prefLang.join(',')
      return prefLang
    }
    return null
  }

  updateQuery(query: string) {
    if (this.searchInputElem && this.searchInputElem.nativeElement) {
      this.searchInputElem.nativeElement.blur()
    }
    if (this.ref === 'home') {
      this.closed.emit(false)
      this.router.navigate(['/app/search'], {
        queryParams: { q: query.trim() },
        queryParamsHandling: 'merge',
      })
    } else {
      this.router.navigate([], {
        relativeTo: this.activated.parent,
        queryParams: { q: query.trim() },
        queryParamsHandling: 'merge',
      })
    }
  }

  getSearchAutoCompleteResults(q: string) {
    if (this.searchLocale.split(',').length === 1) {
      this.searchServSvc.searchAutoComplete({
        q,
        l: this.searchLocale,
      }).then((result: ISearchAutoComplete[]) => {
        this.autoCompleteResults = result
      }).catch(() => { })
    }
  }

  searchLanguage(lang: string) {
    this.router.navigate([], {
      relativeTo: this.activated.parent,
      queryParams: { lang, q: this.queryControl.value },
      queryParamsHandling: 'merge',
    })
  }
}
