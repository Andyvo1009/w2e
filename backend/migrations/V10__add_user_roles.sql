-- Operators can use the /api/v1/admin endpoints. Every account starts as a customer;
-- grant or revoke operator access with `make grant-operator` and `make revoke-operator`.
ALTER TABLE users
    ADD COLUMN role TEXT NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'operator'));
