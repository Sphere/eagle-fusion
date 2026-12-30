import { Injectable } from '@angular/core'
import { ActivatedRouteSnapshot, Router } from '@angular/router'
import * as _ from 'lodash'
import { forkJoin, from, of, Observable } from 'rxjs'
import { catchError, map, mergeMap } from 'rxjs/operators'
import { WidgetContentService } from '../../../library/ws-widget/collection/src/lib/_services/widget-content.service'
import { ConfigurationsService } from '../../../library/ws-widget/utils/src/lib/services/configurations.service'
import { viewerRouteGenerator } from '../../../library/ws-widget/collection/src/lib/_services/viewer-route-util'
import { LoggerService } from '../../../library/ws-widget/utils/src/lib/services/logger.service'
import { TranslateService } from '@ngx-translate/core'
import { parseCompetencies } from '@ws/app/src/lib/routes/app-toc/utils/competency.util'
import { PlaylistService } from '../services/playlist.service'

@Injectable({
  providedIn: 'root',
})
export class SelfAssessmentGuard {
  resumeData: any = null
  eventData: any = null
  batchData: any
  resumeDataLink: any
  content: any
  batchId: any
  isAshaCourses: any = false
  competencyId: any
  language: any
  levelsDetaisl: any
  constructor(
    private readonly contentSvc: WidgetContentService,
    private readonly configSvc: ConfigurationsService,
    private readonly router: Router,
    private readonly translate: TranslateService,
    private readonly logger: LoggerService,
    private readonly playlistService: PlaylistService
  ) { }

  canActivate(next: ActivatedRouteSnapshot) {
    if (this.configSvc.userProfile) {
      if (_.get(next, 'queryParams')) {
        return this.selfAssessment(_.get(next, 'queryParams'))
      } else {
        return false
      }
    } else {
      this.router.navigate(['public/home'])
      return false
    }
  }

  selfAssessment(event: any): boolean {
    localStorage.removeItem('competency_meta_data')
    this.eventData = _.cloneDeep(event)
    if (this.eventData) {
      // This guard is a root singleton, so batchId survives between clicks. Reset it every
      // time and seed from the batchId the competency card already handed us — without this
      // a stale batchId from a previously opened course can leak into the next navigation.
      this.batchId = this.eventData.batchId || undefined
      this.competencyId = this.eventData.competencyID
      this.language = this.eventData.lang || this.translate.getCurrentLang()
      this.isAshaCourses = this.eventData.isAsha ? true : false
      this.eventData['mimeType'] = 'application/json'
      const content$ = this.getContent()
      const enrolledCourseBatch$ = this.getEnrolledCourseList()
      // The caller already sends `levels` as a JSON string (a raw array cannot survive the URL), so
      // keep it as-is — stringifying again would double-encode it and break every later JSON.parse().
      // The Competency Dashboard entry point (lib-competency-accordion, @aastrika_npmjs/comptency)
      // never sends `levels` at all, so look it up ourselves from the cached competency playlist
      // instead of defaulting to "course mapped" (see computeHasMappedCourse() in
      // assesment-modal.component.ts).
      const levels = this.eventData.levels
      const levels$ = typeof levels === 'string'
        ? of(levels)
        : Array.isArray(levels)
          ? of(JSON.stringify(levels))
          : this.getCompetencyLevels(this.competencyId).pipe(
              // null = lookup miss/error: send no `levels` so the modal keeps its "course mapped" default.
              map((resolvedLevels) => (resolvedLevels ? JSON.stringify(resolvedLevels) : undefined))
            )
      forkJoin([content$, enrolledCourseBatch$, levels$])
        .pipe(
          mergeMap((res: any) => {
            this.content = _.get(res[0], 'result.content')
            this.levelsDetaisl = res[2]
            this.logger.log('query paramas levels details', this.levelsDetaisl)
            let competency_meta_data = []
            if (this.content) {
              // competencies_v1 arrives as a JSON string from some content-service builds and
              // as an already-parsed array from others. A bare JSON.parse() throws on the array
              // form, and because that throw happens inside this mergeMap it used to kill the
              // whole chain silently — leaving the Assess button doing nothing.
              competency_meta_data = parseCompetencies(this.content.competencies_v1)
              const children = _.map(this.content.children, (item: any) => {
                return {
                  identifier: item.identifier,
                  competencyId: item.index,
                }
              })
              competency_meta_data.push({
                competencyIds: children,
              })
              localStorage.setItem(
                'competency_meta_data',
                JSON.stringify(competency_meta_data)
              )
            }
            this.batchData = _.find(res[1], { contentId: event.contentId })
            if (this.batchData) {
              return of(this.batchData)
            } else {
              // Fresh (never enrolled) course: pull the batch from the authoritative
              // batch-list endpoint. The search index (ratingsSearch) may not have
              // indexed a batch yet for a freshly created course, which would leave
              // batchId undefined and make the enrol call fail with 400.
              return this.getCourseBatch().pipe(
                mergeMap((res: any) => {
                  const batchData = _.get(res, 'content')
                  if (_.get(batchData, '[0].batchId')) {
                    return this.enrollUser(batchData, event.contentId)
                  }
                  return of(null)
                })
              )
            }
          })
        )
        .subscribe({
          next: (res: any) => {
            if (_.get(res, 'batchId')) {
              this.batchId = _.get(res, 'batchId')
            }
            this.navigateToplayer({ 'batchId': this.batchId })
          },
          error: (err: any) => {
            // Never swallow: this guard always returns false and navigates as a side effect,
            // so an unhandled error here means the user simply stays put with no feedback.
            this.logger.error('Self assessment: could not resolve batch, aborting navigation', err)
          },
        })
    }
    return false
  }

  /**
   * Looks up this competency's `levels` (course-mapping per level) directly from the cached
   * competency playlist, for callers (the Competency Dashboard) whose event never carried
   * `levels` to begin with. Picks the playlist by language and the user's designation, then matches by competency `id` (V2 playlist shape).
   * Resolves to `null` (never throws) when the competency is not found or the lookup fails — the caller then sends no `levels`, so the
   * modal keeps its old "course mapped" default. Only a matched competency with no courses gives `[]`.
   */
  private getCompetencyLevels(competencyId: any): Observable<any[] | null> {
    if (!competencyId) {
      return of(null)
    }
    // Playlist `role` lists designations (ANM_MEGHALAYA, ...), not system roles, so match the profile designation.
    const designation = String(
      _.get(this.configSvc, 'unMappedUser.profileDetails.profileReq.professionalDetails[0].designation', '') || ''
    ).toLowerCase()
    if (!designation) {
      return of(null)
    }
    return from(this.playlistService.getPlaylistConfig()).pipe(
      map((playlists: any[]) => {
        const candidates = (playlists || []).filter(
          (p: any) => _.get(p, 'dataSource.type') === 'competency'
            && _.get(p, 'language') === this.language
            && _.some(_.get(p, 'role', []), (r: string) => String(r).toLowerCase() === designation)
        )
        const payload = _.get(candidates[0], 'dataSource.payload', [])
        const match = _.find(payload, (comp: any) => String(comp?.id) === String(competencyId))
        // V2 playlist: `levels` is a flat array, each level keeping its course under `courseId`.
        return match ? this.normalizeLevels(match.levels || []) : null
      }),
      catchError(() => of(null))
    )
  }

  // The modal reads `lvl.course` as an id string; a V2 playlist level keeps it under `courseId`.
  private normalizeLevels(levels: any[]): any[] {
    return (levels || []).map((lvl: any) => ({ ...lvl, course: lvl?.courseId ?? lvl?.course ?? '' }))
  }

  enrollUser(batchData: any, contentId: any) {
    const userId = _.get(this.configSvc, 'userProfile.userId') || ''
    this.batchId = _.get(batchData, '[0].batchId')
    const req = {
      request: {
        userId,
        courseId: contentId,
        batchId: _.get(batchData, '[0].batchId'),
      },
    }
    return this.contentSvc.enrollUserToBatch(req)
  }

  getContent() {
    return this.contentSvc.fetchContent(this.eventData.contentId)
  }

  getCourseBatch() {
    const req = {
      request: {
        filters: {
          courseId: this.eventData.contentId,
          status: ['0', '1', '2'],
        },
        sort_by: { createdDate: 'desc' },
      },
    }
    return this.contentSvc.fetchCourseBatches(req)
  }

  getEnrolledCourseList() {
    return this.contentSvc.fetchUserBatchList(
      _.get(this.configSvc, 'userProfile.userId')
    )
  }

  getFilteredCourseSearchResults(contentId: any) {
    return this.contentSvc.getFilteredCourseSearchResults(contentId)
  }

  navigateToplayer(data: any): boolean {
    const userId = _.get(this.configSvc, 'userProfile.userId') || ''
    const batchId = _.get(data, 'batchId')
    const req: any = {
      request: {
        batchId,
        userId,
        courseId: this.eventData.contentId || '',
        contentIds: [],
        fields: ['progressdetails'],
      },
    }
    if (!batchId) {
      // The progress API rejects a request with no batchId (400 MANDATORY_PARAMETER_MISSING),
      // so don't fire one we know will fail — start the course from its first resource.
      this.logger.error('Self assessment: no batchId resolved, starting from first resource')
      this.startFromFirstResource(batchId)
      return false
    }
    this.contentSvc.fetchContentHistoryV2(req).subscribe({
      next: (data: any) => {
        if (data?.result?.contentList?.length > 0) {
          this.resumeData = _.get(data, 'result.contentList')
          const lastItem = _.last(this.resumeData)
          const resumeDataV2 = {
            identifier: _.get(lastItem, 'contentId'),
            mimeType: _.get(lastItem, 'progressdetails.mimeType'),
          }
          this.resumeDataLink = viewerRouteGenerator(
            resumeDataV2.identifier,
            resumeDataV2.mimeType,
            this.eventData.contentId,
            this.eventData.contentType,
            false,
            'Course',
            batchId
          )
          this.routeNavigation(batchId, 'RESUME')
        } else {
          this.startFromFirstResource(batchId)
        }
      },
      error: (err: any) => {
        // Fall back to starting the course rather than leaving the user on a dead button.
        this.logger.error('Self assessment: progress lookup failed, starting from first resource', err)
        this.startFromFirstResource(batchId)
      },
    })
    return false
  }

  private startFromFirstResource(batchId?: any) {
    if (!this.content) {
      this.logger.error('Self assessment: no course hierarchy available, cannot navigate')
      return
    }
    // A level already passed (possibly in another language's course) is not repeated: open this course at the
    // child whose `index` is the level to resume at (the same index the assessment records as its level).
    const startLevel = Number(_.get(this.eventData, 'startLevel'))
    const levelChild = startLevel > 1
      ? _.find(this.content.children, (child: any) => Number(child?.index) === startLevel)
      : undefined
    const firstPlayableContent = this.contentSvc.getFirstChildInHierarchy(levelChild || this.content)
    this.resumeDataLink = viewerRouteGenerator(
      _.get(firstPlayableContent, 'identifier'),
      _.get(firstPlayableContent, 'mimeType'),
      this.eventData.contentId,
      this.eventData.contentType,
      false,
      'Course',
      batchId
    )
    this.routeNavigation(batchId, 'START')
  }

  routeNavigation(batchId?: any, viewMode?: any) {
    if (this.resumeDataLink && !this.isAshaCourses) {
      const qParams: { [key: string]: string } = {
        ...this.resumeDataLink.queryParams,
        batchId: batchId,
        viewMode: viewMode,
        competency: 'true',
        competencyId: this.competencyId,
        lang: this.language,
        levels: this.levelsDetaisl,
      }
      this.logger.log('router url', this.resumeDataLink, qParams)
      this.router.navigate([this.resumeDataLink.url], {
        queryParams: qParams,
      })
    } else {
      const qParams: { [key: string]: string } = {
        ...this.resumeDataLink.queryParams,
        batchId: batchId,
        viewMode: viewMode,
        competency: 'true',
        isAsha: this.isAshaCourses,
        competencyId: this.competencyId,
        lang: this.language,
        levels: this.levelsDetaisl,
      }
      this.logger.log('router url', this.resumeDataLink, qParams)
      this.router.navigate([this.resumeDataLink.url], {
        queryParams: qParams,
      })
    }
  }

}
