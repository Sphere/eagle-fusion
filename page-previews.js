/**
 * Link-preview tags for fixed SPA pages that are shared as links but have no prerendered HTML.
 *
 * WhatsApp, Teams, Facebook and other preview bots don't run JavaScript, so they read the
 * <title> and og: tags of the index.html the server sends. Without this, a shared registration
 * link showed the portal's generic "Free CNE Courses" card. server.js writes these tags into
 * index.html (via injectPreviewTags) for every request to a listed path; people still get the
 * normal app, which sets its own title once it starts.
 */
const { injectPreviewTags, portalHost } = require('./course-preview')

const OG_IMAGE_PATH = '/fusion-assets/images/og-image.png'

const MEGHALAYA_ANM = {
  title: 'Registration for ANM, Meghalaya | Aastrika Sphere',
  description:
    'Self-registration for ANMs of the Department of Health and Family Welfare, Meghalaya. '
    + 'Register with your mobile number to get free healthcare training courses on Aastrika Sphere.',
  path: '/meghalaya/register/anm',
}

/** Exact paths (no trailing slash) → preview. /meghalaya/register redirects to the ANM form in the app. */
const PAGE_PREVIEWS = {
  '/meghalaya/register': MEGHALAYA_ANM,
  '/meghalaya/register/anm': MEGHALAYA_ANM,
}

/** The preview for a request path, or null when the page has none. */
function pagePreview(requestPath, host) {
  const key = String(requestPath || '').replace(/\/+$/, '').toLowerCase()
  const page = Object.prototype.hasOwnProperty.call(PAGE_PREVIEWS, key) ? PAGE_PREVIEWS[key] : null
  if (!page) {
    return null
  }
  const origin = `https://${portalHost(host)}`
  return {
    title: page.title,
    description: page.description,
    image: `${origin}${OG_IMAGE_PATH}`,
    url: `${origin}${page.path}`,
    type: 'website',
  }
}

/** index.html with the page's own tags, or null when the path has no preview. */
function pagePreviewHtml(indexHtml, requestPath, host) {
  const preview = pagePreview(requestPath, host)
  return preview ? injectPreviewTags(indexHtml, preview) : null
}

module.exports = { PAGE_PREVIEWS, pagePreview, pagePreviewHtml }
