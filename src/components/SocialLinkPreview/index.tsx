import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { FocusEvent, PointerEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from 'motion/react'

const PREVIEW_WIDTH = 224
const PREVIEW_HEIGHT = 140
const SCREENSHOT_VIEWPORT_WIDTH = 1280
const SCREENSHOT_VIEWPORT_HEIGHT = 800
const PREVIEW_GAP = 12
const VIEWPORT_MARGIN = 12
const OPEN_DELAY = 80
const CLOSE_DELAY = 140
// Coming back right after a preview closed reopens it without the hover delay.
const WARM_WINDOW = 300

// The project's shared morph spring: settles without overshoot.
const SLIDE = { type: 'spring', stiffness: 320, damping: 34 } as const
const APPEAR = { type: 'spring', bounce: 0, duration: 0.24 } as const
const DISAPPEAR = { duration: 0.14, ease: [0.4, 0, 1, 1] as [number, number, number, number] }

type Target = { href: string; name: string; anchor: HTMLAnchorElement }
type Placement = 'top' | 'bottom'

/*
 * One preview is shared by every social icon on the page. Moving between icons
 * slides it across instead of closing one and opening another.
 */
let current: Target | null = null
let previewElement: HTMLElement | null = null
let openTimer: ReturnType<typeof setTimeout> | null = null
let pendingOpenAnchor: HTMLAnchorElement | null = null
let closeTimer: ReturnType<typeof setTimeout> | null = null
let closedAt = 0
const listeners = new Set<() => void>()
const failedImages = new Set<string>()

function setTarget(next: Target | null) {
  if (current === next) return
  if (!next && current) closedAt = performance.now()
  current = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function clearOpenTimer() {
  if (openTimer !== null) clearTimeout(openTimer)
  openTimer = null
  pendingOpenAnchor = null
}

function keepPreview() {
  if (closeTimer !== null) clearTimeout(closeTimer)
  closeTimer = null
}

function showPreview(target: Target, delay = OPEN_DELAY) {
  keepPreview()
  clearOpenTimer()
  if (current || delay === 0 || performance.now() - closedAt < WARM_WINDOW) {
    setTarget(target)
    return
  }
  pendingOpenAnchor = target.anchor
  openTimer = setTimeout(() => {
    openTimer = null
    pendingOpenAnchor = null
    if (!target.anchor.isConnected) return
    setTarget(target)
  }, delay)
}

function hidePreview() {
  clearOpenTimer()
  keepPreview()
  closeTimer = setTimeout(() => {
    closeTimer = null
    setTarget(null)
  }, CLOSE_DELAY)
}

function isInside(element: Element | null | undefined, target: EventTarget | null) {
  return target instanceof Node && Boolean(element?.contains(target))
}

function getPreviewImageUrl(url: string) {
  const params = new URLSearchParams({
    url,
    screenshot: 'true',
    meta: 'false',
    embed: 'screenshot.url',
    colorScheme: 'dark',
    'viewport.isMobile': 'false',
    'viewport.deviceScaleFactor': '1',
    'viewport.width': String(SCREENSHOT_VIEWPORT_WIDTH),
    'viewport.height': String(SCREENSHOT_VIEWPORT_HEIGHT),
  })

  return `https://api.microlink.io/?${params.toString()}`
}

function placeBeside(anchor: HTMLElement) {
  const rect = anchor.getBoundingClientRect()
  const placement: Placement = rect.top - PREVIEW_GAP >= PREVIEW_HEIGHT + VIEWPORT_MARGIN ? 'top' : 'bottom'
  const desiredLeft = rect.left + rect.width / 2 - PREVIEW_WIDTH / 2
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - PREVIEW_WIDTH - VIEWPORT_MARGIN)
  const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - PREVIEW_HEIGHT - VIEWPORT_MARGIN)
  return {
    placement,
    left: Math.min(Math.max(desiredLeft, VIEWPORT_MARGIN), maxLeft),
    top: placement === 'top'
      ? Math.max(VIEWPORT_MARGIN, rect.top - PREVIEW_HEIGHT - PREVIEW_GAP)
      : Math.min(maxTop, rect.bottom + PREVIEW_GAP),
  }
}

type SocialLinkPreviewProps = {
  children: ReactNode
  className?: string
  href: string
  name: string
}

export function SocialLinkPreview({ children, className, href, name }: SocialLinkPreviewProps) {
  const anchorRef = useRef<HTMLAnchorElement>(null)

  const target = useCallback(
    (): Target | null => anchorRef.current && { href, name, anchor: anchorRef.current },
    [href, name],
  )

  // An icon that unmounts (the menu closing, say) takes its preview with it.
  useEffect(() => {
    const anchor = anchorRef.current
    return () => {
      if (!anchor) return
      if (pendingOpenAnchor === anchor) clearOpenTimer()
      if (current && current.anchor === anchor) {
        clearOpenTimer()
        keepPreview()
        setTarget(null)
      }
    }
  }, [])

  return (
    <a
      ref={anchorRef}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name}
      className={className}
      onPointerEnter={(event: PointerEvent<HTMLAnchorElement>) => {
        if (event.pointerType === 'touch') return
        const next = target()
        if (next) showPreview(next)
      }}
      onPointerLeave={hidePreview}
      onFocus={() => {
        const next = target()
        if (next) showPreview(next, 0)
      }}
      onBlur={(event: FocusEvent<HTMLAnchorElement>) => {
        if (!isInside(previewElement, event.relatedTarget)) hidePreview()
      }}
    >
      {children}
    </a>
  )
}

function PreviewPage({ href, name }: { href: string; name: string }) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(() => failedImages.has(href))

  return (
    <>
      <span className="social-link-preview__fallback" aria-hidden="true">
        <strong>{name}</strong>
        <small>Open profile</small>
      </span>
      {!failed && (
        <img
          src={getPreviewImageUrl(href)}
          width={PREVIEW_WIDTH}
          height={PREVIEW_HEIGHT}
          alt=""
          className="social-link-preview__image"
          data-loaded={loaded || undefined}
          onLoad={() => setLoaded(true)}
          onError={() => {
            failedImages.add(href)
            setFailed(true)
          }}
        />
      )}
    </>
  )
}

/** Renders the shared preview. Mount once. */
export function SocialLinkPreviewHost() {
  const target = useSyncExternalStore(subscribe, () => current, () => null)
  const reducedMotion = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const [placement, setPlacement] = useState<Placement>('top')
  const shownRef = useRef(false)

  const place = useCallback((slide: boolean) => {
    if (!current) return
    const next = placeBeside(current.anchor)
    setPlacement(next.placement)
    if (slide) {
      animate(x, next.left, SLIDE)
      animate(y, next.top, SLIDE)
    } else {
      x.jump(next.left)
      y.jump(next.top)
    }
  }, [x, y])

  useLayoutEffect(() => {
    if (!target) {
      shownRef.current = false
      return
    }
    // A preview that is already showing slides to the new icon.
    place(shownRef.current && !reducedMotion)
    shownRef.current = true
  }, [place, reducedMotion, target])

  useEffect(() => {
    if (!target) return
    const follow = () => place(false)
    window.addEventListener('resize', follow)
    window.addEventListener('scroll', follow, true)
    return () => {
      window.removeEventListener('resize', follow)
      window.removeEventListener('scroll', follow, true)
    }
  }, [place, target])

  if (typeof document === 'undefined') return null

  const offset = placement === 'top' ? 8 : -8

  return createPortal(
    <AnimatePresence>
      {target && (
        <motion.div key="social-link-preview" className="social-link-preview-position" style={{ x, y }}>
          <motion.a
            ref={(element: HTMLAnchorElement | null) => { previewElement = element }}
            href={target.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`打开 ${target.name} 主页预览`}
            className="social-link-preview"
            style={{ transformOrigin: placement === 'top' ? '50% 100%' : '50% 0%' }}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: offset, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0, transition: { duration: 0.12 } } : { opacity: 0, y: offset / 2, scale: 0.97, transition: DISAPPEAR }}
            transition={reducedMotion ? { duration: 0.15 } : APPEAR}
            onPointerEnter={keepPreview}
            onPointerLeave={hidePreview}
            onFocus={keepPreview}
            onBlur={(event: FocusEvent<HTMLAnchorElement>) => {
              if (!isInside(current?.anchor, event.relatedTarget)) hidePreview()
            }}
          >
            <span className="social-link-preview__media">
              <AnimatePresence initial={false}>
                <motion.span
                  key={target.href}
                  className="social-link-preview__page"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.16 }}
                >
                  <PreviewPage href={target.href} name={target.name} />
                </motion.span>
              </AnimatePresence>
            </span>
          </motion.a>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
