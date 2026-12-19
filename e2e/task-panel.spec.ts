import type { Page } from '@playwright/test';

import { ACCOUNTS, announcement, card, cardLink, cardsIn, expect, rest, test, type Project } from './world';

const panel = (page: Page) => page.getByRole('complementary');
const leaveDialog = (page: Page, id: string) => page.getByRole('dialog', { name: `Leave ${id} without saving?` });

async function open(page: Page, project: Project, id: string) {
  await page.goto(`/p/${project.key}?task=${id}`);
  await expect(panel(page).getByLabel('Title')).toBeVisible();
}

/** Opens the description editor and types a draft into it and into the comment box. */
async function startDrafts(page: Page) {
  await page.getByRole('button', { name: 'Edit description' }).click();
  await page.getByRole('textbox', { name: 'Description' }).fill('Unsaved description');
  await page.getByLabel('Add a comment').fill('Unsent comment');
}

test.describe('task panel', () => {
  test('opens from a card with focus on its heading, and closes back to the card', async ({ page, project }) => {
    const id = await project.task('Open me', { column: 'Todo' });
    await page.goto(`/p/${project.key}`);
    await cardLink(page, id).click();
    await expect(page).toHaveURL(new RegExp(`\\?task=${id}$`));
    await expect(panel(page).getByRole('heading', { level: 2, name: `Task ${id}` })).toBeFocused();
    await expect(panel(page).getByLabel('Title')).toHaveValue('Open me');

    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/p/${project.key}$`));
    await expect(cardLink(page, id)).toBeFocused();

    await cardLink(page, id).click();
    await panel(page).getByRole('button', { name: 'Close' }).click();
    await expect(panel(page)).toHaveCount(0);
    await expect(cardLink(page, id)).toBeFocused();
  });

  test('saves each field as it changes, and the card follows', async ({ page, project }) => {
    const id = await project.task('Plain', { column: 'Todo' });
    await rest('POST', `/projects/${project.key}/labels`, { name: 'Bug', colour: 'red' });
    await open(page, project, id);

    await panel(page).getByLabel('Title').fill('Renamed');
    await panel(page).getByLabel('Title').press('Enter');
    await expect(announcement(page)).toHaveText(`${id}: title saved.`);
    await expect(cardLink(page, id)).toHaveText('Renamed');

    await panel(page).getByLabel('Priority').selectOption('Urgent');
    await expect(announcement(page)).toHaveText(`${id}: priority saved.`);
    await panel(page).getByLabel('Assignee').selectOption({ label: 'Wes Writer (@wes)' });
    await expect(announcement(page)).toHaveText(`${id}: assignee saved.`);
    await panel(page).getByLabel('Due date').fill('2027-02-03');
    await expect(announcement(page)).toHaveText(`${id}: due date saved.`);
    await panel(page).getByRole('checkbox', { name: 'Bug' }).check();
    await expect(announcement(page)).toHaveText(`${id}: labels saved.`);

    await expect(card(page, id).getByRole('listitem')).toHaveText([/Urgent/, 'Bug', /Due Wed, 3 Feb 2027$/, /Assigned to wes/]);
    expect(await rest('GET', `/tasks/${id}`)).toMatchObject({
      title: 'Renamed',
      priority: 'urgent',
      assignee: 'wes',
      due_date: '2027-02-03',
      labels: ['Bug'],
    });
  });

  test('an emptied title goes back to the saved one', async ({ page, project }) => {
    const id = await project.task('Keep me', { column: 'Todo' });
    await open(page, project, id);
    await panel(page).getByLabel('Title').fill('');
    await panel(page).getByLabel('Title').press('Tab');
    await expect(panel(page).getByLabel('Title')).toHaveValue('Keep me');
  });

  test('the description is edited as Markdown, with focus following the editor', async ({ page, project }) => {
    const id = await project.task('Describe me', { column: 'Todo' });
    await open(page, project, id);
    await expect(panel(page).getByText('No description.')).toBeVisible();
    await page.getByRole('button', { name: 'Edit description' }).click();
    const box = page.getByRole('textbox', { name: 'Description' });
    await expect(box).toBeFocused();
    await box.fill('Some **bold** text');
    await page.getByRole('button', { name: 'Save description' }).click();
    await expect(announcement(page)).toHaveText(`${id}: description saved.`);
    await expect(panel(page).locator('strong', { hasText: 'bold' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit description' })).toBeFocused();

    // Cancel throws the draft away.
    await page.getByRole('button', { name: 'Edit description' }).click();
    await box.fill('Never mind');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Edit description' })).toBeFocused();
    await page.getByRole('button', { name: 'Edit description' }).click();
    await expect(box).toHaveValue('Some **bold** text');
  });

  // TL-32: saving anything else used to reset the description box to the saved text.
  test.describe('unsaved text survives other changes to the task', () => {
    const changes: Record<string, (page: Page, id: string) => Promise<unknown>> = {
      'the title, saved with Enter': async (page) => {
        await panel(page).getByLabel('Title').fill('New title');
        await panel(page).getByLabel('Title').press('Enter');
      },
      'the title, saved by leaving it': async (page) => {
        await panel(page).getByLabel('Title').fill('New title');
        await panel(page).getByLabel('Title').press('Tab');
      },
      'the priority': (page) => panel(page).getByLabel('Priority').selectOption('High'),
      'the assignee': (page) => panel(page).getByLabel('Assignee').selectOption({ label: 'Wes Writer (@wes)' }),
      'the due date': (page) => panel(page).getByLabel('Due date').fill('2027-05-06'),
      'a label': (page) => panel(page).getByRole('checkbox', { name: 'Bug' }).check(),
      'the column': (page) => panel(page).getByLabel('Column').selectOption('Done'),
    };
    for (const [what, change] of Object.entries(changes)) {
      test(`changing ${what}`, async ({ page, project }) => {
        const id = await project.task('Draft holder', { column: 'Todo', description: 'Saved description' });
        await rest('POST', `/projects/${project.key}/labels`, { name: 'Bug', colour: 'red' });
        await open(page, project, id);
        await startDrafts(page);
        await change(page, id);
        await expect(announcement(page)).toContainText(/saved\.|Moved /);
        await expect(page.getByRole('textbox', { name: 'Description' })).toHaveValue('Unsaved description');
        await expect(page.getByLabel('Add a comment')).toHaveValue('Unsent comment');
      });
    }

    test('sending a comment keeps the description draft and empties the comment box', async ({ page, project }) => {
      const id = await project.task('Draft holder', { column: 'Todo', description: 'Saved description' });
      await open(page, project, id);
      await startDrafts(page);
      await page.getByRole('button', { name: 'Comment', exact: true }).click();
      await expect(announcement(page)).toHaveText(`Comment added to ${id}.`);
      await expect(page.getByRole('textbox', { name: 'Description' })).toHaveValue('Unsaved description');
      await expect(page.getByLabel('Add a comment')).toHaveValue('');
    });

    test('a half-typed title survives another field saving', async ({ page, project }) => {
      const id = await project.task('Half', { column: 'Todo' });
      await open(page, project, id);
      const title = panel(page).getByLabel('Title');
      // Typed, but not yet committed: the box still has focus.
      await title.press('End');
      await title.pressSequentially(' typed');
      await panel(page)
        .getByLabel('Priority')
        .evaluate((el: HTMLSelectElement) => {
          el.value = 'low';
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
      await expect(announcement(page)).toHaveText(`${id}: priority saved.`);
      await expect(title).toHaveValue('Half typed');
    });

    test('a change made elsewhere does not replace the draft', async ({ page, project }) => {
      const id = await project.task('Draft holder', { column: 'Todo', description: 'Saved description' });
      await open(page, project, id);
      await startDrafts(page);
      await rest('PATCH', `/tasks/${id}`, { description: 'Changed by an agent', title: 'Renamed by an agent' });
      // The next save brings the agent's changes to the page.
      await panel(page).getByLabel('Priority').selectOption('Low');
      await expect(panel(page).getByLabel('Title')).toHaveValue('Renamed by an agent');
      await expect(page.getByRole('textbox', { name: 'Description' })).toHaveValue('Unsaved description');
    });
  });

  // TL-26: every way out of a task with unsaved text asks first.
  test.describe('leaving with unsaved text', () => {
    test('Escape asks; Keep editing returns to the draft; Discard closes', async ({ page, project }) => {
      const id = await project.task('Guarded', { column: 'Todo' });
      await open(page, project, id);
      await page.getByRole('button', { name: 'Edit description' }).click();
      await page.getByRole('textbox', { name: 'Description' }).fill('Draft');
      await page.keyboard.press('Escape');
      const dialog = leaveDialog(page, id);
      await expect(dialog).toContainText('Your changes to the description will be lost.');
      await dialog.getByRole('button', { name: 'Keep editing' }).click();
      await expect(page.getByRole('textbox', { name: 'Description' })).toBeFocused();
      await expect(page.getByRole('textbox', { name: 'Description' })).toHaveValue('Draft');

      await page.keyboard.press('Escape');
      await dialog.getByRole('button', { name: 'Discard' }).click();
      await expect(panel(page)).toHaveCount(0);
      await expect(cardLink(page, id)).toBeFocused();
    });

    test('the Close button asks, and names both drafts', async ({ page, project }) => {
      const id = await project.task('Guarded', { column: 'Todo' });
      await open(page, project, id);
      await startDrafts(page);
      await panel(page).getByRole('button', { name: 'Close' }).click();
      await expect(leaveDialog(page, id)).toContainText('Your changes to the description and your unsent comment will be lost.');
      // Focus starts on the safe answer. Escape in the dialog closes the dialog, not the task.
      await expect(leaveDialog(page, id).getByRole('button', { name: 'Keep editing' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(leaveDialog(page, id)).toBeHidden();
      await expect(page.getByLabel('Add a comment')).toHaveValue('Unsent comment');
    });

    test('a link to another page asks, and goes there on Discard', async ({ page, project }) => {
      const id = await project.task('Guarded', { column: 'Todo' });
      await open(page, project, id);
      await page.getByLabel('Add a comment').fill('Unsent comment');
      await page.getByRole('navigation').getByRole('link', { name: 'Search' }).click();
      await expect(leaveDialog(page, id)).toContainText('Your unsent comment will be lost.');
      await expect(page).toHaveURL(new RegExp(`\\?task=${id}$`));
      await leaveDialog(page, id).getByRole('button', { name: 'Keep editing' }).click();
      await expect(page.getByLabel('Add a comment')).toBeFocused();

      await page.getByRole('navigation').getByRole('link', { name: 'Search' }).click();
      await leaveDialog(page, id).getByRole('button', { name: 'Discard' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Search tasks' })).toBeVisible();
    });

    test('opening another task asks, and the next task starts clean', async ({ page, project }) => {
      const first = await project.task('First', { column: 'Todo' });
      const second = await project.task('Second', { column: 'Todo' });
      await open(page, project, first);
      await page.getByLabel('Add a comment').fill('Unsent comment');
      await cardLink(page, second).click();
      await leaveDialog(page, first).getByRole('button', { name: 'Discard' }).click();
      await expect(panel(page).getByLabel('Title')).toHaveValue('Second');
      await expect(page.getByLabel('Add a comment')).toHaveValue('');
      await expect(panel(page).getByRole('heading', { name: `Task ${second}` })).toBeFocused();
    });

    test('the Back button asks', async ({ page, project }) => {
      const id = await project.task('Guarded', { column: 'Todo' });
      await page.goto(`/p/${project.key}`);
      await cardLink(page, id).click();
      await page.getByLabel('Add a comment').fill('Unsent comment');
      await page.goBack();
      await expect(leaveDialog(page, id)).toBeVisible();
      await expect(page.getByLabel('Add a comment')).toHaveValue('Unsent comment');
    });

    test('nothing asks when nothing is unsaved', async ({ page, project }) => {
      const id = await project.task('Clean', { column: 'Todo', description: 'Saved' });
      await open(page, project, id);
      // An opened but unchanged editor is not a draft.
      await page.getByRole('button', { name: 'Edit description' }).click();
      await page.keyboard.press('Escape');
      await expect(panel(page)).toHaveCount(0);
    });
  });

  // Screen readers jump from region to region, so a long comment is one keypress to get past.
  test('each comment is a region named by its number and author', async ({ page, project, browser }) => {
    const id = await project.task('Discuss', { column: 'Todo' });
    await rest('POST', `/tasks/${id}/comments`, { body: 'A long one:\n\n- first\n- second\n\nAnd more.' });
    const their = await (await browser.newContext({ storageState: ACCOUNTS.writer.state })).newPage();
    await open(their, project, id);
    await their.getByLabel('Add a comment').fill('Short reply');
    await their.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(announcement(their)).toHaveText(`Comment added to ${id}.`);
    await their.context().close();

    await open(page, project, id);
    const comments = panel(page).getByRole('region');
    await expect(comments).toHaveCount(2);
    await expect(comments.nth(0)).toHaveAccessibleName('Comment 1 by ada');
    await expect(comments.nth(1)).toHaveAccessibleName('Comment 2 by wes');
    await expect(comments.nth(0).getByRole('listitem')).toHaveText(['first', 'second']);
    await expect(comments.nth(1)).toContainText('Short reply');
    // The comments are not also a list: the heading already says how many there are.
    await expect(panel(page).getByRole('heading', { name: 'Comments (2)' })).toBeVisible();
    await expect(
      panel(page)
        .getByRole('listitem')
        .filter({ has: page.getByRole('region') }),
    ).toHaveCount(0);
  });

  test('comments are added in order and rendered as Markdown', async ({ page, project }) => {
    const id = await project.task('Discuss', { column: 'Todo' });
    await rest('POST', `/tasks/${id}/comments`, { body: 'From the API' });
    await open(page, project, id);
    await page.getByLabel('Add a comment').fill('A *reply* here');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(announcement(page)).toHaveText(`Comment added to ${id}.`);
    await expect(panel(page).getByRole('heading', { name: 'Comments (2)' })).toBeVisible();
    const comments = panel(page).getByRole('region', { name: /^Comment \d/ });
    // Dates are written out: day, month in words, year, then a 24-hour time.
    await expect(comments.first().locator('time')).toHaveText(/^\d{1,2} [A-Z][a-z]+ \d{4} at \d\d:\d\d$/);
    await expect(comments).toHaveText([/@ada.*From the API/s, /@ada.*A reply here/s]);
    await expect(comments.last().locator('em')).toHaveText('reply');
  });

  test.describe('in another time zone', () => {
    test.use({ timezoneId: 'Asia/Tokyo' });
    test("times are in the reader's zone, also when the page is loaded with the task open", async ({ page, project }) => {
      const id = await project.task('Zoned', { column: 'Todo' });
      const { comment } = await rest('POST', `/tasks/${id}/comments`, { body: 'When?' });
      const tokyo = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(comment.created_at));
      const time = panel(page).getByRole('region', { name: 'Comment 1 by ada' }).locator('time');
      // The server doesn't know the reader's zone; the page corrects the time once it is running.
      await open(page, project, id);
      await expect(time).toHaveText(new RegExp(` at ${tokyo}$`));
      await page.goto(`/p/${project.key}`);
      await cardLink(page, id).click();
      await expect(time).toHaveText(new RegExp(` at ${tokyo}$`));
    });
  });

  test('Markdown cannot inject scripts or event handlers', async ({ page, project }) => {
    const id = await project.task('Hostile', {
      column: 'Todo',
      description: '<img src=x onerror="window.__pwned=1"> <script>window.__pwned=1</script> [link](javascript:window.__pwned=1) safe text',
    });
    await open(page, project, id);
    await expect(panel(page).getByText('safe text')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined();
    await expect(panel(page).locator('script, [onerror], a[href^="javascript:"]')).toHaveCount(0);
  });

  test('moving into a blocked column from the panel asks for the reason in place', async ({ page, project }) => {
    const id = await project.task('Stuck', { column: 'Todo' });
    await open(page, project, id);
    await panel(page).getByLabel('Column').selectOption('Blocked');
    await panel(page).getByLabel('Why is it blocked? (required for Blocked)').fill('Waiting on a vendor');
    await panel(page).getByRole('button', { name: 'Move', exact: true }).click();
    await expect(announcement(page)).toHaveText(`Moved ${id} to Blocked.`);
    await expect(panel(page).getByText('Blocked: Waiting on a vendor')).toBeVisible();
    expect(await cardsIn(page, 'Blocked')).toEqual([id]);
  });

  test('archiving asks first, removes the card, and a manager can restore it', async ({ page, project }) => {
    const id = await project.task('Old news', { column: 'Todo' });
    await open(page, project, id);
    await panel(page).getByRole('button', { name: 'Archive' }).click();
    const dialog = page.getByRole('dialog', { name: `Archive ${id}?` });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(card(page, id)).toBeVisible();

    await panel(page).getByRole('button', { name: 'Archive' }).click();
    await dialog.getByRole('button', { name: 'Archive task' }).click();
    await expect(announcement(page)).toHaveText(`${id} archived. A manager or admin can restore it.`);
    await expect(panel(page)).toHaveCount(0);
    await expect(card(page, id)).toHaveCount(0);

    await open(page, project, id);
    await expect(panel(page).getByText('This task is archived and read-only.')).toBeVisible();
    await expect(panel(page).getByLabel('Title')).toBeDisabled();
    await panel(page).getByRole('button', { name: 'Restore task' }).click();
    await expect(announcement(page)).toContainText(`${id} restored to Todo.`);
    await expect(card(page, id)).toBeVisible();
    await expect(panel(page).getByRole('heading', { name: `Task ${id}` })).toBeFocused();
  });

  test('a task that does not exist says so', async ({ page, project }) => {
    await page.goto(`/p/${project.key}?task=${project.key}-999`);
    await expect(panel(page).getByRole('alert')).toContainText(`${project.key}-999`);
  });

  test.describe('as a member with write access', () => {
    test.use({ storageState: ACCOUNTS.writer.state });
    test('can edit and comment, and the comment is theirs', async ({ page, project }) => {
      const id = await project.task('Shared', { column: 'Todo' });
      await open(page, project, id);
      await page.getByLabel('Add a comment').fill('On it');
      await page.getByRole('button', { name: 'Comment', exact: true }).click();
      await expect(panel(page).getByRole('region', { name: 'Comment 1 by wes' })).toHaveText(/@wes.*On it/s);
    });
  });
});
