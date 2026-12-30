import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'

interface PeriodMenuProps {
  years: number[]
  value: string
  onChange: (value: string) => void
}

function label(value: string) {
  return value === 'recent' ? '近半年' : value + ' 年'
}

export default function PeriodMenu({ years, value, onChange }: PeriodMenuProps) {
  const id = useId()
  const container = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [above, setAbove] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const options = [...years.map(String), 'recent']
  const selected = Math.max(0, options.indexOf(value))

  function show() {
    const rect = button.current!.getBoundingClientRect()
    const below = innerHeight - rect.bottom
    setAbove(below < menu.current!.offsetHeight + 16 && rect.top > below)
    setHover(null)
    setOpen(true)
  }

  function dismiss() {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!open) return
    const current = menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
    current?.focus({ preventScroll: true })
    current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [open])

  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false)
    }
    function close() {
      setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close)
    }
  }, [open])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      dismiss()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    if (!open) return show()
    const items = [...menu.current!.querySelectorAll('button')]
    const index = items.findIndex((item) => item === document.activeElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (index + step + items.length) % items.length
    setHover(null)
    items[next].focus({ preventScroll: true })
    items[next].scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }

  return (
    <div
      className="tools"
      ref={container}
      onKeyDown={navigate}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        type="button"
        ref={button}
        className="period-trigger"
        value={value}
        aria-label={'日期范围，当前' + label(value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? dismiss() : show())}
      >
        <span key={value}>{label(value)}</span>
        <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <div
        ref={menu}
        id={id}
        role="menu"
        aria-label="日期范围"
        inert={!open}
        data-lenis-prevent=""
        className="period-menu"
        data-above={above}
        onPointerLeave={() => setHover(null)}
      >
        <div
          className="period-highlight"
          aria-hidden="true"
          style={{ transform: 'translateY(' + (hover ?? selected) * 100 + '%)' }}
        />
        {options.map((option, index) => (
          <button
            type="button"
            role="menuitemradio"
            tabIndex={-1}
            aria-checked={option === value}
            key={option}
            value={option}
            onPointerEnter={() => setHover(index)}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) setHover(index)
            }}
            onClick={() => {
              dismiss()
              if (value !== option) onChange(option)
            }}
          >
            {label(option)}
            {value === option && <Check size={14} strokeWidth={2} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  )
}
