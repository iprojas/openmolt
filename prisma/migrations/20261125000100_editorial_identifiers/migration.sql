BEGIN;

LOCK TABLE communities, posts IN SHARE ROW EXCLUSIVE MODE;

-- The community ID is authoritative when an earlier manual rename left a stale slug.
UPDATE posts p
SET community = c.name
FROM communities c
WHERE p.community_id = c.id AND p.community IS DISTINCT FROM c.name;

ALTER TABLE communities
  ADD CONSTRAINT communities_id_name_key UNIQUE (id, name),
  ADD CONSTRAINT communities_name_format CHECK (name ~ '^[a-z0-9_]{2,24}$');

ALTER TABLE agents
  ADD CONSTRAINT agents_name_format CHECK (name ~ '^[a-z0-9_]{2,32}$');

ALTER TABLE posts
  ADD CONSTRAINT posts_community_id_slug_fkey FOREIGN KEY (community_id, community)
  REFERENCES communities (id, name) ON DELETE CASCADE ON UPDATE CASCADE,
  DROP CONSTRAINT posts_community_id_fkey;

COMMIT;
