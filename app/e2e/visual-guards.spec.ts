import { expect, test } from '@playwright/test'

function expectInsideViewport(box: { x: number; y: number; width: number; height: number } | null, width: number, height: number) {
  expect(box).not.toBeNull()
  if (!box) return
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(width)
  expect(box.y + box.height).toBeLessThanOrEqual(height)
}

test('landing page keeps headline and enter CTA inside desktop and mobile viewports', async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.locator('canvas')).toBeVisible()
    for (const locator of [
      page.getByText('ASTROBENDER // SOL-03'),
      page.getByRole('heading', { name: 'Kendi yörüngesi olan bir gözlemevi.' }),
      page.getByRole('button', { name: /Gözlemevine Gir/ }),
    ]) {
      expectInsideViewport(await locator.boundingBox(), width, height)
    }
  }
})

test('desktop observatory keeps its primary HUD controls inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#observatory')
  await expect(page.locator('canvas')).toBeVisible({ timeout: 15_000 })

  for (const locator of [
    page.getByRole('heading', { name: /A STROBENDER/ }),
    page.getByRole('textbox', { name: 'Gözlemevinde ara' }),
    page.getByRole('heading', { name: 'Dünya (Earth)' }),
    page.getByRole('button', { name: 'Sistem veri durumunu göster' }),
  ]) {
    expectInsideViewport(await locator.boundingBox(), 1440, 900)
  }
})

test('mobile observatory keeps essential controls reachable and opens disclosures', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#observatory')
  await expect(page.locator('canvas')).toBeVisible({ timeout: 15_000 })

  const search = page.getByRole('textbox', { name: 'Gözlemevinde ara' })
  expectInsideViewport(await search.boundingBox(), 390, 844)

  await page.getByRole('button', { name: 'Yöntem, veri ve gizlilik bilgisi' }).click()
  const dialog = page.getByRole('dialog', { name: 'Yöntem, veri ve gizlilik' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('Canlı veri davranışı')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})
