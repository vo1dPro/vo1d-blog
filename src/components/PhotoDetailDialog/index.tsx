import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, motion, usePresence, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'

import type { Photo } from '@/types'
import { lockPageScroll } from '@/lib/scroll-lock'

interface PhotoDetailDialogProps {
  photo: Photo | null
  /** The thumbnail that was clicked. */
  origin: HTMLElement | null
  onClose: () => void
  onExitComplete: () => void
  returnFocusRef: RefObject<HTMLElement | null>
}

interface PhotoDetailDialogContentProps {
  photo: Photo
  /** The thumbnail the photo grows out of and returns to. */
  origin: HTMLElement | null
  onClose: (restoreFocusVisible: boolean) => void
  titleId: string
  descriptionId: string
  shouldReduceMotion: boolean
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function DetailPhotoImage({ photo }: { photo: Photo }) {
  const [displaySrc, setDisplaySrc] = useState(photo.thumbnailSrc)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    let decodeFailed = false
    const fullImage = new Image()
    const handleError = () => { if (!cancelled) setFailed(true) }

    const showFullImage = () => {
      if (!cancelled) {
        setDisplaySrc(photo.src)
        setFailed(false)
      }
    }

    const handleLoad = () => {
      if (decodeFailed) {
        showFullImage()
      }
    }

    fullImage.addEventListener('load', handleLoad, { once: true })
    fullImage.addEventListener('error', handleError, { once: true })
    fullImage.src = photo.src

    if (typeof fullImage.decode === 'function') {
      void fullImage.decode().then(showFullImage).catch(() => {
        decodeFailed = true
        if (fullImage.complete && fullImage.naturalWidth > 0) {
          showFullImage()
        } else {
          handleError()
        }
      })
    } else {
      decodeFailed = true
    }

    return () => {
      cancelled = true
      fullImage.removeEventListener('load', handleLoad)
      fullImage.removeEventListener('error', handleError)
    }
  }, [photo, attempt])

  if (failed) return <div role="status" className="flex h-full w-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
    <span>Image unavailable</span>
    <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1) }} className="rounded-md border border-border px-3 py-1.5">Retry image</button>
  </div>

  return (
    <img
      src={displaySrc}
      alt={photo.alt}
      width={720}
      height={480}
      decoding="async"
      onError={() => setFailed(true)}
      className="h-full w-full object-contain"
    />
  )
}

// Scale rests once it is within a pixel; the default threshold adds an invisible
// tail that keeps the page locked after the photo has visibly landed.
const SCALE_REST = { restDelta: 0.001, restSpeed: 0.05 }
function settle(spring: { type: 'spring'; stiffness: number; damping: number }) {
  return { ...spring, scaleX: { ...spring, ...SCALE_REST }, scaleY: { ...spring, ...SCALE_REST } }
}
// Same spring as the creation dialog's card morph, so every dialog grows alike.
const MORPH_SPRING = settle({ type: 'spring', stiffness: 320, damping: 34 })
// Dismissal settles a little faster than the opening.
const RETURN_SPRING = settle({ type: 'spring', stiffness: 400, damping: 40 })
const FADE_IN = { type: 'spring', bounce: 0, duration: 0.32 } as const
const FADE_OUT = { type: 'spring', bounce: 0, duration: 0.24 } as const
const PANEL_RADIUS = 24 // rounded-3xl
const THUMBNAIL_RADIUS = 12 // rounded-xl on the gallery card
const OPEN_CLIP = `inset(0px 0px 0px 0px round ${PANEL_RADIUS}px)`

type Morph = { x: number; y: number; scaleX: number; scaleY: number; clipPath: string }
type Playback = ReturnType<typeof animate>

/**
 * Where the panel must sit so its photo area exactly covers the thumbnail.
 * Measured from layout offsets, so it holds even while the panel is mid-animation.
 */
function morphToThumbnail(overlay: HTMLElement, panel: HTMLElement, media: HTMLElement, origin: HTMLElement | null): Morph | null {
  if (!origin?.isConnected) return null
  const from = origin.getBoundingClientRect()
  const onScreen = from.width > 0 && from.bottom > 0 && from.top < window.innerHeight
    && from.right > 0 && from.left < window.innerWidth
  if (!onScreen || media.offsetWidth === 0 || media.offsetHeight === 0) return null
  const overlayBox = overlay.getBoundingClientRect()
  const panelLeft = overlayBox.left + panel.offsetLeft - overlay.scrollLeft
  const panelTop = overlayBox.top + panel.offsetTop - overlay.scrollTop
  const mediaLeft = media.offsetLeft + panel.clientLeft
  const mediaTop = media.offsetTop + panel.clientTop
  const scaleX = from.width / media.offsetWidth
  const scaleY = from.height / media.offsetHeight
  const right = panel.offsetWidth - mediaLeft - media.offsetWidth
  const bottom = panel.offsetHeight - mediaTop - media.offsetHeight
  return {
    x: from.left - (panelLeft + mediaLeft * scaleX),
    y: from.top - (panelTop + mediaTop * scaleY),
    scaleX,
    scaleY,
    // Only the photo shows, with the thumbnail's corners once scaled down.
    clipPath: `inset(${mediaTop}px ${right}px ${bottom}px ${mediaLeft}px round ${THUMBNAIL_RADIUS / scaleX}px)`,
  }
}

function PhotoDetailDialogContent({
  photo,
  origin,
  onClose,
  titleId,
  descriptionId,
  shouldReduceMotion,
}: PhotoDetailDialogContentProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const playback = useRef<Playback[]>([])
  const morphed = useRef(false)
  const [isPresent, safeToRemove] = usePresence()

  useEffect(() => {
    const root = document.getElementById('root')
    const previousRootInert = root?.inert ?? false
    const previousRootAriaHidden = root?.getAttribute('aria-hidden') ?? null

    const unlockScroll = lockPageScroll()
    closeButtonRef.current?.focus({ preventScroll: true })

    if (root) {
      root.inert = true
      root.setAttribute('aria-hidden', 'true')
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose(true)
        return
      }

      if (event.key !== 'Tab' || !dialogRef.current) return

      const focusableElements = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      )
      const firstElement = focusableElements[0]
      const lastElement = focusableElements.at(-1)

      if (!firstElement || !lastElement) {
        event.preventDefault()
        dialogRef.current.focus()
        return
      }

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault()
        lastElement.focus()
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault()
        firstElement.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      unlockScroll()

      if (root) {
        root.inert = previousRootInert
        if (previousRootAriaHidden === null) {
          root.removeAttribute('aria-hidden')
        } else {
          root.setAttribute('aria-hidden', previousRootAriaHidden)
        }
      }
    }
  }, [onClose])

  // The panel stands in for the thumbnail while it is open.
  useLayoutEffect(() => {
    if (!origin) return
    origin.style.setProperty('visibility', 'hidden')
    return () => { origin.style.removeProperty('visibility') }
  }, [origin])

  // Opening grows the photo out of the thumbnail that was clicked; closing
  // shrinks it back from wherever it is, so either can interrupt the other.
  useLayoutEffect(() => {
    const overlay = overlayRef.current
    const panel = dialogRef.current
    const media = mediaRef.current
    if (!overlay || !panel || !media) return
    playback.current.forEach(animation => animation.stop())
    // The clip is a separate animation so that only the geometry decides when
    // the morph is over; a string value's spring keeps settling long after.
    const run = (shape: Playback, clip?: Playback) => {
      playback.current = clip ? [shape, clip] : [shape]
      return shape
    }

    if (isPresent) {
      if (shouldReduceMotion) {
        run(animate(panel, { opacity: [0, 1] }, { duration: 0.15 }))
        return
      }
      const from = morphed.current ? null : morphToThumbnail(overlay, panel, media, origin)
      let shape: Playback
      if (from) {
        // Paint the first frame at the thumbnail before the browser shows anything.
        panel.style.transform = `translate(${from.x}px, ${from.y}px) scale(${from.scaleX}, ${from.scaleY})`
        panel.style.clipPath = from.clipPath
        // The clip cuts the shadow anyway; it fades in once the clip is lifted.
        panel.style.boxShadow = 'none'
        morphed.current = true
        shape = run(
          animate(panel, { x: [from.x, 0], y: [from.y, 0], scaleX: [from.scaleX, 1], scaleY: [from.scaleY, 1] }, MORPH_SPRING),
          animate(panel, { clipPath: [from.clipPath, OPEN_CLIP] }, MORPH_SPRING),
        )
      } else if (morphed.current) {
        shape = run(
          animate(panel, { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 }, MORPH_SPRING),
          animate(panel, { clipPath: OPEN_CLIP }, MORPH_SPRING),
        )
      } else {
        shape = run(animate(panel, { opacity: [0, 1], y: [12, 0], scale: [0.97, 1] }, FADE_IN))
      }
      void shape.then(() => {
        if (playback.current[0] !== shape) return
        playback.current[1]?.stop()
        // The clip would also cut off the panel's shadow once it is fully open.
        panel.style.clipPath = 'none'
        panel.style.boxShadow = ''
      })
      return
    }

    const to = shouldReduceMotion ? null : morphToThumbnail(overlay, panel, media, origin)
    let shape: Playback
    if (to) {
      const { clipPath, ...geometry } = to
      if (panel.style.clipPath === 'none') panel.style.clipPath = OPEN_CLIP
      panel.style.boxShadow = 'none'
      shape = run(
        animate(panel, { ...geometry, opacity: 1 }, RETURN_SPRING),
        animate(panel, { clipPath }, RETURN_SPRING),
      )
    } else {
      shape = run(shouldReduceMotion
        ? animate(panel, { opacity: 0 }, { duration: 0.15 })
        : animate(panel, { opacity: 0, y: 12, scale: 0.97 }, FADE_OUT))
    }
    void shape.then(() => { if (playback.current[0] === shape) safeToRemove?.() })
  }, [isPresent, origin, safeToRemove, shouldReduceMotion])

  const chrome = shouldReduceMotion
    ? { duration: 0.15 }
    : { duration: 0.2, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto p-4 sm:p-8"
      data-lenis-prevent
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose(false)
        }
      }}
    >
      <motion.div
        aria-hidden="true"
        className="fixed inset-0 bg-black/60 backdrop-blur-md motion-reduce:backdrop-blur-none"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={chrome}
        onPointerDown={() => onClose(false)}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{ transformOrigin: '0 0' }}
        className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-card text-card-foreground shadow-2xl transition-shadow duration-200"
      >
        <div ref={mediaRef} className="relative aspect-[3/2] min-h-0 w-full shrink overflow-hidden bg-black/90">
          <DetailPhotoImage key={photo.id} photo={photo} />

          <motion.button
            ref={closeButtonRef}
            type="button"
            aria-label="Close photo details"
            onClick={(event) => onClose(event.detail === 0)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { ...chrome, delay: shouldReduceMotion ? 0 : 0.12 } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md transition-colors duration-150 hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/90 focus-visible:ring-offset-2 focus-visible:ring-offset-black/60 sm:right-4 sm:top-4"
          >
            <X size={20} aria-hidden="true" />
          </motion.button>
        </div>

        <div className="max-h-[40dvh] min-h-0 shrink-0 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          <h4 id={titleId} className="text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
            {photo.title}
          </h4>
          <p id={descriptionId} className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            {photo.description}
          </p>
        </div>
      </div>
    </div>
  )
}

export default function PhotoDetailDialog({
  photo,
  origin,
  onClose,
  onExitComplete,
  returnFocusRef,
}: PhotoDetailDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const shouldReduceMotion = useReducedMotion()
  const currentPhotoRef = useRef(photo)
  const restoreFocusFrameRef = useRef<number | null>(null)
  const restoreFocusVisibleRef = useRef(false)

  const handleClose = useCallback((restoreFocusVisible: boolean) => {
    restoreFocusVisibleRef.current = restoreFocusVisible
    onClose()
  }, [onClose])

  useEffect(() => {
    currentPhotoRef.current = photo
  }, [photo])

  useEffect(() => () => {
    if (restoreFocusFrameRef.current !== null) {
      window.cancelAnimationFrame(restoreFocusFrameRef.current)
    }
  }, [])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence
      onExitComplete={() => {
        if (currentPhotoRef.current) return

        const finishExit = () => {
          if (currentPhotoRef.current) return

          if (document.getElementById('root')?.inert) {
            restoreFocusFrameRef.current = window.requestAnimationFrame(finishExit)
            return
          }

          restoreFocusFrameRef.current = null
          onExitComplete()
          returnFocusRef.current?.focus({
            preventScroll: true,
            focusVisible: restoreFocusVisibleRef.current,
          })
        }

        restoreFocusFrameRef.current = window.requestAnimationFrame(finishExit)
      }}
    >
      {photo && (
        <PhotoDetailDialogContent
          key="photo-detail-dialog"
          photo={photo}
          origin={origin}
          onClose={handleClose}
          titleId={titleId}
          descriptionId={descriptionId}
          shouldReduceMotion={Boolean(shouldReduceMotion)}
        />
      )}
    </AnimatePresence>,
    document.body,
  )
}
