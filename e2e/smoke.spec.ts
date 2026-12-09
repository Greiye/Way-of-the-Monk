import { expect, test } from '@playwright/test';

test('setup lists a camera, renders the world, no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/');
  await expect(page.locator('canvas#world')).toBeVisible();
  await page.getByRole('button', { name: 'I understand' }).click();
  await expect(page.locator('#cam-front option')).not.toHaveCount(0);
  await expect(page.locator('#start')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('a simulated player completes ritual, walk, training and reaches the debrief', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?sim=1&auto=1&speed=30');
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'debrief', { timeout: 150_000 });
  await expect(page.locator('#debrief table tr')).not.toHaveCount(0);
  await expect(page.locator('#debrief')).toContainText('Coach calls');
  expect(errors).toEqual([]);
});

test('camera preview shows during calibration with an in-frame check, then shrinks to a corner', async ({ page }) => {
  await page.goto('/?sim=1');
  await page.getByRole('button', { name: 'I understand' }).click();
  await page.locator('#start').click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'calibrate');
  await expect(page.locator('#preview')).toHaveClass(/large/);
  await expect(page.locator('#preview .preview-tile')).toHaveClass(/ok/);
  await expect(page.locator('#preview .preview-label')).toContainText('In frame');
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'ritual', { timeout: 20_000 });
  await expect(page.locator('#preview')).not.toHaveClass(/large/);
  await page.getByRole('button', { name: 'Hide camera' }).click();
  await expect(page.locator('#preview .preview-tile')).toBeHidden();
  await page.getByRole('button', { name: 'Show camera' }).click();
  await expect(page.locator('#preview .preview-tile')).toBeVisible();
});
