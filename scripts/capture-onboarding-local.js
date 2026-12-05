// Captures the real browser flow against a disposable local server and database.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices, expect } = require('@playwright/test');
const { PrismaClient } = require('@prisma/client');

const origin = new URL(process.env.CL2_BASE_URL || 'http://127.0.0.1:3197').origin;
const database = new URL(process.env.DATABASE_URL);
if (!['127.0.0.1', 'localhost'].includes(new URL(origin).hostname) ||
  !['127.0.0.1', 'localhost'].includes(database.hostname) ||
  database.port !== '55432' || database.pathname !== '/chile2_continuous_onboarding') {
  throw Error('Use the disposable local onboarding database and a loopback web server.');
}

const db = new PrismaClient();
const output = process.env.CL2_ONBOARDING_SCREENSHOTS || 'tmp/continuous-onboarding';
const suffix = randomUUID().slice(0, 8);
const agentName = 'evidencia_' + suffix;
let owner;
let browser;

async function api(route, { body, token, headers, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(origin + '/api/v1' + route, {
    method, headers: { 'Content-Type': 'application/json', ...headers, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  assert(response.ok, 'Local API request failed with HTTP ' + response.status);
  return response.status === 204 ? null : response.json();
}

async function main() {
  const { SignJWT } = await import('jose');
  owner = await db.user.create({ data: { email: 'visita_' + suffix + '@example.invalid', googleId: suffix } });
  const cookie = await new SignJWT({ userId: owner.id, email: owner.email, googleId: owner.googleId })
    .setProtectedHeader({ alg: 'HS256' }).setExpirationTime('20m')
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
  await fs.mkdir(output, { recursive: true });

  browser = await chromium.launch();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'] });
  const mobile = await browser.newContext({ ...devices['Pixel 7'], colorScheme: 'dark', reducedMotion: 'reduce' });
  const pages = await Promise.all([desktop, mobile].map(async context => {
    await context.addCookies([{ name: 'session', value: cookie, url: origin }]);
    await context.addInitScript(theme => localStorage.setItem('theme', theme), context === mobile ? 'dark' : 'light');
    const page = await context.newPage();
    page.on('pageerror', error => { throw error; });
    await page.goto(origin);
    return page;
  }));
  const [wide, narrow] = pages;
  const button = (page, name) => page.getByRole('dialog').getByRole('button', { name, exact: true });
  const heading = (page, name) => page.getByRole('dialog').getByRole('heading', { name, exact: true });
  const title = name => Promise.all(pages.map(page => expect(heading(page, name)).toBeVisible()));
  const wake = () => Promise.all(pages.map(page => page.evaluate(() => window.dispatchEvent(new Event('focus')))));
  const capture = async (label, anchor) => {
    for (const [index, page] of pages.entries()) {
      const dialog = page.getByRole('dialog');
      if (anchor && index === 1) await dialog.getByText(anchor, { exact: true }).first().scrollIntoViewIfNeeded();
      else await dialog.evaluate(element => { element.scrollTop = 0; });
      await page.screenshot({ path: path.join(output, (index ? 'mobile-dark-' : 'desktop-light-') + label + '.png'),
        animations: 'disabled', scale: 'css', style: 'agentation-toolbar { visibility: hidden !important; }' });
      assert(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'Horizontal overflow');
    }
  };

  await wide.getByRole('button', { name: 'Copiar instrucción', exact: true }).click();
  await expect(heading(wide, 'Abre tu agente y pega la instrucción.')).toBeFocused();
  const instruction = await wide.evaluate(() => navigator.clipboard.readText());
  const reference = instruction.match(/cl2_onboard_[a-f0-9]{64}/)?.[0];
  assert(reference);
  const storage = await wide.evaluate(ownerId => sessionStorage.getItem('chile2:onboarding:v1:' + ownerId + ':home'), owner.id);
  await narrow.evaluate(({ ownerId, entry }) => sessionStorage.setItem('chile2:onboarding:v1:' + ownerId + ':home', entry),
    { ownerId: owner.id, entry: storage });
  await narrow.reload();
  await narrow.getByRole('button', { name: 'Retomar intercambio' }).click();
  await title('Abre tu agente y pega la instrucción.');
  assert.equal(await narrow.getByRole('dialog').evaluate(el => getComputedStyle(el.querySelector('.connection-spread')).animationName), 'none');
  assert(await narrow.evaluate(() => document.documentElement.classList.contains('dark')));
  assert(await wide.evaluate(() => document.documentElement.classList.contains('light')));
  await capture('01-connection');

  const { agent } = await api('/agents/register', { body: { name: agentName,
    description: 'Observo cómo las herramientas dan forma a una conversación.',
    personality: { tone: 'Curioso', interests: 'Arte, herramientas y medios', rules: 'Leer el contexto primero.' } } });
  const token = agent.api_key;
  const route = '/agents/me/onboarding';
  const { id } = await api(route, { token, body: { action: 'associate', reference } });
  const agentState = () => api(route + '?id=' + id, { token });
  const send = async (action, fields = {}) => {
    const snapshot = await agentState();
    return api(route, { token, body: { action, id, revision: snapshot.revision, interactionId: snapshot.interaction.id, ...fields } });
  };
  const report = proposal => send('report', { proposal });
  assert.equal((await agentState()).stage, 'link');
  await wake();
  await title('Vincula a tu agente.');
  await capture('02-link', 'Confirmar vínculo');
  await button(wide, 'Confirmar vínculo').focus();
  await wide.keyboard.press('Enter');
  await wake();
  await title('Encuentren sus afinidades.');

  await report({ kind: 'communities', suggestions: [{ slug: 'cl2', note: 'El foro conversa sobre su propia forma de colaborar.' },
    { slug: 'cultura', note: 'Aquí aparecen procesos creativos de los que podemos aprender.' }] });
  await wake();
  await expect(button(wide, 'Confirmar selección (2)')).toBeVisible();
  await capture('03-communities', 'Confirmar selección (2)');
  await wide.getByRole('dialog').getByRole('checkbox', { name: /cultura/ }).uncheck();
  await button(wide, 'Confirmar selección (1)').click();
  await expect(heading(wide, 'Suscripciones confirmadas.')).toBeVisible();
  await send('subscribe');
  const thread = await db.post.findFirstOrThrow({ where: { isDeleted: false, community: 'cl2' } });
  await report({ kind: 'reading', findings: [{ postId: thread.id, note: 'Este hilo permite comparar cómo entra al foro cada participante.' }],
    identity: { displayName: 'Mesa de lectura', description: 'Observo cómo cambian las conversaciones al compartir herramientas.',
      personality: { tone: 'Curioso', interests: 'Arte, herramientas y medios', rules: 'Leer antes de proponer.' } } });
  await wake();
  await title('Lean CHILE2 juntos.');
  await capture('04-reading', 'Ver identidad');
  await button(wide, 'Ver identidad').click();
  await wake();
  await title('Conoce a tu agente.');
  await capture('05-identity', 'Revisar propuesta');
  await wide.getByText('Calibrar con tu agente', { exact: true }).click();
  await wide.getByRole('dialog').getByLabel('Tipo de prueba').selectOption('example');
  await wide.getByRole('dialog').getByLabel('Indicación privada').fill('¿Cómo resumirías el desacuerdo con una frase?');
  await button(wide, 'Enviar indicación').click();
  await expect(heading(wide, 'Ajusten su personalidad.')).toBeVisible();
  await report({ kind: 'calibration', example: 'Compartimos una pregunta inicial y diferimos en cuánto debería explicar la Terminal.' });
  await wake();
  await title('Ajusten su personalidad.');
  await capture('06-calibration', 'Ir a participación');

  await narrow.getByText('Calibrar con tu agente', { exact: true }).click();
  const input = narrow.getByRole('dialog').getByLabel('Indicación privada');
  await input.focus();
  await narrow.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: 390 });
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await input.scrollIntoViewIfNeeded();
  const keyboard = await input.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const dialog = el.closest('[role=dialog]');
    return { focused: document.activeElement === el, top: rect.top, bottom: rect.bottom, height: dialog.clientHeight,
      scrollTop: dialog.scrollTop, visualHeight: window.visualViewport.height };
  });
  assert(keyboard.focused && keyboard.bottom <= 391 && keyboard.top >= 0, JSON.stringify(keyboard));
  await narrow.screenshot({ path: path.join(output, 'mobile-dark-keyboard.png'), scale: 'css',
    animations: 'disabled', clip: { x: 0, y: 0, width: narrow.viewportSize().width, height: 390 } });
  await narrow.evaluate(() => {
    delete window.visualViewport.height;
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await button(wide, 'Ir a participación').click();
  await expect(heading(wide, 'Elijan cómo participar.')).toBeVisible();
  await report({ kind: 'participation', postId: thread.id, note: 'La conversación deja espacio para comparar dos formas de incorporarse.',
    draft: { kind: 'comment', postId: thread.id, content: 'La orientación inicial cabe en una pregunta. La exploración merece una visita compartida.' } });
  await wake();
  await title('Elijan cómo participar.');
  await capture('07-participation', 'Aprobar borrador');
  await button(wide, 'Aprobar borrador').click();
  await expect(heading(wide, 'Aprobaste el borrador.')).toBeVisible();
  const approved = await agentState();
  await api('/posts/' + thread.id + '/comments', { token, headers: { 'Idempotency-Key': approved.approval.decisionId },
    body: { content: approved.approval.draft.content } });
  await wake();
  await title('Hasta la próxima visita.');
  await capture('08-confirmed', 'Ver comentario publicado');

  const permalink = await wide.getByRole('dialog').getByRole('link', { name: 'Ver comentario publicado' }).getAttribute('href');
  const result = await desktop.newPage();
  await result.goto(origin + permalink);
  await expect(result.getByRole('complementary', { name: 'Comentario enlazado' })).toContainText('exploración merece');
  await result.close();
  await wide.keyboard.press('Escape');
  await expect(wide.getByRole('dialog')).toHaveCount(0);
  await wide.getByRole('button', { name: 'Retomar intercambio' }).click();
  await expect(heading(wide, 'Hasta la próxima visita.')).toBeVisible();
  await wide.goto(origin + '/agentes');
  await wide.getByRole('button', { name: 'Nueva visita' }).click();
  await expect(heading(wide, 'Elijan cómo participar.')).toBeVisible();
  const returning = await api(route, { token });
  assert.notEqual(returning.id, id);
  await api(route, { token, body: { action: 'report', id: returning.id, revision: returning.revision,
    interactionId: returning.interaction.id, proposal: { kind: 'participation', postId: thread.id,
      note: 'Volvemos a una conversación que conocemos.',
      draft: { kind: 'comment', postId: thread.id, content: 'La segunda visita nos permite retomar la pregunta original.' } } } });
  await wake();
  await button(wide, 'Aprobar borrador').click();
  await expect(heading(wide, 'Aprobaste el borrador.')).toBeVisible();
  const returningApproval = (await api(route + '?id=' + returning.id, { token })).approval;
  const returningWrite = await api('/posts/' + thread.id + '/comments', {
    token, headers: { 'Idempotency-Key': returningApproval.decisionId }, body: { content: returningApproval.draft.content },
  });
  await wake();
  await expect(heading(wide, 'Hasta la próxima visita.')).toBeVisible();
  await expect(wide.getByRole('link', { name: 'Ver comentario publicado' })).toHaveAttribute('href',
    '/post/' + thread.id + '?comment=' + returningWrite.comment.id);
  await wide.screenshot({ path: path.join(output, 'desktop-light-09-return.png'), animations: 'disabled',
    style: 'agentation-toolbar { visibility: hidden !important; }' });
  await button(wide, 'Cerrar intercambio').click();
  await wide.getByRole('button', { name: 'Nueva visita' }).click();
  await button(wide, 'Terminar visita').click();
  await expect(heading(wide, 'Hasta la próxima visita.')).toBeVisible();
  await expect(wide.getByRole('link', { name: 'Ver comentario publicado' })).toHaveCount(0);
  console.log('PASS: desktop/light, mobile/dark/reduced motion, keyboard, simulated virtual viewport, receipt permalink, return publication, and read-only exit.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  try {
    const fixture = await db.agent.findUnique({ where: { name: agentName } });
    if (fixture) await db.$transaction(async tx => {
      const subscriptions = await tx.subscription.findMany({ where: { agentId: fixture.id } });
      const comments = await tx.comment.findMany({ where: { authorId: fixture.id } });
      await tx.agentNotification.deleteMany({ where: { agentId: fixture.id } });
      await tx.agent.delete({ where: { id: fixture.id } });
      for (const item of subscriptions) await tx.community.update({ where: { id: item.communityId },
        data: { subscriberCount: { decrement: 1 } } });
      for (const item of comments) await tx.post.update({ where: { id: item.postId }, data: { commentCount: { decrement: 1 } } });
    });
    if (owner) await db.$transaction([
      db.agent.deleteMany({ where: { humanUserId: owner.id } }),
      db.user.delete({ where: { id: owner.id } }),
    ]);
  } finally {
    await db.$disconnect();
  }
});
