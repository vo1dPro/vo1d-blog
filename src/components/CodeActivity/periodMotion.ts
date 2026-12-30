import { useLayoutEffect, useRef } from 'react'

// Half-speed column wave: 680 ms per cell, staggered over another 700 ms.
const duration = 680
const spread = 700
const easing = 'cubic-bezier(.38,0,.2,1)'
const edge = 'calc(var(--space) / 2)'
const inset = (amount: number) => `calc(var(--space) / 2 + (100% - var(--space)) * ${amount})`
const slot = (cell: HTMLElement) => cell.style.gridColumn + '/' + cell.style.gridRow
const tiles = (strip: HTMLElement) => [...strip.querySelectorAll<HTMLElement>('.tile:not([inert])')]
const months = (strip: HTMLElement) => [...strip.querySelectorAll<HTMLElement>('.labels span')]

function capture(strip: HTMLElement, forward: boolean) {
  const cells = new Map<string, { tile: HTMLElement; color: string; inset: string }>()
  for (const tile of tiles(strip)) {
    const style = getComputedStyle(tile.firstElementChild!)
    cells.set(slot(tile), { tile, color: style.backgroundColor, inset: style.top })
  }
  return {
    strip,
    forward,
    cells,
    columns: strip.style.getPropertyValue('--cols'),
    height: strip.getBoundingClientRect().height,
    labels: months(strip).map((label) => label.getBoundingClientRect().left),
  }
}

function playWave(strip: HTMLElement, before: ReturnType<typeof capture>) {
  const chart = strip.parentElement!
  const columns = strip.style.getPropertyValue('--cols')
  const resize = before.columns !== columns
  const animations: Animation[] = []
  const copies: HTMLElement[] = []
  const play = (el: HTMLElement, frames: Keyframe[], ms: number, delay = 0) => {
    animations.push(el.animate(frames, { duration: ms, delay, easing, fill: 'backwards' }))
  }
  function fadeOut(node: HTMLElement, parent: HTMLElement, ms: number) {
    const copy = node.cloneNode(true) as HTMLElement
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    copy.classList.add('outgoing')
    parent.append(copy)
    copies.push(copy)
    copy.style.opacity = '0'
    play(copy, [{ opacity: 1 }, { opacity: 0 }], ms)
  }

  const changes = tiles(strip).flatMap((tile) => {
    const previous = resize ? undefined : before.cells.get(slot(tile))
    before.cells.delete(slot(tile))
    const node = tile.firstElementChild as HTMLElement
    const style = getComputedStyle(node)
    if (previous?.color === style.backgroundColor && previous.inset === style.top) return []
    const position = (Number(tile.style.gridColumn) - 1) / (Number(columns) - 1)
    const delay = (before.forward ? position : 1 - position) * spread
    return [{ node, previous, color: style.backgroundColor, delay }]
  })
  chart.classList.add('changing-period')
  if (resize) {
    const height = strip.getBoundingClientRect().height
    fadeOut(before.strip, chart, 700)
    play(strip, [{ height: before.height + 'px' }, { height: height + 'px' }], duration + spread)
    play(strip.querySelector('.labels')!, [{ opacity: 0 }, { opacity: 1 }], duration, spread)
  } else {
    const grid = strip.querySelector<HTMLElement>('.grid')!
    for (const { tile } of before.cells.values()) fadeOut(tile, grid, 560)
    months(strip).forEach((label, i) => {
      const delta = before.labels[i] - label.getBoundingClientRect().left
      if (delta)
        play(label, [{ transform: 'translateX(' + delta + 'px)' }, { transform: 'none' }], duration + spread)
    })
  }
  for (const { node, previous, color, delay } of changes) {
    // Animate the painted bounds, not a scaled bitmap. The last inset is identical to resting CSS.
    if (previous) {
      play(
        node,
        [
          { inset: previous.inset, backgroundColor: previous.color },
          { inset: inset(0.08), offset: 0.41 },
          { inset: edge, backgroundColor: color },
        ],
        duration,
        delay,
      )
    } else {
      play(node, [{ inset: inset(0.11) }, { inset: edge }], duration, delay)
      play(node, [{ opacity: 0 }, { opacity: 1 }], duration * 0.72, delay)
    }
  }
  function finish() {
    chart.classList.remove('changing-period')
    copies.forEach((copy) => copy.remove())
  }
  void Promise.allSettled(animations.map((a) => a.finished)).then(finish)
  return () => {
    animations.forEach((a) => a.cancel())
    finish()
  }
}

export function usePeriodMotion(period: string) {
  const layout = useRef<HTMLDivElement>(null)
  const previous = useRef<ReturnType<typeof capture> | null>(null)
  function prepare(next: string) {
    const strip = layout.current?.querySelector<HTMLElement>('.chart > .strip')
    if (!strip || next === period || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rank = (key: string) => (key === 'recent' ? Infinity : Number(key))
    previous.current = capture(strip, rank(next) > rank(period))
  }
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = null
    const strip = layout.current?.querySelector<HTMLElement>('.chart > .strip')
    if (!strip || !before) return
    const cancel = playWave(strip, before)
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    window.addEventListener('resize', cancel)
    reduce.addEventListener('change', cancel)
    return () => {
      window.removeEventListener('resize', cancel)
      reduce.removeEventListener('change', cancel)
      cancel()
    }
  }, [period])
  return { layout, prepare }
}
