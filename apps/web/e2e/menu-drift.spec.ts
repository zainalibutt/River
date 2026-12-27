import { expect, test } from '@playwright/test'

// This file is about the menu, not the way in: the intro and its gate are already behind us.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.sessionStorage.setItem('river:intro-seen', '1'))
})

/** The menu's moving room: on a wide screen only, and never with reduced motion. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('river:intro-seen', '1'))
  await page.route('**/api/config', (route) => route.fulfill({ status: 503, json: {} }))
})

test('a wide screen plays the room and fades it in over the still', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.locator('.club-home-drift.playing')).toHaveCount(1, { timeout: 15_000 })
  await expect(page.locator('.club-home-art img')).toHaveCount(1)
})

test('a phone keeps the still', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('.club-home-art img')).toHaveCount(1)
  await expect(page.locator('.club-home-drift')).toHaveCount(0)
})

test('reduced motion keeps the still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.locator('.club-home-art img')).toHaveCount(1)
  await expect(page.locator('.club-home-drift')).toHaveCount(0)
})

test('an upright phone is not asked how to look at the table, and fetches nothing of the room', async ({
  page,
}) => {
  const fetched: string[] = []
  page.on('request', (request) => {
    if (/table-tilt|assets\/stylised/.test(request.url())) fetched.push(request.url())
  })
  await page.addInitScript(() => localStorage.setItem('river:table-view', 'three'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Quick Play', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '3D', exact: true })).toHaveCount(0)
  // Longer than the front page waits before it fetches anything ahead.
  await page.waitForTimeout(4_000)
  expect(fetched).toEqual([])
})

test('the bead goes from the flat table to a chair at it, by hand and by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const flat = page.getByRole('button', { name: '2D', exact: true })
  const seated = page.getByRole('button', { name: '3D', exact: true })
  await expect(page.getByRole('button', { name: 'Quick Play', exact: true })).toBeVisible()
  // The room is still being built, and the choice is only there where it is switched on.
  test.skip((await flat.count()) === 0, 'the room is not offered here')
  await expect(flat).toHaveAttribute('aria-pressed', 'true')
  const groove = await page.locator('.club-view-groove').boundingBox()
  if (groove === null) throw new Error('No groove on the page')
  const y = groove.y + groove.height / 2
  // The page may be on the screen a moment before it can answer.
  await expect(async () => {
    await page.mouse.move(groove.x + 12, y)
    await page.mouse.down()
    await page.mouse.move(groove.x + groove.width * 0.7, y, { steps: 5 })
    await page.mouse.up()
    await expect(seated).toHaveAttribute('aria-pressed', 'true', { timeout: 500 })
  }).toPass()
  await flat.focus()
  await page.keyboard.press('Enter')
  await expect(flat).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(flat).toHaveAttribute('aria-pressed', 'true')
})
