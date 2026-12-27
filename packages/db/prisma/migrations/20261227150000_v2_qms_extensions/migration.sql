-- Additive V2 QMS extensions complementing 20261227140000_v2_iso17025_enterprise_qms
-- Safe additive DDL only; preserves all V1/V2 data, triggers, and grants.

ALTER TABLE "company_settings"
  ADD COLUMN "maintenance_mode" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "maintenance_banner" VARCHAR(300),
  ADD COLUMN "last_backup_checked_at" TIMESTAMPTZ(3);

ALTER TABLE "equipment"
  ADD COLUMN "measurement_unit" VARCHAR(40),
  ADD COLUMN "range_min" DOUBLE PRECISION,
  ADD COLUMN "range_max" DOUBLE PRECISION,
  ADD COLUMN "usage_intensity" VARCHAR(20) NOT NULL DEFAULT 'MODERATE',
  ADD COLUMN "risk_level" VARCHAR(20) NOT NULL DEFAULT 'MEDIUM';

ALTER TABLE "calibration_records"
  ADD COLUMN "procedure_doc_id" UUID,
  ADD COLUMN "uncertainty_budget_id" UUID,
  ADD COLUMN "traceability_status" "TraceabilityVerificationStatus" NOT NULL DEFAULT 'PENDING';

ALTER TABLE "calibration_requests"
  ADD COLUMN "procedure_doc_id" UUID;

CREATE TABLE "measurement_observations" (
  "id" UUID NOT NULL,
  "calibration_record_id" UUID NOT NULL,
  "point_label" VARCHAR(100) NOT NULL,
  "nominal_value" DOUBLE PRECISION NOT NULL,
  "measured_value" DOUBLE PRECISION NOT NULL,
  "unit" VARCHAR(40) NOT NULL,
  "tolerance_min" DOUBLE PRECISION,
  "tolerance_max" DOUBLE PRECISION,
  "expanded_uncertainty" DOUBLE PRECISION,
  "passed" BOOLEAN NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "measurement_observations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "interval_reviews" (
  "id" UUID NOT NULL,
  "equipment_id" UUID NOT NULL,
  "previous_interval_days" INTEGER NOT NULL,
  "proposed_interval_days" INTEGER NOT NULL,
  "recommendation" VARCHAR(40) NOT NULL,
  "stability_trend" VARCHAR(40) NOT NULL,
  "technical_justification" TEXT NOT NULL,
  "reviewed_by_user_id" UUID NOT NULL,
  "approved_by_user_id" UUID,
  "approved_at" TIMESTAMPTZ(3),
  "applied" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "interval_reviews_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "approval_records" (
  "id" UUID NOT NULL,
  "entity_type" VARCHAR(80) NOT NULL,
  "entity_id" UUID NOT NULL,
  "decision" VARCHAR(60) NOT NULL,
  "notes" TEXT,
  "approved_by_user_id" UUID NOT NULL,
  "approved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "approval_records_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "measurement_observations_calibration_record_id_idx" ON "measurement_observations"("calibration_record_id");
CREATE INDEX "interval_reviews_equipment_id_created_at_idx" ON "interval_reviews"("equipment_id", "created_at");
CREATE INDEX "approval_records_entity_type_entity_id_idx" ON "approval_records"("entity_type", "entity_id");

ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_procedure_doc_id_fkey"
  FOREIGN KEY ("procedure_doc_id") REFERENCES "controlled_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_uncertainty_budget_id_fkey"
  FOREIGN KEY ("uncertainty_budget_id") REFERENCES "uncertainty_budgets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_requests" ADD CONSTRAINT "calibration_requests_procedure_doc_id_fkey"
  FOREIGN KEY ("procedure_doc_id") REFERENCES "controlled_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "measurement_observations" ADD CONSTRAINT "measurement_observations_calibration_record_id_fkey"
  FOREIGN KEY ("calibration_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "interval_reviews" ADD CONSTRAINT "interval_reviews_equipment_id_fkey"
  FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "interval_reviews" ADD CONSTRAINT "interval_reviews_reviewed_by_user_id_fkey"
  FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "interval_reviews" ADD CONSTRAINT "interval_reviews_approved_by_user_id_fkey"
  FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "approval_records" ADD CONSTRAINT "approval_records_approved_by_user_id_fkey"
  FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TRIGGER trg_measurement_observations_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "measurement_observations"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

CREATE TRIGGER trg_approval_records_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "approval_records"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

REVOKE ALL ON TABLE "measurement_observations", "interval_reviews", "approval_records" FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE "measurement_observations", "approval_records" TO toolcare_app;
GRANT SELECT, INSERT, UPDATE ON TABLE "interval_reviews" TO toolcare_app;
