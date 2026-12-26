-- CreateEnum
CREATE TYPE "MaintenanceType" AS ENUM ('PREVENTIVE', 'CORRECTIVE');
CREATE TYPE "MaintenanceStatus" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "maintenance_records" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "maintenance_type" "MaintenanceType" NOT NULL,
    "completion_status" "MaintenanceStatus" NOT NULL DEFAULT 'OPEN',
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "performed_by_name" VARCHAR(150) NOT NULL,
    "started_on" DATE NOT NULL,
    "completed_on" DATE,
    "findings" TEXT,
    "certificate_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "completed_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "maintenance_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "maintenance_records_equipment_id_completion_status_idx" ON "maintenance_records"("equipment_id", "completion_status");

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_completed_by_user_id_fkey" FOREIGN KEY ("completed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Lock completed maintenance records (AC-MNT-02)
CREATE OR REPLACE FUNCTION guard_maintenance_record_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.completion_status = 'COMPLETED' THEN
    RAISE EXCEPTION 'Completed maintenance records are locked and cannot be modified'
      USING ERRCODE = '23001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER maintenance_records_guard_update
  BEFORE UPDATE ON "maintenance_records"
  FOR EACH ROW
  EXECUTE FUNCTION guard_maintenance_record_update();

-- Prohibit deleting or truncating maintenance records (DATABASE_DESIGN.md §6)
CREATE OR REPLACE FUNCTION reject_maintenance_record_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'maintenance_records cannot be deleted; % is not permitted', TG_OP
    USING ERRCODE = '23001';
END;
$$;

CREATE TRIGGER maintenance_records_reject_delete
  BEFORE DELETE OR TRUNCATE ON "maintenance_records"
  EXECUTE FUNCTION reject_maintenance_record_delete();

-- Least-privilege grants for toolcare_app (SEC-08)
REVOKE ALL ON TABLE "maintenance_records" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE "maintenance_records" TO toolcare_app;
