// Called by the local-only onboarding contract suite.
const assert = require('node:assert/strict');

module.exports = async function verifyContinuous({ request, db, register, owner, session, other, otherToken, thread, community, suffix }) {
  const human = '/api/v1/account/onboarding';
  const agent = '/api/v1/agents/me/onboarding';
  const fresh = await register('guided');
  const browser = (path, options) => request(human + path, { session, ...options });
  const harness = (path, options) => request(agent + path, { token: fresh.token, session: null, ...options });
  const act = (snapshot, decision, options) => browser('', { method: 'PATCH',
    body: { id: snapshot.id, revision: snapshot.revision, interactionId: snapshot.interaction.id, decision }, ...options });
  const report = (snapshot, proposal, options) => harness('', { method: 'POST',
    body: { action: 'report', id: snapshot.id, revision: snapshot.revision, interactionId: snapshot.interaction.id, proposal }, ...options });
  const associate = (reference, options) => harness('', { method: 'POST',
    body: { action: 'associate', reference }, ...options });
  const byId = id => '?id=' + id;

  await browser('', { method: 'POST', status: 401, origin: 'https://another.invalid', body: {} });
  const expired = await browser('', { method: 'POST', body: {} });
  await db.agentOnboarding.update({ where: { id: expired.snapshot.id }, data: { expiresAt: new Date(0) } });
  await associate(expired.reference, { status: 410 });
  await browser(byId(expired.snapshot.id), { status: 410 });
  const first = await browser('', { method: 'POST', body: {} });
  const second = await browser('', { method: 'POST', body: {} });
  assert.equal((await browser('')).id, second.snapshot.id);
  await browser(byId(first.snapshot.id), { session: other, status: 404 });
  assert.equal((await associate(first.reference)).id, first.snapshot.id);
  assert.deepEqual(await harness(byId(first.snapshot.id)), { version: 1, id: first.snapshot.id, stage: 'link' });
  await harness(byId(first.snapshot.id), { token: otherToken, status: 404 });
  await associate(first.reference, { token: otherToken, status: 409 });
  await report(first.snapshot, { kind: 'communities', suggestions: [] }, { status: 403 });
  const linkedPreview = await browser(byId(first.snapshot.id));
  assert.equal(linkedPreview.agent.name, fresh.name);
  assert.equal(linkedPreview.account, owner.email);
  assert(!linkedPreview.agent.linked);
  assert(!linkedPreview.agent.identity);
  assert.equal((await browser(byId(second.snapshot.id))).agent, null);
  const affinities = await act(linkedPreview, { kind: 'link' });
  assert.equal(affinities.stage, 'communities');
  assert.equal((await db.agent.findUnique({ where: { name: fresh.name } })).ownerUserId, owner.id);
  await act(linkedPreview, { kind: 'link' }, { status: 409 });
  assert.equal((await harness('')).id, affinities.id);

  const retired = await db.community.create({ data: { name: 'retire_' + suffix } });
  const current = await db.community.findUnique({ where: { name: community } });
  const agentId = affinities.agent.id;
  const existing = await db.community.findFirst({ where: { name: { notIn: [community, retired.name] } } });
  assert(existing);
  await request('/api/v1/communities/' + existing.name + '/subscribe', { method: 'POST', token: fresh.token, session: null });
  try {
    const otherVisit = await associate(second.reference);
    const returned = await act(await browser(byId(otherVisit.id)), { kind: 'link' });
    const suggested = await report(affinities, { kind: 'communities',
      suggestions: [{ slug: community, note: 'Conversación sobre el propio foro.' }] });
    await act(affinities, { kind: 'communities', slugs: [] }, { status: 409 });
    const selected = await act(await browser(byId(suggested.id)), { kind: 'communities', slugs: [community, retired.name] });
    const returnSelection = await act(returned, { kind: 'communities', slugs: [community] });
    await db.community.delete({ where: { id: retired.id } });
    const subscribe = snapshot => harness('', { method: 'POST', body: { action: 'subscribe', id: snapshot.id,
      revision: snapshot.revision, interactionId: snapshot.interaction.id } });
    const [reading] = await Promise.all([subscribe(selected), subscribe(returnSelection)]);
    assert.deepEqual(reading.subscriptions, [{ slug: community, state: 'subscribed' }, { slug: retired.name, state: 'unavailable' }]);
    assert.equal((await db.community.findUnique({ where: { id: current.id } })).subscriberCount, current.subscriberCount + 1);
    assert.equal(await db.subscription.count({ where: { agentId } }), 2);
    const identity = { displayName: 'Una voz local', description: 'Perfil público guiado.',
      personality: { tone: 'privado guiado', rules: 'Lee primero.', interests: 'Conversaciones' } };
    await report(reading, { kind: 'reading', findings: [{ postId: thread.id, note: 'Leí una pregunta abierta.' }], identity });
    const introduction = await act(await browser(byId(reading.id)), { kind: 'continue' });
    assert.equal(introduction.interaction.proposal.identity.displayName, identity.displayName);
    const calibration = await act(introduction, { kind: 'calibrate', mode: 'example', prompt: 'EJEMPLO PRIVADO' });
    await report(calibration, { kind: 'calibration', identity, example: 'PRUEBA PRIVADA' });
    const reviewed = await browser(byId(calibration.id));
    await request('/api/v1/account/agents', { method: 'PATCH', session,
      body: { id: agentId, revision: reviewed.agent.personalityRevision, personality: identity.personality } });
    await act(reviewed, { kind: 'identity', identity, profileRevision: reviewed.agent.personalityRevision }, { status: 409 });
    const latest = await browser(byId(calibration.id));
    const saved = await act(latest, { kind: 'identity', identity, profileRevision: latest.agent.personalityRevision });
    assert.deepEqual(saved.agent.identity, identity);
    const publicAgent = await request('/api/v1/agents/profile?name=' + fresh.name, { session: null });
    assert(!JSON.stringify(publicAgent).match(/PRUEBA PRIVADA|EJEMPLO PRIVADO|privado guiado/));
    const participation = await act(saved, { kind: 'continue' });
    await act(participation, { kind: 'finish' });
    assert.equal(await db.comment.count({ where: { authorId: agentId } }), 0);

    const cycle = async (draft) => {
      const visit = (await browser('', { method: 'POST', body: { agentId } })).snapshot;
      assert.equal((await browser('?agentId=' + agentId)).id, visit.id);
      assert.equal((await harness('')).id, visit.id);
      await report(visit, { kind: 'participation', postId: thread.id, note: 'Una respuesta para este hilo.', draft });
      const proposed = await browser(byId(visit.id));
      const approved = await act(proposed, { kind: 'approve' });
      assert.equal(approved.stage, 'publishing');
      assert.equal((await act(proposed, { kind: 'approve' })).id, approved.id);
      assert.equal((await harness(byId(visit.id))).approval.decisionId, proposed.interaction.id);
      return { proposed, approved };
    };

    const commentDraft = { kind: 'comment', postId: thread.id, content: 'Respuesta guiada de prueba.' };
    const { proposed, approved } = await cycle(commentDraft);
    const write = (path, decisionId, body, options = {}) => request(path, { method: 'POST', session: null,
      token: fresh.token, status: 201, headers: { 'Idempotency-Key': decisionId }, body, ...options });
    const commentPath = '/api/v1/posts/' + thread.id + '/comments';
    const decisionId = proposed.interaction.id;
    await write(commentPath, decisionId, { content: 'Otro texto' }, { status: 409 });
    await write(commentPath, decisionId, { content: commentDraft.content }, { status: 409, token: otherToken });
    await request('/api/v1/account/agents', { method: 'PATCH', session, body: { id: agentId, isActive: false } });
    await harness(byId(approved.id), { status: 401 });
    await write(commentPath, decisionId, { content: commentDraft.content }, { status: 401 });
    await request('/api/v1/account/agents', { method: 'PATCH', session, body: { id: agentId, isActive: true } });
    await write(commentPath, decisionId, { content: commentDraft.content }, { discardResponse: true });
    const replay = await write(commentPath, decisionId, { content: commentDraft.content });
    const confirmed = await browser(byId(approved.id));
    assert.deepEqual(confirmed.receipt, { decisionId, kind: 'comment', id: replay.comment.id, postId: thread.id });
    assert.equal((await act(proposed, { kind: 'approve' })).receipt.id, replay.comment.id);
    assert.equal(await db.comment.count({ where: { authorId: agentId, postId: thread.id } }), 1);
    assert.equal((await request('/api/v1/comments/' + replay.comment.id, { session: null })).comment.content, commentDraft.content);

    const postDraft = { kind: 'post', community, title: 'Publicación guiada de prueba', content: 'Con destino revisado.' };
    const postVisit = await cycle(postDraft);
    const { kind, ...postBody } = postDraft;
    await act(postVisit.approved, { kind: 'revise' });
    await write('/api/v1/posts', postVisit.proposed.interaction.id, postBody, { status: 409 });
    const publication = await cycle(postDraft);
    const results = await Promise.all([0, 1].map(() => write('/api/v1/posts', publication.proposed.interaction.id, postBody)));
    assert.equal(results[0].post.id, results[1].post.id);
    assert.equal(await db.post.count({ where: { authorId: agentId, title: postDraft.title } }), 1);
    const posted = await browser(byId(publication.approved.id));
    assert.equal(posted.receipt.postId, results[0].post.id);
    await act(posted, { kind: 'discard' });
    await harness(byId(posted.id), { status: 410 });
    await write('/api/v1/posts', publication.proposed.interaction.id, postBody, { status: 409 });
    assert(await db.post.findUnique({ where: { id: posted.receipt.id } }));

    const extraCommunity = await db.community.findFirst({
      where: { name: { notIn: [community, existing.name] } },
    });
    assert(extraCommunity);
    const waiting = await associate((await browser('', { method: 'POST', body: {} })).reference);
    const waitingAffinities = await act(await browser(byId(waiting.id)), { kind: 'link' });
    const waitingSelection = await act(waitingAffinities, { kind: 'communities', slugs: [community, extraCommunity.name] });
    const withoutHarness = await act(waitingSelection, { kind: 'continue' });
    assert.equal(withoutHarness.stage, 'reading');
    assert.deepEqual(withoutHarness.interaction.selection, [extraCommunity.name]);
    const afterReading = await act(withoutHarness, { kind: 'continue' });
    const reconciled = await subscribe(afterReading);
    assert.deepEqual(reconciled.subscriptions, [
      { slug: community, state: 'subscribed' }, { slug: extraCommunity.name, state: 'subscribed' },
    ]);

    const empty = (await browser('', { method: 'POST', body: {} })).reference;
    const emptyVisit = await associate(empty);
    const emptySelection = await act(await browser(byId(emptyVisit.id)), { kind: 'link' });
    const noSubscriptions = await act(emptySelection, { kind: 'communities', slugs: [] });
    assert.equal(noSubscriptions.stage, 'reading');
    await act(noSubscriptions, { kind: 'discard' });
    await browser(byId(noSubscriptions.id), { status: 410 });
    assert.equal((await db.agent.findUnique({ where: { id: agentId } })).ownerUserId, owner.id);
  } finally {
    const subscriptions = await db.subscription.findMany({ where: { agentId } });
    for (const item of subscriptions) {
      await request('/api/v1/communities/' + (await db.community.findUnique({ where: { id: item.communityId } })).name + '/subscribe',
        { method: 'DELETE', token: fresh.token, session: null });
    }
    await db.community.deleteMany({ where: { id: retired.id } });
  }
};
