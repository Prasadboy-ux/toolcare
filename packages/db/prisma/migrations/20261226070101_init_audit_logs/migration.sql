-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" VARCHAR(64),
    "ip_address" INET,
    "summary" JSONB,
    "request_id" VARCHAR(64),

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_logs_occurred_at_idx" ON "audit_logs"("occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_occurred_at_idx" ON "audit_logs"("actor_user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- Append-only enforcement (AUDIT_LOG_DESIGN.md section 4, AC-AUD-03, SEC-09).
-- FOR EACH STATEMENT covers UPDATE, DELETE and TRUNCATE in one trigger, including 0-row statements.
CREATE OR REPLACE FUNCTION reject_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % is not permitted', TG_OP
    USING ERRCODE = '23001';
END;
$$;

CREATE TRIGGER audit_logs_reject_mutation
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT
  EXECUTE FUNCTION reject_audit_log_mutation();

-- Least-privilege grants for the application role (SEC-08, SEC-09).
REVOKE ALL ON TABLE "audit_logs" FROM PUBLIC;
REVOKE ALL ON TABLE "audit_logs" FROM toolcare_app;
GRANT SELECT, INSERT ON TABLE "audit_logs" TO toolcare_app;
GRANT USAGE, SELECT ON SEQUENCE "audit_logs_id_seq" TO toolcare_app;
