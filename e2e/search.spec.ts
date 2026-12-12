import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const EMAIL = 'demo@example.com';
const PASSWORD = 'Demo12345!';
const MARK = 'searche2e';

const viewports = [
  ['desktop', { width: 1280, height: 720 }],
  ['phone', { width: 375, height: 812 }],
] as const;

async function loginViaApi(request: APIRequestContext) {
  const res = await request.post('api/login', { data: { email: EMAIL, password: PASSWORD } });
  expect(res.status()).toBe(200);
}

async function cleanup(request: APIRequestContext) {
  const res = await request.get('api/todos');
  if (!res.ok()) return;
  const body = await res.json();
  for (const t of body.todos ?? []) {
    if (typeof t.title === 'string' && t.title.includes(MARK)) {
      await request.delete(`api/todos/${t.id}`);
    }
  }
}

async function addTodo(request: APIRequestContext, title: string, priority = 'MEDIUM') {
  const res = await request.post('api/add-todos', {
    data: { title, description: '', priority, tags: [] },
  });
  expect(res.status()).toBe(201);
}

async function loginViaUi(page: Page) {
  await page.goto('./');
  await page.getByRole('textbox', { name: 'EMAIL' }).fill(EMAIL);
  await page.getByRole('textbox', { name: 'PASSWORD' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/my-todo/);
  await expect(searchBox(page)).toBeVisible();
}

const searchBox = (page: Page) => page.getByPlaceholder(/search/i).first();

test.describe('search todos by title (UI)', () => {
  test.beforeEach(async ({ request }) => {
    await loginViaApi(request);
    await cleanup(request);
  });

  test.afterEach(async ({ request }) => {
    await cleanup(request);
  });

  for (const [name, viewport] of viewports) {
    test(`filters by title, case-insensitively, on ${name}`, async ({ page, request }) => {
      const run = Date.now().toString(36);
      const buy = `Buy milk ${MARK} ${run}`;
      const walk = `Walk dog ${MARK} ${run}`;
      await page.setViewportSize(viewport);
      await addTodo(request, buy);
      await addTodo(request, walk);
      await loginViaUi(page);

      // Both todos exist before searching.
      await expect(page.getByText(buy, { exact: true })).toBeVisible();
      await expect(page.getByText(walk, { exact: true })).toBeVisible();

      // Search "buy": only the matching title remains (case-insensitive).
      await searchBox(page).fill('buy');
      await expect(page.getByText(buy, { exact: true })).toBeVisible();
      await expect(page.getByText(walk, { exact: true })).toHaveCount(0);

      // The page reports how many results match the query.
      await expect(page.getByText(/\d+\s+results?\s+for/i)).toBeVisible();
    });
  }

  test('shows an exact result count for a unique query', async ({ page, request }) => {
    const run = Date.now().toString(36);
    const title = `Buy milk ${MARK} ${run}`;
    await addTodo(request, title);
    await loginViaUi(page);

    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await searchBox(page).fill(title.toUpperCase());

    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByText(/1\s+results?\s+for/i)).toBeVisible();
  });

  test('clears on Escape and restores all todos', async ({ page, request }) => {
    const run = Date.now().toString(36);
    const buy = `Buy milk ${MARK} ${run}`;
    const walk = `Walk dog ${MARK} ${run}`;
    await addTodo(request, buy);
    await addTodo(request, walk);
    await loginViaUi(page);

    await searchBox(page).fill('buy');
    await expect(page.getByText(walk, { exact: true })).toHaveCount(0);

    await searchBox(page).press('Escape');
    await expect(searchBox(page)).toHaveValue('');
    await expect(page.getByText(buy, { exact: true })).toBeVisible();
    await expect(page.getByText(walk, { exact: true })).toBeVisible();
  });

  test('treats special characters literally and shows a no-results state', async ({ page, request }) => {
    const run = Date.now().toString(36);
    const buy = `Buy milk ${MARK} ${run}`;
    const walk = `Walk dog ${MARK} ${run}`;
    await addTodo(request, buy);
    await addTodo(request, walk);
    await loginViaUi(page);

    await expect(page.getByText(buy, { exact: true })).toBeVisible();

    // No title contains the literal "%_\": a wildcard/raw-SQL match would show everything.
    await searchBox(page).fill('%_\\');
    await expect(page.getByText(walk, { exact: true })).toHaveCount(0);
    await expect(page.getByText(/no results/i)).toBeVisible();
  });

  test('combines with the priority filter (AND)', async ({ page, request }) => {
    const run = Date.now().toString(36);
    const base = `Buy ${MARK} ${run}`;
    const high = `${base} high`;
    const med = `${base} med`;
    const highOther = `Walk dog ${MARK} ${run}`;
    await addTodo(request, high, 'HIGH');
    await addTodo(request, med, 'MEDIUM');
    await addTodo(request, highOther, 'HIGH');
    await loginViaUi(page);

    // Search keeps both matching titles (and drops the non-matching HIGH todo).
    await searchBox(page).fill(base);
    await expect(page.getByText(high, { exact: true })).toBeVisible();
    await expect(page.getByText(med, { exact: true })).toBeVisible();

    // Adding the HIGH priority filter leaves only the HIGH matching todo.
    await page.getByRole('button', { name: 'High', exact: true }).click();
    await expect(page.getByText(high, { exact: true })).toBeVisible();
    await expect(page.getByText(med, { exact: true })).toHaveCount(0);
    await expect(page.getByText(highOther, { exact: true })).toHaveCount(0);
  });
});

test.describe('search todos by title (API)', () => {
  test('filters by title and is case-insensitive', async ({ request }) => {
    await loginViaApi(request);
    await cleanup(request);
    const run = Date.now().toString(36);
    const buy = `Buy milk ${MARK} ${run}`;
    const walk = `Walk dog ${MARK} ${run}`;
    await addTodo(request, buy);
    await addTodo(request, walk);

    const res = await request.get('api/todos', { params: { search: 'BUY' } });
    expect(res.status()).toBe(200);
    const { todos } = await res.json();
    expect(todos.some((t: { title: string }) => t.title === buy)).toBe(true);
    expect(todos.every((t: { title: string }) => /buy/i.test(t.title))).toBe(true);
    await cleanup(request);
  });

  test('rejects anonymous callers', async ({ request }) => {
    const res = await request.get('api/todos');
    expect(res.status()).toBe(401);
  });

  test('empty search returns all and special characters are literal', async ({ request }) => {
    await loginViaApi(request);
    await cleanup(request);
    const run = Date.now().toString(36);
    const buy = `Buy milk ${MARK} ${run}`;
    const walk = `Walk dog ${MARK} ${run}`;
    await addTodo(request, buy);
    await addTodo(request, walk);

    const all = await (await request.get('api/todos')).json();
    expect(all.todos.some((t: { title: string }) => t.title === buy)).toBe(true);
    expect(all.todos.some((t: { title: string }) => t.title === walk)).toBe(true);

    const pct = await request.get('api/todos', { params: { search: '%' } });
    expect(pct.status()).toBe(200);
    const pctBody = await pct.json();
    expect(pctBody.todos.every((t: { title: string }) => t.title.includes('%'))).toBe(true);
    await cleanup(request);
  });
});
