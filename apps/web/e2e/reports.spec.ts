import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { type Browser, expect, type Page, test } from '@playwright/test'

/**
 * A report all the way through: somebody says something at an open table, somebody
 * else reports them, and whoever runs River reads it and puts them out of the table.
 *
 * It makes a developer's account, so it is for the local database only:
 * `node scripts/dev-db.mjs exec npx playwright test apps/web/e2e/reports.spec.ts`.
 */

const databaseUrl = process.env.RIVER_BOT_CANARY_URL ?? ''
const key = process.env.RIVER_BOT_CANARY_SERVICE_KEY ?? ''
test.skip(!/^http:\/\/(127\.0\.0\.1|localhost):/.test(databaseUrl), 'needs the local database')

const PICTURES = process.env.RIVER_E2E_PICTURES
const picture = async (page: Page, name: string) => {
  if (PICTURES === undefined) return
  mkdirSync(PICTURES, { recursive: true })
  await page.waitForTimeout(1_500)
  await page.screenshot({ path: `${PICTURES}/${name}.png` })
}

async function visitor(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  await page.addInitScript(() => window.sessionStorage.setItem('river:intro-seen', '1'))
  return page
}

/** Signs a page in as whoever runs River, with an account made for this test. */
async function runsRiver(browser: Browser) {
  const headers = {
    apikey: key,
    authorization: `Bearer ${key}`,
    'content-type': 'application/json',
  }
  const account = { email: `desk-${randomUUID()}@example.invalid`, password: randomUUID() }
  const made = await fetch(`${databaseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...account,
      email_confirm: true,
      app_metadata: { river_role: 'developer' },
    }),
  })
  expect(made.status).toBe(200)
  // Named already, or the front page asks for a name before anything else.
  const { id } = (await made.json()) as { id: string }
  const named = await fetch(`${databaseUrl}/rest/v1/rpc/claim_display_name`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      p_player_id: id,
      p_name: `Desk_${randomUUID().slice(0, 8)}`,
      p_commit: true,
    }),
  })
  expect(await named.json()).toBe('claimed')
  const signedIn = await fetch(`${databaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers,
    body: JSON.stringify(account),
  })
  expect(signedIn.status).toBe(200)
  const session = await signedIn.text()
  const page = await visitor(browser)
  const name = `sb-${new URL(databaseUrl).hostname.split('.')[0]}-auth-token`
  await page.addInitScript(
    ([at, value]) => window.localStorage.setItem(at ?? '', value ?? ''),
    [name, session],
  )
  return page
}

async function sitDown(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Quick Play', exact: true }).click()
  await page.waitForURL(/\/table/)
  await expect(page.locator('.hero-seat').first()).toBeAttached({ timeout: 40_000 })
}

async function openChat(page: Page) {
  await page.keyboard.press('t')
  const panel = page.getByRole('complementary', { name: 'Table chat' })
  if (!(await panel.isVisible())) await page.getByRole('button', { name: /chat/i }).first().click()
  await expect(panel).toBeVisible()
  return panel
}

test('a report is read, and whoever it is about is put out of the table', async ({ browser }) => {
  test.setTimeout(120_000)
  const [ann, ben] = [await visitor(browser), await visitor(browser)]
  await sitDown(ann)
  await sitDown(ben)

  const annChat = await openChat(ann)
  const benChat = await openChat(ben)
  const say = async (line: string) => {
    await benChat.getByRole('textbox').fill(line)
    await benChat.getByRole('textbox').press('Enter')
  }
  await say('call me on 07700 900123')
  await expect(benChat.getByText('cannot be sent at an open table', { exact: false })).toBeVisible()
  await picture(ben, 'chat-stopped')
  const insult = `you play like a cabbage ${randomUUID().slice(0, 6)}`
  await say(insult)
  await expect(annChat.getByText(insult)).toBeVisible()
  await expect(annChat.getByText('07700')).toHaveCount(0)

  const turn = annChat.locator('.chat-turn', { hasText: insult })
  await turn.locator('.person-name').click()
  await ann.getByRole('button', { name: 'Report', exact: true }).click()
  await ann.getByLabel('Abusive or hateful').check()
  await picture(ann, 'report-form')
  await ann.getByRole('button', { name: 'Send report' }).click()
  await expect(ann.getByText('A person will read it within a week', { exact: false })).toBeVisible()

  // Somebody who does not run River is shown nothing, and is not offered the way in.
  const other = await visitor(browser)
  await other.goto('/reports')
  await expect(other.getByRole('heading', { name: 'There is nothing here' })).toBeVisible()

  const desk = await runsRiver(browser)
  await desk.goto('/')
  await desk.getByRole('button', { name: /^Reports \(\d+\)$/ }).click()
  const report = desk.locator('.desk-reports > li', { hasText: insult })
  await expect(report).toBeVisible()
  await picture(desk, 'reports')
  await desk.setViewportSize({ width: 390, height: 844 })
  await report.scrollIntoViewIfNeeded()
  await picture(desk, 'reports-phone')
  expect(await desk.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await desk.setViewportSize({ width: 1440, height: 900 })
  await report.getByRole('button', { name: 'Remove from River' }).click()
  await report.getByRole('button', { name: /^Yes, remove / }).click()
  await expect(desk.getByRole('status')).toContainText('player removed')

  await expect(ben.getByRole('heading', { name: 'You have been removed from River' })).toBeVisible({
    timeout: 20_000,
  })
  await picture(ben, 'removed')
  await desk.getByRole('button', { name: 'Let them back' }).first().click()
  await expect(desk.getByRole('status')).toContainText('can play again')
  await picture(desk, 'reports-done')
})
