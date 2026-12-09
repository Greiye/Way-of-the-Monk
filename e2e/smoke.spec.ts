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

test('a simulated player walks, trains and reaches the debrief', async ({ page }) => {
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
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'walk', { timeout: 20_000 });
  await expect(page.locator('#preview')).not.toHaveClass(/large/);
  await page.getByRole('button', { name: 'Hide camera' }).click();
  await expect(page.locator('#preview .preview-tile')).toBeHidden();
  await page.getByRole('button', { name: 'Show camera' }).click();
  await expect(page.locator('#preview .preview-tile')).toBeVisible();
});

test('upper-body mode: a simulated player with no legs in view plays through to the debrief', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?sim=1&auto=1&speed=30&body=upper&ritual=1');
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'ritual', { timeout: 20_000 });
  await expect(page.locator('#ui')).toContainText('Overhead reach');
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'debrief', { timeout: 150_000 });
  await expect(page.locator('#debrief table tr')).not.toHaveCount(0);
  await expect(page.locator('#debrief')).not.toContainText('roundhouse');
  expect(errors).toEqual([]);
});

test('keyboard controls: starts in the temple with no activity, W walks, training then sets up the camera', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?sim=1&control=keyboard');
  await page.getByRole('button', { name: 'I understand' }).click();
  await page.locator('#start').click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'walk');
  await expect(page.locator('#preview')).toBeHidden();
  await expect(page.locator('.hud')).toContainText('Standing');
  await page.keyboard.down('KeyW');
  await expect(page.locator('.hud')).toContainText('Walking');
  await page.keyboard.down('ShiftLeft');
  await expect(page.locator('.hud')).toContainText('Jogging');
  await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
  await expect(page.locator('.hud')).toContainText('Standing');
  await page.locator('#options').click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'options');
  await page.locator('#options-done').click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'walk');
  await page.keyboard.press('KeyR');
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'calibrate');
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'ritual', { timeout: 20_000 });
  await page.getByRole('button', { name: 'End ritual' }).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'walk');
  expect(errors).toEqual([]);
});

test('keyboard controls: auto player walks to a hall and trains through to the debrief', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?sim=1&auto=1&speed=30&control=keyboard');
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'debrief', { timeout: 150_000 });
  expect(errors).toEqual([]);
});

test('gamepad controls: stick forward walks, full stick runs', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { padY: number };
    w.padY = 0;
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    navigator.getGamepads = () => [{ connected: true, axes: [0, w.padY], buttons } as unknown as Gamepad];
  });
  await page.goto('/?sim=1&control=gamepad');
  await page.getByRole('button', { name: 'I understand' }).click();
  await page.locator('#start').click();
  await expect(page.locator('.hud')).toContainText('Standing');
  await page.evaluate(() => { (window as unknown as { padY: number }).padY = -0.6; });
  await expect(page.locator('.hud')).toContainText('Walking');
  await page.evaluate(() => { (window as unknown as { padY: number }).padY = -1; });
  await expect(page.locator('.hud')).toContainText('Jogging');
});
