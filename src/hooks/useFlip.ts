import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'

// The project's standard curve; leaving items use an accelerating one.
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const EASE_OUT_OF_VIEW = 'cubic-bezier(0.4, 0, 1, 1)'
const MOVE_MS = 420
const ENTER_MS = 280
const ENTER_DELAY_MS = 80
const EXIT_MS = 180
const MOVE_ID = 'flip-move'
const ENTER_ID = 'flip-enter'

type Snapshot = Map<string, { element: HTMLElement; rect: DOMRect }>

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function flipItems(root: HTMLElement) {
  return Array.from(root.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement && child.dataset.flipKey !== undefined,
  )
}

// Ratio between screen pixels and the element's own pixels (the game list lives in a scaled phone).
function scaleOf(element: HTMLElement, rect: DOMRect) {
  return element.offsetWidth > 0 ? rect.width / element.offsetWidth : 1
}

/** Leaves a copy of a removed item where it stood, fading out while the others close the gap. */
function fadeOutGhost(host: HTMLElement, element: HTMLElement, rect: DOMRect) {
  const hostRect = host.getBoundingClientRect()
  const scale = scaleOf(host, hostRect)
  const ghost = element.cloneNode(true) as HTMLElement
  ghost.removeAttribute('id')
  delete ghost.dataset.flipKey
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  Object.assign(ghost.style, {
    position: 'absolute',
    left: `${(rect.left - hostRect.left) / scale + host.scrollLeft - host.clientLeft}px`,
    top: `${(rect.top - hostRect.top) / scale + host.scrollTop - host.clientTop}px`,
    width: `${rect.width / scale}px`,
    height: `${rect.height / scale}px`,
    margin: '0',
    pointerEvents: 'none',
  })
  // First in paint order, so the items sliding into its place pass over it.
  host.prepend(ghost)
  const fade = ghost.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.96)' }],
    { duration: EXIT_MS, easing: EASE_OUT_OF_VIEW, fill: 'forwards' },
  )
  const remove = () => ghost.remove()
  fade.finished.then(remove, remove)
}

/**
 * Animates the direct children of `containerRef` that carry `data-flip-key` when
 * their order or membership changes. Call `capture()` right before the state
 * change; the move plays once `layout` changes. Captured positions include any
 * move still in flight, so a new change picks up from where items are.
 *
 * `ghostHostRef` (positioned) receives fading copies of removed items when the
 * container itself is gone, e.g. replaced by an empty state.
 */
export function useFlip(
  containerRef: RefObject<HTMLElement | null>,
  layout: string,
  ghostHostRef?: RefObject<HTMLElement | null>,
) {
  const snapshot = useRef<Snapshot | null>(null)

  const capture = useCallback(() => {
    const root = containerRef.current
    snapshot.current = new Map(
      root ? flipItems(root).map(element => [element.dataset.flipKey!, { element, rect: element.getBoundingClientRect() }]) : [],
    )
  }, [containerRef])

  useLayoutEffect(() => {
    const before = snapshot.current
    snapshot.current = null
    if (!before || reducedMotion()) return

    const root = containerRef.current
    const items = root ? flipItems(root) : []
    // Measure the settled layout, not the previous move's in-between frame. A fade-in
    // still running keeps going; its scale is centred, so centres stay comparable.
    items.forEach(element => element.getAnimations().forEach(animation => {
      if (animation.id === MOVE_ID) animation.cancel()
    }))

    const present = new Set<string>()
    for (const element of items) {
      const key = element.dataset.flipKey!
      present.add(key)
      const now = element.getBoundingClientRect()
      const previous = before.get(key)
      if (!previous) {
        element.animate(
          [{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }],
          { duration: ENTER_MS, delay: ENTER_DELAY_MS, easing: EASE, fill: 'backwards', id: ENTER_ID },
        )
        continue
      }
      const scale = scaleOf(element, now)
      const dx = (previous.rect.left + previous.rect.width / 2 - (now.left + now.width / 2)) / scale
      const dy = (previous.rect.top + previous.rect.height / 2 - (now.top + now.height / 2)) / scale
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
      element.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: MOVE_MS, easing: EASE, id: MOVE_ID },
      )
    }

    const host = root ?? ghostHostRef?.current
    if (!host) return
    for (const [key, { element, rect }] of before) {
      if (!present.has(key) && !element.isConnected) fadeOutGhost(host, element, rect)
    }
  }, [containerRef, ghostHostRef, layout])

  return capture
}
