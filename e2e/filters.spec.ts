import type { Page } from '@playwright/test';

import { ACCOUNTS, announcement, cardLink, cardsIn, column, expect, rest, test, type Project } from './world';

/** Four tasks that differ in everything the filters look at. */
async function arrange(project: Project) {
  await rest('POST', `/projects/${project.key}/labels`, { name: 'Bug', colour: 'red' });
  const login = await project.task('Fix login', {
    column: 'Todo',
    assignee: ACCOUNTS.writer.username,
    priority: 'urgent',
    labels: ['Bug'],
  });
  const docs = await project.task('Write docs', { column: 'Todo', priority: 'low' });
  const copy = await project.task('Login page copy', { column: 'In Progress', assignee: ACCOUNTS.agent.username });
  const stuck = await project.task('Stuck on a vendor', { column: 'Blocked', blocked_reason: 'Vendor' });
  return { login, docs, copy, stuck };
}
const filters = (page: Page) => page.locator('summary', { hasText: 'Filters' });
const apply = (page: Page) => page.getByRole('button', { name: 'Apply filters' }).click();
const shown = (page: Page) => page.locator('[data-task]').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.task));
const query = (page: Page) => new URL(page.url()).searchParams.toString();

test.describe('board filters', () => {
  test('the filters are behind a disclosure, and each one narrows the board', async ({ page, project }) => {
    const t = await arrange(project);
    await page.goto(`/p/${project.key}`);
    // Closed until wanted, so the way to the board stays short.
    await expect(filters(page)).toHaveText('Filters');
    await expect(page.getByLabel('Words in the title')).toBeHidden();
    await filters(page).click();

    await page.getByLabel('Words in the title').fill('LOGIN');
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 2 of 4 tasks.');
    await expect(page.getByText('Showing 2 of 4 tasks.', { exact: true }).first()).toBeVisible();
    expect(await shown(page)).toEqual([t.login, t.copy]);
    expect(query(page)).toBe('text=LOGIN');
    await expect(filters(page)).toHaveText('Filters: 1 active');
    await expect(page.getByRole('button', { name: 'Apply filters' })).toBeFocused();
    // A column says how many of its tasks are showing.
    await expect(column(page, 'Todo').locator('header')).toContainText('Category: Ready, 2 tasks, 1 shown');
    await expect(column(page, 'Done').locator('header')).toContainText('Category: Done, 0 tasks');

    await page.getByLabel('Assignee').selectOption({ label: ACCOUNTS.writer.name });
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 1 of 4 tasks.');
    expect(await shown(page)).toEqual([t.login]);
    expect(query(page)).toBe(`text=LOGIN&assignee=${ACCOUNTS.writer.username}`);
    await expect(filters(page)).toHaveText('Filters: 2 active');

    await page.getByLabel('Words in the title').fill('');
    await page.getByLabel('Assignee').selectOption({ label: 'Unassigned' });
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 2 of 4 tasks.');
    expect(await shown(page)).toEqual([t.docs, t.stuck]);

    await page.getByLabel('Assignee').selectOption({ label: 'Anyone' });
    await page.getByLabel('Label').selectOption('Bug');
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 1 of 4 tasks.');
    expect(await shown(page)).toEqual([t.login]);

    await page.getByLabel('Label').selectOption({ label: 'Any label' });
    await page.getByLabel('Priority').selectOption({ label: 'Low' });
    await apply(page);
    await expect(page.locator('[data-task]')).toHaveCount(1);
    expect(await shown(page)).toEqual([t.docs]);

    await page.getByLabel('Priority').selectOption({ label: 'Any priority' });
    await page.getByLabel('Blocked', { exact: true }).selectOption({ label: 'Blocked' });
    await apply(page);
    await expect(page.locator(`[data-task="${t.docs}"]`)).toHaveCount(0);
    expect(await shown(page)).toEqual([t.stuck]);
    await page.getByLabel('Blocked', { exact: true }).selectOption({ label: 'Not blocked' });
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 3 of 4 tasks.');
    expect(query(page)).toBe('blocked=no');

    // Nothing matching is said in so many words.
    await page.getByLabel('Words in the title').fill('nothing like this');
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 0 of 4 tasks.');

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(announcement(page)).toHaveText('Showing all 4 tasks.');
    await expect(page.locator('[data-task]')).toHaveCount(4);
    expect(query(page)).toBe('');
    await expect(filters(page)).toHaveText('Filters');
    await expect(page.getByRole('button', { name: 'Clear filters' })).toBeFocused();
    await expect(page.getByLabel('Words in the title')).toHaveValue('');
    await expect(page.getByLabel('Blocked', { exact: true })).toHaveValue('');
    await expect(page.getByRole('main').getByText(/^Showing/)).toHaveCount(0);
  });

  test('filters in the address survive a reload and opening a task', async ({ page, project }) => {
    const t = await arrange(project);
    await page.goto(`/p/${project.key}?priority=urgent&label=bug`);
    // With filters on, the disclosure starts open and shows them.
    await expect(filters(page)).toHaveText('Filters: 2 active');
    await expect(page.getByLabel('Priority')).toHaveValue('urgent');
    await expect(page.getByLabel('Label')).toHaveValue('Bug');
    await expect(page.getByText('Showing 1 of 4 tasks.')).toBeVisible();
    expect(await shown(page)).toEqual([t.login]);

    await cardLink(page, t.login).click();
    await expect(page.getByRole('complementary').getByLabel('Title')).toHaveValue('Fix login');
    expect(query(page)).toBe(`priority=urgent&label=bug&task=${t.login}`);
    await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click();
    expect(query(page)).toBe('priority=urgent&label=bug');
    await expect(cardLink(page, t.login)).toBeFocused();
    expect(await shown(page)).toEqual([t.login]);
  });

  test('filters being filled in are left alone when the address changes for another reason', async ({ page, project }) => {
    const t = await arrange(project);
    await page.goto(`/p/${project.key}`);
    await filters(page).click();
    await page.getByLabel('Words in the title').fill('login');
    await page.getByLabel('Priority').selectOption({ label: 'Urgent' });
    // Opening and closing a task changes the address, but not the filters.
    await cardLink(page, t.docs).click();
    await expect(page.getByRole('complementary').getByLabel('Title')).toHaveValue('Write docs');
    await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('complementary')).toHaveCount(0);
    await expect(page.getByLabel('Words in the title')).toHaveValue('login');
    await expect(page.getByLabel('Priority')).toHaveValue('urgent');
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 1 of 4 tasks.');
  });

  test('the task key filter shows the tasks named, by key or by number', async ({ page, project }) => {
    const t = await arrange(project);
    await page.goto(`/p/${project.key}`);
    await filters(page).click();
    await page.getByLabel('Task key').fill(t.copy.toLowerCase());
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 1 of 4 tasks.');
    expect(await shown(page)).toEqual([t.copy]);
    expect(query(page)).toBe(`key=${t.copy.toLowerCase()}`);
    await expect(filters(page)).toHaveText('Filters: 1 active');

    // Numbers alone are enough, and several can be given.
    await page.getByLabel('Task key').fill('1, 4');
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 2 of 4 tasks.');
    expect(await shown(page)).toEqual([t.login, t.stuck]);

    // It combines with the other filters.
    await page.getByLabel('Blocked', { exact: true }).selectOption({ label: 'Blocked' });
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 1 of 4 tasks.');
    expect(await shown(page)).toEqual([t.stuck]);

    await page.reload();
    await expect(page.getByLabel('Task key')).toHaveValue('1, 4');
    expect(await shown(page)).toEqual([t.stuck]);

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(announcement(page)).toHaveText('Showing all 4 tasks.');
    await expect(page.getByLabel('Task key')).toHaveValue('');
    expect(query(page)).toBe('');

    // The words filter looks at titles only now.
    await page.getByLabel('Words in the title').fill(t.copy);
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 0 of 4 tasks.');
  });

  test('the task key filter works on the list too', async ({ page, project }) => {
    await arrange(project);
    await page.goto(`/p/${project.key}?view=list&key=2`);
    await expect(page.getByRole('rowheader')).toHaveText(['Write docs']);
    await expect(page.getByLabel('Task key')).toHaveValue('2');
  });

  test('closing and reopening the filters keeps what was typed', async ({ page, project }) => {
    await arrange(project);
    await page.goto(`/p/${project.key}`);
    await filters(page).click();
    await page.getByLabel('Words in the title').fill('login');
    await page.getByLabel('Priority').selectOption({ label: 'Urgent' });
    await filters(page).click();
    await expect(page.getByLabel('Words in the title')).toBeHidden();
    await filters(page).click();
    await expect(page.getByLabel('Words in the title')).toHaveValue('login');
    await expect(page.getByLabel('Priority')).toHaveValue('urgent');
  });

  test('moving a card among filtered cards goes by the cards that show', async ({ page, project }) => {
    const first = await project.task('Alpha one', { column: 'Todo' });
    const hidden = await project.task('Something else', { column: 'Todo' });
    const second = await project.task('Alpha two', { column: 'Todo' });
    await page.goto(`/p/${project.key}?text=alpha`);
    expect(await cardsIn(page, 'Todo')).toEqual([first, second]);

    await cardLink(page, first).focus();
    await page.keyboard.press('ArrowDown');
    await expect(cardLink(page, second)).toBeFocused();
    await page.keyboard.press('Shift+ArrowUp');
    await expect(announcement(page)).toHaveText(`Reordered ${second} in Todo.`);
    expect(await cardsIn(page, 'Todo')).toEqual([second, first]);
    await expect(cardLink(page, second)).toBeFocused();

    // The Move menu offers the same: down is the only way left for the top card.
    await page.getByRole('button', { name: `Move ${second} to…` }).click();
    await expect(page.getByRole('menuitem', { name: 'Up', exact: true })).toHaveCount(0);
    // The card moves on screen at once; the write has to land before the page is left below.
    const saved = page.waitForResponse((r) => r.request().method() === 'POST');
    await page.getByRole('menuitem', { name: 'Down', exact: true }).click();
    await expect.poll(() => cardsIn(page, 'Todo')).toEqual([first, second]);
    await saved;

    await page.goto(`/p/${project.key}`);
    // The hidden card was passed on the way up: it now comes last.
    expect(await cardsIn(page, 'Todo')).toEqual([first, second, hidden]);
  });

  test('a card that stops matching says it is hidden, and focus goes to the filters', async ({ page, project }) => {
    const id = await project.task('Soon stuck', { column: 'Todo' });
    await page.goto(`/p/${project.key}?blocked=no`);
    await page.getByRole('button', { name: `Move ${id} to…` }).click();
    await page.getByRole('menuitem', { name: 'Blocked' }).click();
    await page.getByLabel('Blocked reason').fill('Vendor');
    await page.getByRole('button', { name: 'Move task' }).click();
    await expect(announcement(page)).toHaveText(`Moved ${id} to Blocked. It no longer matches the filters, so it is hidden.`);
    await expect(page.locator(`[data-task="${id}"]`)).toHaveCount(0);
    await expect(filters(page)).toBeFocused();
    await expect(page.getByText('Showing 0 of 1 tasks.')).toBeVisible();
  });

  test('a new task that does not match the filters says so', async ({ page, project }) => {
    await page.goto(`/p/${project.key}?priority=urgent`);
    await page.getByLabel('Add a task to Todo').fill('Plain task');
    await page.getByLabel('Add a task to Todo').press('Enter');
    await expect(announcement(page)).toHaveText(`Created ${project.key}-1 in Todo. It doesn't match the filters, so it is hidden.`);
    await expect(page.getByText('Showing 0 of 1 tasks.')).toBeVisible();
    await expect(page.getByLabel('Add a task to Todo')).toBeFocused();
  });

  test('a reader can filter too', async ({ browser, project }) => {
    const t = await arrange(project);
    const context = await browser.newContext({ storageState: ACCOUNTS.reader.state });
    const page = await context.newPage();
    await page.goto(`/p/${project.key}`);
    await filters(page).click();
    await page.getByLabel('Priority').selectOption({ label: 'Urgent' });
    await apply(page);
    await expect(announcement(page)).toHaveText('Showing 1 of 4 tasks.');
    expect(await shown(page)).toEqual([t.login]);
    await context.close();
  });
});
