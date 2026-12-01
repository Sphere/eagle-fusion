/**
 * Writes a Brotli (.br, quality 11) and a gzip (.gz, level 9) copy next to every text file in
 * the build output, for static-precompressed.js to serve. Run after the build / prerender:
 *
 *   node scripts/precompress.js dist/www/fusion
 *
 * Only text formats are compressed (images and fonts are already compressed), only files of
 * at least MIN_BYTES, and a copy is kept only when it is actually smaller than the original.
 * Uses Node's built-in zlib, so there is no extra dependency.
 */
const os = require('os')
// zlib's async work runs on libuv's thread pool (4 threads by default); size it to the CPUs
// before the pool starts, so files compress in parallel.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || String(Math.max(4, os.cpus().length))

const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const { promisify } = require('util')

const brotli = promisify(zlib.brotliCompress)
const gzip = promisify(zlib.gzip)

const COMPRESSIBLE = /\.(js|mjs|css|html|json|svg|xml|txt|webmanifest|map)$/i
const MIN_BYTES = 1024

function listFiles(dir) {
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...listFiles(full))
    } else if (COMPRESSIBLE.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

async function compressFile(file) {
  const data = fs.readFileSync(file)
  if (data.length < MIN_BYTES) {
    return { original: 0, br: 0, gz: 0 }
  }
  const [br, gz] = await Promise.all([
    brotli(data, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
        [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length,
      },
    }),
    gzip(data, { level: zlib.constants.Z_BEST_COMPRESSION }),
  ])
  const result = { original: data.length, br: 0, gz: 0 }
  if (br.length < data.length) {
    fs.writeFileSync(file + '.br', br)
    result.br = br.length
  }
  if (gz.length < data.length) {
    fs.writeFileSync(file + '.gz', gz)
    result.gz = gz.length
  }
  return result
}

async function precompress(root, concurrency = Number(process.env.UV_THREADPOOL_SIZE)) {
  const files = listFiles(root)
  const totals = { files: 0, original: 0, br: 0, gz: 0 }
  let next = 0
  const worker = async () => {
    while (next < files.length) {
      const result = await compressFile(files[next++])
      if (result.original) {
        totals.files++
        totals.original += result.original
        totals.br += result.br || result.original
        totals.gz += result.gz || result.original
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker))
  return totals
}

if (require.main === module) {
  const root = process.argv[2]
  if (!root || !fs.existsSync(root)) {
    console.error('Usage: node scripts/precompress.js <build output directory>')
    process.exit(1)
  }
  const started = Date.now()
  precompress(root).then(t => {
    const mb = n => (n / 1048576).toFixed(1) + ' MB'
    console.log(`[precompress] ${t.files} files: ${mb(t.original)} -> brotli ${mb(t.br)}, gzip ${mb(t.gz)} ` +
      `in ${((Date.now() - started) / 1000).toFixed(0)}s`)
  }).catch(err => {
    console.error('[precompress] Failed:', err)
    process.exit(1)
  })
}

module.exports = { precompress, compressFile, COMPRESSIBLE, MIN_BYTES }
