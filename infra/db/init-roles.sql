-- ToolCare local development roles and databases.
-- Run once by scripts/local-db.ps1 as the local superuser of the PRIVATE dev cluster.
-- Passwords are passed in as psql variables (migrator_password, app_password); they are never
-- written to this file or to the repository.
--
-- Two database roles (SEC-08, SEC-09):
--   toolcare_migrator  owns the schema, runs Prisma migrations (DDL). Never used by the running app.
--   toolcare_app       used by the running application. No DDL. Table privileges are granted
--                      explicitly, table by table, inside each migration. Append-only tables
--                      (audit_logs, calibration_records) get no UPDATE or DELETE.

CREATE ROLE toolcare_migrator LOGIN CREATEDB PASSWORD :'migrator_password';
CREATE ROLE toolcare_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';

CREATE DATABASE toolcare_dev OWNER toolcare_migrator;
CREATE DATABASE toolcare_test OWNER toolcare_migrator;

\connect toolcare_dev
REVOKE ALL ON DATABASE toolcare_dev FROM PUBLIC;
GRANT CONNECT ON DATABASE toolcare_dev TO toolcare_app;
GRANT USAGE ON SCHEMA public TO toolcare_app;

\connect toolcare_test
REVOKE ALL ON DATABASE toolcare_test FROM PUBLIC;
GRANT CONNECT ON DATABASE toolcare_test TO toolcare_app;
GRANT USAGE ON SCHEMA public TO toolcare_app;
