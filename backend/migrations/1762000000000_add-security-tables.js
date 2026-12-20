/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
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
    location: { type: 'text' },
    is_active: { type: 'boolean', notNull: true, default: true },
    revoked_at: { type: 'timestamptz' },
    revoked_reason: { type: 'text' },
    last_activity_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('sessions', 'user_id');
  pgm.createIndex('sessions', 'refresh_token_hash', { unique: true });
  pgm.createIndex('sessions', ['user_id', 'is_active']);
  pgm.createIndex('sessions', 'expires_at');
  pgm.createIndex('sessions', 'device_id');

  // ---------------------------------------------------------------------------
  // refresh_tokens
  // ---------------------------------------------------------------------------
  pgm.createTable('refresh_tokens', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    session_id: {
      type: 'uuid',
      notNull: true,
      references: 'sessions',
      onDelete: 'CASCADE',
    },
    user_id: { type: 'uuid', notNull: true },
    token_hash: { type: 'text', notNull: true },
    parent_token_id: { type: 'uuid', references: 'refresh_tokens', onDelete: 'SET NULL' },
    is_used: { type: 'boolean', notNull: true, default: false },
    used_at: { type: 'timestamptz' },
    revoked_at: { type: 'timestamptz' },
    revoked_reason: { type: 'text' },
    expires_at: { type: 'timestamptz', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('refresh_tokens', 'session_id');
  pgm.createIndex('refresh_tokens', 'user_id');
  pgm.createIndex('refresh_tokens', 'token_hash', { unique: true });
  pgm.createIndex('refresh_tokens', 'expires_at');
  pgm.createIndex('refresh_tokens', ['session_id', 'is_used']);

  // ---------------------------------------------------------------------------
  // mfa_factors
  // ---------------------------------------------------------------------------
  pgm.createTable('mfa_factors', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true },
    factor_type: { type: 'text', notNull: true }, // totp | sms | email
    label: { type: 'text' },
    secret_encrypted: { type: 'text' },
    phone_number_encrypted: { type: 'text' },
    email_encrypted: { type: 'text' },
    is_primary: { type: 'boolean', notNull: true, default: false },
    is_verified: { type: 'boolean', notNull: true, default: false },
    verified_at: { type: 'timestamptz' },
    last_used_at: { type: 'timestamptz' },
    failed_attempts: { type: 'integer', notNull: true, default: 0 },
    locked_until: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('mfa_factors', 'user_id');
  pgm.createIndex('mfa_factors', ['user_id', 'factor_type']);
  pgm.createIndex('mfa_factors', ['user_id', 'is_primary']);

  // ---------------------------------------------------------------------------
  // magic_link_tokens
  // ---------------------------------------------------------------------------
  pgm.createTable('magic_link_tokens', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid' },
    email: { type: 'text', notNull: true },
    token_hash: { type: 'text', notNull: true },
    purpose: { type: 'text', notNull: true, default: 'login' },
    is_used: { type: 'boolean', notNull: true, default: false },
    used_at: { type: 'timestamptz' },
    revoked_at: { type: 'timestamptz' },
    ip_address: { type: 'inet' },
    user_agent: { type: 'text' },
    expires_at: { type: 'timestamptz', notNull: true },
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
    display_name: { type: 'text' },
    avatar_url: { type: 'text' },
    access_token_encrypted: { type: 'text' },
    refresh_token_encrypted: { type: 'text' },
    token_expires_at: { type: 'timestamptz' },
    scopes: { type: 'text[]' },
    profile_data: { type: 'jsonb' },
    last_used_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('oauth_accounts', 'user_id');
  pgm.createIndex('oauth_accounts', ['provider', 'provider_account_id'], { unique: true });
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
    transports: { type: 'text[]' },
    aaguid: { type: 'text' },
    attestation_type: { type: 'text' },
    device_name: { type: 'text' },
    backed_up: { type: 'boolean', notNull: true, default: false },
    is_verified: { type: 'boolean', notNull: true, default: false },
    last_used_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('webauthn_credentials', 'user_id');
  pgm.createIndex('webauthn_credentials', 'credential_id', { unique: true });

  // ---------------------------------------------------------------------------
  // login_attempts
  // ---------------------------------------------------------------------------
  pgm.createTable('login_attempts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    email: { type: 'text' },
    user_id: { type: 'uuid' },
    ip_address: { type: 'inet' },
    user_agent: { type: 'text' },
    method: { type: 'text', notNull: true, default: 'password' },
    success: { type: 'boolean', notNull: true, default: false },
    failure_reason: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('login_attempts', 'email');
  pgm.createIndex('login_attempts', 'ip_address');
  pgm.createIndex('login_attempts', 'user_id');
  pgm.createIndex('login_attempts', 'created_at');
  pgm.createIndex('login_attempts', ['email', 'created_at']);
  pgm.createIndex('login_attempts', ['ip_address', 'created_at']);

  // ---------------------------------------------------------------------------
  // encryption_keys
  // ---------------------------------------------------------------------------
  pgm.createTable('encryption_keys', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    key_id: { type: 'text', notNull: true },
    key_type: { type: 'text', notNull: true }, // kek | dek
    algorithm: { type: 'text', notNull: true },
    encrypted_key_material: { type: 'text', notNull: true },
    kek_id: { type: 'text' },
    status: { type: 'text', notNull: true, default: 'active' }, // active | rotating | retired | revoked
    version: { type: 'integer', notNull: true, default: 1 },
    purpose: { type: 'text' },
    hsm_key_reference: { type: 'text' },
    rotated_at: { type: 'timestamptz' },
    expires_at: { type: 'timestamptz' },
    revoked_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('encryption_keys', 'key_id', { unique: true });
  pgm.createIndex('encryption_keys', 'key_type');
  pgm.createIndex('encryption_keys', 'status');
  pgm.createIndex('encryption_keys', 'kek_id');
  pgm.createIndex('encryption_keys', 'expires_at');

  // ---------------------------------------------------------------------------
  // audit_events (append-only, hash-chained)
  // ---------------------------------------------------------------------------
  pgm.createTable('audit_events', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    sequence_number: { type: 'bigserial', notNull: true },
    event_type: { type: 'text', notNull: true },
    category: { type: 'text', notNull: true },
    severity: { type: 'text', notNull: true, default: 'info' },
    actor_id: { type: 'uuid' },
    actor_type: { type: 'text' },
    actor_email: { type: 'text' },
    actor_ip: { type: 'inet' },
    actor_user_agent: { type: 'text' },
    target_type: { type: 'text' },
    target_id: { type: 'text' },
    action: { type: 'text', notNull: true },
    outcome: { type: 'text', notNull: true, default: 'success' },
    resource: { type: 'text' },
    metadata: { type: 'jsonb', notNull: true, default: pgm.func("'{}'::jsonb") },
    request_id: { type: 'text' },
    session_id: { type: 'uuid' },
    previous_hash: { type: 'text' },
    event_hash: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createIndex('audit_events', 'sequence_number', { unique: true });
  pgm.createIndex('audit_events', 'event_type');
  pgm.createIndex('audit_events', 'category');
  pgm.createIndex('audit_events', 'actor_id');
  pgm.createIndex('audit_events', 'target_type');
  pgm.createIndex('audit_events', 'target_id');
  pgm.createIndex('audit_events', 'created_at');
  pgm.createIndex('audit_events', ['category', 'created_at']);
  pgm.createIndex('audit_events', ['actor_id', 'created_at']);
  pgm.createIndex('audit_events', ['target_type', 'target_id', 'created_at']);
  pgm.createIndex('audit_events', 'event_hash');

  // Enforce append-only semantics: block UPDATE and DELETE on audit_events.
  pgm.sql(`
    CREATE OR REPLACE FUNCTION audit_events_prevent_mutation()
    RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'audit_events is append-only: % is not permitted', TG_OP
        USING ERRCODE = 'insufficient_privilege';
    END;
    $$ LANGUAGE plpgsql;
  `);

  pgm.sql(`
    CREATE TRIGGER audit_events_no_update
    BEFORE UPDATE ON audit_events
    FOR EACH ROW
    EXECUTE FUNCTION audit_events_prevent_mutation();
  `);

  pgm.sql(`
    CREATE TRIGGER audit_events_no_delete
    BEFORE DELETE ON audit_events
    FOR EACH ROW
    EXECUTE FUNCTION audit_events_prevent_mutation();
  `);

  pgm.sql(`
    CREATE TRIGGER audit_events_no_truncate
    BEFORE TRUNCATE ON audit_events
    FOR EACH STATEMENT
    EXECUTE FUNCTION audit_events_prevent_mutation();
  `);
};

exports.down = (pgm) => {
  // Drop audit_events triggers and function first.
  pgm.sql('DROP TRIGGER IF EXISTS audit_events_no_truncate ON audit_events;');
  pgm.sql('DROP TRIGGER IF EXISTS audit_events_no_delete ON audit_events;');
  pgm.sql('DROP TRIGGER IF EXISTS audit_events_no_update ON audit_events;');
  pgm.sql('DROP FUNCTION IF EXISTS audit_events_prevent_mutation();');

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