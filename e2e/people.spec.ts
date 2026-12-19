import type { Page } from '@playwright/test';

import { ACCOUNTS, PASSWORD, announcement, answer, expect, otherBrowser, rest, signIn, test, uniqueKey } from './world';

const person = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name }) });
/** A throwaway account, so these tests never change the shared ones. */
async function makePerson() {
  const username = `u${uniqueKey().toLowerCase()}`;
  const name = `Person ${username}`;
  const email = `${username}@example.com`;
  await rest('POST', '/accounts', { username, name, email, password: PASSWORD });
  return { username, name, email };
}

test.describe('people', () => {
  test('accounts are listed under a heading each, and your own row cannot demote you', async ({ page }) => {
    await page.goto('/people');
    await expect(page).toHaveTitle('People - Toralane');
    const me = person(page, ACCOUNTS.admin.name);
    await expect(me.getByText('@ada · admin · ada@example.com · you')).toBeVisible();
    await expect(me.getByLabel('Role')).toHaveCount(0);
    await expect(me.getByRole('button', { name: 'Deactivate' })).toHaveCount(0);
    await expect(person(page, ACCOUNTS.agent.name).getByText('@bot · member · agent')).toBeVisible();
  });

  test('a new person can sign in with the password given', async ({ page, browser }) => {
    const username = `u${uniqueKey().toLowerCase()}`;
    await page.goto('/people');
    // New account is a button at the top of the page; the form is in a dialog.
    const newAccount = page.getByRole('button', { name: 'New account' });
    expect((await newAccount.boundingBox())!.y).toBeLessThan((await person(page, ACCOUNTS.admin.name).boundingBox())!.y);
    await newAccount.click();
    const form = page.getByRole('dialog', { name: 'New account' });
    await expect(form.getByLabel('Username')).toBeFocused();
    await form.getByLabel('Username').fill(username);
    await form.getByLabel('Display name').fill(`New ${username}`);
    await form.getByLabel('Email (optional)').fill(`${username}@example.com`);
    await form.getByLabel('Initial password (optional)').fill(PASSWORD);
    await form.getByRole('button', { name: 'Create account' }).click();
    await expect(form).toBeHidden();
    await expect(announcement(page)).toHaveText(`Account New ${username} created.`);
    await expect(newAccount).toBeFocused();
    await expect(person(page, `New ${username}`).getByText(`@${username} · member · ${username}@example.com`)).toBeVisible();

    const their = await otherBrowser(browser);
    await signIn(their, `${username}@example.com`);
    await expect(their.getByText('You have no project access yet. Ask an admin for a grant.')).toBeVisible();
    await their.context().close();
  });

  test('an agent account needs no email or password', async ({ page }) => {
    const username = `a${uniqueKey().toLowerCase()}`;
    await page.goto('/people');
    await page.getByRole('button', { name: 'New account' }).click();
    const form = page.getByRole('dialog', { name: 'New account' });
    await expect(form.getByLabel('Username')).toBeFocused();
    await form.getByLabel('Username').fill(username);
    await form.getByLabel('Display name').fill(`Agent ${username}`);
    await form.getByLabel('This account is an agent').check();
    await form.getByRole('button', { name: 'Create account' }).click();
    await expect(announcement(page)).toHaveText(`Account Agent ${username} created.`);
    await expect(person(page, `Agent ${username}`).getByText(`@${username} · member · agent`)).toBeVisible();
    // Nobody signs in as an agent, so there is no password to set.
    await expect(person(page, `Agent ${username}`).getByText('Set password')).toHaveCount(0);
  });

  test('a duplicate username is refused with the reason', async ({ page }) => {
    await page.goto('/people');
    await page.getByRole('button', { name: 'New account' }).click();
    const form = page.getByRole('dialog', { name: 'New account' });
    await expect(form.getByLabel('Username')).toBeFocused();
    await form.getByLabel('Username').fill(ACCOUNTS.writer.username);
    await form.getByLabel('Display name').fill('Second Wes');
    await form.getByRole('button', { name: 'Create account' }).click();
    // The dialog stays open with the reason and what was typed.
    await expect(form.getByRole('alert')).toHaveText('An account with that username or email already exists. Pick another.');
    await expect(form.getByLabel('Display name')).toHaveValue('Second Wes');
  });

  test('project access is granted and removed, and decides what they see', async ({ page, project, browser }) => {
    const them = await makePerson();
    await page.goto('/people');
    const row = person(page, them.name);
    await row.getByLabel(`${project.name} (${project.key})`).selectOption('write');
    await row.getByRole('button', { name: 'Save access' }).click();
    await expect(announcement(page)).toHaveText(`${them.name}: write access to ${project.name}.`);
    await expect(row.getByRole('button', { name: 'Save access' })).toBeFocused();

    const their = await otherBrowser(browser);
    await signIn(their, them.email);
    await expect(their.getByText('Your access: write')).toBeVisible();

    await row.getByLabel(`${project.name} (${project.key})`).selectOption('none');
    await row.getByRole('button', { name: 'Save access' }).click();
    await expect(announcement(page)).toHaveText(`${them.name}: no access to ${project.name}.`);
    await their.goto(`/p/${project.key}`);
    await expect(their.getByRole('heading', { level: 1, name: 'Project not found' })).toBeVisible();
    await their.context().close();

    await row.getByRole('button', { name: 'Save access' }).click();
    await expect(announcement(page)).toHaveText('No changes to save.');
  });

  test('a role change shows at once and gives the new powers', async ({ page, browser }) => {
    const them = await makePerson();
    await page.goto('/people');
    const row = person(page, them.name);
    await row.getByLabel('Role').selectOption('admin');
    await row.getByRole('button', { name: 'Save role' }).click();
    await expect(announcement(page)).toHaveText(`${them.name} is now an admin.`);
    await expect(row.getByText(`@${them.username} · admin`)).toBeVisible();
    await expect(row.getByLabel('Role')).toHaveValue('admin');

    const their = await otherBrowser(browser);
    await signIn(their, them.email);
    await expect(their.getByRole('navigation').getByRole('link', { name: 'People' })).toBeVisible();
    await their.context().close();
  });

  test('a deactivated person cannot sign in until reactivated', async ({ page, browser }) => {
    const them = await makePerson();
    await page.goto('/people');
    const row = person(page, them.name);
    await row.getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByRole('dialog', { name: `Deactivate ${them.name}?` })).toContainText(
      'They can no longer sign in and their tokens stop working.',
    );
    await answer(page, `Deactivate ${them.name}?`, 'Deactivate');
    await expect(announcement(page)).toHaveText(`${them.name} deactivated.`);
    await expect(row.getByText('· deactivated')).toBeVisible();

    const their = await otherBrowser(browser);
    await their.goto('/login');
    await their.getByLabel('Email').fill(them.email);
    await their.getByLabel('Password').fill(PASSWORD);
    // The app heads for the project list and is sent straight back to the sign-in form.
    const bounced = their.waitForResponse((r) => new URL(r.url()).pathname === '/');
    await their.getByRole('button', { name: 'Sign in' }).click();
    await bounced;
    await expect(their).toHaveURL(/\/login$/);
    await expect(their.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

    await row.getByRole('button', { name: 'Reactivate' }).click();
    await expect(announcement(page)).toHaveText(`${them.name} reactivated.`);
    await their.goto('/');
    await expect(their.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await their.context().close();
  });

  test("an admin can set someone's password, which signs them out", async ({ page, browser }) => {
    const them = await makePerson();
    const their = await otherBrowser(browser);
    await signIn(their, them.email);

    await page.goto('/people');
    const row = person(page, them.name);
    // A native disclosure.
    await row.locator('summary', { hasText: 'Set password' }).click();
    await row.getByLabel(/password/i).fill('a-brand-new-password');
    await row.getByRole('button', { name: 'Set password' }).click();
    await expect(announcement(page)).toHaveText(
      `Password set for ${them.name}. They have been signed out and must sign in with the new password.`,
    );

    await their.goto('/');
    await expect(their).toHaveURL(/\/login$/);
    await signIn(their, them.email, 'a-brand-new-password');
    await their.context().close();
  });

  test("an admin can create and revoke another account's tokens", async ({ page }) => {
    await page.goto('/people');
    const row = person(page, ACCOUNTS.agent.name);
    await row.locator('summary', { hasText: 'Tokens' }).click();
    const name = `CI ${uniqueKey()}`;
    await row.getByLabel('Token name').fill(name);
    await row.getByRole('button', { name: 'Create token' }).click();
    const token = (await row.getByTestId('new-token').locator('code').innerText()).trim();
    const who = await page.request.get('/api/v1/whoami', { headers: { authorization: `Bearer ${token}` } });
    expect(await who.json()).toMatchObject({ username: ACCOUNTS.agent.username });

    await row.getByRole('button', { name: `Revoke ${name}` }).click();
    await expect(announcement(page)).toHaveText(`Token ${name} revoked.`);
    await expect(row.getByRole('rowheader', { name })).toHaveCount(0);
    const after = await page.request.get('/api/v1/whoami', { headers: { authorization: `Bearer ${token}` } });
    expect(after.status()).toBe(401);
  });
});
