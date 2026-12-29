// The institute's daily report. The numbers are real totals, the concern is not.
export type Figures = {
  day: string
  /** Null while fewer than 5 people count, rounded to 5. */ smoked: number | null; before: number | null
  people: number; joined: number
  /** Most check-ins so far, only once at least 5 people made them, rounded to 5. */ area: { de: string; en: string; n: number } | null
}
const pick = <T>(list: T[], day: string) => list[Number(day.slice(8)) % list.length]!

export function bulletin(f: Figures, lang: string): { title: string; body: string } {
  const en = lang === 'en', per100 = f.smoked === null ? 0 : Math.round(f.smoked / f.people * 100)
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
