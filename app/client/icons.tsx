import ban from 'lucide-static/icons/ban.svg?raw'
import bell from 'lucide-static/icons/bell.svg?raw'
import alarm from 'lucide-static/icons/bell-ring.svg?raw'
import back from 'lucide-static/icons/chevron-left.svg?raw'
import next from 'lucide-static/icons/chevron-right.svg?raw'
import chart from 'lucide-static/icons/chart-column.svg?raw'
import flag from 'lucide-static/icons/flag.svg?raw'
import flame from 'lucide-static/icons/flame.svg?raw'
import gift from 'lucide-static/icons/gift.svg?raw'
import heart from 'lucide-static/icons/heart-pulse.svg?raw'
import key from 'lucide-static/icons/key-round.svg?raw'
import language from 'lucide-static/icons/languages.svg?raw'
import leave from 'lucide-static/icons/log-out.svg?raw'
import map from 'lucide-static/icons/map.svg?raw'
import minus from 'lucide-static/icons/minus.svg?raw'
import moon from 'lucide-static/icons/moon.svg?raw'
import palette from 'lucide-static/icons/palette.svg?raw'
import pencil from 'lucide-static/icons/pencil.svg?raw'
import pin from 'lucide-static/icons/map-pin-plus.svg?raw'
import plus from 'lucide-static/icons/plus.svg?raw'
import qr from 'lucide-static/icons/qr-code.svg?raw'
import route from 'lucide-static/icons/route.svg?raw'
import shield from 'lucide-static/icons/shield.svg?raw'
import trash from 'lucide-static/icons/trash-2.svg?raw'
import undo from 'lucide-static/icons/undo-2.svg?raw'
import user from 'lucide-static/icons/user-round.svg?raw'
import users from 'lucide-static/icons/users.svg?raw'
import x from 'lucide-static/icons/x.svg?raw'

const icons = { ban, bell, alarm, back, next, chart, minus, gift, flag, flame, heart, key, language, leave, map, moon, palette, pencil, pin, plus, qr, route, shield, trash, undo, user, users, x }
export type IconName = keyof typeof icons
const inner = Object.fromEntries(Object.entries(icons).map(([k, v]) => [k, v.slice(v.indexOf('>', v.indexOf('<svg')) + 1, v.lastIndexOf('</svg>'))]))
export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inner[name]! }} />
