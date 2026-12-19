-- Demo firms, staff and clients. Passwords are inserted by api/seed.ts
-- after they are encrypted, so this file only stores the public rows.

INSERT INTO firms (id, name) VALUES
  ('8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1001', 'Ivory Ledger LLP'),
  ('8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1002', 'Northline Associates')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

INSERT INTO staff (id, firm_id, name, email, can_manage_credentials) VALUES
  ('3a91c0e2-7d44-4f18-8b21-6c5d9a0e2001', '8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1001', 'Priya Menon', 'priya.menon@ivoryledger.test', true),
  ('3a91c0e2-7d44-4f18-8b21-6c5d9a0e2002', '8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1001', 'Arjun Shah', 'arjun.shah@ivoryledger.test', false),
  ('3a91c0e2-7d44-4f18-8b21-6c5d9a0e2003', '8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1002', 'Kavya Iyer', 'kavya.iyer@northline.test', true)
ON CONFLICT (id) DO UPDATE SET
  firm_id = EXCLUDED.firm_id,
  name = EXCLUDED.name,
  email = EXCLUDED.email,
  can_manage_credentials = EXCLUDED.can_manage_credentials;

INSERT INTO firm_clients (id, firm_id, name) VALUES
  ('c41e77b0-2a19-4f55-91d0-7e8c3b4a3001', '8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1001', 'Harbor Textiles Pvt. Ltd.'),
  ('c41e77b0-2a19-4f55-91d0-7e8c3b4a3002', '8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1001', 'Lotus Foods'),
  ('c41e77b0-2a19-4f55-91d0-7e8c3b4a3003', '8f2c1a90-4b11-4d6a-9c3e-2a7b5d8e1002', 'Cedar Mills')
ON CONFLICT (id) DO UPDATE SET
  firm_id = EXCLUDED.firm_id,
  name = EXCLUDED.name;
