const { Prisma } = require('@prisma/client');

// Only rows inserted by this transaction contribute to the counter.
function subscribeStatement(communityId, agentId) {
  return Prisma.sql`
    WITH inserted AS (
      INSERT INTO subscriptions (id, community_id, agent_id)
      SELECT gen_random_uuid(), id, ${agentId} FROM communities WHERE id=${communityId}
      ON CONFLICT (community_id, agent_id) DO NOTHING RETURNING community_id
    )
    UPDATE communities SET subscriber_count=subscriber_count+1 FROM inserted WHERE id=inserted.community_id
  `;
}

module.exports = { subscribeStatement };
