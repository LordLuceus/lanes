import { ACCOUNTS, cardLink, expect, makeProject, rest, routeAnnouncement, test } from './world';

const nav = (page: import('@playwright/test').Page, name: string) => page.getByRole('navigation').getByRole('link', { name });

test.describe('moving between pages', () => {
  // TL-30: pages that share a query used to show it as it was when the first page loaded.
  for (const from of ['People', 'Search'] as const) {
    test(`Projects shows a project made elsewhere while on ${from}`, async ({ page }) => {
      await page.goto('/');
      await nav(page, from).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(from === 'People' ? 'People' : 'Search tasks');
      const made = await makeProject();
      await nav(page, 'Projects').click();
      await expect(page.getByRole('heading', { level: 2, name: made.name })).toBeVisible();
    });
  }

  test("Search and an account's page list a project made elsewhere while on Projects", async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    const made = await makeProject();
    await nav(page, 'Search').click();
    await expect(page.getByLabel('Project').getByRole('option', { name: made.name })).toBeAttached();
    await nav(page, 'People').click();
    await page.getByLabel('Name, username or email').fill(ACCOUNTS.writer.email);
    await page.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('link', { name: ACCOUNTS.writer.name }).click();
    await expect(page.getByLabel(`${made.name} (${made.key})`)).toBeAttached();
  });

  test('going Back to a board shows changes made meanwhile', async ({ page, project }) => {
    const id = await project.task('Before', { column: 'Todo' });
    await page.goto(`/p/${project.key}`);
    await expect(cardLink(page, id)).toHaveText('Before');
    await nav(page, 'Search').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Search tasks' })).toBeVisible();
    await rest('PATCH', `/tasks/${id}`, { title: 'After' });
    await page.goBack();
    await expect(cardLink(page, id)).toHaveText('After');
  });

  test('each page announces its title once after an in-app navigation', async ({ page, project }) => {
    await page.goto('/');
    // A full page load is announced by the browser, not by the app.
    await expect(routeAnnouncement(page)).toHaveText('');
    await page.evaluate(() => {
      (window as any).__said = [];
      const region = document.querySelector('[data-testid=route-announcer]')!;
      new MutationObserver(() => (window as any).__said.push(region.textContent)).observe(region, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    await nav(page, 'Search').click();
    await expect(routeAnnouncement(page)).toHaveText('Search - Toralane');
    await nav(page, 'Projects').click();
    await expect(routeAnnouncement(page)).toHaveText('Projects - Toralane');
    await page.getByRole('link', { name: project.name }).click();
    await expect(routeAnnouncement(page)).toHaveText(`${project.name} - Toralane`);
    await page.goBack();
    await expect(routeAnnouncement(page)).toHaveText('Projects - Toralane');
    expect(await page.evaluate(() => (window as any).__said.filter(Boolean))).toEqual([
      'Search - Toralane',
      'Projects - Toralane',
      `${project.name} - Toralane`,
      'Projects - Toralane',
    ]);
  });

  test('opening and closing a task is not announced as a new page', async ({ page, project }) => {
    const id = await project.task('Quiet', { column: 'Todo' });
    await page.goto('/');
    await page.getByRole('link', { name: project.name }).click();
    await expect(routeAnnouncement(page)).toHaveText(`${project.name} - Toralane`);
    await page.evaluate(() => {
      (window as any).__changes = 0;
      const region = document.querySelector('[data-testid=route-announcer]')!;
      new MutationObserver(() => (window as any).__changes++).observe(region, { childList: true, subtree: true, characterData: true });
    });
    await cardLink(page, id).click();
    await expect(page.getByRole('complementary')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2500); // Longer than the announcer waits for a title.
    expect(await page.evaluate(() => (window as any).__changes)).toBe(0);
  });

  test('"Skip to content" is the first stop and moves focus to the page', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('an unknown address says the page was not found', async ({ page }) => {
    await page.goto('/nowhere');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(page).toHaveTitle('Not found - Toralane');
  });

  test.describe('as a member', () => {
    test.use({ storageState: ACCOUNTS.writer.state });
    test('there is no People link, and the page itself explains why', async ({ page }) => {
      await page.goto('/');
      await expect(nav(page, 'Projects')).toBeVisible();
      await expect(nav(page, 'People')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'New project' })).toHaveCount(0);
      await page.goto('/people');
      await expect(page.getByText('Only admins can manage accounts, roles and project access. Ask an admin.')).toBeVisible();
    });
  });
});
