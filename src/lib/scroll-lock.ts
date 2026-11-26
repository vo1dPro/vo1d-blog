// One page-scroll lock shared by every overlay. Nested locks are counted, so
// closing one overlay never unlocks the page while another is still open.
let locks = 0
let saved: { rootOverflow: string; bodyOverflow: string; bodyPaddingRight: string } | null = null

function notify() {
  // SmoothScroll listens for this and stops or restarts Lenis.
  window.dispatchEvent(new Event('page-scroll-lock-change'))
}

/** Locks page scrolling in place (scroll position and layout stay put). Returns the unlock function. */
export function lockPageScroll() {
  const root = document.documentElement
  const body = document.body
  if (locks === 0) {
    const gap = window.innerWidth - root.clientWidth
    const padding = parseFloat(getComputedStyle(body).paddingRight) || 0
    saved = { rootOverflow: root.style.overflow, bodyOverflow: body.style.overflow, bodyPaddingRight: body.style.paddingRight }
    // Keep the document in normal flow: fixing body resets scrollY and invalidates
    // shared-layout measurements and the smooth-scroll position.
    root.setAttribute('data-page-scroll-locked', '')
    root.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    // Hiding the scrollbar must not shift the page sideways.
    if (gap > 0) body.style.paddingRight = `${padding + gap}px`
    notify()
  }
  locks += 1

  let released = false
  return () => {
    if (released) return
    released = true
    locks -= 1
    if (locks > 0 || !saved) return
    root.removeAttribute('data-page-scroll-locked')
    root.style.overflow = saved.rootOverflow
    body.style.overflow = saved.bodyOverflow
    body.style.paddingRight = saved.bodyPaddingRight
    saved = null
    notify()
  }
}
