// Two phones, real browser, virtual passkeys. Set SHOTS=<folder> to keep screenshots.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { totp, totpStep } from '../server/crypto.ts'

const { chromium } = createRequire(import.meta.url)('playwright')
const PORT = 8799, ORIGIN = `http://localhost:${PORT}`, data = mkdtempSync(join(tmpdir(), 'kippr-'))
const server = spawn(process.execPath, [join(import.meta.dirname, '../server/index.ts')],
  { env: { ...process.env, NODE_ENV: 'test', PORT, KIPPR_ORIGIN: ORIGIN, KIPPR_DATA: data, KIPPR_ADMINS: 'boss', KIPPR_WRAPPED_AT: '2026-01-01' }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok, fail) => { server.stdout.once('data', ok); server.once('exit', () => fail(new Error('server exited'))) })
const browser = await chromium.launch()
const problems = []

async function phone(lang) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: lang })
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => problems.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' && !/401|404|429|ERR_INTERNET/.test(m.text())) problems.push(m.text()) })
  page.on('dialog', d => d.accept())
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true } })
  const tap = name => page.getByRole('button', { name, exact: true }).click()
  const nav = name => page.getByRole('navigation').getByRole('link', { name: new RegExp('^' + name) }).click()
  const shot = async name => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(overflow <= 0, `${name} scrolls sideways by ${overflow}px`)
    if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: join(process.env.SHOTS, name + '.png') }) } // after dialogs have faded in
  }
  const signUp = async (handle, button, done) => {
    await page.getByLabel(/Nickname/).fill(handle)
    await page.getByRole('checkbox').check()
    await tap(button)
    await page.locator('.codes li').nth(9).waitFor()
    await shot('codes-' + handle)
    await tap(done)
    await page.getByRole('navigation').waitFor()
  }
  return { ctx, page, tap, nav, shot, signUp }
}

try {
  const a = await phone('de'), b = await phone('en')
  await a.page.goto(ORIGIN + '/app/')
  await a.page.getByRole('button', { name: 'Konto erstellen' }).waitFor()
  await a.shot('welcome')
  await a.page.getByRole('button', { name: 'Konto erstellen' }).click()
  await a.shot('signup')
  await a.signUp('kippe', 'Konto erstellen', 'Ich habe sie gespeichert')

  await a.nav('Ich')
  await a.page.getByRole('link', { name: 'Profil bearbeiten' }).click()
  await a.page.getByLabel('Pronomen').fill('they/them')
  await a.page.getByLabel('Über dich').fill('Suche mein Feuerzeug seit dem 32C3.')
  for (const tag of ['nur kurz (34 Min.)', 'brauch Feuer', 'über Talk aufregen']) await a.page.getByLabel(tag, { exact: true }).check()
  await a.shot('profile')
  await a.tap('Speichern')
  await a.page.getByText('Gespeichert.').waitFor()

  // Paint a stroke with a finger, a pixel by keyboard, undo one, save.
  await a.page.getByRole('link', { name: 'Feuerzeug gestalten' }).first().click()
  await a.page.getByLabel('Selbst malen').check()
  await a.page.getByLabel('Violett').first().check()
  const canvas = a.page.locator('.canvas'), box = await canvas.boundingBox()
  const at = (x, y) => [box.x + (x + .5) * box.width / 10, box.y + (y + .5) * box.height / 12]
  await a.page.mouse.move(...at(1, 1))
  await a.page.mouse.down()
  await a.page.mouse.move(...at(8, 8))
  await a.page.mouse.up()
  await canvas.focus()
  await a.page.keyboard.press('ArrowRight')
  await a.page.keyboard.press(' ')
  const pixels = async n => {
    const drawn = canvas.locator('rect[fill="#7f62c4"]:not(.cursor)')
    if (n) await drawn.nth(n - 1).waitFor({ state: 'attached' })
    await drawn.nth(n).waitFor({ state: 'detached' })
  }
  await pixels(9) // eight without holes, plus one by keyboard
  await a.tap('Rückgängig')
  await pixels(8)
  await a.shot('lighter')
  await a.tap('Speichern')
  await a.page.locator('.who .lighter path[fill="#7f62c4"]').waitFor()

  await a.nav('Gruppen')
  await a.page.getByLabel('Name der Gruppe').fill('Küfa-Crew')
  await a.tap('Gruppe erstellen')
  await a.page.getByRole('button', { name: /^Einladen/ }).click()
  await a.tap('Einladungslink erstellen')
  const link = await a.page.locator('p.link').textContent()
  await a.shot('group-invite')
  await a.tap('Schließen')

  // B opens the invite signed out, signs up on the spot and lands in the invitation.
  await b.page.goto(link)
  await b.tap('Create account')
  await b.signUp('ash_ley', 'Create account', 'I have saved them')
  await b.tap('Join')
  await b.page.getByText('kippe').waitFor()
  await b.shot('group')

  await a.nav('Alarm')
  await a.shot('alert')
  await a.page.getByRole('button', { name: /^Ich geh eine rauchen/ }).click()
  await b.nav('Now')
  await b.page.getByText('kippe is going for a smoke').waitFor()
  await b.shot('alert-received')
  await b.tap('Coming')
  await a.page.locator('.sent .rows').getByText('ash_ley').waitFor()
  await a.shot('alert-answers')
  await a.tap('Neuer Alarm')
  await a.page.getByRole('button', { name: /^Ich geh eine rauchen/ }).click()
  await a.page.getByText('Höchstens ein Alarm alle 5 Minuten').waitFor()

  await a.tap('Treffen planen')
  await a.shot('plan-form')
  await a.tap('Gruppe einladen')
  await a.page.getByText('Dein Treffen').waitFor()
  await b.nav('Alert')
  await b.page.getByText('kippe is planning a smoke').waitFor()
  await b.page.locator('.card', { hasText: 'is planning' }).getByRole('button', { name: 'Coming', exact: true }).click()
  await a.page.getByText('Dabei: ash_ley').waitFor()
  await a.page.getByText('Dabei: ash_ley').scrollIntoViewIfNeeded()
  await a.shot('plan')
  await a.tap('Absagen')
  await b.page.getByText('kippe is planning a smoke').waitFor({ state: 'detached' })

  await a.nav('Statistik')
  await a.tap('Eine geraucht')
  await a.page.locator('.count b', { hasText: '1' }).waitFor()
  await a.tap('Eine geraucht')
  await a.page.locator('.count b', { hasText: '2' }).waitFor()
  await a.tap('Eine weniger')
  await a.page.locator('.count b', { hasText: '1' }).waitFor()
  await a.page.getByRole('switch', { name: /^Check-ins mitzählen/ }).click()
  await a.page.locator('[role=switch][aria-checked=true]').waitFor()
  await a.page.setViewportSize({ width: 320, height: 640 })
  await a.page.evaluate(() => scrollTo(0, 0))
  await a.shot('stats-small')
  assert.ok(await a.page.evaluate(() => [...document.querySelectorAll('nav a')].every(x => x.scrollWidth <= x.clientWidth)), 'tab labels fit at 320 px')
  await a.page.setViewportSize({ width: 390, height: 844 })
  await a.shot('stats')

  await a.nav('Jetzt')
  await a.tap('Einchecken')
  assert.ok(await a.page.getByRole('dialog').getByLabel('Alle', { exact: true }).isChecked(), 'new accounts start visible to everyone')
  await a.shot('checkin')
  await a.page.getByRole('dialog').getByRole('button', { name: 'Einchecken' }).click()
  await a.page.getByRole('button', { name: 'Auschecken' }).waitFor()
  // B arrives by QR code.
  await b.page.goto(ORIGIN + '/app/a/smoking-8')
  await b.page.getByText('Standing here?').waitFor()
  await b.shot('qr')
  await b.tap('Check in')
  await b.page.getByRole('button', { name: '+20 min' }).waitFor()
  await b.page.locator('.tile', { hasText: 'kippe' }).click()
  await b.shot('person')
  await b.tap('Coming!')
  await b.page.getByRole('button', { name: 'Announced' }).waitFor()
  await b.tap('Close')
  await a.page.getByText('ash_ley kommt zu dir').waitFor()
  await a.page.locator('.tile', { hasText: 'ash_ley' }).waitFor()
  await a.shot('now')
  await a.nav('Bereiche')
  await a.shot('areas')

  // Offline: a tap is not lost.
  await b.ctx.setOffline(true)
  await b.tap('+20 min')
  await b.page.getByText('Not sent, no connection.').waitFor()
  await b.ctx.setOffline(false)
  await b.tap('Send again')
  await b.page.getByText(/(39|40) min left/).first().waitFor()

  const db = new DatabaseSync(join(data, 'kippr.db'))
  db.exec('PRAGMA busy_timeout=5000')
  db.prepare('UPDATE checkins SET expires_at = ?').run(Date.now())
  db.close()
  await a.nav('Jetzt')
  await a.page.locator('.tile').waitFor({ state: 'detached', timeout: 15_000 })
  await a.page.getByRole('button', { name: 'Einchecken' }).waitFor()
  await b.page.getByRole('button', { name: 'Check in' }).waitFor({ timeout: 15_000 })

  await a.nav('Statistik')
  const past = new DatabaseSync(join(data, 'kippr.db'))
  past.exec("PRAGMA busy_timeout=5000; INSERT INTO smokes SELECT id, '2026-12-27', 7 FROM users WHERE true ON CONFLICT DO UPDATE SET n = 7")
  past.close()
  await a.page.getByRole('link', { name: 'Wrapped ansehen' }).waitFor()
  await a.page.getByRole('link', { name: 'Wrapped ansehen' }).click()
  await a.page.getByText('Dein Stammplatz: Bereich').waitFor()
  await a.shot('wrapped')
  if (process.env.SHOTS) await a.page.screenshot({ path: join(process.env.SHOTS, 'wrapped-full.png'), fullPage: true })
  await a.nav('Jetzt')

  // Someone who is only counted: A is told that somebody is there, but not who.
  await a.page.getByText('Niemand Sichtbares draußen').waitFor()
  await b.tap('Check in')
  await b.page.getByRole('dialog').getByLabel('Count only').check()
  await b.page.getByRole('dialog').getByRole('button', { name: 'Check in' }).click()
  await b.page.getByText('Nobody visible outside').waitFor() // B's own check-in is not "someone"
  await a.page.getByText('Es ist jemand draußen').waitFor()
  await a.shot('hidden')
  await b.tap('Check out')
  await a.page.getByText('Niemand Sichtbares draußen').waitFor()

  // Sign out, then back in with the passkey.
  await a.nav('Ich')
  await a.shot('me')
  await a.page.getByRole('link', { name: 'Anmeldung und Sicherheit' }).click()
  await a.page.getByText('dieses Gerät').waitFor()
  await a.shot('security')
  await a.tap('Abmelden')
  await a.page.getByRole('button', { name: 'Anmelden' }).click()
  await a.tap('Anmelden')
  await a.page.getByRole('heading', { name: 'Draußen' }).waitFor()

  // Password with 2FA, then back in with a recovery code.
  const c = await phone('de')
  await c.page.goto(ORIGIN + '/app/signup')
  await c.page.getByLabel(/Nickname/).fill('drehtabak')
  await c.page.getByLabel('Passwort und 2FA').check()
  await c.page.getByRole('textbox', { name: /^Passwort/ }).fill('hunter2hunter2')
  await c.page.getByRole('checkbox').check()
  await c.tap('Weiter')
  const bits = [...await c.page.locator('code').textContent()].map(x => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x).toString(2).padStart(5, '0')).join('')
  await c.shot('totp')
  await c.page.getByRole('textbox').fill(totp(Buffer.from(bits.match(/.{8}/g).map(x => parseInt(x, 2))), totpStep()))
  await c.tap('Bestätigen')
  const code = await c.page.locator('.codes li').first().textContent()
  await c.tap('Ich habe sie gespeichert')
  await c.nav('Ich')
  await c.page.getByRole('link', { name: 'Anmeldung und Sicherheit' }).click()
  await c.tap('Abmelden')
  await c.page.getByRole('button', { name: 'Anmelden' }).click()
  await c.page.getByLabel('Passwort und 2FA').check()
  await c.page.getByLabel('Nickname').fill('drehtabak')
  await c.page.getByLabel('Passwort', { exact: true }).fill('hunter2hunter2')
  await c.page.getByLabel(/Wiederherstellungscode$/).fill(code)
  await c.tap('Anmelden')
  await c.page.getByRole('heading', { name: 'Draußen' }).waitFor()

  // Report from B's group view reaches moderation. The handle is reserved, so rename C to become the admin.
  await b.nav('Groups')
  await b.page.getByRole('link', { name: 'Küfa-Crew' }).click()
  await b.page.locator('.shelf button', { hasText: 'kippe' }).click()
  await b.tap('Report')
  await b.page.getByLabel('What happened?').fill('Took my lighter')
  await b.tap('Send report')
  await b.page.getByText('your report has arrived').waitFor()
  const admin = new DatabaseSync(join(data, 'kippr.db'))
  admin.prepare("UPDATE users SET handle = 'boss' WHERE handle = 'drehtabak'").run()
  admin.close()
  await c.page.goto(ORIGIN + '/app/admin')
  await c.page.getByText('Took my lighter').waitFor()
  await c.shot('admin')
  await c.tap('Bild entfernen')
  await c.page.getByRole('button', { name: 'Bild entfernen' }).waitFor({ state: 'detached' })
  await c.tap('Sperren')
  await c.tap('Entsperren')
  await a.page.getByText('Konto erstellen').first().waitFor({ timeout: 15_000 }) // the live stream signs a suspended person out
  assert.deepEqual(problems, [])
  console.log('two-phone run passed')
} catch (e) {
  console.error('browser problems:', problems)
  throw e
} finally {
  await browser.close()
  server.kill()
  rmSync(data, { recursive: true, force: true })
}
