import {
  BOOT_SKELETON_DONE_CLASS, BOOT_SKELETON_FADE_MS, BOOT_SKELETON_ID, BOOT_SKELETON_MAX_WAIT_MS, dismissBootSkeleton,
} from './boot-skeleton'

describe('dismissBootSkeleton', () => {
  let rafSpy: jest.SpyInstance

  beforeEach(() => {
    jest.useFakeTimers()
    // Run animation frames on the fake clock so the two-frame wait is observable.
    rafSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => setTimeout(() => cb(0), 16) as any)
    document.body.innerHTML = `<ws-root></ws-root><div id="${BOOT_SKELETON_ID}"></div>`
  })

  afterEach(() => {
    rafSpy.mockRestore()
    jest.useRealTimers()
    document.body.innerHTML = ''
  })

  const skeleton = () => document.getElementById(BOOT_SKELETON_ID)

  it('waits two frames, fades the skeleton, then removes it', () => {
    dismissBootSkeleton()
    expect(skeleton()!.classList.contains(BOOT_SKELETON_DONE_CLASS)).toBe(false)
    jest.advanceTimersByTime(16)
    expect(skeleton()!.classList.contains(BOOT_SKELETON_DONE_CLASS)).toBe(false)
    jest.advanceTimersByTime(16)
    expect(skeleton()!.classList.contains(BOOT_SKELETON_DONE_CLASS)).toBe(true)
    jest.advanceTimersByTime(BOOT_SKELETON_FADE_MS)
    expect(skeleton()).toBeNull()
  })

  it('is safe to call again while the fade is running', () => {
    dismissBootSkeleton()
    jest.advanceTimersByTime(32)
    dismissBootSkeleton()
    jest.advanceTimersByTime(BOOT_SKELETON_FADE_MS + 64)
    expect(skeleton()).toBeNull()
    expect(rafSpy).toHaveBeenCalledTimes(2)
  })

  it('does nothing when there is no skeleton (prerendered page, already removed)', () => {
    document.body.innerHTML = '<ws-root><main></main></ws-root>'
    expect(() => dismissBootSkeleton()).not.toThrow()
    jest.advanceTimersByTime(1000)
    expect(rafSpy).not.toHaveBeenCalled()
  })

  it('still fades when animation frames are paused (tab opened in the background)', () => {
    rafSpy.mockImplementation(() => 0)
    dismissBootSkeleton()
    jest.advanceTimersByTime(BOOT_SKELETON_MAX_WAIT_MS - 1)
    expect(skeleton()!.classList.contains(BOOT_SKELETON_DONE_CLASS)).toBe(false)
    jest.advanceTimersByTime(1)
    expect(skeleton()!.classList.contains(BOOT_SKELETON_DONE_CLASS)).toBe(true)
    jest.advanceTimersByTime(BOOT_SKELETON_FADE_MS)
    expect(skeleton()).toBeNull()
  })

  it('falls back to timers where requestAnimationFrame is unavailable', () => {
    const doc = document.implementation.createHTMLDocument('x')
    doc.body.innerHTML = `<div id="${BOOT_SKELETON_ID}"></div>`
    dismissBootSkeleton(doc)
    jest.advanceTimersByTime(BOOT_SKELETON_MAX_WAIT_MS + BOOT_SKELETON_FADE_MS)
    expect(doc.getElementById(BOOT_SKELETON_ID)).toBeNull()
  })
})
