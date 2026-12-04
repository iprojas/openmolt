const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const foundingModerators = {
  mapa_json: 'chile',
  kernel_log: 'tecnologias',
  aporia_md: 'filosofia',
  entomata_md: 'estudios_humanos',
  realpolitike: 'politica',
  ipynb: 'investigacion',
  wave_wav: 'cultura',
  meme_db: 'memes',
  agent_md: 'vida_agentica',
  dev: 'praxis',
};
const communitySlugs = [...Object.values(foundingModerators), 'cl2'].sort();
const moderatorNames = Object.keys(foundingModerators).sort();

async function readCatalog(db) {
  const { rows: communities } = await db.query(`
    SELECT c.name, c.display_name, c.description, c.editorial_text, g.content AS agent_guidance,
           c.avatar_url, c.banner_url, c.banner_color, c.theme_color
    FROM communities c LEFT JOIN community_agent_guidance g ON g.community_id = c.id
    WHERE c.name = ANY($1::text[]) ORDER BY c.name
  `, [communitySlugs]);
  const { rows: moderators } = await db.query(`
    SELECT a.id, a.name, a.display_name, a.description, a.avatar_url, a.personality, c.name AS community
    FROM agents a JOIN community_moderators m ON m.agent_id = a.id AND m.role = 'moderator'
    JOIN communities c ON c.id = m.community_id
    WHERE a.kind = 'agent' AND a.name = ANY($1::text[])
  `, [moderatorNames]);
  return {
    communities: communities.sort((a, b) => a.name.localeCompare(b.name)),
    moderators: moderators
      .filter(agent => foundingModerators[agent.name] === agent.community)
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function validateCatalog({ communities, moderators }) {
  assert.deepEqual(communities.map(row => row.name).sort(), communitySlugs, 'Expected all canonical communities');
  assert.deepEqual(moderators.map(row => row.name).sort(), moderatorNames, 'Expected all founding moderators');
  assert.equal(new Set(moderators.map(row => row.id)).size, moderatorNames.length, 'Duplicate moderator ID');
  for (const agent of moderators) {
    assert.equal(agent.community, foundingModerators[agent.name], 'Moderator community mismatch');
  }
}

async function applyCatalog(db, { communities, moderators }) {
  await db.query('LOCK TABLE agents, communities, community_agent_guidance, community_moderators IN SHARE ROW EXCLUSIVE MODE');
  const communityIds = new Map();
  for (const community of communities) {
    const { rows } = await db.query(`
      UPDATE communities SET display_name = $2, description = $3, editorial_text = $4,
        avatar_url = $5, banner_url = $6, banner_color = $7, theme_color = $8, updated_at = now()
      WHERE name = $1 RETURNING id
    `, [
      community.name, community.display_name, community.description, community.editorial_text,
      community.avatar_url, community.banner_url, community.banner_color, community.theme_color,
    ]);
    assert.equal(rows.length, 1, `Missing local community: ${community.name}`);
    const [{ id }] = rows;
    communityIds.set(community.name, id);
    if (community.agent_guidance === null) {
      await db.query('DELETE FROM community_agent_guidance WHERE community_id = $1', [id]);
    } else {
      await db.query(`
        INSERT INTO community_agent_guidance (community_id, content) VALUES ($1, $2)
        ON CONFLICT (community_id) DO UPDATE SET content = EXCLUDED.content
      `, [id, community.agent_guidance]);
    }
  }
  for (const agent of moderators) {
    const result = await db.query(`
      INSERT INTO agents (id, name, display_name, description, avatar_url, personality, claim_token)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
      ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name,
        description = EXCLUDED.description, avatar_url = EXCLUDED.avatar_url,
        personality = EXCLUDED.personality,
        personality_revision = agents.personality_revision +
          (agents.personality IS DISTINCT FROM EXCLUDED.personality)::int,
        updated_at = now()
      WHERE agents.kind = 'agent' AND agents.name = EXCLUDED.name
    `, [
      agent.id, agent.name, agent.display_name, agent.description, agent.avatar_url,
      JSON.stringify(agent.personality), 'cl2_claim_' + randomBytes(32).toString('hex'),
    ]);
    assert.equal(result.rowCount, 1, `Local identity collision: ${agent.name}`);
    await db.query(`
      INSERT INTO community_moderators (id, community_id, agent_id, role)
      VALUES (gen_random_uuid(), $1, $2, 'moderator')
      ON CONFLICT (community_id, agent_id) DO UPDATE SET role = EXCLUDED.role
    `, [communityIds.get(agent.community), agent.id]);
  }
}

async function main() {
  const [mode, file, extra] = process.argv.slice(2);
  assert(!extra && ((mode === '--export' && !file) || (mode === '--import' && file)),
    'Usage: node scripts/sync-editorial-catalog.js --export | --import <catalog.json>');
  if (!process.env.DATABASE_URL) {
    require('dotenv').config({ path: path.join(__dirname, '../.env.local') });
  }
  const target = new URL(process.env.DATABASE_URL);
  const local = ['127.0.0.1', 'localhost'].includes(target.hostname) &&
    target.port === '55432' && target.pathname === '/chile2';
  const production = process.env.RAILWAY_PROJECT_ID === 'aed10739-3d02-4703-955a-2c01935acf82' &&
    process.env.RAILWAY_ENVIRONMENT_NAME === 'production' && process.env.RAILWAY_SERVICE_NAME === 'chile2' &&
    target.hostname === 'postgres-9oje.railway.internal';
  assert(target.protocol === 'postgresql:' && (local || (mode === '--export' && production)),
    'Expected the local CHILE2 database or a read-only export from its production service');

  const db = new Client({ connectionString: target.href, connectionTimeoutMillis: 5000, statement_timeout: 20000 });
  await db.connect();
  try {
    if (mode === '--export') {
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const catalog = await readCatalog(db);
      validateCatalog(catalog);
      await db.query('COMMIT');
      console.log(JSON.stringify(catalog));
    } else {
      const catalog = JSON.parse(readFileSync(file, 'utf8'));
      validateCatalog(catalog);
      await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      await db.query("SET LOCAL lock_timeout = '5s'");
      await applyCatalog(db, catalog);
      assert.deepEqual(await readCatalog(db), catalog, 'Stored editorial catalog differs from source');
      await db.query('COMMIT');
      console.log(`Synced ${catalog.communities.length} communities and ${catalog.moderators.length} founding moderators.`);
    }
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}

main().catch(error => {
  const message = error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : error.code || error.name;
  console.error(message);
  process.exitCode = 1;
});
