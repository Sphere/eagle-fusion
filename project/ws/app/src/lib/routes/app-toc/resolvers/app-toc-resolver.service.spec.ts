import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router'
import { of, throwError } from 'rxjs'

jest.mock('@ws-widget/collection', () => ({
  WidgetContentService: class MockWidgetContentService {},
  PipeContentRoutePipe: class MockPipeContentRoutePipe {},
  NsContent: {
    EContentTypes: {
      COURSE: 'Course',
      CHANNEL: 'Channel',
      KNOWLEDGE_BOARD: 'Knowledge Board',
    },
  },
}))

import { AppTocResolverService } from './app-toc-resolver.service'
import { WidgetContentService, PipeContentRoutePipe, NsContent } from '@ws-widget/collection'

const mockContentSvc: Partial<WidgetContentService> = {
  fetchContent: jest.fn(),
  fetchAuthoringContent: jest.fn(),
}

const mockRoutePipe: Partial<PipeContentRoutePipe> = {
  transform: jest.fn().mockReturnValue({ url: '/some/url', queryParams: {} }),
}

const mockRouter: Partial<Router> = {
  navigate: jest.fn(),
}

function createService(): AppTocResolverService {
  return new AppTocResolverService(
    mockContentSvc as WidgetContentService,
    mockRoutePipe as PipeContentRoutePipe,
    mockRouter as Router,
  )
}

function createSnapshot(id: string | null, primaryCategory = ''): ActivatedRouteSnapshot {
  return {
    paramMap: { get: () => id },
    queryParamMap: { get: () => primaryCategory },
  } as unknown as ActivatedRouteSnapshot
}

describe('AppTocResolverService', () => {
  let service: AppTocResolverService

  beforeEach(() => {
    jest.clearAllMocks()
    service = createService()
  })

  it('should create', () => {
    expect(service).toBeTruthy()
  })

  it('should return NO_ID error when contentId is missing', done => {
    service.resolve(createSnapshot(null), {} as RouterStateSnapshot).subscribe(result => {
      expect(result).toEqual({ error: 'NO_ID', data: null })
      done()
    })
  })

  it('should fetch content and set data when contentId present', done => {
    ;(mockContentSvc.fetchContent as jest.Mock).mockReturnValue(of({
      result: {
        content: {
          identifier: 'id1',
          children: [{ id: 'c1' }],
          primaryCategory: 'Course',
          contentType: NsContent.EContentTypes.COURSE,
        },
      },
    }))
    service.resolve(createSnapshot('id1'), {} as RouterStateSnapshot).subscribe(result => {
      expect(mockContentSvc.fetchContent).toHaveBeenCalled()
      expect(result.data).toEqual({
        identifier: 'id1',
        children: [{ id: 'c1' }],
        primaryCategory: 'Course',
        contentType: NsContent.EContentTypes.COURSE,
      })
      done()
    })
  })

  it('should use fetchAuthoringContent when in author preview', done => {
    const originalHref = window.location.href
    Object.defineProperty(window, 'location', {
      value: { href: 'http://localhost/author/toc/id1/overview' },
      writable: true,
    })
    ;(mockContentSvc.fetchAuthoringContent as jest.Mock).mockReturnValue(of({
      result: {
        content: {
          identifier: 'id1',
          children: [],
          primaryCategory: 'Course',
        },
      },
    }))
    service.resolve(createSnapshot('id1'), {} as RouterStateSnapshot).subscribe(() => {
      expect(mockContentSvc.fetchAuthoringContent).toHaveBeenCalledWith('id1')
      Object.defineProperty(window, 'location', { value: { href: originalHref }, writable: true })
      done()
    })
  })

  it('should navigate to channel route when contentType is CHANNEL', done => {
    ;(mockContentSvc.fetchContent as jest.Mock).mockReturnValue(of({
      result: {
        content: {
          identifier: 'id1',
          children: [],
          primaryCategory: 'Channel',
          contentType: NsContent.EContentTypes.CHANNEL,
        },
      },
    }))
    service.resolve(createSnapshot('id1'), {} as RouterStateSnapshot).subscribe(() => {
      expect(mockRoutePipe.transform).toHaveBeenCalled()
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/some/url'], { queryParams: {} })
      done()
    })
  })

  it('should return error on catchError', done => {
    ;(mockContentSvc.fetchContent as jest.Mock).mockReturnValue(throwError(() => 'error occurred'))
    service.resolve(createSnapshot('id1'), {} as RouterStateSnapshot).subscribe(result => {
      expect(result.error).toBe('error occurred')
      expect(result.data).toBeNull()
      done()
    })
  })

  describe('hierarchy order by index', () => {
    const resolveWith = (content: any, done: jest.DoneCallback, assert: (data: any) => void) => {
      ;(mockContentSvc.fetchContent as jest.Mock).mockReturnValue(of({ result: { content } }))
      service.resolve(createSnapshot('id1'), {} as RouterStateSnapshot).subscribe(result => {
        assert(result.data)
        done()
      })
    }
    const res = (id: string, index?: number) => ({ identifier: id, index, children: [] })

    it('[positive] flat hierarchy comes back in index order', done => {
      resolveWith({ identifier: 'id1', children: [res('c', 3), res('a', 1), res('b', 2)] }, done, data => {
        expect(data.children.map((c: any) => c.identifier)).toEqual(['a', 'b', 'c'])
      })
    })

    it('[positive] nested and mixed hierarchy is ordered at every level', done => {
      const content = {
        identifier: 'id1',
        children: [
          { identifier: 'm2', index: 2, children: [res('B', 2), res('A', 1)] },
          res('C', 1),
          { identifier: 'm1', index: 3, children: [res('D', 2), res('E', 1)] },
        ],
      }
      resolveWith(content, done, data => {
        expect(data.children.map((c: any) => c.identifier)).toEqual(['C', 'm2', 'm1'])
        expect(data.children[1].children.map((c: any) => c.identifier)).toEqual(['A', 'B'])
        expect(data.children[2].children.map((c: any) => c.identifier)).toEqual(['E', 'D'])
      })
    })

    it('[negative] the fetched (cached) response is not mutated', done => {
      const content = { identifier: 'id1', children: [res('b', 2), res('a', 1)] }
      resolveWith(content, done, data => {
        expect(data).not.toBe(content)
        expect(content.children.map(c => c.identifier)).toEqual(['b', 'a'])
      })
    })

    it('[negative] other properties of the content are kept', done => {
      resolveWith({ identifier: 'id1', name: 'Course', gatingEnabled: true, children: [res('a', 1)] }, done, data => {
        expect(data.name).toBe('Course')
        expect(data.gatingEnabled).toBe(true)
      })
    })

    const withHref = (href: string, fn: () => void) => {
      const original = window.location
      Object.defineProperty(window, 'location', { value: { href }, writable: true })
      try {
        fn()
      } finally {
        Object.defineProperty(window, 'location', { value: original, writable: true })
      }
    }

    it('[negative] the contents -> overview redirect for a course with no children still happens', done => {
      withHref('http://localhost/app/toc/id1/contents', () => {
        resolveWith({ identifier: 'id1', primaryCategory: 'Course', children: [] }, done, () => {
          expect(mockRouter.navigate).toHaveBeenCalledWith([expect.stringContaining('/app/toc/id1/overview')])
        })
      })
    })

    it('[negative] a course with children is not redirected away from contents', done => {
      withHref('http://localhost/app/toc/id1/contents', () => {
        resolveWith({ identifier: 'id1', primaryCategory: 'Course', children: [res('b', 2), res('a', 1)] }, done, () => {
          expect(mockRouter.navigate).not.toHaveBeenCalled()
        })
      })
    })

    it('[negative] the author preview redirect to contents still happens', done => {
      withHref('http://localhost/author/toc/id1', () => {
        ;(mockContentSvc.fetchAuthoringContent as jest.Mock).mockReturnValue(of({
          result: { content: { identifier: 'id1', primaryCategory: 'Course', children: [res('b', 2), res('a', 1)] } },
        }))
        service.resolve(createSnapshot('id1'), {} as RouterStateSnapshot).subscribe(result => {
          expect(mockRouter.navigate).toHaveBeenCalledWith([expect.stringContaining('/author/toc/id1/contents')])
          expect(result.data.children.map((c: any) => c.identifier)).toEqual(['a', 'b'])
          done()
        })
      })
    })
  })
})
