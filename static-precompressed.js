/**
 * Serves the Brotli / gzip copies that scripts/precompress.js writes at build time
 * (main.js -> main.js.br, main.js.gz) to browsers that accept them.
 *
 * Without it, the compression() middleware gzips every text response again on every request:
 * CPU on each pod for every visitor, at a lower ratio than Brotli at maximum quality, which
 * only a build step can afford. Anything without a precompressed copy (the SPA fallback, a
 * course preview page, a file Kubernetes mounts in) still goes through compression() as before.
 *
 * The middleware only rewrites the URL to the .br / .gz file and sets the headers; serving,
 * ETag and cache headers stay with express.static. Mount it before the static handlers.
 */
const fs = require('fs')
const path = require('path')

// Order is the server's preference when a browser accepts both.
const ENCODINGS = [
  { name: 'br', ext: '.br' },
  { name: 'gzip', ext: '.gz' },
]

/** Maps each URL path with a precompressed copy ("/main.abc.js") to the encodings available. */
function indexPrecompressed(root) {
  const index = new Map()
  if (!fs.existsSync(root)) {
    return index
  }
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      const encoding = ENCODINGS.find(e => entry.name.endsWith(e.ext))
      if (!encoding) {
        continue
      }
      const original = full.slice(0, -encoding.ext.length)
      if (!fs.existsSync(original)) {
        continue
      }
      const urlPath = '/' + path.relative(root, original).split(path.sep).join('/')
      const list = index.get(urlPath) || []
      list.push(encoding.name)
      index.set(urlPath, list)
    }
  }
  walk(root)
  for (const list of index.values()) {
    list.sort((a, b) => ENCODINGS.findIndex(e => e.name === a) - ENCODINGS.findIndex(e => e.name === b))
  }
  return index
}

/**
 * @param root      the directory express.static serves (dist/www/fusion)
 * @param overrides [{ prefix: '/assets', dir }] directories served *before* root (the K8s mount).
 *                  A file present there wins, so its precompressed twin in root must not be served.
 */
function precompressedStatic(root, { overrides = [], index = indexPrecompressed(root) } = {}) {
  const shadowed = urlPath => overrides.some(({ prefix, dir }) =>
    urlPath.startsWith(prefix + '/') && fs.existsSync(path.join(dir, urlPath.slice(prefix.length))))

  return function servePrecompressed(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next()
    }
    let urlPath
    try {
      urlPath = decodeURIComponent(req.path)
    } catch {
      return next()
    }
    const servedName = urlPath.endsWith('/') ? 'index.html' : ''
    const available = index.get(urlPath + servedName)
    if (!available || shadowed(urlPath + servedName)) {
      return next()
    }
    res.vary('Accept-Encoding')
    // Our preference, not the header's order: browsers list `gzip, deflate, br` with equal
    // weight, and a combined acceptsEncodings('br', 'gzip') would pick gzip for all of them.
    // Checking one at a time still honours an explicit `br;q=0`.
    const encoding = available.find(name => req.acceptsEncodings(name) === name)
    if (!encoding) {
      return next()
    }
    const ext = ENCODINGS.find(e => e.name === encoding).ext
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''
    res.set('Content-Encoding', encoding)
    // Content-Type of the original file; express.static leaves a type that is already set alone.
    res.type(path.extname(urlPath + servedName))
    res.locals.precompressedFrom = req.url
    req.url = req.path + servedName + ext + query
    return next()
  }
}

/**
 * Mount right after express.static. If the precompressed file was not served after all (it is
 * indexed at startup, so this should not happen), put the request back as it was, so later
 * handlers never send a plain response labelled as Brotli / gzip.
 */
function restoreIfNotServed(req, res, next) {
  if (res.locals.precompressedFrom !== undefined && !res.headersSent) {
    req.url = res.locals.precompressedFrom
    delete res.locals.precompressedFrom
    res.removeHeader('Content-Encoding')
    res.removeHeader('Content-Type')
  }
  next()
}

/** The file name express.static is serving, without a .br / .gz suffix (for cache rules). */
function originalName(filePath) {
  const encoding = ENCODINGS.find(e => filePath.endsWith(e.ext))
  return encoding ? filePath.slice(0, -encoding.ext.length) : filePath
}

module.exports = { precompressedStatic, restoreIfNotServed, indexPrecompressed, originalName, ENCODINGS }
