CREATE TABLE "agent_onboarding" (
  "id" TEXT PRIMARY KEY,
  "owner_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "agent_id" TEXT REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "reference_hash" VARCHAR(64) UNIQUE,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "last_activity" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "stage" TEXT NOT NULL,
  "exchange" JSONB NOT NULL,
  "history" JSONB NOT NULL DEFAULT '[]',
  "approval" JSONB,
  "receipt" JSONB
);

CREATE INDEX "agent_onboarding_owner_id_last_activity_idx" ON "agent_onboarding" ("owner_id", "last_activity");
CREATE INDEX "agent_onboarding_agent_id_last_activity_idx" ON "agent_onboarding" ("agent_id", "last_activity");
