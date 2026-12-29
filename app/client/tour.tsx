import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from './i18n.ts'

const STEPS = [['.now-bar', 'tour_1'], ['.now-bar .tab', 'tour_2'], ['.street', 'tour_3'], ['nav .to-areas', 'tour_4'], ['nav .to-me', 'tour_5']] as const
type Spot = { x: number; y: number; w: number; h: number }

/** Everything dark but one thing, with a bubble that points at it. */
export function Tour({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), [i, setI] = useState(0), [at, setAt] = useState<Spot | null>(null), [sel, key] = STEPS[i]!, last = i === STEPS.length - 1
  useEffect(() => { ref.current!.showModal() }, [])
  useLayoutEffect(() => {
    const target = document.querySelector(sel)
    const look = () => {
      const r = target?.getBoundingClientRect()
      if (!r) return
      const pad = 6, x = Math.max(3, r.x - pad), y = Math.max(3, r.y - pad)
      setAt({ x, y, w: Math.min(innerWidth - 3, r.right + pad) - x, h: Math.min(innerHeight - 3, r.bottom + pad) - y })
    }
    target?.scrollIntoView({ block: 'nearest' })
    look()
    const watch = new ResizeObserver(look)
    watch.observe(document.documentElement)
    if (target) watch.observe(target)
    addEventListener('resize', look)
    return () => { watch.disconnect(); removeEventListener('resize', look) }
  }, [sel])
  const width = Math.min(340, innerWidth - 32), mid = at ? at.x + at.w / 2 : 0, x = Math.min(Math.max(16, mid - width / 2), innerWidth - width - 16)
  const above = at ? at.y > innerHeight - at.y - at.h : false
  return <dialog ref={ref} class="tour" aria-labelledby={id} onClose={onClose}>
    {at && <><i class="hole" style={{ left: at.x + 'px', top: at.y + 'px', width: at.w + 'px', height: at.h + 'px' }} />
      <div class={above ? 'bubble above' : 'bubble'} aria-live="polite" style={{ left: x + 'px', width: width + 'px', top: above ? 'auto' : at.y + at.h + 18 + 'px', bottom: above ? innerHeight - at.y + 18 + 'px' : 'auto', '--tail': Math.min(Math.max(8, mid - x - 13), width - 34) + 'px' }}>
        <h2 id={id}>{t(key)}</h2><p>{t(`${key}_text`)}</p>
        <div><span role="img" aria-label={`${i + 1}/${STEPS.length}`}>{STEPS.map((_, k) => <i class={k <= i ? 'on' : ''} />)}</span>
          {!last && <button class="plain" onClick={() => ref.current!.close()}>{t('tour_skip')}</button>}
          <button class="primary" autofocus onClick={() => last ? ref.current!.close() : setI(i + 1)}>{t(last ? 'tour_done' : 'tour_next')}</button></div>
      </div></>}
  </dialog>
}
