import { ACCOUNTS, announcement, answer, expect, makeProject, rest, slowWrites, test, uniqueKey } from './world';

test.describe('projects', () => {
  test('the list is outlined by headings and says your access', async ({ page, project }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Projects - Toralane');
    const item = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 2, name: project.name }) });
    // The heading holds only the name; the key and access follow as their own lines.
    await expect(item).toMatchAriaSnapshot(`
      - listitem:
        - heading "${project.name}" [level=2]:
          - link "${project.name}"
        - paragraph: ${project.key}
        - paragraph: "Your access: manage"
    `);
    await item.getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(project.name);
  });

  test('New project creates it and opens its board', async ({ page }) => {
    const key = uniqueKey(true);
    await page.goto('/');
    await page.getByRole('button', { name: 'New project' }).click();
    const dialog = page.getByRole('dialog', { name: 'New project' });
    // The dialog puts focus in its first field a moment after opening: typing starts there.
    await expect(dialog.getByLabel('Key')).toBeFocused();
    await dialog.getByLabel('Key').fill(key.toLowerCase());
    await dialog.getByLabel('Name').fill(`Made in the browser ${key}`);
    await dialog.getByLabel('Description (optional)').fill('About **this**');
    await dialog.getByRole('button', { name: 'Create project' }).click();
    await expect(page).toHaveURL(new RegExp(`/p/${key}$`));
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Made in the browser ${key} ${key}`);
    // The description is behind a native disclosure.
    await page.getByText('About this project').click();
    await expect(page.locator('details strong')).toHaveText('this');
  });

  test('a key that is taken is refused inside the dialog', async ({ page, project }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'New project' }).click();
    const dialog = page.getByRole('dialog', { name: 'New project' });
    // The dialog puts focus in its first field a moment after opening: typing starts there.
    await expect(dialog.getByLabel('Key')).toBeFocused();
    await dialog.getByLabel('Key').fill(project.key);
    await dialog.getByLabel('Name').fill('Twin');
    await dialog.getByRole('button', { name: 'Create project' }).click();
    await expect(dialog.getByRole('alert')).toContainText(project.key);
    await expect(page).toHaveURL(/\/$/);
  });

  test('an archived project leaves the list and can be restored from it', async ({ page }) => {
    const project = await makeProject();
    await page.goto(`/p/${project.key}/settings`);
    await page.getByRole('button', { name: 'Archive project' }).click();
    await answer(page, `Archive ${project.name}?`, 'Archive project');
    await expect(announcement(page)).toHaveText(`Project ${project.name} archived.`);
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: project.name })).toHaveCount(0);

    await page.getByRole('button', { name: `Restore ${project.name}` }).click();
    await expect(announcement(page)).toHaveText(`Project ${project.name} restored.`);
    await expect(page.getByRole('heading', { level: 2, name: project.name })).toBeVisible();
    // The row is gone, so focus moves to a heading instead of being lost.
    await expect(page.getByRole('button', { name: `Restore ${project.name}` })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toMatch(/^H[12]$/);
  });

  test('focus still lands on a heading when the restored row leaves late', async ({ page }) => {
    const project = await makeProject();
    await rest('DELETE', `/projects/${project.key}`);
    await page.goto('/');
    await slowWrites(page, 400);
    await page.getByRole('button', { name: `Restore ${project.name}` }).click();
    await expect(page.getByRole('button', { name: `Restore ${project.name}` })).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.activeElement?.tagName)).toMatch(/^H[12]$/);
  });

  test.describe('as a member', () => {
    test.use({ storageState: ACCOUNTS.reader.state });
    test('only granted projects are listed, with the level of access', async ({ page, project }) => {
      await page.goto('/');
      const item = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 2, name: project.name }) });
      await expect(item.getByText('Your access: read')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Archived projects' })).toHaveCount(0);
      await page.goto(`/p/${project.key}/settings`);
      await expect(page.getByText("Only managers and admins can change a project's settings. Ask one of them.")).toBeVisible();
    });
  });
});
