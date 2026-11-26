import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

/**
 * Animates an element's height when `layout` changes. Call `capture()` right
 * before the state change that resizes it; the element then grows or shrinks
 * from the height it showed at that moment, even mid-animation.
 * While it runs the element carries `data-resizing`.
 */
export function useHeightTransition(ref: RefObject<HTMLElement | null>, layout: unknown) {
  const from = useRef<number | null>(null)
  const running = useRef<Animation | null>(null)

  const capture = useCallback(() => {
    const element = ref.current
    if (element) from.current = element.getBoundingClientRect().height
  }, [ref])

  useLayoutEffect(() => {
    const element = ref.current
    const start = from.current
    from.current = null
    if (!element || start === null) return
    running.current?.cancel()
    const end = element.getBoundingClientRect().height
    if (Math.abs(end - start) < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    element.setAttribute('data-resizing', '')
    // max-height rides along so a new, smaller cap doesn't cut the shrink short.
    const animation = element.animate([
      { height: `${start}px`, maxHeight: `${start}px` },
      { height: `${end}px`, maxHeight: `${end}px` },
    ], {
      // Longer reveals take a little longer, without dragging.
      duration: Math.min(640, 360 + Math.abs(end - start) / 8),
      easing: EASE,
    })
    running.current = animation
    const done = () => {
      if (running.current !== animation) return
      running.current = null
      element.removeAttribute('data-resizing')
    }
    animation.finished.then(done, done)
  }, [ref, layout])

  useEffect(() => () => running.current?.cancel(), [])

  return capture
}
