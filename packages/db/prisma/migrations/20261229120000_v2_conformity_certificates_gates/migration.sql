-- F-014 / F-015 / F-009 / F-016 / F-025:
-- Controlled conformity evaluations, ISO 7.8 certificate lifecycle, approval policy flags.

-- CreateEnum
CREATE TYPE "ConformityOutcome" AS ENUM ('PASS', 'FAIL', 'INDETERMINATE');
CREATE TYPE "GeneratedCertificateStatus" AS ENUM ('DRAFT', 'REVIEWED', 'APPROVED', 'ISSUED', 'WITHDRAWN', 'SUPERSEDED');

-- Policy flags (configurable by the laboratory; defaults do not relax traceability gates).
ALTER TABLE "company_settings"
  ADD COLUMN "require_competency_for_approval" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "require_mfa_for_approval" BOOLEAN NOT NULL DEFAULT false;

-- F-015: append-only ILAC G8 conformity evaluation snapshots.
CREATE TABLE "conformity_evaluations" (
    "id" UUID NOT NULL,
    "calibration_record_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "decision_rule" VARCHAR(60) NOT NULL,
    "measured_value" DOUBLE PRECISION NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "lower_limit" DOUBLE PRECISION,
    "upper_limit" DOUBLE PRECISION,
    "expanded_uncertainty" DOUBLE PRECISION NOT NULL,
    "acceptance_lower_limit" DOUBLE PRECISION,
    "acceptance_upper_limit" DOUBLE PRECISION,
    "outcome" "ConformityOutcome" NOT NULL,
    "statement" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "source_observation_id" UUID,
    "evaluated_by_user_id" UUID NOT NULL,
    "evaluated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conformity_evaluations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "conformity_evaluations_uncertainty_check" CHECK ("expanded_uncertainty" >= 0),
    CONSTRAINT "conformity_evaluations_limits_check" CHECK ("lower_limit" IS NULL OR "upper_limit" IS NULL OR "lower_limit" <= "upper_limit"),
    CONSTRAINT "conformity_evaluations_rule_check" CHECK ("decision_rule" IN ('SIMPLE_ACCEPTANCE', 'GUARD_BAND_U_MINUS_2U', 'GUARD_BAND_U_MINUS_1U', 'CONSUMER_RISK_GB'))
);

CREATE INDEX "conformity_evaluations_calibration_record_id_evaluated_at_idx"
  ON "conformity_evaluations"("calibration_record_id", "evaluated_at");

ALTER TABLE "conformity_evaluations" ADD CONSTRAINT "conformity_evaluations_calibration_record_id_fkey"
  FOREIGN KEY ("calibration_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "conformity_evaluations" ADD CONSTRAINT "conformity_evaluations_equipment_id_fkey"
  FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "conformity_evaluations" ADD CONSTRAINT "conformity_evaluations_source_observation_id_fkey"
  FOREIGN KEY ("source_observation_id") REFERENCES "measurement_observations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "conformity_evaluations" ADD CONSTRAINT "conformity_evaluations_evaluated_by_user_id_fkey"
  FOREIGN KEY ("evaluated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TRIGGER trg_conformity_evaluations_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "conformity_evaluations"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

-- F-014: controlled calibration certificate lifecycle with immutable issued snapshots.
CREATE TABLE "calibration_certificates" (
    "id" UUID NOT NULL,
    "certificate_number" VARCHAR(120) NOT NULL,
    "calibration_record_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" "GeneratedCertificateStatus" NOT NULL DEFAULT 'DRAFT',
    "snapshot" JSONB NOT NULL,
    "snapshot_sha256" CHAR(64) NOT NULL,
    "pdf_certificate_id" UUID NOT NULL,
    "prepared_by_user_id" UUID NOT NULL,
    "reviewed_by_user_id" UUID,
    "review_notes" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "approved_by_user_id" UUID,
    "approval_notes" TEXT,
    "approved_at" TIMESTAMPTZ(3),
    "issued_by_user_id" UUID,
    "issued_at" TIMESTAMPTZ(3),
    "withdrawn_by_user_id" UUID,
    "withdrawn_at" TIMESTAMPTZ(3),
    "withdrawal_reason" TEXT,
    "supersedes_certificate_id" UUID,
    "reissue_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "calibration_certificates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "calibration_certificates_revision_check" CHECK ("revision" > 0)
);

CREATE UNIQUE INDEX "calibration_certificates_number_revision_uq"
  ON "calibration_certificates"("certificate_number", "revision");
CREATE UNIQUE INDEX "calibration_certificates_record_revision_uq"
  ON "calibration_certificates"("calibration_record_id", "revision");
CREATE UNIQUE INDEX "calibration_certificates_single_issued_uq"
  ON "calibration_certificates"("calibration_record_id") WHERE "status" = 'ISSUED';
CREATE INDEX "calibration_certificates_record_status_idx"
  ON "calibration_certificates"("calibration_record_id", "status");
CREATE INDEX "calibration_certificates_equipment_created_idx"
  ON "calibration_certificates"("equipment_id", "created_at");

ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_calibration_record_id_fkey"
  FOREIGN KEY ("calibration_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_equipment_id_fkey"
  FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_pdf_certificate_id_fkey"
  FOREIGN KEY ("pdf_certificate_id") REFERENCES "certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_prepared_by_user_id_fkey"
  FOREIGN KEY ("prepared_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_reviewed_by_user_id_fkey"
  FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_approved_by_user_id_fkey"
  FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_issued_by_user_id_fkey"
  FOREIGN KEY ("issued_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_withdrawn_by_user_id_fkey"
  FOREIGN KEY ("withdrawn_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_certificates" ADD CONSTRAINT "calibration_certificates_supersedes_certificate_id_fkey"
  FOREIGN KEY ("supersedes_certificate_id") REFERENCES "calibration_certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Once a certificate has been reviewed, its technical snapshot and PDF cannot be silently swapped.
-- Issued certificates are permanently immutable except for a documented withdrawal or controlled
-- reissue status transition, which preserves the original snapshot and PDF hash.
CREATE OR REPLACE FUNCTION guard_calibration_certificate_immutability() RETURNS trigger AS $$
BEGIN
  -- Only the controlled APPROVED -> ISSUED transition may freeze the issue date,
  -- authorized signatures and final PDF into the snapshot.
  IF NOT (OLD.status = 'APPROVED' AND NEW.status = 'ISSUED') THEN
    IF OLD."snapshot_sha256" IS DISTINCT FROM NEW."snapshot_sha256"
      OR OLD."snapshot" IS DISTINCT FROM NEW."snapshot"
      OR OLD."pdf_certificate_id" IS DISTINCT FROM NEW."pdf_certificate_id" THEN
      RAISE EXCEPTION 'Controlled calibration certificate snapshot is immutable; create a new revision.'
        USING ERRCODE = '23001';
    END IF;
  END IF;
  IF OLD."certificate_number" IS DISTINCT FROM NEW."certificate_number"
    OR OLD."calibration_record_id" IS DISTINCT FROM NEW."calibration_record_id"
    OR OLD."revision" IS DISTINCT FROM NEW."revision" THEN
    RAISE EXCEPTION 'Calibration certificate identity is immutable.'
      USING ERRCODE = '23001';
  END IF;
  IF OLD.status IN ('ISSUED', 'WITHDRAWN', 'SUPERSEDED') THEN
    IF NOT (
      OLD.status = 'ISSUED'
      AND NEW.status IN ('WITHDRAWN', 'SUPERSEDED')
      AND OLD."issued_by_user_id" IS NOT DISTINCT FROM NEW."issued_by_user_id"
      AND OLD."issued_at" IS NOT DISTINCT FROM NEW."issued_at"
    ) THEN
      RAISE EXCEPTION 'Issued calibration certificate cannot be altered; use withdrawal or controlled reissue.'
        USING ERRCODE = '23001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_calibration_certificates_immutable
  BEFORE UPDATE ON "calibration_certificates"
  FOR EACH ROW EXECUTE FUNCTION guard_calibration_certificate_immutability();

CREATE TRIGGER trg_calibration_certificates_no_delete
  BEFORE DELETE OR TRUNCATE ON "calibration_certificates"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

-- Least-privilege grants for toolcare_app (SEC-08/SEC-09).
REVOKE ALL ON TABLE "conformity_evaluations", "calibration_certificates" FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE "conformity_evaluations" TO toolcare_app;
GRANT SELECT, INSERT, UPDATE ON TABLE "calibration_certificates" TO toolcare_app;
