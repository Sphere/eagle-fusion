/* eslint-disable @typescript-eslint/no-require-imports */
// Unit tests for the build-time sitemap/prerender-routes generator. We exercise the pure
// URL-building helpers (slugify, coursePath) — the network + file I/O in main() is guarded
// behind `require.main === module` so requiring the module here does not trigger it.
const { slugify, truncateSlug, coursePath, MAX_SLUG_BYTES } = require('./generate-sitemap')

describe('generate-sitemap slug helpers', () => {
  describe('slugify', () => {
    it('lowercases and hyphenates a Latin title', () => {
      expect(slugify('Care of Sick Newborn')).toBe('care-of-sick-newborn')
    })

    it('expands & to "and"', () => {
      expect(slugify('Hypertension in Pregnancy & AMTSL')).toBe('hypertension-in-pregnancy-and-amtsl')
    })

    it('collapses repeated separators and trims edge hyphens', () => {
      expect(slugify('  Post-partum   Haemorrhage (PPH)!  ')).toBe('post-partum-haemorrhage-pph')
    })

    it('transliterates Devanagari to a readable Latin slug instead of stripping it', () => {
      // Regression: [^a-z0-9] wiped Devanagari to '', causing the /<id>/<id> duplication.
      expect(slugify('सक्रिय प्रबंधन')).toBe('sakriy-prabandhan')
      expect(slugify('नवजात शिशु की देखभाल')).toBe('navajaat-shishu-kee-dekhabhaal')
    })

    it('returns empty string for a title with no sluggable characters', () => {
      expect(slugify('!!! --- @#')).toBe('')
    })
  })

  describe('truncateSlug', () => {
    const bytes = (s: string) => Buffer.byteLength(s, 'utf8')

    it('leaves a short slug unchanged', () => {
      expect(truncateSlug('care-of-sick-newborn')).toBe('care-of-sick-newborn')
    })

    it('caps a long multi-byte slug under the byte limit, on a word boundary', () => {
      // Devanagari titles are transliterated to (single-byte) Latin by slugify, so they can no
      // longer exceed the byte cap here. Non-transliterated scripts (e.g. CJK) still pass through
      // slugify's \p{L} filter untouched and can be multiple bytes per character, so truncateSlug's
      // byte-safety still matters for them.
      const long = slugify(Array(30).fill('测试关键词').join(' '))
      const result = truncateSlug(long)
      expect(bytes(long)).toBeGreaterThan(MAX_SLUG_BYTES)
      expect(bytes(result)).toBeLessThanOrEqual(MAX_SLUG_BYTES)
      expect(result.endsWith('-')).toBe(false)
      // Truncation happens on a hyphen boundary, so the result is a prefix of the full slug's words.
      expect(long.startsWith(result)).toBe(true)
    })

    it('never leaves a trailing hyphen', () => {
      const result = truncateSlug(slugify('a'.repeat(60) + ' ' + 'b'.repeat(200)))
      expect(result.endsWith('-')).toBe(false)
    })

    it('keeps the resulting slug a valid path segment well under the 255-byte filesystem limit', () => {
      const long = slugify(Array(30).fill('测试关键词').join(' '))
      expect(bytes(truncateSlug(long))).toBeLessThan(255)
    })
  })

  describe('coursePath', () => {
    it('builds a readable two-segment course path', () => {
      expect(coursePath({ identifier: 'do_123', name: 'Care of Sick Newborn' }))
        .toBe('/public/toc/overview/do_123/care-of-sick-newborn')
    })

    it('never repeats the identifier as the slug — falls back to "course"', () => {
      // Regression guard for the /public/toc/overview/<id>/<id> URLs (38% of the sitemap).
      expect(coursePath({ identifier: 'do_999', name: '!!! --- @#' }))
        .toBe('/public/toc/overview/do_999/course')
    })

    it('produces a readable transliterated slug for a Hindi course', () => {
      expect(coursePath({ identifier: 'do_456', name: 'सक्रिय प्रबंधन' }))
        .toBe('/public/toc/overview/do_456/sakriy-prabandhan')
    })
  })
})

describe('generate-sitemap main (course list failure policy)', () => {
  const sitemap = require('./generate-sitemap')
  const COURSES = [{ identifier: 'do_123', name: 'Care of Sick Newborn', lastUpdatedOn: '2026-11-01T00:00:00.000+0000' }]
  const noSleep = () => Promise.resolve()
  let written: Record<string, string>
  const writeFile = (file: string, text: string) => { written[file] = text }

  beforeEach(() => {
    written = {}
    jest.spyOn(console, 'log').mockImplementation(() => undefined)
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => jest.restoreAllMocks())

  it('writes the sitemap and the course routes when the API answers', async () => {
    const code = await sitemap.main({
      fetchCourses: () => Promise.resolve(COURSES), fetchCneIds: () => Promise.resolve(null),
      writeFile, sleep: noSleep, env: {},
    })
    expect(code).toBe(0)
    expect(written[sitemap.ROUTES_PATH]).toContain('/public/toc/overview/do_123/care-of-sick-newborn')
    expect(written[sitemap.SITEMAP_PATH]).toContain('do_123')
  })

  it('retries a failed fetch and succeeds on a later attempt', async () => {
    const fetchCourses = jest.fn()
      .mockRejectedValueOnce(new Error('Request timed out'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(COURSES)
    const sleep = jest.fn(noSleep)
    const code = await sitemap.main({
      fetchCourses, fetchCneIds: () => Promise.resolve(null), writeFile, sleep, env: {}, retryDelays: [5, 6],
    })
    expect(code).toBe(0)
    expect(fetchCourses).toHaveBeenCalledTimes(3)
    expect(sleep.mock.calls).toEqual([[5], [6]])
    expect(written[sitemap.ROUTES_PATH]).toContain('do_123')
  })

  it('fails the build (exit 1) and writes nothing when every attempt fails', async () => {
    const fetchCourses = jest.fn().mockRejectedValue(new Error('ECONNRESET'))
    const code = await sitemap.main({ fetchCourses, writeFile, sleep: noSleep, env: {}, retryDelays: [1, 1] })
    expect(code).toBe(1)
    expect(fetchCourses).toHaveBeenCalledTimes(3)
    expect(written).toEqual({})
  })

  it('treats 0 courses on every attempt as a failure', async () => {
    const code = await sitemap.main({
      fetchCourses: () => Promise.resolve([]), writeFile, sleep: noSleep, env: {}, retryDelays: [1],
    })
    expect(code).toBe(1)
  })

  it('builds static pages only when PRERENDER_ALLOW_STATIC_ONLY is set', async () => {
    const code = await sitemap.main({
      fetchCourses: () => Promise.reject(new Error('down')), writeFile, sleep: noSleep,
      env: { PRERENDER_ALLOW_STATIC_ONLY: '1' }, retryDelays: [],
    })
    expect(code).toBe(0)
    expect(written[sitemap.ROUTES_PATH]).toContain('/public/home')
    expect(written[sitemap.ROUTES_PATH]).not.toContain('/public/toc/overview/')
    expect(written[sitemap.SITEMAP_PATH]).toBeUndefined()
  })

  it('keeps the committed CNE list when the CNE step throws', async () => {
    const code = await sitemap.main({
      fetchCourses: () => Promise.resolve(COURSES), fetchCneIds: () => Promise.reject(new Error('boom')),
      writeFile, sleep: noSleep, env: {},
    })
    expect(code).toBe(0)
    expect(written[sitemap.CNE_COURSES_PATH]).toBeUndefined()
  })

  it('reads the override flag leniently', () => {
    expect(sitemap.staticOnlyAllowed({ PRERENDER_ALLOW_STATIC_ONLY: 'true' })).toBe(true)
    expect(sitemap.staticOnlyAllowed({ PRERENDER_ALLOW_STATIC_ONLY: 'TRUE' })).toBe(true)
    expect(sitemap.staticOnlyAllowed({ PRERENDER_ALLOW_STATIC_ONLY: '0' })).toBe(false)
    expect(sitemap.staticOnlyAllowed({})).toBe(false)
  })
})
