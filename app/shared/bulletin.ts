// The institute reports on each day of an event, and once more when it is over. The numbers are real totals, the concern is not.
import type { Everyone } from './model.ts'

/** What is left of an event. `spot` is the busiest one. */
export type Final = Pick<Everyone, 'people' | 'smoked' | 'checkins' | 'meets' | 'clinks'> & { event: string; spot: Figures['area'] }
export type Figures = {
  day: string
  /** Null while fewer than 5 people count, rounded to 5. */ smoked: number | null; before: number | null
  people: number; joined: number
  /** Most check-ins so far, only once at least 5 people made them, rounded to 5. */ area: { de: string; en: string; n: number } | null
}
const pick = <T>(list: T[], day: string) => list[Number(day.slice(8)) % list.length]!

/** A number nobody may see, because too few people made it, is left out. */
function final(f: Final, en: boolean) {
  const name = f.event.toUpperCase(), line = (n: number | null, de: string, english: string) => !!n && `${n} ${en ? english : de}`
  return {
    title: en ? `${name} is over: the final report` : `Der ${name} ist vorbei: der Abschlussbericht`,
    body: [
      en ? 'The institute has added everything up:' : 'Das Institut hat alles zusammengezählt:',
      line(f.smoked, 'Zigaretten', 'cigarettes'),
      line(f.checkins, 'Check-ins', 'check-ins'),
      line(f.meets, 'Treffen', 'meetups'),
      line(f.clinks, 'Feuerzeug-Bekanntschaften', 'pairs who clinked lighters'),
      line(f.people, 'Leute auf Kippr', 'people on Kippr'),
      f.spot && (en ? `Busiest spot: ${f.spot.en}, ${f.spot.n} check-ins` : `Vollster Platz: ${f.spot.de}, ${f.spot.n} Check-ins`),
      en ? 'The institute is going back inside. It reports again at the next event.' : 'Das Institut geht wieder rein. Es meldet sich beim nächsten Event.',
      en ? 'Real numbers, fake institute. Smoking kills, that part is true.' : 'Zahlen echt, Institut nicht. Rauchen tötet, das stimmt wirklich.',
    ].filter(Boolean).join('\n'),
  }
}

export function bulletin(f: Figures | Final, lang: string): { title: string; body: string } {
  const en = lang === 'en'
  if ('event' in f) return final(f, en)
  const per100 = f.smoked === null ? 0 : Math.round(f.smoked / f.people * 100)
  const date = new Date(f.day + 'T12:00:00Z').toLocaleDateString(en ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'long' })
  const change = f.smoked === null || f.before === null ? 0 : f.smoked - f.before, n = Math.abs(change)
  const lines = en ? [
    f.smoked === null ? 'Too few people reported their cigarettes for a reliable figure. The institute assumes the worst.'
      : `${f.smoked} cigarettes were counted today${change ? `, ${n} ${change > 0 ? 'more' : 'fewer'} than yesterday` : ''}. ${change < 0 ? 'The institute blames the talks.' : 'The institute is concerned.'}`,
    per100 && `The smoking incidence is ${per100} cigarettes per 100 accounts.`,
    f.area && `${f.area.en} remains a hotspot with ${f.area.n} counted check-ins. The institute will have to look into this in person.`,
    f.joined >= 3 && `${f.joined} new cases joined Kippr today.`,
    pick(['Recommendation: keep your distance, ask around, use the ashtray.', 'The search for a missing lighter continues. It was last seen “just for a second”.', 'The standing committee on smoking met outside. It is still there.', 'All clear? The institute advises against it.'], f.day),
    'Real numbers, fake institute. Smoking kills, that part is true.',
  ] : [
    f.smoked === null ? 'Zu wenige Leute haben ihre Zigaretten gemeldet, um eine belastbare Zahl zu nennen. Das Institut rechnet mit dem Schlimmsten.'
      : `Heute wurden ${f.smoked} Zigaretten gezählt${change ? `, ${n} ${change > 0 ? 'mehr' : 'weniger'} als gestern` : ''}. ${change < 0 ? 'Das Institut führt das auf die Talks zurück.' : 'Das Institut ist besorgt.'}`,
    per100 && `Die Rauchinzidenz liegt bei ${per100} Zigaretten je 100 Konten.`,
    f.area && `${f.area.de} bleibt mit ${f.area.n} gezählten Check-ins ein Hotspot. Das Institut muss sich das persönlich ansehen.`,
    f.joined >= 3 && `${f.joined} neue Fälle kamen heute zu Kippr.`,
    pick(['Empfehlung: Abstand, Herumfragen, Aschenbecher.', 'Die Suche nach einem vermissten Feuerzeug geht weiter. Zuletzt gesehen: „nur kurz“.', 'Die Ständige Rauchkommission hat draußen getagt. Sie ist noch dort.', 'Entwarnung? Davon rät das Institut ab.'], f.day),
    'Zahlen echt, Institut nicht. Rauchen tötet, das stimmt wirklich.',
  ]
  return { title: en ? `Institute bulletin, ${date}` : `Lagebericht vom ${date}`, body: lines.filter(Boolean).join('\n') }
}
