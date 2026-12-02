import { isHomeRoute, routePath } from './routePath'

describe('routePath', () => {
  it('drops the query string and fragment', () => {
    expect(routePath('/page/home?portal=reset')).toBe('/page/home')
    expect(routePath('/public/home?org=nhsrc&utm_source=x')).toBe('/public/home')
    expect(routePath('/page/home#section')).toBe('/page/home')
    expect(routePath('/app/toc/do_1/overview?batch=1#top')).toBe('/app/toc/do_1/overview')
  })

  it('returns a plain path unchanged', () => {
    expect(routePath('/page/home')).toBe('/page/home')
    expect(routePath('/')).toBe('/')
  })

  it('handles empty input', () => {
    expect(routePath('')).toBe('')
    expect(routePath(null)).toBe('')
    expect(routePath(undefined)).toBe('')
  })
})

describe('isHomeRoute', () => {
  it.each(['/page/home', '/public/home', '/', '/page/home?portal=reset', '/public/home?org=x', '/?utm_source=y'])(
    'is true for %s', url => expect(isHomeRoute(url)).toBe(true))

  it.each(['/page/homework', '/app/search?q=/page/home', '/public/home/extra', '', null])(
    'is false for %s', url => expect(isHomeRoute(url)).toBe(false))
})
