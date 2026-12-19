import { ACCOUNTS, expect, makeProject, rest, test } from './world';

test.describe('search', () => {
  test('finds tasks by words, with results as headings that open the task', async ({ page, project }) => {
    const id = await project.task(`Zebra crossing ${project.key}`, {
      column: 'Todo',
      priority: 'high',
      assignee: ACCOUNTS.writer.username,
      due_date: '2026-12-20',
    });
    await project.task(`Giraffe ${project.key}`, { column: 'Todo' });
    await page.goto('/search');
    await page.getByLabel('Words in the title or description').fill(`zebra ${project.key}`);
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText('1 task, most recently updated first.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 })).toHaveText([`Zebra crossing ${project.key}`]);
    await expect(page.getByText(`${id} · Todo · High priority · assigned to wes · due Sunday, 20 December 2026`)).toBeVisible();

    await page.getByRole('link', { name: `Zebra crossing ${project.key}` }).click();
    await expect(page).toHaveURL(new RegExp(`/p/${project.key}\\?task=${id}$`));
    await expect(page.getByRole('complementary').getByLabel('Title')).toHaveValue(`Zebra crossing ${project.key}`);
  });

  test('filters combine, and the address keeps them', async ({ page, project }) => {
    const blocked = await project.task('Held up', { column: 'Blocked', blocked_reason: 'Vendor' });
    await project.task('Moving', { column: 'In Progress' });
    await page.goto('/search');
    await page.getByLabel('Project').selectOption({ label: project.name });
    await page.getByLabel('Column category').selectOption('Blocked');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Held up']);
    await expect(page.getByText(`${blocked} · Blocked · unassigned · blocked: Vendor`)).toBeVisible();

    // A reload, or a shared link, gives the same search.
    await page.reload();
    await expect(page.getByLabel('Column category')).toHaveValue('blocked');
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Held up']);
  });

  test('archived tasks appear only when asked for', async ({ page, project }) => {
    const id = await project.task(`Retired ${project.key}`, { column: 'Todo' });
    await rest('DELETE', `/tasks/${id}`);
    await page.goto('/search');
    await page.getByLabel('Words in the title or description').fill(`Retired ${project.key}`);
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText('No tasks match.')).toBeVisible();
    await page.getByLabel('Include archived tasks').check();
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText(`${id} · Todo · unassigned · archived`)).toBeVisible();
  });

  test.describe('as a member', () => {
    test.use({ storageState: ACCOUNTS.reader.state });
    test('only tasks in projects you can see are found', async ({ page, project }) => {
      const hidden = `Hidden ${project.key}`;
      await project.task(`Visible ${project.key}`, { column: 'Todo' });
      const other = await makeProject();
      await rest('DELETE', `/accounts/${ACCOUNTS.reader.username}/grants/${other.key}`);
      await other.task(hidden);
      await page.goto('/search');
      await page.getByLabel('Words in the title or description').fill(project.key);
      await page.getByRole('button', { name: 'Search' }).click();
      await expect(page.getByRole('heading', { level: 3 })).toHaveText([`Visible ${project.key}`]);
      await page.getByLabel('Words in the title or description').fill('Hidden');
      await page.getByRole('button', { name: 'Search' }).click();
      await expect(page.getByText('No tasks match.')).toBeVisible();
    });
  });
});
