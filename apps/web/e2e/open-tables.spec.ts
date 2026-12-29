import { mkdirSync } from 'node:fs'
import { type Browser, expect, type Page, test } from '@playwright/test'

/**
 * Two people who do not know each other: both press Quick Play, both are led to
 * the same table, and one deal has both of them in it. Afterwards one of them
 * goes back over the hand with the solver and makes a link, and somebody with
 * nothing but the link reads it. Needs the whole product, database included.
 */

const PICTURES = process.env.RIVER_E2E_PICTURES
const picture = async (page: Page, name: string) => {
  if (PICTURES === undefined) return
  mkdirSync(PICTURES, { recursive: true })
  await page.screenshot({ path: `${PICTURES}/${name}.png` })
}

async function guest(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const page = await context.newPage()
  await page.addInitScript(() => window.sessionStorage.setItem('river:intro-seen', '1'))
  await page.goto('/')
  return page
}

/** Press Quick Play, and say which table it led to. The address drops the name once seated. */
async function quickPlay(page: Page): Promise<string | null> {
  let room: string | null = null
  page.on('framenavigated', (frame) => {
    room ??= new URL(frame.url()).searchParams.get('room')
  })
  await page.getByRole('button', { name: 'Quick Play', exact: true }).click()
  await expect(() => expect(room).toMatch(/^open-/)).toPass({ timeout: 30_000 })
  return room
}

/** Fold or check whenever it is this player's turn, until `done`. */
async function playUntil(pages: readonly Page[], done: () => Promise<boolean>) {
  await expect(async () => {
    if (await done()) return
    for (const page of pages) {
      const menu = page.getByRole('region', { name: 'Your action' })
      if (!(await menu.isVisible())) continue
      const fold = menu.getByRole('button', { name: 'Fold', exact: true })
      if ((await fold.count()) > 0) await fold.click({ timeout: 1_000 }).catch(() => undefined)
      else await page.keyboard.press('c')
    }
    expect(await done()).toBe(true)
  }).toPass({ timeout: 150_000, intervals: [300] })
}

test('two strangers pressing Quick Play are dealt into the same hand', async ({ browser }) => {
  const ann = await guest(browser)
  await expect(ann.getByText('Free poker against people and bots', { exact: false })).toBeVisible()
  await ann.waitForTimeout(PICTURES === undefined ? 0 : 3_000)
  await picture(ann, 'front-page')
  const table = await quickPlay(ann)
  await expect(async () => {
    const deal = ann.getByRole('button', { name: 'DEAL', exact: true })
    // Somebody else may have been here first, with a hand already going.
    if (await deal.isVisible()) await deal.click({ timeout: 2_000 })
    await expect(ann.locator('.hero-cards > *').first()).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 90_000, intervals: [500] })
  // Whoever is not a person is marked as one who is not.
  expect(await ann.locator('.bot-tag').count()).toBeGreaterThan(1)

  const ben = await guest(browser)
  await expect(ben.getByText(/^(1 person is|\d+ people are) at the open tables now$/)).toBeVisible()
  expect(await quickPlay(ben)).toBe(table)

  // Ben takes a chair between hands and is dealt in with the next.
  await playUntil(
    [ann, ben],
    async () =>
      (await ben.locator('.hero-cards > *').count()) >= 2 &&
      (await ann.locator('.hero-cards > *').count()) >= 2,
  )
  await picture(ben, 'open-table')

  await ben.getByRole('button', { name: 'TABLES', exact: true }).click()
  const lobby = ben.getByRole('region', { name: 'Open tables' })
  await expect(lobby).toContainText('2 people')
  await picture(ben, 'tables')
  await ben.keyboard.press('Escape')
  await Promise.all([ann.context().close(), ben.context().close()])
})

test('a hand against Nyx is counted, gone back over and shared', async ({ browser }) => {
  const page = await guest(browser)
  await page.getByRole('button', { name: 'Nyx 1v1', exact: true }).click()
  await page.getByRole('button', { name: 'DEAL', exact: true }).click({ timeout: 60_000 })
  const history = page.getByRole('button', { name: /^Hand history, [1-9]/ })
  await playUntil([page], async () => (await history.count()) > 0)

  await page.goto('/record')
  const record = page.getByRole('region', { name: 'Your record' })
  await expect(record).toContainText(/(against|to|and) Nyx .*over \d+ hands?/)
  await record.getByRole('button', { name: 'Go back over your last hands' }).click()
  await page.getByRole('button', { name: 'What would the solver do?' }).first().click()
  const told = page.getByRole('region', { name: 'What River’s solver would have done' })
  // A hand Nyx folded at once has nothing in it to go over, and says so.
  await expect(told.or(page.getByText('There was nothing to decide'))).toBeVisible({
    timeout: 90_000,
  })
  await picture(page, 'review')

  await page.getByRole('button', { name: 'Share this hand' }).click()
  const link = page.getByRole('link', { name: 'Open the shared hand' })
  const address = await link.getAttribute('href')
  expect(address).toMatch(/^\/h\/[0-9a-f]{20}$/)

  const stranger = await guest(browser)
  await stranger.goto(address ?? '')
  await expect(stranger.getByRole('heading', { level: 1, name: /hand$/ })).toBeVisible()
  await expect(stranger.getByText('Nyx', { exact: false }).first()).toBeVisible()
  await picture(stranger, 'shared-hand')

  await page.getByRole('button', { name: 'Take the link down' }).click()
  await expect(page.getByText('The link is gone', { exact: false })).toBeVisible()
  await stranger.reload()
  await expect(stranger.getByText('There is no hand here')).toBeVisible()

  await page.goto('/board')
  await expect(page.getByRole('heading', { name: 'Nyx', exact: true })).toBeVisible()
  await expect(page.getByText(/(You are up|You have lost|You and Nyx)/)).toBeVisible()
  await picture(page, 'board')
})

test('the page on how River works says who is a bot and how the deal is checked', async ({
  page,
}) => {
  await page.goto('/how')
  await expect(page.getByRole('heading', { level: 1, name: 'How River works' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Who is a bot' })).toBeVisible()
  await picture(page, 'how')
  await page.goto('/nothing-here')
  await expect(page.getByText('There is nothing at this address.')).toBeVisible()
})
