import { useEffect } from 'react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { handleHashLinkClick, setPageScroller } from '@/lib/scroll-to'

gsap.registerPlugin(ScrollTrigger)

export function SmoothScroll() {
  useEffect(() => {
    const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let lenis: Lenis | null = null
    let ticker: ((time: number) => void) | null = null

    const syncScrollLock = () => {
      if (document.documentElement.hasAttribute('data-page-scroll-locked')) lenis?.stop()
      else lenis?.start()
    }

    const destroyLenis = () => {
      if (ticker) {
        gsap.ticker.remove(ticker)
        ticker = null
      }
      lenis?.destroy()
      lenis = null
      setPageScroller(null)
    }

    const setupLenis = () => {
      destroyLenis()
      if (reduceMotionQuery.matches) return

      lenis = new Lenis({
        autoRaf: false,
        // Hash links are handled by scroll-to, which also covers reduced motion and the scroll lock.
        anchors: false,
        lerp: 0.075,
        smoothWheel: true,
        // Let nested lists scroll locally, then hand scrolling back to the page at their edges.
        allowNestedScroll: true,
        wheelMultiplier: 0.9,
      })
      lenis.on('scroll', ScrollTrigger.update)
      setPageScroller(lenis)
      syncScrollLock()

      ticker = (time: number) => {
        lenis?.raf(time * 1000)
      }
      gsap.ticker.add(ticker)
      gsap.ticker.lagSmoothing(0)
    }

    const refreshScrollTriggers = () => ScrollTrigger.refresh()

    setupLenis()
    document.addEventListener('click', handleHashLinkClick)
    window.addEventListener('page-scroll-lock-change', syncScrollLock)
    reduceMotionQuery.addEventListener('change', setupLenis)
    window.addEventListener('load', refreshScrollTriggers, { once: true })

    return () => {
      document.removeEventListener('click', handleHashLinkClick)
      window.removeEventListener('page-scroll-lock-change', syncScrollLock)
      reduceMotionQuery.removeEventListener('change', setupLenis)
      window.removeEventListener('load', refreshScrollTriggers)
      destroyLenis()
    }
  }, [])

  return null
}
