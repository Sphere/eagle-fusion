/* eslint-disable @typescript-eslint/no-require-imports */
// Serves a real express app over HTTP, wired the same way as server.js, so the tests cover the
// headers browsers actually receive (Content-Encoding, Content-Type, Vary, cache rules).
const fs = require('fs')
const os = require('os')
const path = require('path')
const http = require('http')
const zlib = require('zlib')
// jsdom (the suite's environment, needed by setup-jest.ts) leaves out setImmediate, which express uses.
;(globalThis as any).setImmediate = (globalThis as any).setImmediate || require('timers').setImmediate
const express = require('express')
const compression = require('compression')
const { precompressedStatic, restoreIfNotServed, indexPrecompressed, originalName } = require('./static-precompressed')
const { precompress } = require('./scripts/precompress')

const JS = 'console.log("hello from the bundle");\n'.repeat(200)
const HTML = `<!doctype html><title>Course</title>${'<p>prerendered course page</p>'.repeat(100)}`

function get(port: number, urlPath: string, encoding?: string): Promise<{ status: number, headers: any, body: Buffer }> {
  return new Promise((resolve, reject) => {
    const headers = encoding === undefined ? {} : { 'accept-encoding': encoding }
    http.get({ host: '127.0.0.1', port, path: urlPath, headers }, res => {
      const chunks: Buffer[] = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    }).on('error', reject)
  })
}

describe('static-precompressed', () => {
  let root: string
  let mount: string
  let server: any
  let port: number

  beforeAll(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'precompressed-'))
    root = path.join(tmp, 'fusion')
    mount = path.join(tmp, 'assets')
    fs.mkdirSync(path.join(root, 'assets'), { recursive: true })
    fs.mkdirSync(path.join(root, 'public', 'course'), { recursive: true })
    fs.mkdirSync(mount, { recursive: true })
    fs.writeFileSync(path.join(root, 'main.abc12345.js'), JS)
    fs.writeFileSync(path.join(root, 'index.html'), HTML)
    fs.writeFileSync(path.join(root, 'public', 'course', 'index.html'), HTML)
    fs.writeFileSync(path.join(root, 'tiny.js'), 'x()')
    fs.writeFileSync(path.join(root, 'logo.png'), Buffer.alloc(4096, 1))
    // env.js ships in the build but Kubernetes mounts its own; the mounted one must win.
    fs.writeFileSync(path.join(root, 'assets', 'env.js'), `window.env = "built";${' '.repeat(2000)}`)
    fs.writeFileSync(path.join(mount, 'env.js'), 'window.env = "mounted"')
    await precompress(root, 2)

    const app = express()
    app.use(compression())
    app.use(precompressedStatic(root, { overrides: [{ prefix: '/assets', dir: mount }] }))
    app.use('/assets', express.static(mount, { fallthrough: true }))
    app.use(express.static(root, {
      fallthrough: true,
      setHeaders: (res: any, served: string) => {
        const file = originalName(served)
        res.set('Cache-Control', /\.[a-f0-9]{8,20}\.js$/.test(file) ? 'immutable' : 'no-cache')
      },
    }))
    app.use(restoreIfNotServed)
    app.get('*', (_req: any, res: any) => res.sendFile(path.join(root, 'index.html')))
    await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve) })
    port = server.address().port
  })

  afterAll(done => {
    server.closeAllConnections()
    server.close(done)
  })

  it('writes .br and .gz copies only for text files worth compressing', () => {
    expect(fs.existsSync(path.join(root, 'main.abc12345.js.br'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'main.abc12345.js.gz'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'tiny.js.br'))).toBe(false)
    expect(fs.existsSync(path.join(root, 'logo.png.br'))).toBe(false)
  })

  it('indexes each URL with Brotli preferred over gzip', () => {
    expect(indexPrecompressed(root).get('/main.abc12345.js')).toEqual(['br', 'gzip'])
  })

  it('serves the Brotli copy with the original type and cache rule', async () => {
    const res = await get(port, '/main.abc12345.js', 'gzip, deflate, br')
    expect(res.status).toBe(200)
    expect(res.headers['content-encoding']).toBe('br')
    expect(res.headers['content-type']).toMatch(/javascript/)
    expect(res.headers['vary']).toMatch(/Accept-Encoding/i)
    expect(res.headers['cache-control']).toBe('immutable')
    expect(zlib.brotliDecompressSync(res.body).toString()).toBe(JS)
  })

  it('serves the gzip copy to a browser without Brotli', async () => {
    const res = await get(port, '/main.abc12345.js', 'gzip')
    expect(res.headers['content-encoding']).toBe('gzip')
    expect(zlib.gunzipSync(res.body).toString()).toBe(JS)
  })

  it('serves the plain file to a client that accepts no encoding', async () => {
    const res = await get(port, '/main.abc12345.js', 'identity')
    expect(res.headers['content-encoding']).toBeUndefined()
    expect(res.body.toString()).toBe(JS)
  })

  it('serves a prerendered page (directory index) precompressed as HTML', async () => {
    const res = await get(port, '/public/course/', 'br')
    expect(res.headers['content-encoding']).toBe('br')
    expect(res.headers['content-type']).toMatch(/text\/html/)
    expect(zlib.brotliDecompressSync(res.body).toString()).toBe(HTML)
  })

  it('falls back to gzip when the browser refuses Brotli explicitly', async () => {
    const res = await get(port, '/main.abc12345.js', 'gzip, br;q=0')
    expect(res.headers['content-encoding']).toBe('gzip')
  })

  it('keeps the query string', async () => {
    const res = await get(port, '/main.abc12345.js?v=2', 'br')
    expect(res.headers['content-encoding']).toBe('br')
  })

  it('never serves the build copy of a file Kubernetes mounts', async () => {
    const res = await get(port, '/assets/env.js', 'br')
    expect(res.headers['content-encoding']).not.toBe('br')
    expect(res.body.toString()).toBe('window.env = "mounted"')
  })

  it('leaves files without a precompressed copy to compression()', async () => {
    const res = await get(port, '/no/such/route', 'gzip')
    expect(res.status).toBe(200)
    expect(res.headers['content-encoding']).toBe('gzip')
    expect(zlib.gunzipSync(res.body).toString()).toBe(HTML)
  })

  it('restores the request when the precompressed file is not served', () => {
    const req: any = { url: '/main.js.br' }
    const removed: string[] = []
    const res: any = { locals: { precompressedFrom: '/main.js' }, headersSent: false, removeHeader: (h: string) => removed.push(h) }
    const next = jest.fn()
    restoreIfNotServed(req, res, next)
    expect(req.url).toBe('/main.js')
    expect(removed).toEqual(['Content-Encoding', 'Content-Type'])
    expect(next).toHaveBeenCalled()
  })

  it('maps a served .br / .gz path back to the original name', () => {
    expect(originalName('/a/main.js.br')).toBe('/a/main.js')
    expect(originalName('/a/main.js.gz')).toBe('/a/main.js')
    expect(originalName('/a/main.js')).toBe('/a/main.js')
  })
})
