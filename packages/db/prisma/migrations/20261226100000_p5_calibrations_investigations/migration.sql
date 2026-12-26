-- CreateEnum
CREATE TYPE "CalibrationResult" AS ENUM ('PASS', 'FAIL', 'CONDITIONAL_RESTRICTED_USE');
CREATE TYPE "PerformedByType" AS ENUM ('INTERNAL', 'EXTERNAL');
CREATE TYPE "InvestigationStatus" AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE "InvestigationDecision" AS ENUM ('RELEASE_UNRESTRICTED', 'RELEASE_RESTRICTED', 'KEEP_OUT_OF_SERVICE', 'RECALIBRATE_REQUIRED', 'DISPOSE');

-- CreateTable
CREATE TABLE "certificates" (
    "id" UUID NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "equipment_id" UUID,
    "uploaded_by_user_id" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calibration_records" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "performed_on" DATE NOT NULL,
    "next_due_date" DATE,
    "result" "CalibrationResult" NOT NULL,
    "restriction_description" TEXT,
    "performed_by_type" "PerformedByType" NOT NULL,
    "performed_by_name" VARCHAR(150) NOT NULL,
    "calibration_standard" VARCHAR(200),
    "as_found_notes" TEXT,
    "as_left_notes" TEXT,
    "certificate_id" UUID,
    "supersedes_record_id" UUID,
    "recorded_by_user_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calibration_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "investigations" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "calibration_record_id" UUID NOT NULL,
    "trigger_result" "CalibrationResult" NOT NULL,
    "status" "InvestigationStatus" NOT NULL DEFAULT 'OPEN',
    "root_cause" TEXT,
    "impact_assessment" TEXT,
    "corrective_action" TEXT,
    "decision" "InvestigationDecision",
    "decision_notes" TEXT,
    "restriction_text" TEXT,
    "decided_by_user_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "opened_by_user_id" UUID NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "investigations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "certificates_storage_key_key" ON "certificates"("storage_key");
CREATE INDEX "certificates_equipment_id_idx" ON "certificates"("equipment_id");
CREATE INDEX "certificates_sha256_idx" ON "certificates"("sha256");
CREATE INDEX "certificates_deleted_at_idx" ON "certificates"("deleted_at");

CREATE INDEX "calibration_records_equipment_id_performed_on_idx" ON "calibration_records"("equipment_id", "performed_on" DESC);
CREATE UNIQUE INDEX "calibration_records_supersedes_uq" ON "calibration_records"("supersedes_record_id") WHERE "supersedes_record_id" IS NOT NULL;

CREATE UNIQUE INDEX "investigations_calibration_record_id_key" ON "investigations"("calibration_record_id");
CREATE INDEX "investigations_equipment_id_status_idx" ON "investigations"("equipment_id", "status");
CREATE INDEX "investigations_status_opened_at_idx" ON "investigations"("status", "opened_at");

-- Data integrity constraint (AC-CAL-03)
ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_conditional_restriction_check"
  CHECK ("result" <> 'CONDITIONAL_RESTRICTED_USE' OR ("restriction_description" IS NOT NULL AND length(btrim("restriction_description")) > 0));

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_supersedes_record_id_fkey" FOREIGN KEY ("supersedes_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "investigations" ADD CONSTRAINT "investigations_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_calibration_record_id_fkey" FOREIGN KEY ("calibration_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_opened_by_user_id_fkey" FOREIGN KEY ("opened_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_decided_by_user_id_fkey" FOREIGN KEY ("decided_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only trigger for calibration_records (AC-CAL-04, AC-CAL-05)
CREATE OR REPLACE FUNCTION reject_calibration_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'calibration_records is append-only; % is not permitted', TG_OP
    USING ERRCODE = '23001';
END;
$$;

CREATE TRIGGER calibration_records_reject_mutation
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "calibration_records"
  EXECUTE FUNCTION reject_calibration_record_mutation();

-- Prevent deleting or truncating investigations (DATABASE_DESIGN.md §6)
CREATE OR REPLACE FUNCTION reject_investigation_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'investigations cannot be deleted; % is not permitted', TG_OP
    USING ERRCODE = '23001';
END;
$$;

CREATE TRIGGER investigations_reject_delete
  BEFORE DELETE OR TRUNCATE ON "investigations"
  EXECUTE FUNCTION reject_investigation_delete();

-- Least-privilege grants for toolcare_app (SEC-08)
REVOKE ALL ON TABLE "certificates", "calibration_records", "investigations" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE "certificates" TO toolcare_app;
GRANT SELECT, INSERT ON TABLE "calibration_records" TO toolcare_app;
GRANT SELECT, INSERT, UPDATE ON TABLE "investigations" TO toolcare_app;
