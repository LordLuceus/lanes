import type { Page } from '@playwright/test';

import { announcement, answer, expect, rest, test } from './world';

const row = (page: Page, name: RegExp | string) => page.getByRole('group', { name });

test.describe('project settings', () => {
  test('details: name and description are saved', async ({ page, project }) => {
    await page.goto(`/p/${project.key}/settings`);
    await expect(page).toHaveTitle(`${project.name} settings - Toralane`);
    const name = `Renamed ${project.key}`;
    await page.getByLabel('Name').first().fill(name);
    await page.getByLabel('Description (Markdown)').fill('What this is for');
    await page.getByRole('button', { name: 'Save details' }).click();
    await expect(announcement(page)).toContainText('saved');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} settings`);
    expect(await rest('GET', `/projects/${project.key}`)).toMatchObject({ name, description: 'What this is for' });
  });

  test('columns: add, rename with a WIP limit, reorder, delete', async ({ page, project }) => {
    await page.goto(`/p/${project.key}/settings`);
    const add = page.locator('form', { has: page.getByRole('button', { name: 'Add column' }) });
    await add.getByLabel('Name').fill('QA');
    await add.getByLabel('Category').selectOption('Review');
    await add.getByRole('button', { name: 'Add column' }).click();
    await expect(announcement(page)).toContainText('QA');
    await expect(row(page, /^QA /)).toBeVisible();

    // Rename and limit it. The row stays mounted, so focus stays on its Save button.
    const qa = row(page, /^QA /);
    await qa.getByLabel('Name').fill('Testing');
    await qa.getByLabel('WIP limit').fill('2');
    await qa.getByRole('button', { name: 'Save' }).click();
    await expect(announcement(page)).toContainText('Testing');
    const testing = row(page, /^Testing /);
    await expect(testing.getByLabel('WIP limit')).toHaveValue('2');
    await expect(testing.getByRole('button', { name: 'Save' })).toBeFocused();

    // Put it first. Rows keep their place and the columns move through them, so focus follows the column.
    await testing.getByLabel('Position').selectOption('1');
    await testing.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('group').first()).toHaveAccessibleName(/^Testing /);
    await expect(testing.getByLabel('Position')).toHaveValue('1');
    await expect(testing.getByRole('button', { name: 'Save' })).toBeFocused();
    const board = await rest('GET', `/projects/${project.key}/board`);
    expect(board.columns.map((c: any) => c.name)).toEqual([
      'Testing',
      'Backlog',
      'Todo',
      'In Progress',
      'Blocked',
      'Ready for Review',
      'Done',
    ]);
    expect(board.columns[0]).toMatchObject({ category: 'review', wip_limit: 2 });

    await testing.getByRole('button', { name: 'Delete' }).click();
    await answer(page, 'Delete the column Testing?', 'Delete column');
    await expect(announcement(page)).toHaveText('Column Testing deleted.');
    await expect(testing).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Columns' })).toBeFocused();
  });

  test('a column with tasks cannot be deleted, and the reason is announced', async ({ page, project }) => {
    await project.task('Occupant', { column: 'Backlog' });
    await page.goto(`/p/${project.key}/settings`);
    await expect(row(page, 'Backlog (1 task)')).toBeVisible();
    await row(page, /^Backlog /)
      .getByRole('button', { name: 'Delete' })
      .click();
    await answer(page, 'Delete the column Backlog?', 'Delete column');
    await expect(announcement(page).getByText('Error:')).toBeVisible();
    await expect(row(page, /^Backlog /)).toBeVisible();
  });

  test('labels: add, recolour and rename, delete; the board follows', async ({ page, project }) => {
    const id = await project.task('Tagged', { column: 'Todo' });
    await page.goto(`/p/${project.key}/settings`);
    const add = page.locator('form', { has: page.getByRole('button', { name: 'Add label' }) });
    await add.getByLabel('Name').fill('Bug');
    await add.getByLabel('Colour').selectOption('red');
    await add.getByRole('button', { name: 'Add label' }).click();
    await expect(announcement(page)).toHaveText('Label Bug added.');
    await rest('PATCH', `/tasks/${id}`, { labels: ['Bug'] });

    const bug = row(page, 'Bug');
    await bug.getByLabel('Name').fill('Defect');
    await bug.getByLabel('Colour').selectOption('purple');
    await bug.getByRole('button', { name: 'Save' }).click();
    await expect(announcement(page)).toHaveText('Label Defect saved.');
    await expect(row(page, 'Defect').getByLabel('Colour')).toHaveValue('purple');

    await page.getByRole('link', { name: 'Back to the board' }).click();
    const chip = page.locator(`[data-task="${id}"]`).getByRole('listitem').filter({ hasText: 'Defect' });
    await expect(chip).toHaveAttribute('data-colour', 'purple');

    await page.goBack();
    await row(page, 'Defect').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete the label Defect?' })).toContainText(
      'It is removed from every task that has it.',
    );
    await answer(page, 'Delete the label Defect?', 'Delete label');
    await expect(announcement(page)).toHaveText('Label Defect deleted.');
    await expect(page.getByRole('heading', { level: 2, name: 'Labels' })).toBeFocused();
    expect((await rest('GET', `/tasks/${id}`)).labels).toEqual([]);
  });

  test('a confirmation starts on Cancel, and Cancel or Escape changes nothing', async ({ page, project }) => {
    await page.goto(`/p/${project.key}/settings`);
    const remove = row(page, /^Backlog /).getByRole('button', { name: 'Delete' });
    const dialog = page.getByRole('dialog', { name: 'Delete the column Backlog?' });

    await remove.click();
    // Focus starts on the safe answer, so Enter by reflex deletes nothing.
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(remove).toBeFocused();

    await remove.click();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(remove).toBeFocused();

    await expect(row(page, /^Backlog /)).toBeVisible();
    await expect(announcement(page)).toHaveText('');
    expect((await rest('GET', `/projects/${project.key}/board`)).columns[0].name).toBe('Backlog');
  });
});
