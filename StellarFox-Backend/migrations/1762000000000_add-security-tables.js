exports.up = async (pgm) => {
  // ---------------------------------------------------------------------------
  // sessions
  // ---------------------------------------------------------------------------
  pgm.createTable('sessions', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true },
    refresh_token_hash: { type: 'text', notNull: true },
    device_id: { type: 'text' },
    device_name: { type: 'text' },
    device_type: { type: 'text' },
    user_agent: { type: 'text' },
    ip_address: { type: 'inet' },
    last_active_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
    revoked_at: { type: 'timestamptz' },
    revoked_reason: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('sessions', 'user_id');
  pgm.createIndex('sessions', 'refresh_token_hash', { unique: true });
  pgm.createIndex('sessions', ['user_id', 'revoked_at']);
  pgm.createIndex('sessions', 'expires_at');
  pgm.createIndex('sessions', 'device_id');

  // ---------------------------------------------------------------------------
  // refresh_tokens
  // ---------------------------------------------------------------------------
  pgm.createTable('refresh_tokens', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    session_id: { type: 'uuid', notNull: true, references: 'sessions', onDelete: 'CASCADE' },
    user_id: { type: 'uuid', notNull: true },
    token_hash: { type: 'text', notNull: true },
    parent_token_id: { type: 'uuid', references: 'refresh_tokens', onDelete: 'SET NULL' },
    expires_at: { type: 'timestamptz', notNull: true },
    used_at: { type: 'timestamptz' },
    revoked_at: { type: 'timestamptz' },
    revoked_reason: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('refresh_tokens', 'session_id');
  pgm.createIndex('refresh_tokens', 'user_id');
  pgm.createIndex('refresh_tokens', 'token_hash', { unique: true });
  pgm.createIndex('refresh_tokens', 'expires_at');
  pgm.createIndex('refresh_tokens', ['user_id', 'revoked_at']);

  // ---------------------------------------------------------------------------
  // mfa_factors
  // ---------------------------------------------------------------------------
  pgm.createTable('mfa_factors', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true },
    factor_type: { type: 'text', notNull: true },
    status: { type: 'text', notNull: true, default: 'pending' },
    secret_encrypted: { type: 'text' },
    phone_number: { type: 'text' },
    email: { type: 'text' },
    label: { type: 'text' },
    backup_codes_hash: { type: 'jsonb' },
    last_used_at: { type: 'timestamptz' },
    verified_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('mfa_factors', 'mfa_factors_factor_type_check', {
    check: "factor_type IN ('totp', 'sms', 'email')",
  });
  pgm.addConstraint('mfa_factors', 'mfa_factors_status_check', {
    check: "status IN ('pending', 'verified', 'disabled')",
  });
  pgm.createIndex('mfa_factors', 'user_id');
  pgm.createIndex('mfa_factors', ['user_id', 'factor_type']);
  pgm.createIndex('mfa_factors', ['user_id', 'status']);

  // ---------------------------------------------------------------------------
  // magic_link_tokens
  // ---------------------------------------------------------------------------
  pgm.createTable('magic_link_tokens', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid' },
    email: { type: 'text', notNull: true },
    token_hash: { type: 'text', notNull: true },
    purpose: { type: 'text', notNull: true, default: 'login' },
    expires_at: { type: 'timestamptz', notNull: true },
    consumed_at: { type: 'timestamptz' },
    ip_address: { type: 'inet' },
    user_agent: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('magic_link_tokens', 'token_hash', { unique: true });
  pgm.createIndex('magic_link_tokens', 'email');
  pgm.createIndex('magic_link_tokens', 'user_id');
  pgm.createIndex('magic_link_tokens', 'expires_at');

  // ---------------------------------------------------------------------------
  // oauth_accounts
  // ---------------------------------------------------------------------------
  pgm.createTable('oauth_accounts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true },
    provider: { type: 'text', notNull: true },
    provider_account_id: { type: 'text', notNull: true },
    email: { type: 'text' },
    access_token_encrypted: { type: 'text' },
    refresh_token_encrypted: { type: 'text' },
    token_expires_at: { type: 'timestamptz' },
    profile: { type: 'jsonb' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('oauth_accounts', 'oauth_accounts_provider_account_unique', {
    unique: ['provider', 'provider_account_id'],
  });
  pgm.createIndex('oauth_accounts', 'user_id');
  pgm.createIndex('oauth_accounts', 'provider');

  // ---------------------------------------------------------------------------
  // webauthn_credentials
  // ---------------------------------------------------------------------------
  pgm.createTable('webauthn_credentials', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true },
    credential_id: { type: 'text', notNull: true },
    public_key: { type: 'text', notNull: true },
    counter: { type: 'bigint', notNull: true, default: 0 },
    transports: { type: 'jsonb' },
    aaguid: { type: 'text' },
    device_name: { type: 'text' },
    backed_up: { type: 'boolean', notNull: true, default: false },
    last_used_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('webauthn_credentials', 'credential_id', { unique: true });
  pgm.createIndex('webauthn_credentials', 'user_id');

  // ---------------------------------------------------------------------------
  // login_attempts
  // ---------------------------------------------------------------------------
  pgm.createTable('login_attempts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    email: { type: 'text' },
    user_id: { type: 'uuid' },
    ip_address: { type: 'inet' },
    user_agent: { type: 'text' },
    success: { type: 'boolean', notNull: true, default: false },
    failure_reason: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('login_attempts', 'email');
  pgm.createIndex('login_attempts', 'ip_address');
  pgm.createIndex('login_attempts', ['email', 'created_at']);
  pgm.createIndex('login_attempts', ['ip_address', 'created_at']);
  pgm.createIndex('login_attempts', 'created_at');

  // ---------------------------------------------------------------------------
  // encryption_keys
  // ---------------------------------------------------------------------------
  pgm.createTable('encryption_keys', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    key_id: { type: 'text', notNull: true },
    key_type: { type: 'text', notNull: true },
    algorithm: { type: 'text', notNull: true },
    encrypted_key_material: { type: 'text', notNull: true },
    kek_id: { type: 'text', notNull: true },
    status: { type: 'text', notNull: true, default: 'active' },
    version: { type: 'integer', notNull: true, default: 1 },
    rotated_from_key_id: { type: 'text' },
    activated_at: { type: 'timestamptz' },
    expires_at: { type: 'timestamptz' },
    rotated_at: { type: 'timestamptz' },
    retired_at: { type: 'timestamptz' },
    metadata: { type: 'jsonb' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('encryption_keys', 'encryption_keys_key_type_check', {
    check: "key_type IN ('dek', 'kek')",
  });
  pgm.addConstraint('encryption_keys', 'encryption_keys_status_check', {
    check: "status IN ('pending', 'active', 'rotating', 'retired', 'revoked')",
  });
  pgm.createIndex('encryption_keys', 'key_id', { unique: true });
  pgm.createIndex('encryption_keys', ['key_type', 'status']);
  pgm.createIndex('encryption_keys', 'kek_id');
  pgm.createIndex('encryption_keys', 'expires_at');

  // ---------------------------------------------------------------------------
  // audit_events (append-only)
  // ---------------------------------------------------------------------------
  pgm.createTable('audit_events', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    sequence: { type: 'bigserial', notNull: true },
    event_type: { type: 'text', notNull: true },
    category: { type: 'text', notNull: true },
    severity: { type: 'text', notNull: true, default: 'info' },
    actor_id: { type: 'uuid' },
    actor_type: { type: 'text' },
    actor_ip: { type: 'inet' },
    actor_user_agent: { type: 'text' },
    target_type: { type: 'text' },
    target_id: { type: 'text' },
    action: { type: 'text', notNull: true },
    outcome: { type: 'text', notNull: true, default: 'success' },
    resource: { type: 'text' },
    metadata: { type: 'jsonb' },
    request_id: { type: 'text' },
    previous_hash: { type: 'text' },
    event_hash: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('audit_events', 'audit_events_severity_check', {
    check: "severity IN ('debug', 'info', 'warning', 'error', 'critical')",
  });
  pgm.addConstraint('audit_events', 'audit_events_outcome_check', {
    check: "outcome IN ('success', 'failure', 'denied', 'error')",
  });
  pgm.createIndex('audit_events', 'sequence', { unique: true });
  pgm.createIndex('audit_events', 'event_type');
  pgm.createIndex('audit_events', 'category');
  pgm.createIndex('audit_events', 'actor_id');
  pgm.createIndex('audit_events', ['target_type', 'target_id']);
  pgm.createIndex('audit_events', 'created_at');
  pgm.createIndex('audit_events', ['category', 'created_at']);
  pgm.createIndex('audit_events', ['actor_id', 'created_at']);
  pgm.createIndex('audit_events', 'request_id');

  // Enforce append-only semantics at the database level.
  pgm.sql(`
    CREATE OR REPLACE FUNCTION audit_events_prevent_mutation()
    RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'audit_events is append-only; % is not permitted', TG_OP;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER audit_events_no_update
      BEFORE UPDATE ON audit_events
      FOR EACH ROW EXECUTE FUNCTION audit_events_prevent_mutation();

    CREATE TRIGGER audit_events_no_delete
      BEFORE DELETE ON audit_events
      FOR EACH ROW EXECUTE FUNCTION audit_events_prevent_mutation();

    CREATE TRIGGER audit_events_no_truncate
      BEFORE TRUNCATE ON audit_events
      FOR EACH STATEMENT EXECUTE FUNCTION audit_events_prevent_mutation();
  `);
};

exports.down = async (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS audit_events_no_truncate ON audit_events;
    DROP TRIGGER IF EXISTS audit_events_no_delete ON audit_events;
    DROP TRIGGER IF EXISTS audit_events_no_update ON audit_events;
    DROP FUNCTION IF EXISTS audit_events_prevent_mutation();
  `);

  pgm.dropTable('audit_events');
  pgm.dropTable('encryption_keys');
  pgm.dropTable('login_attempts');
  pgm.dropTable('webauthn_credentials');
  pgm.dropTable('oauth_accounts');
  pgm.dropTable('magic_link_tokens');
  pgm.dropTable('mfa_factors');
  pgm.dropTable('refresh_tokens');
  pgm.dropTable('sessions');
};