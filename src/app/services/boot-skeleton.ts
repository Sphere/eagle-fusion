/**
 * The startup skeleton (`#boot-skel` in index.html) is painted before any script runs and stays over
 * the app while it starts, in the shape of the page being opened. Remove it once the first page has
 * rendered underneath, so the visitor goes straight from the placeholder to the page.
 *
 * Two animation frames: the first lets Angular's render of the new route reach the screen under the
 * skeleton, the second starts the fade. The element is removed after the fade (CSS: 180ms).
 * Safe to call more than once, and a no-op when there is no skeleton (prerendered pages remove it
 * themselves, and index.html removes it after 20s if the app never starts).
 */
export const BOOT_SKELETON_ID = 'boot-skel'
export const BOOT_SKELETON_DONE_CLASS = 'boot-skel--done'
export const BOOT_SKELETON_FADE_MS = 200
/**
 * Browsers pause animation frames in a tab that is not visible (opened in the background, or a
 * minimised window), so the fade must not depend on them alone: whichever comes first starts it.
 */
export const BOOT_SKELETON_MAX_WAIT_MS = 120

export function dismissBootSkeleton(doc: Document = document): void {
  const skeleton = doc.getElementById(BOOT_SKELETON_ID)
  if (!skeleton || skeleton.classList.contains(BOOT_SKELETON_DONE_CLASS)) {
    return
  }
  let started = false
  const fade = () => {
    if (started) {
      return
    }
    started = true
    skeleton.classList.add(BOOT_SKELETON_DONE_CLASS)
    setTimeout(() => skeleton.remove(), BOOT_SKELETON_FADE_MS)
  }
  const win = doc.defaultView
  if (win?.requestAnimationFrame) {
    win.requestAnimationFrame(() => win.requestAnimationFrame(fade))
  }
  setTimeout(fade, BOOT_SKELETON_MAX_WAIT_MS)
}
