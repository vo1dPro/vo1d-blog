import type Lenis from 'lenis'
import { animate } from 'motion'

/*
 * Every in-page jump (menu links, hero buttons, the corner logo, the book index)
 * goes through here, so they all travel with one curve and one sense of speed.
 */

let pageScroller: Lenis | null = null

/** Registered by SmoothScroll while Lenis drives the page. */
export function setPageScroller(lenis: Lenis | null) {
  pageScroller = lenis
}

// Starts moving at once and settles gently, like the project's cubic-bezier(.22,1,.36,1).
const easeOut = (t: number) => 1 - (1 - t) ** 4
// Short hops stay quick; crossing the whole page takes a little longer, never over 1.1s.
const durationFor = (distance: number) => Math.min(1.1, 0.45 + distance / 6000)
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const isLocked = () => document.documentElement.hasAttribute('data-page-scroll-locked')

type Align = 'start' | 'nearest'

function resolve(target: string | Element) {
  if (typeof target !== 'string') return target
  return target.startsWith('#') ? document.getElementById(decodeURIComponent(target.slice(1))) : document.querySelector(target)
}

/** The page offset that brings `node` into view, or null when it already is (for `nearest`). */
function pageTop(node: Element, align: Align) {
  const rect = node.getBoundingClientRect()
  const margin = Number.parseFloat(getComputedStyle(node).scrollMarginTop) || 0
  const current = window.scrollY
  if (align === 'start') return rect.top + current - margin
  const gap = 24
  if (rect.top >= gap && rect.bottom <= window.innerHeight - gap) return null
  // Taller than the window, or above it: line up the top. Otherwise show its bottom.
  if (rect.top < gap || rect.height > window.innerHeight - gap * 2) return rect.top + current - gap
  return rect.bottom + current - window.innerHeight + gap
}

/**
 * Scrolls the page to `target` (an element, `#id` or selector). While a dialog or
 * the menu holds the scroll lock, the jump waits for it to be released.
 */
export function scrollToSection(target: string | Element, { align = 'start' as Align, immediate = false } = {}) {
  const node = resolve(target)
  if (!node) return false

  if (isLocked()) {
    const resume = () => {
      if (isLocked()) return
      window.removeEventListener('page-scroll-lock-change', resume)
      scrollToSection(node, { align, immediate })
    }
    window.addEventListener('page-scroll-lock-change', resume)
    return true
  }

  const top = pageTop(node, align)
  if (top === null) return true
  const instant = immediate || reducedMotion()
  if (pageScroller && !instant) {
    pageScroller.scrollTo(top, { duration: durationFor(Math.abs(top - window.scrollY)), easing: easeOut })
  } else if (pageScroller) {
    pageScroller.scrollTo(top, { immediate: true })
  } else {
    window.scrollTo({ top, behavior: 'instant' })
  }
  return true
}

/** Scrolls a nested scroller (not the page) with the same curve. */
export function scrollContainerTo(container: HTMLElement, top: number) {
  const max = container.scrollHeight - container.clientHeight
  const to = Math.max(0, Math.min(max, top))
  const from = container.scrollTop
  if (Math.abs(to - from) < 1) return
  if (reducedMotion()) {
    container.scrollTop = to
    return
  }
  animate(from, to, {
    duration: durationFor(Math.abs(to - from)),
    ease: easeOut,
    onUpdate: value => { container.scrollTop = value },
  })
}

/** Handles same-page `#hash` links: they jump smoothly instead of snapping. */
export function handleHashLinkClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const link = event.composedPath().find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement && Boolean(node.href))
  if (!link || (link.target && link.target !== '_self')) return
  const url = new URL(link.href)
  if (!url.hash || url.origin !== window.location.origin || url.pathname !== window.location.pathname) return
  const node = resolve(url.hash)
  if (!node) return
  event.preventDefault()
  // Keep the address shareable without adding a history entry per jump.
  history.replaceState(history.state, '', url.hash)
  scrollToSection(node)
}
