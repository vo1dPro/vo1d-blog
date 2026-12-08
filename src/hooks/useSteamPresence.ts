import { useEffect, useState } from 'react'
import { getGamePresence } from '@/services/games/presence'
import type { GamePresence } from '@/services/games/presence'

export function useSteamPresence() {
  const [presence, setPresence] = useState<GamePresence | null>(null)
  const [expiresAtLocal, setExpiresAtLocal] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [expired, setExpired] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let disposed = false
    let timer: number | undefined
    let controller: AbortController | undefined
    let pending = false
    async function update() {
      if (pending || disposed) return
      if (document.hidden) {
        timer = window.setTimeout(update, 30_000)
        return
      }
      pending = true
      setLoading(true)
      let delay = 30_000
      controller = new AbortController()
      const timeout = window.setTimeout(() => controller?.abort(), 20_000)
      try {
        const body = await getGamePresence(controller.signal)
        const receivedAt = Date.now()
        const updatedAtMs = Date.parse(body.updatedAt)
        const expiresAtMs = Date.parse(body.expiresAt)
        const serverTtlMs =
          Number.isFinite(updatedAtMs) && Number.isFinite(expiresAtMs)
            ? Math.max(0, expiresAtMs - updatedAtMs)
            : body.refreshAfterMs
        const elapsed = Number.isFinite(updatedAtMs) ? receivedAt - updatedAtMs : 0
        // Fall back to server-relative durations when client and server clocks diverge.
        const clockSkewed =
          !Number.isFinite(updatedAtMs) || elapsed < -5_000 || elapsed >= body.refreshAfterMs
        const remainingRefresh = clockSkewed
          ? body.refreshAfterMs
          : body.refreshAfterMs - Math.max(0, elapsed)
        const remainingTtl = clockSkewed
          ? serverTtlMs
          : Math.max(0, serverTtlMs - Math.max(0, elapsed))
        if (!disposed) {
          setPresence(body)
          setExpiresAtLocal(receivedAt + remainingTtl)
          setExpired(remainingTtl <= 0)
        }
        delay = Math.max(5_000, Math.min(remainingRefresh, 180_000))
      } catch {
        if (!disposed) {
          setPresence(null)
          setExpiresAtLocal(null)
          setExpired(true)
        }
      } finally {
        window.clearTimeout(timeout)
        pending = false
        if (!disposed) {
          setLoading(false)
          timer = window.setTimeout(update, delay)
        }
      }
    }
    function visibilityChanged() {
      if (document.hidden || pending) return
      window.clearTimeout(timer)
      void update()
    }
    void update()
    document.addEventListener('visibilitychange', visibilityChanged)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      controller?.abort()
      document.removeEventListener('visibilitychange', visibilityChanged)
    }
  }, [revision])

  useEffect(() => {
    if (!presence || expiresAtLocal === null) return
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, expiresAtLocal - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [presence, expiresAtLocal])

  return {
    presence,
    loading,
    expired,
    refresh: () => setRevision((value) => value + 1),
  }
}
