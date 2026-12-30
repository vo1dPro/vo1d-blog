import React, { useEffect, useState, useRef, useLayoutEffect } from 'react'
import { request } from '@/services/client'
import TokenTicker from './TokenTicker'
import PeriodMenu from './PeriodMenu'
import { usePeriodMotion } from './periodMotion'
import './activity.css'

type Entry =
  | { title: string; date: string }
  | {
      title: string
      at: string
      sha: string
      repo: string
      links: Partial<Record<'github' | 'gitee', string>>
    }
type Day = { key: string; commits: Entry[]; month: number; number: number; dow: number; future: boolean }
type Selection = { day: Day; anchor: HTMLButtonElement; locked: boolean }
type ResponseData = { tokens: number | null; commits: Entry[]; status: string[] }
const platforms = { github: 'GitHub', gitee: 'Gitee' }
const today = new Date(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10))
const year = today.getUTCFullYear()
const dayKey = (d: Date) => d.toISOString().slice(0, 10)
const label = (d: Day) => d.month + 1 + ' 月 ' + d.number + ' 日'
// Match the server's UTC+8 calendar, including after midnight.
const zoneOffset = 8 * 60 * 60 * 1000
const currentDay = () => dayKey(new Date(Date.now() + zoneOffset))
function useMobileDay(small: boolean) {
  const [day, setDay] = useState(currentDay)
  useEffect(() => {
    if (!small) return
    let timer: number
    function update() {
      clearTimeout(timer)
      const next = currentDay()
      setDay(next)
      const midnight = Date.parse(next) + 86400000 - zoneOffset
      timer = setTimeout(update, midnight - Date.now() + 100)
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [small])
  return small ? day : null
}
function dateRange(period: string, mobileDay: string | null): [Date, Date] {
  if (mobileDay) {
    const date = new Date(mobileDay)
    const y = date.getUTCFullYear(),
      m = date.getUTCMonth()
    // Anchor both ends to month boundaries to avoid overflow on the 29th–31st.
    return [new Date(Date.UTC(y, m - 5, 1)), new Date(Date.UTC(y, m + 1, 0))]
  }
  if (period === 'recent') {
    const start = new Date(today)
    start.setUTCMonth(start.getUTCMonth() - 6)
    return [start, today]
  }
  return [new Date(Date.UTC(+period, 0, 1)), new Date(Date.UTC(+period, 11, 31))]
}
function calendar(period: string, mobileDay: string | null, records: Entry[]) {
  const [start, end] = dateRange(period, mobileDay)
  const lastDay = mobileDay ?? currentDay()
  const byDate = new Map<string, Entry[]>()
  // The snapshot already merges mirror links into one record per commit.
  for (const c of records) {
    const date = 'date' in c ? c.date : c.at.slice(0, 10)
    if (!byDate.has(date)) byDate.set(date, [])
    byDate.get(date)!.push(c)
  }
  const result: Day[] = []
  for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
    const date = new Date(t),
      key = dayKey(date)
    const future = key > lastDay
    const commits = future ? [] : (byDate.get(key) ?? [])
    result.push({
      key,
      commits,
      month: date.getUTCMonth(),
      number: date.getUTCDate(),
      dow: date.getUTCDay(),
      future,
    })
  }
  return result
}
function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
    out: 'M6 18 18 6M6 6h12v12',
    close: 'm6 6 12 12 M6 18 18 6',
    repo: 'M5 18V5a2 2 0 0 1 2-2h12v14H7a2 2 0 1 0 0 4h12v-4M9 3v7l2-2 2 2V3',
    prev: 'M15 6l-6 6 6 6',
    next: 'M9 6l6 6-6 6',
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
function Level({ count }: { count: number }) {
  return (
    <span
      className={
        'tone t' + (count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : count <= 8 ? 4 : 5)
      }
    />
  )
}
function Popup({
  day,
  anchor,
  locked,
  small,
  close,
  keep,
  leave,
  move,
  canMove,
}: Selection & {
  small: boolean
  close: () => void
  keep: () => void
  leave: () => void
  move: (step: number) => void
  canMove: (step: number) => Day | undefined
}) {
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const items = day.commits
  useLayoutEffect(() => {
    list.current?.scrollTo(0, 0)
    const node = box.current!
    if (!small) {
      const place = () => {
        const rect = anchor.getBoundingClientRect()
        const w = node.offsetWidth,
          h = node.offsetHeight
        const left = rect.left > innerWidth / 2
        const x = left ? rect.left - w - 10 : rect.right + 10
        const mid = rect.top + rect.height / 2
        const y = Math.max(10, Math.min(mid - h / 2, innerHeight - h - 10))
        node.style.left = Math.max(10, Math.min(x, innerWidth - w - 10)) + 'px'
        node.style.top = y + 'px'
        node.style.setProperty('--stem', Math.max(19, Math.min(mid - y, h - 19)) + 'px')
        node.dataset.side = left ? 'left' : 'right'
      }
      place()
      window.addEventListener('resize', place)
      window.addEventListener('scroll', place)
      return () => {
        window.removeEventListener('resize', place)
        window.removeEventListener('scroll', place)
      }
    }
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [day.key, anchor, small, locked])
  function trap(e: React.KeyboardEvent) {
    if (e.key !== 'Tab' || !locked) return
    const buttons = [...box.current!.querySelectorAll<HTMLElement>('a,button:not(:disabled)')]
    if (e.shiftKey && document.activeElement === buttons[0]) {
      e.preventDefault()
      buttons.at(-1)?.focus()
    }
    if (!e.shiftKey && document.activeElement === buttons.at(-1)) {
      e.preventDefault()
      buttons[0].focus()
    }
  }
  return (
    <>
      {small && <div className="shade" onClick={close} />}
      <div
        ref={box}
        className={'popover' + (locked ? ' fixed' : '')}
        role="dialog"
        aria-label={label(day) + '的提交'}
        aria-modal={small}
        onKeyDown={trap}
        onPointerEnter={keep}
        onPointerLeave={leave}
        onFocus={keep}
      >
        <div className="popHead">
          <div>
            <strong>{label(day)}</strong> <span>{items.length} 次提交</span>
          </div>
          <div className="popActions">
            {locked &&
              [-1, 1].map((step) => (
                <button
                  key={step}
                  aria-label={step < 0 ? '上一活跃日' : '下一活跃日'}
                  disabled={!canMove(step)}
                  onClick={() => move(step)}
                >
                  <Icon name={step < 0 ? 'prev' : 'next'} />
                </button>
              ))}
            <button className="close" onClick={close} aria-label="关闭">
              <Icon name="close" />
            </button>
          </div>
        </div>
        <div className="list" data-lenis-prevent="" ref={list} key={day.key}>
          {!items.length && <div className="empty">当天没有提交</div>}
          {items.map((c, index) => {
            if (!('links' in c))
              return (
                <div className="entry restricted" key={index}>
                  <Icon name="lock" size={14} />
                  <span className="message">{c.title}</span>
                </div>
              )
            const links = Object.entries(c.links)
            return (
              <div className="entry" key={c.sha}>
                <div className="meta">
                  <Icon name="repo" size={14} />
                  <span>{c.repo}</span>
                  <time>{c.at.slice(11, 16)}</time>
                </div>
                <a className="message" href={links[0][1]} target="_blank" rel="noopener noreferrer">
                  {c.title}
                </a>
                <div className="targets">
                  <code>{c.sha.slice(0, 7)}</code>
                  {links.map(([site, url]) => (
                    <a
                      key={site}
                      title={site === 'gitee' ? '在 Gitee 查看提交' : '在 GitHub 查看提交'}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {platforms[site as keyof typeof platforms]} <Icon name="out" size={13} />
                    </a>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}

function CalendarGrid({
  period,
  small,
  mobileDay,
  records,
  notice,
}: {
  period: string
  small: boolean
  mobileDay: string | null
  records: Entry[]
  notice: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const days = React.useMemo(() => calendar(period, mobileDay, records), [period, mobileDay, records])
  const active = days.filter((d) => d.commits.length)
  const [selection, setSelected] = useState<Selection | null>(null)
  const selected = React.useMemo(
    () => selection && { ...selection, day: days.find((d) => d.key === selection.day.key)! },
    [selection, days],
  )
  const [tabDay, setTabDay] = useState(active.at(-1)?.key ?? days[0].key)
  const timer = useRef<number | undefined>(undefined)
  const hoveredTile = useRef<HTMLButtonElement | null>(null)
  const locked = !!selected?.locked
  const stop = () => clearTimeout(timer.current)
  const close = React.useCallback(() => {
    clearTimeout(timer.current)
    setSelected(null)
  }, [])
  const leave = () => {
    stop()
    if (!locked) timer.current = setTimeout(() => setSelected(null), 230)
  }
  const open = (day: Day, anchor: HTMLButtonElement, pin: boolean) => {
    stop()
    if (!pin && (small || locked)) return
    if (pin) {
      setTabDay(day.key)
      setSelected(locked && day === selected.day ? null : { day, anchor, locked: true })
    } else if (day !== selected?.day) {
      timer.current = setTimeout(() => setSelected({ day, anchor, locked: false }), selected ? 135 : 90)
    }
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!selected) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        selected.anchor.focus({ preventScroll: true })
        close()
      }
    }
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest('.popover,.tile,.shade')) close()
    }
    if (!locked) window.addEventListener('scroll', close)
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('scroll', close)
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
    }
  }, [selected, locked, close])
  const adjacent = (step: number) =>
    step < 0
      ? active.findLast((d) => d.key < selected!.day.key)
      : active.find((d) => d.key > selected!.day.key)
  function jump(d: Day | undefined, keyboard = false) {
    if (!d) return
    const node = ref.current!.querySelector<HTMLButtonElement>('[data-date="' + d.key + '"]')!
    setTabDay(d.key)
    if (keyboard) node.focus({ preventScroll: true })
    open(d, node, true)
    if (keyboard)
      requestAnimationFrame(() =>
        ref
          .current!.querySelector<HTMLButtonElement>('.popover a,.popover .close')
          ?.focus({ preventScroll: true }),
      )
  }
  function key(e: React.KeyboardEvent, d: Day) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      jump(d, true)
      return
    }
    const offset = ({ ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 } as Record<string, number>)[
      e.key
    ]
    if (!offset) return
    e.preventDefault()
    const to = days[days.indexOf(d) + offset]
    if (!to || to.future) return
    close()
    setTabDay(to.key)
    ref.current!.querySelector<HTMLButtonElement>('[data-date="' + to.key + '"]')?.focus()
  }
  function grid(group: Day[]) {
    const shift = group[0].dow,
      cols = Math.ceil((group.length + shift) / 7)
    const anchors = group
      .map((d, i) => ({ d, col: 1 + Math.floor((shift + i) / 7) }))
      .filter(({ d, col }) => d.number === 1 && cols - col >= 1)
    return (
      <div
        className={cols < 32 ? 'strip half' : 'strip'}
        style={{ '--cols': cols } as React.CSSProperties}
        key={group[0].key}
      >
        <div className="grid">
          {group.map((d, i) => (
            <button
              type="button"
              disabled={d.future}
              className={'tile' + (selected?.day === d ? ' current' : '')}
              key={d.key}
              data-date={d.key}
              data-count={d.commits.length}
              style={{ gridColumn: 1 + Math.floor((shift + i) / 7), gridRow: d.dow + 1 }}
              aria-label={label(d) + '，' + d.commits.length + ' 次提交'}
              aria-expanded={selected?.day === d}
              aria-haspopup="dialog"
              tabIndex={tabDay === d.key ? 0 : -1}
              onPointerMove={(e) => {
                // A closing menu can reveal a tile under a stationary pointer.
                if (e.pointerType === 'touch' || hoveredTile.current === e.currentTarget) return
                hoveredTile.current = e.currentTarget
                open(d, e.currentTarget, false)
              }}
              onPointerLeave={() => {
                hoveredTile.current = null
                leave()
              }}
              onClick={(e) => open(d, e.currentTarget, true)}
              onKeyDown={(e) => key(e, d)}
            >
              <Level count={d.commits.length} />
            </button>
          ))}
        </div>
        <div className="labels">
          {anchors.map(({ d, col }) => (
            <span key={d.key} style={{ gridColumn: col }}>
              {d.month + 1}月
            </span>
          ))}
        </div>
      </div>
    )
  }
  return (
    <div className="chart" ref={ref}>
      {grid(days)}
      <div className="bottom">
        {notice && <small role="status">{notice}</small>}
        <div className="legend">
          少{' '}
          {[0, 1, 2, 4, 6, 9].map((n) => (
            <Level key={n} count={n} />
          ))}{' '}
          多
        </div>
      </div>
      {selected && !locked && !selected.day.commits.length ? (
        <div
          className="quiet"
          style={{
            left: Math.max(
              85,
              Math.min(
                innerWidth - 85,
                selected.anchor.getBoundingClientRect().left + selected.anchor.offsetWidth / 2,
              ),
            ),
            top: selected.anchor.getBoundingClientRect().top - 8,
          }}
        >
          {label(selected.day)} · 暂无提交
        </div>
      ) : (
        selected && (
          <Popup
            {...selected}
            small={small}
            close={close}
            keep={stop}
            leave={leave}
            canMove={adjacent}
            move={(step) => jump(adjacent(step))}
          />
        )
      )}
    </div>
  )
}

const empty: Entry[] = []
export default function CodeActivity({ dark }: { dark: boolean }) {
  const [period, range] = useState(String(year))
  const { layout, prepare } = usePeriodMotion(period)
  const [small, narrow] = useState(innerWidth < 740)
  const [data, setData] = useState<ResponseData>()
  const [error, setError] = useState(false)
  const mobileDay = useMobileDay(small)
  useEffect(() => {
    const resize = () => narrow(innerWidth < 740)
    addEventListener('resize', resize)
    const controller = new AbortController()
    let timer: number
    async function update() {
      let delay = 300000
      try {
        const response = await request<ResponseData>('/activity', controller.signal)
        if (controller.signal.aborted) return
        if (!Array.isArray(response.commits) || !Array.isArray(response.status)) throw Error()
        setData(response)
        setError(false)
        if (response.status.includes('loading')) delay = 10000
      } catch {
        if (controller.signal.aborted) return
        setError(true)
        delay = 30000
      }
      timer = window.setTimeout(update, delay)
    }
    void update()
    return () => {
      controller.abort()
      clearTimeout(timer)
      removeEventListener('resize', resize)
    }
  }, [])
  const records = data?.commits ?? empty
  const years = React.useMemo(
    () =>
      Array.from(
        new Set([year, year - 1, ...records.map((c) => Number(('date' in c ? c.date : c.at).slice(0, 4)))]),
      )
        .filter((y) => y <= year && y >= 1970)
        .sort((a, b) => b - a),
    [records],
  )
  const notice =
    error || data?.status.includes('stale')
      ? '同步暂不可用'
      : !data || data.status.includes('loading')
        ? '同步中…'
        : data.status.includes('partial')
          ? '部分仓库暂不可用'
          : data.status.every((s) => s === 'public')
            ? '仅公开仓库'
            : data.status.includes('public')
              ? '部分平台仅公开仓库'
              : !records.length
                ? '暂无提交'
                : ''
  return (
    <div id="code-activity" className={dark ? 'dark' : 'light'} role="region" aria-label="Code Activity">
      <div data-color="mono" className="activity-layout" ref={layout}>
        {!small && (
          <PeriodMenu
            years={years}
            value={period}
            onChange={(next) => {
              prepare(next)
              range(next)
            }}
          />
        )}
        <div className="summary">
          <div>
            <b className="activity-title">Code Activity</b>
            <TokenTicker total={error && !data ? null : data?.tokens} />
          </div>
        </div>
        <CalendarGrid
          key={mobileDay?.slice(0, 7) ?? period}
          mobileDay={mobileDay}
          small={small}
          period={period}
          records={records}
          notice={notice}
        />
      </div>
    </div>
  )
}
