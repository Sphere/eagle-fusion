import { ChangeDetectorRef, Component, OnInit, PLATFORM_ID, TransferState, inject, makeStateKey } from '@angular/core'
import { isPlatformServer } from '@angular/common'
import { ActivatedRoute, Router } from '@angular/router'
import { find, includes } from 'lodash'
import { UserProfileService } from 'project/ws/app/src/lib/routes/user-profile/services/user-profile.service'
import { OrgServiceService } from '../../../../../project/ws/app/src/lib/routes/org/org-service.service'
import { combineLatest, firstValueFrom } from 'rxjs'
import { LoggerService } from '../../../../../library/ws-widget/utils/src/public-api'
import { SeoService } from '../../../services/seo.service'
import { UserAgentResolverService } from '../../../services/user-agent.service'
import { courseCanonicalUrl } from '../../../constants/courseSlug'

@Component({
  standalone: false,
  selector: 'ws-public-toc',
  templateUrl: './public-toc.component.html',
  styleUrls: ['./public-toc.component.scss'],

})
export class PublicTocComponent implements OnInit {
  tocData: any
  routelinK = 'overview'
  courseid: any
  isLoading = false
  /**
   * True until the course search has answered (found or not). The banner and overview show skeletons
   * in their own boxes meanwhile, instead of an empty title and "Source :" with no value.
   */
  tocLoading = true
  private readonly transferState = inject(TransferState)
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID))
  constructor(
    private readonly router: Router,
    private readonly orgService: OrgServiceService,
    private readonly activeRoute: ActivatedRoute,
    private readonly userProfileSvc: UserProfileService,
    private readonly seoSvc: SeoService,
    private readonly logger: LoggerService,
    private readonly cdr: ChangeDetectorRef,
    private readonly userAgentSvc: UserAgentResolverService,
  ) { }
  ngOnInit() {
    this.initializeToc()
  }

  private initializeToc(): void {
    this.userAgentSvc.requestGeolocation()
    // Wait for child route if any
    const childRoute = this.activeRoute.firstChild || this.activeRoute

    // Subscribe to both params and queryParams
    combineLatest([
      childRoute.params,
      childRoute.queryParams,
    ]).subscribe(([params, queryParams]) => {
      this.handleTocRouteParams(params, queryParams)
    })
  }

  private handleTocRouteParams(params: any, queryParams: any): void {
    const courseId = params['courseId'] || queryParams['courseId']
    const slug = params['slug'] || params['courseId'] || ''

    this.courseid = courseId
    this.logger.log('this.courseId', this.courseid)

    try {
      (window as any).fbq('track', 'ViewContent', {
        contentId: this.courseid,
        content_category: 'Public TOC',
      })
    } catch (e) {
      this.logger.log("fb pixel error")
    }

    // User UUID flow
    if (localStorage.getItem('userUUID')) {
      this.isLoading = true
      const id = localStorage.getItem('userUUID') || ''

      this.userProfileSvc.getUserdetailsFromRegistry(id).subscribe(
        (_data: any) => {
          const redirectPath = `/public/toc/overview/${this.courseid}/${slug}`

          // Only redirect if needed (compare against current router URL path)
          if (this.router.url !== redirectPath) {
            this.router.navigateByUrl(redirectPath)
          }
          Promise.resolve().then(() => { this.isLoading = false; this.cdr.markForCheck() })
        },
        err => {
          this.logger.error(err)
          Promise.resolve().then(() => { this.isLoading = false; this.cdr.markForCheck() })
        }
      )
    }

    // Load TOC
    if (localStorage.getItem('tocData')) {
      localStorage.removeItem('tocData')
    }

    if (!this.tocData) {
      this.seachAPI(this.courseid)
    } else {
      this.checkRoute()
    }
  }



  checkRoute() {
    if (includes(this.router.url, 'overview')) {
      this.toggleComponent('overview')
    } else if (includes(this.router.url, 'contents')) {
      this.toggleComponent('contents')
    } else {
      this.toggleComponent('license')
    }
  }
  toggleComponent(cname: string) {
    this.routelinK = ''
    if (cname === 'overview') {
      this.routelinK = 'overview'
    } else if (cname === 'contents') {
      this.routelinK = 'contents'
    } else if (cname === 'license') {
      this.routelinK = 'license'
    }
  }
  async seachAPI(id: any): Promise<any> {
    // A prerendered course page carries the course the build fetched (TransferState, in the page's
    // ng-state script). The app has no hydration, so it redraws the page when it starts: using that
    // copy draws the course straight away instead of an empty page while the same search runs again.
    const stateKey = makeStateKey<any>(`public-toc:${id}`)
    const prerendered = this.isServer ? null : this.transferState.get(stateKey, null)
    if (prerendered) {
      this.transferState.remove(stateKey)
      this.applyTocData(prerendered, id)
      this.finishTocLoading()
      return this.tocData
    }
    try {
      const res = await firstValueFrom(this.orgService.getSearchResultsV7ById(id))
      const found = res && find(res.result.content, (c: any) => c.identifier === id)
      if (found) {
        if (this.isServer) {
          this.transferState.set(stateKey, found)
        }
        this.applyTocData(found, id)
      }
    } catch (e) {
      this.logger.error(e)
    }
    this.finishTocLoading()
    return this.tocData
  }

  private finishTocLoading(): void {
    this.tocLoading = false
    this.cdr.markForCheck()
  }

  private applyTocData(found: any, id: any): void {
    this.tocData = found
    // Sunbird content/v1/search returns the rating count as totalNumberOfRatings;
    // map it onto totalRatingsCount, which the SEO JSON-LD consumes.
    this.tocData.totalRatingsCount ??= this.tocData.totalNumberOfRatings
    this.cdr.detectChanges()
    this.logger.log('findRes', found)

    this.updateSeoForToc()

    localStorage.setItem('tocData', JSON.stringify(this.tocData))
    localStorage.setItem(`url_before_login`, `app/toc/${id}/overview`)
  }

  private extractTocDescription(): string {
    return (this.tocData?.description || this.tocData?.name || '')
      .replaceAll(/<[^>]{0,1000}>/g, '')
      .slice(0, 160)
      .trim()
  }

  // CNE credit hours exist only on INC-approved courses, so INC/CNE wording is claimed
  // only when the course carries cneName; the certificate line only when it issues one.
  private get cneHours(): string {
    return String(this.tocData?.cneName ?? '').trim()
  }

  private get issuesCertificate(): boolean {
    return this.tocData?.issueCertification === true || this.tocData?.issueCertification === 'Yes'
  }

  private buildTocTitleTag(): string {
    if (this.cneHours) {
      return 'Free CNE Course'
    }
    return this.issuesCertificate ? 'Free Certificate Course' : 'Free Online Course'
  }

  private buildTocOffer(providerName: string): string {
    const certificate = this.issuesCertificate
    if (this.cneHours) {
      const earn = certificate
        ? `Earn ${this.cneHours} CNE credit hours and a certificate on completion.`
        : `Earn ${this.cneHours} CNE credit hours.`
      return `Free INC-approved course by ${providerName}. ${earn} No fees, self-paced.`
    }
    const certLine = certificate ? ' Get a certificate on completion.' : ''
    return `Free online course by ${providerName}.${certLine} No fees, self-paced.`
  }

  private buildTocKeywords(): string {
    const subjectArr: string[] = Array.isArray(this.tocData?.subject)
      ? this.tocData.subject
      : (this.tocData?.subject ? [this.tocData.subject] : [])
    const keywordArr: string[] = Array.isArray(this.tocData?.keywords)
      ? this.tocData.keywords
      : (this.tocData?.keywords ? String(this.tocData.keywords).split(',').map((k: string) => k.trim()) : [])
    return [
      this.tocData?.name,
      ...subjectArr,
      ...keywordArr,
      this.tocData?.sourceName,
      ...(this.cneHours ? ['INC certificate', 'CNE credits'] : []),
      ...(this.issuesCertificate ? ['certificate course'] : []),
      'Aastrika Sphere',
    ].filter(Boolean).join(', ')
  }

  private buildTocJsonLd(courseUrl: string, description: string, providerName: string): any {
    return {
      '@context': 'https://schema.org',
      '@type': 'Course',
      'name': this.tocData?.name,
      'description': description,
      'url': courseUrl,
      'provider': {
        '@type': 'Organization',
        'name': providerName,
        'sameAs': 'https://sphere.aastrika.org',
      },
      ...(this.tocData?.averageRating ? {
        'aggregateRating': {
          '@type': 'AggregateRating',
          'ratingValue': this.tocData.averageRating,
          'bestRating': 5,
          'ratingCount': this.tocData.totalRatingsCount || 1,
        },
      } : {}),
    }
  }

  private updateSeoForToc(): void {
    // Derived from the course itself, not from this.router.url: the route matches on the
    // identifier alone, so /…/do_123/any-old-slug/ and /public/toc/overview/?courseId=do_123
    // all render this same course. Canonicalising to the current URL made every stale
    // variant self-canonicalise and compete; deriving it here points them all at the one
    // URL the sitemap advertises. Trailing slash because the CDN 301s the non-slash form.
    const courseUrl = courseCanonicalUrl(this.tocData?.identifier, this.tocData?.name)
    const description = this.extractTocDescription()
    const keywords = this.buildTocKeywords()
    const providerName = this.tocData?.sourceName || 'Aastrika Sphere'
    const offer = this.buildTocOffer(providerName)

    this.seoSvc.update({
      title: `${this.tocData?.name} | ${this.buildTocTitleTag()} — ${providerName} | Aastrika Sphere`,
      // Trim the course text, not the offer, so the CNE/certificate claim is never cut off
      description: `${(description || this.tocData?.name || '').slice(0, 257 - offer.length).trim()} — ${offer}`,
      keywords,
      ogType: 'article',
      ogUrl: courseUrl,
      // posterImage first: publishing replaces appIcon with a small thumbnail, which link
      // previews (WhatsApp, Teams, LinkedIn) stretch to card size and show blurred.
      ogImage: this.tocData?.posterImage || this.tocData?.appIcon,
      canonicalUrl: courseUrl,
      jsonLd: this.buildTocJsonLd(courseUrl, description, providerName),
    })
  }
}
