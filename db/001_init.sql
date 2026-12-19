CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS firms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
);

CREATE TABLE IF NOT EXISTS staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  can_manage_credentials boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS staff_firm_id_idx ON staff (firm_id);

CREATE TABLE IF NOT EXISTS firm_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id),
  name text NOT NULL
);

CREATE INDEX IF NOT EXISTS firm_clients_firm_id_idx ON firm_clients (firm_id);

CREATE TABLE IF NOT EXISTS credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_client_id uuid NOT NULL REFERENCES firm_clients(id) ON DELETE CASCADE,
  portal_name text NOT NULL,
  login_url text NOT NULL,
  username text NOT NULL,
  password_ciphertext text NOT NULL,
  password_iv text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS credentials_firm_client_id_idx ON credentials (firm_client_id);
