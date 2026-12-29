import { EVENT_ID } from '../shared/model.ts'
import logo from './40c3/40C3_Logo_A.svg?raw'

/** Every event has its own badge. For the next Congress or GPN: add its logo here and its colours as `.event-<id>` in style.css,
 *  then change EVENT_ID and EVENT_END in shared/model.ts. Keep the old ones: people keep their old badges. */
export const EVENTS: Record<string, { name: string; logo: string }> = { '40c3': { name: '40C3', logo } }
export const EVENT = EVENTS[EVENT_ID]!

/** Rows of blocks in the colours of the event, full at the edge and thinning out. */
const ROWS = ['##########', '###.##.###', '#..#....##']
export const Blocks = () => <svg class="blocks" viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden="true" shape-rendering="crispEdges">
  {ROWS.flatMap((row, y) => [...row].map((c, x) => c === '#' && <rect class={`c${(x + y) % 5 + 1}`} x={x * 10} y={y * 6} width="10" height="6" />))}</svg>
