CREATE TABLE IF NOT EXISTS markets (
  id               SERIAL PRIMARY KEY,
  market_id        TEXT        NOT NULL UNIQUE,
  contract_address TEXT        NOT NULL,
  match_id         TEXT        NOT NULL,
  fighter_a        TEXT        NOT NULL,
  fighter_b        TEXT        NOT NULL,
  category         TEXT        NOT NULL DEFAULT 'OTHER',
  weight_class     TEXT        NOT NULL DEFAULT '',
  title_fight      BOOLEAN     NOT NULL DEFAULT FALSE,
  venue            TEXT        NOT NULL DEFAULT '',
  scheduled_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status           TEXT        NOT NULL DEFAULT 'open',
  outcome          TEXT,
  pool_a           NUMERIC     NOT NULL DEFAULT 0,
  pool_b           NUMERIC     NOT NULL DEFAULT 0,
  pool_draw        NUMERIC     NOT NULL DEFAULT 0,
  total_pool       NUMERIC     NOT NULL DEFAULT 0,
  min_bet_amount   NUMERIC     NOT NULL DEFAULT 1000000,
  fee_bps          INTEGER     NOT NULL DEFAULT 200,
  resolved_at      TIMESTAMPTZ,
  oracle_used      TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ledger_sequence  INTEGER     NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS markets_category_idx ON markets (LOWER(weight_class));
CREATE INDEX IF NOT EXISTS markets_search_idx
  ON markets USING GIN (to_tsvector('simple', concat_ws(' ', fighter_a, fighter_b, weight_class, venue)));
CREATE TABLE IF NOT EXISTS probability_snapshots (
  id               BIGSERIAL PRIMARY KEY,
  market_id        TEXT        NOT NULL,
  sampled_at       TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  source           TEXT        NOT NULL CHECK (source IN ('interval', 'event')),
  probability_a    NUMERIC(12,10) NOT NULL CHECK (probability_a BETWEEN 0 AND 1),
  probability_b    NUMERIC(12,10) NOT NULL CHECK (probability_b BETWEEN 0 AND 1),
  probability_draw NUMERIC(12,10) NOT NULL CHECK (probability_draw BETWEEN 0 AND 1),
  pool_a           NUMERIC     NOT NULL,
  pool_b           NUMERIC     NOT NULL,
  pool_draw        NUMERIC     NOT NULL,
  total_pool       NUMERIC     NOT NULL,
  CONSTRAINT probability_snapshots_market_sample_unique UNIQUE (market_id, sampled_at, source)
);
CREATE INDEX IF NOT EXISTS probability_snapshots_market_sample_idx
  ON probability_snapshots (market_id, sampled_at);

CREATE TABLE IF NOT EXISTS market_audit_log (
  id                BIGSERIAL PRIMARY KEY,
  market_id         TEXT        NOT NULL,
  previous_market_id TEXT,
  operation         TEXT        NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
  before_snapshot   JSONB,
  after_snapshot    JSONB,
  changed_fields    TEXT[]      NOT NULL DEFAULT '{}',
  actor_id          TEXT,
  database_user     TEXT        NOT NULL,
  application_name  TEXT,
  transaction_id    BIGINT      NOT NULL,
  occurred_at       TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS market_audit_log_market_id_idx
  ON market_audit_log (market_id, occurred_at, id);
CREATE INDEX IF NOT EXISTS market_audit_log_previous_market_id_idx
  ON market_audit_log (previous_market_id, occurred_at, id)
  WHERE previous_market_id IS NOT NULL;

CREATE OR REPLACE FUNCTION capture_market_audit_event() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  before_row JSONB;
  after_row JSONB;
  changed TEXT[];
  event_market_id TEXT;
  prior_market_id TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    after_row := to_jsonb(NEW);
    event_market_id := NEW.market_id;
    SELECT array_agg(key ORDER BY key)
      INTO changed
      FROM jsonb_object_keys(after_row) AS keys(key);
  ELSIF TG_OP = 'UPDATE' THEN
    before_row := to_jsonb(OLD);
    after_row := to_jsonb(NEW);

    IF before_row IS NOT DISTINCT FROM after_row THEN
      RETURN NEW;
    END IF;

    event_market_id := NEW.market_id;
    IF OLD.market_id IS DISTINCT FROM NEW.market_id THEN
      prior_market_id := OLD.market_id;
    END IF;

    SELECT array_agg(field ORDER BY field)
      INTO changed
      FROM (
        SELECT COALESCE(old_entry.key, new_entry.key) AS field
        FROM jsonb_each(before_row) AS old_entry
        FULL JOIN jsonb_each(after_row) AS new_entry USING (key)
        WHERE old_entry.value IS DISTINCT FROM new_entry.value
      ) AS differences;
  ELSE
    before_row := to_jsonb(OLD);
    event_market_id := OLD.market_id;
    SELECT array_agg(key ORDER BY key)
      INTO changed
      FROM jsonb_object_keys(before_row) AS keys(key);
  END IF;

  INSERT INTO market_audit_log (
    market_id, previous_market_id, operation, before_snapshot, after_snapshot,
    changed_fields, actor_id, database_user, application_name, transaction_id,
    occurred_at
  ) VALUES (
    event_market_id, prior_market_id, TG_OP, before_row, after_row,
    COALESCE(changed, '{}'),
    NULLIF(current_setting('app.actor_id', true), ''),
    session_user,
    NULLIF(current_setting('application_name', true), ''),
    txid_current(),
    clock_timestamp()
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION reject_market_audit_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'market_audit_log is append-only'
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS markets_audit_changes ON markets;
CREATE TRIGGER markets_audit_changes
  AFTER INSERT OR UPDATE OR DELETE ON markets
  FOR EACH ROW EXECUTE FUNCTION capture_market_audit_event();

DROP TRIGGER IF EXISTS market_audit_log_reject_mutation ON market_audit_log;
CREATE TRIGGER market_audit_log_reject_mutation
  BEFORE UPDATE OR DELETE ON market_audit_log
  FOR EACH ROW EXECUTE FUNCTION reject_market_audit_mutation();
DROP TRIGGER IF EXISTS market_audit_log_reject_truncate ON market_audit_log;
CREATE TRIGGER market_audit_log_reject_truncate
  BEFORE TRUNCATE ON market_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION reject_market_audit_mutation();
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON market_audit_log FROM PUBLIC;
CREATE INDEX IF NOT EXISTS markets_category_idx ON markets(category);

CREATE TABLE IF NOT EXISTS bets (
  id               SERIAL PRIMARY KEY,
  market_id        TEXT        NOT NULL REFERENCES markets(market_id),
  bettor_address   TEXT        NOT NULL,
  side             TEXT        NOT NULL,
  amount           NUMERIC     NOT NULL,
  amount_xlm       NUMERIC     NOT NULL DEFAULT 0,
  placed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ,
  claimed          BOOLEAN     NOT NULL DEFAULT FALSE,
  claimed_at       TIMESTAMPTZ,
  payout           NUMERIC,
  tx_hash          TEXT        NOT NULL UNIQUE,
  ledger_sequence  INTEGER     NOT NULL DEFAULT 0
);

-- Indexes for bets table
CREATE INDEX IF NOT EXISTS bets_market_id_idx ON bets(market_id);
CREATE INDEX IF NOT EXISTS bets_bettor_address_idx ON bets(bettor_address);
CREATE INDEX IF NOT EXISTS bets_expires_at_idx ON bets(expires_at);
CREATE INDEX IF NOT EXISTS bets_market_id_claimed_idx ON bets(market_id, claimed);
CREATE UNIQUE INDEX IF NOT EXISTS bets_tx_hash_idx ON bets(tx_hash);

CREATE TABLE IF NOT EXISTS blockchain_events (
  id                SERIAL PRIMARY KEY,
  contract_address  TEXT        NOT NULL,
  event_type        TEXT        NOT NULL,
  payload           JSONB       NOT NULL DEFAULT '{}',
  ledger_sequence   INTEGER     NOT NULL,
  ledger_close_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  tx_hash           TEXT        NOT NULL UNIQUE,
  processed         BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS indexer_checkpoints (
  id                      SERIAL PRIMARY KEY,
  last_processed_ledger   INTEGER     NOT NULL,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS indexer_ledger_ranges (
  id             SERIAL PRIMARY KEY,
  start_ledger   INTEGER     NOT NULL,
  end_ledger     INTEGER     NOT NULL,
  processed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (start_ledger, end_ledger)
);
CREATE INDEX IF NOT EXISTS indexer_ledger_ranges_start_idx ON indexer_ledger_ranges (start_ledger);

CREATE TABLE IF NOT EXISTS oracle_reports (
  id               SERIAL PRIMARY KEY,
  match_id         TEXT        NOT NULL,
  oracle_address   TEXT        NOT NULL,
  outcome          TEXT        NOT NULL,
  reported_at      TIMESTAMPTZ NOT NULL,
  signature        TEXT        NOT NULL,
  accepted         BOOLEAN     NOT NULL DEFAULT FALSE,
  tx_hash          TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS disputes (
  id               SERIAL PRIMARY KEY,
  market_id        TEXT        NOT NULL REFERENCES markets(market_id),
  user_id          TEXT,
  reason           TEXT        NOT NULL,
  evidence_url     TEXT,
  status           TEXT        NOT NULL DEFAULT 'open',
  admin_notes      TEXT,
  final_outcome    TEXT,
  raised_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at      TIMESTAMPTZ,
  resolved_at      TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notification_jobs (
  id               SERIAL PRIMARY KEY,
  bettor_address   TEXT        NOT NULL,
  market_id        TEXT        NOT NULL REFERENCES markets(market_id),
  job_type         TEXT        NOT NULL,
  status           TEXT        NOT NULL DEFAULT 'pending',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at     TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS user_streaks (
  id                   SERIAL PRIMARY KEY,
  address              TEXT        NOT NULL,
  current_streak       INTEGER     NOT NULL DEFAULT 0,
  best_streak          INTEGER     NOT NULL DEFAULT 0,
  total_predictions    INTEGER     NOT NULL DEFAULT 0,
  last_prediction_date DATE,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_streaks_address_unique UNIQUE (address)
);

CREATE TABLE IF NOT EXISTS achievements (
  id            SERIAL PRIMARY KEY,
  code          TEXT        NOT NULL,
  name          TEXT        NOT NULL,
  description   TEXT        NOT NULL,
  category      TEXT        NOT NULL DEFAULT 'general',
  threshold     INTEGER     NOT NULL DEFAULT 0,
  reward_label  TEXT        NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT achievements_code_unique UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS user_achievements (
  id               SERIAL PRIMARY KEY,
  address          TEXT        NOT NULL,
  achievement_id   INTEGER     NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  earned_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_achievements_address_achievement_unique UNIQUE (address, achievement_id)
);

CREATE TABLE IF NOT EXISTS referrals (
  id                SERIAL PRIMARY KEY,
  referrer_address  TEXT        NOT NULL,
  referred_address  TEXT        NOT NULL,
  referral_code     TEXT        NOT NULL,
  status            TEXT        NOT NULL DEFAULT 'active',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  converted_at      TIMESTAMPTZ,
  CONSTRAINT referrals_referred_address_unique UNIQUE (referred_address)
);

CREATE TABLE IF NOT EXISTS referral_payouts (
  id                SERIAL PRIMARY KEY,
  referrer_address  TEXT        NOT NULL,
  referred_address  TEXT        NOT NULL,
  level             INTEGER     NOT NULL DEFAULT 1,
  amount            NUMERIC     NOT NULL DEFAULT 0,
  source_amount     NUMERIC     NOT NULL DEFAULT 0,
  rate_bps          INTEGER     NOT NULL DEFAULT 0,
  status            TEXT        NOT NULL DEFAULT 'pending',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_notifications (
  id          SERIAL PRIMARY KEY,
  address     TEXT        NOT NULL,
  type        TEXT        NOT NULL,
  title       TEXT        NOT NULL,
  body        TEXT        NOT NULL,
  payload     JSONB       NOT NULL DEFAULT '{}',
  read        BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Security: authentication, sessions, MFA, key management, audit logging
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id                BIGSERIAL PRIMARY KEY,
  email             TEXT        NOT NULL,
  email_verified_at TIMESTAMPTZ,
  password_hash     TEXT,
  display_name      TEXT        NOT NULL DEFAULT '',
  status            TEXT        NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'locked', 'disabled')),
  failed_login_count INTEGER    NOT NULL DEFAULT 0,
  locked_until      TIMESTAMPTZ,
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique_idx ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS users_status_idx ON users (status);

CREATE TABLE IF NOT EXISTS sessions (
  id                 BIGSERIAL PRIMARY KEY,
  user_id            BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_token_hash TEXT        NOT NULL,
  refresh_token_hash TEXT,
  ip_address         INET,
  user_agent         TEXT        NOT NULL DEFAULT '',
  device_fingerprint TEXT        NOT NULL DEFAULT '',
  mfa_verified       BOOLEAN     NOT NULL DEFAULT FALSE,
  revoked_at         TIMESTAMPTZ,
  revoked_reason     TEXT,
  expires_at         TIMESTAMPTZ NOT NULL,
  last_seen_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sessions_token_hash_unique UNIQUE (session_token_hash)
);

CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id, expires_at);
CREATE INDEX IF NOT EXISTS sessions_active_idx ON sessions (user_id)
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id            BIGSERIAL PRIMARY KEY,
  session_id    BIGINT      NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  user_id       BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    TEXT        NOT NULL,
  parent_id     BIGINT      REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  rotated_at    TIMESTAMPTZ,
  revoked_at    TIMESTAMPTZ,
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT refresh_tokens_token_hash_unique UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS refresh_tokens_session_id_idx ON refresh_tokens (session_id);
CREATE INDEX IF NOT EXISTS refresh_tokens_user_id_idx ON refresh_tokens (user_id, expires_at);
CREATE INDEX IF NOT EXISTS refresh_tokens_active_idx ON refresh_tokens (user_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS mfa_factors (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  factor_type   TEXT        NOT NULL CHECK (factor_type IN ('totp', 'sms', 'email')),
  secret_enc    TEXT        NOT NULL,
  destination   TEXT        NOT NULL DEFAULT '',
  verified_at   TIMESTAMPTZ,
  disabled_at   TIMESTAMPTZ,
  last_used_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS mfa_factors_user_id_idx ON mfa_factors (user_id)
  WHERE disabled_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS mfa_factors_user_type_unique_idx
  ON mfa_factors (user_id, factor_type)
  WHERE disabled_at IS NULL;

CREATE TABLE IF NOT EXISTS magic_link_tokens (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT      REFERENCES users(id) ON DELETE CASCADE,
  email       TEXT        NOT NULL,
  token_hash  TEXT        NOT NULL,
  ip_address  INET,
  consumed_at TIMESTAMPTZ,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT magic_link_tokens_token_hash_unique UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS magic_link_tokens_email_idx ON magic_link_tokens (LOWER(email), expires_at);
CREATE INDEX IF NOT EXISTS magic_link_tokens_expires_at_idx ON magic_link_tokens (expires_at);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider          TEXT        NOT NULL,
  provider_user_id  TEXT        NOT NULL,
  email             TEXT        NOT NULL DEFAULT '',
  access_token_enc  TEXT,
  refresh_token_enc TEXT,
  token_expires_at  TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT oauth_accounts_provider_user_unique UNIQUE (provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS oauth_accounts_user_id_idx ON oauth_accounts (user_id);

CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id             BIGSERIAL PRIMARY KEY,
  user_id        BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id  TEXT        NOT NULL,
  public_key     TEXT        NOT NULL,
  sign_count     BIGINT      NOT NULL DEFAULT 0,
  transports     TEXT[]      NOT NULL DEFAULT '{}',
  aaguid         TEXT        NOT NULL DEFAULT '',
  name           TEXT        NOT NULL DEFAULT '',
  last_used_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT webauthn_credentials_credential_id_unique UNIQUE (credential_id)
);

CREATE INDEX IF NOT EXISTS webauthn_credentials_user_id_idx ON webauthn_credentials (user_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id           BIGSERIAL PRIMARY KEY,
  email        TEXT        NOT NULL DEFAULT '',
  user_id      BIGINT      REFERENCES users(id) ON DELETE SET NULL,
  ip_address   INET,
  user_agent   TEXT        NOT NULL DEFAULT '',
  success      BOOLEAN     NOT NULL DEFAULT FALSE,
  failure_reason TEXT      NOT NULL DEFAULT '',
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS login_attempts_email_idx ON login_attempts (LOWER(email), attempted_at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_ip_idx ON login_attempts (ip_address, attempted_at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_user_id_idx ON login_attempts (user_id, attempted_at DESC);

CREATE TABLE IF NOT EXISTS encryption_keys (
  id              BIGSERIAL PRIMARY KEY,
  key_id          TEXT        NOT NULL,
  key_type        TEXT        NOT NULL CHECK (key_type IN ('KEK', 'DEK')),
  algorithm       TEXT        NOT NULL DEFAULT 'AES-256-GCM',
  wrapped_key     TEXT        NOT NULL,
  kek_id          TEXT,
  version         INTEGER     NOT NULL DEFAULT 1,
  status          TEXT        NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'rotating', 'retired', 'revoked')),
  hsm_key_ref     TEXT,
  rotated_from_id BIGINT      REFERENCES encryption_keys(id) ON DELETE SET NULL,
  activated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rotated_at      TIMESTAMPTZ,
  retired_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT encryption_keys_key_id_version_unique UNIQUE (key_id, version)
);

CREATE INDEX IF NOT EXISTS encryption_keys_status_idx ON encryption_keys (status);
CREATE INDEX IF NOT EXISTS encryption_keys_kek_id_idx ON encryption_keys (kek_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id              BIGSERIAL PRIMARY KEY,
  event_type      TEXT        NOT NULL,
  category        TEXT        NOT NULL DEFAULT 'general',
  actor_id        TEXT,
  actor_type      TEXT        NOT NULL DEFAULT 'user',
  target_type     TEXT        NOT NULL DEFAULT '',
  target_id       TEXT        NOT NULL DEFAULT '',
  action          TEXT        NOT NULL DEFAULT '',
  outcome         TEXT        NOT NULL DEFAULT 'success',
  ip_address      INET,
  user_agent      TEXT        NOT NULL DEFAULT '',
  request_id      TEXT        NOT NULL DEFAULT '',
  metadata        JSONB       NOT NULL DEFAULT '{}',
  previous_hash   TEXT,
  event_hash      TEXT        NOT NULL,
  occurred_at     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS audit_events_occurred_at_idx ON audit_events (occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS audit_events_event_type_idx ON audit_events (event_type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_actor_idx ON audit_events (actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_target_idx ON audit_events (target_type, target_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_metadata_idx ON audit_events USING GIN (metadata);

CREATE OR REPLACE FUNCTION reject_audit_event_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only'
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS audit_events_reject_mutation ON audit_events;
CREATE TRIGGER audit_events_reject_mutation
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_audit_event_mutation();
DROP TRIGGER IF EXISTS audit_events_reject_truncate ON audit_events;
CREATE TRIGGER audit_events_reject_truncate
  BEFORE TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_event_mutation();
REVOKE UPDATE, DELETE, TRUNCATE ON audit_events FROM PUBLIC;
