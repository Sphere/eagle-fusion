/**
 * Puts the SPA shell back at index.html after a prerendering build:
 *
 *   node scripts/restore-spa-index.js dist/www/fusion
 *
 * When prerendering, Angular's application builder writes the client-side-rendered shell as
 * index.csr.html (index.html is reserved for a prerendered "/" route, which this app does not
 * prerender). server.js, static-precompressed.js and the cache rules all serve the shell as
 * index.html, the name the webpack builder used, so the file is renamed here once instead of
 * teaching every consumer a second name.
 */
const fs = require('fs')
const path = require('path')

const dir = path.resolve(process.argv[2] || 'dist/www/fusion')
const csr = path.join(dir, 'index.csr.html')
const spa = path.join(dir, 'index.html')

if (fs.existsSync(csr)) {
  if (fs.existsSync(spa)) {
    // A prerendered "/" page would be lost silently; stop the build instead.
    console.error(`[restore-spa-index] Both ${csr} and ${spa} exist; refusing to overwrite index.html`)
    process.exit(1)
  }
  fs.renameSync(csr, spa)
  console.log(`[restore-spa-index] ${path.relative(process.cwd(), csr)} -> index.html`)
} else if (!fs.existsSync(spa)) {
  console.error(`[restore-spa-index] Neither index.csr.html nor index.html found in ${dir}`)
  process.exit(1)
}
