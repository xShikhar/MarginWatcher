import { memo, useEffect, useRef, useState } from 'react'
import './marks.css'

const callbacks = new WeakMap<Element, (inside: boolean) => void>()
let watcher: IntersectionObserver | undefined
export const CompanyMark = memo(function CompanyMark({
  symbol,
  isin,
  large = false,
}: {
  symbol: string
  isin: string
  large?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [visible, show] = useState(large)
  useEffect(() => {
    const el = ref.current
    if (!el || large) return
    if (!('IntersectionObserver' in window)) {
      show(true)
      return
    }
    watcher ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting)
      },
      { rootMargin: '40px' },
    )
    callbacks.set(el, show)
    watcher.observe(el)
    return () => {
      watcher?.unobserve(el)
      callbacks.delete(el)
    }
  }, [large])
  const tint = Array.from(symbol).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 7, 0)
  return (
    <span aria-hidden="true" className={'coMark cm' + tint + (large ? ' cmHero' : '')} ref={ref}>
      {symbol.slice(0, 2)}
      {visible && /^IN[A-Z0-9]{9}[0-9]$/.test(isin) && (
        <img
          key={isin}
          alt=""
          width={large ? 44 : 24}
          height={large ? 44 : 24}
          decoding="async"
          loading={large ? 'eager' : 'lazy'}
          src={'/api/v1/mark/' + isin}
          onLoad={(e) => e.currentTarget.classList.add('ready')}
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
    </span>
  )
})
