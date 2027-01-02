import { useEffect, useRef } from 'react'

const format = new Intl.NumberFormat('en-US').format
const durationMs = 5200
const otherAiTokens = 100_001_084
// Start from rest, build speed through the first third, then ease out to the exact total.
const curve = (t: number) => 1 - (1 - t) ** 3 * (1 + 3 * t)
export default function TokenTicker({ total: codexTokens }: { total: number | null | undefined }) {
  const total = codexTokens == null ? codexTokens : codexTokens + otherAiTokens
  const played = useRef(false)
  const number = useRef<HTMLElement>(null)
  useEffect(() => {
    if (total == null || !Number.isSafeInteger(total)) return
    const node = number.current!
    const target = total
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame: number, start: number | undefined
    if (played.current || reduce.matches || !window.IntersectionObserver) {
      node.textContent = format(target)
      played.current = true
      return
    }
    function finish() {
      observer?.disconnect()
      cancelAnimationFrame(frame)
      node.textContent = format(target)
      played.current = true
    }
    function tick(now: number) {
      start ??= now
      const t = (now - start) / durationMs
      if (t >= 1) return finish()
      node.textContent = format(Math.round(target * curve(t)))
      frame = requestAnimationFrame(tick)
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      observer.disconnect()
      played.current = true
      frame = requestAnimationFrame(tick)
    })
    observer.observe(node)
    reduce.addEventListener('change', finish)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      reduce.removeEventListener('change', finish)
    }
  }, [total])
  if (total === null) return <span className="token-total">Token 用量暂不可用</span>
  return (
    <span className="token-total" title="Codex 和其他 AI 的累计 Token 消耗量">
      <span className="type-prefix">累计</span>{' '}
      <span className="token-digits">
        <strong ref={number} aria-hidden="true" data-total={total}>
          {total === undefined ? '…' : '0'}
        </strong>
        <span className="token-sr">{total === undefined ? '读取中' : format(total)}</span>
      </span>{' '}
      Tokens
    </span>
  )
}
