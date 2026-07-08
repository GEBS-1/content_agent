-- Create project database on local PostgreSQL 17+
-- Usage: set PGPASSWORD=your_postgres_password
--        psql -U postgres -h localhost -d postgres -f scripts/init-db.sql

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'prepromo') THEN
    CREATE ROLE prepromo LOGIN PASSWORD 'prepromo';
  END IF;
END
$$;

CREATE DATABASE prepromo_ai_os OWNER prepromo;
