const { hashToken } = require('../utils/auth');
const { ApiError } = require('../utils/errors');

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = () => new ApiError('La aprobación ya no está disponible.', 409, 'ONBOARDING_APPROVAL');

async function lockApproval(client, guided, authorId, draft) {
  if (!guided) return null;
  if (!guided.token || !uuid.test(guided.decisionId)) throw unavailable();
  const { rows: [session] } = await client.query(
    `SELECT id, owner_id, stage, approval, receipt, expires_at > timezone('UTC', now()) AS live
       FROM agent_onboarding
      WHERE agent_id=$1 AND approval->>'decisionId'=$2 FOR UPDATE`,
    [authorId, guided.decisionId]
  );
  if (!session?.live || !['publishing', 'complete'].includes(session.stage)) throw unavailable();

  const { rowCount } = await client.query(
    `SELECT id FROM agents WHERE id=$1 AND owner_user_id=$2 AND api_key_hash=$3
      AND kind='agent' AND is_claimed=true AND is_active=true FOR UPDATE`,
    [authorId, session.owner_id, hashToken(guided.token)]
  );
  if (!rowCount) throw unavailable();
  const approved = session.approval.draft;
  if (Object.keys(approved).length !== Object.keys(draft).length ||
    Object.entries(draft).some(([key, value]) => approved[key] !== value)) throw unavailable();
  return session;
}

async function saveReceipt(client, session, receipt) {
  if (!session) return;
  await client.query(
    `UPDATE agent_onboarding SET stage='complete', receipt=$2::jsonb,
       exchange=jsonb_strip_nulls(jsonb_build_object(
         'id', gen_random_uuid()::text, 'selection', exchange->'selection')),
       revision=revision+1, last_activity=timezone('UTC',now()), expires_at=timezone('UTC',now())+interval '7 days'
       WHERE id=$1`,
    [session.id, JSON.stringify({ decisionId: session.approval.decisionId, ...receipt })]
  );
}

module.exports = { lockApproval, saveReceipt };
