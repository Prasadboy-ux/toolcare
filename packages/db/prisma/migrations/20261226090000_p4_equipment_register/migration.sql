-- CreateEnum
CREATE TYPE "EquipmentStatus" AS ENUM ('AVAILABLE', 'CALIBRATION_DUE', 'OVERDUE', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE');

-- CreateTable
CREATE TABLE "equipment" (
    "id" UUID NOT NULL,
    "equipment_code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category_id" UUID NOT NULL,
    "manufacturer" VARCHAR(120) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "serial_number" VARCHAR(120) NOT NULL,
    "department_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "owner_user_id" UUID,
    "calibration_required" BOOLEAN NOT NULL DEFAULT true,
    "calibration_interval_days" INTEGER,
    "acceptance_criteria" TEXT NOT NULL,
    "last_calibration_date" DATE,
    "next_due_date" DATE,
    "current_status" "EquipmentStatus" NOT NULL DEFAULT 'AVAILABLE',
    "restricted_use" BOOLEAN NOT NULL DEFAULT false,
    "restriction_text" TEXT,
    "notes" TEXT,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_status_history" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "previous_status" "EquipmentStatus",
    "new_status" "EquipmentStatus" NOT NULL,
    "restricted_use" BOOLEAN NOT NULL DEFAULT false,
    "restriction_text" TEXT,
    "reason" VARCHAR(255) NOT NULL,
    "changed_by_user_id" UUID,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (plain unique keeps equipment_code reserved across soft deletes, AC-EQ-02)
CREATE UNIQUE INDEX "equipment_equipment_code_key" ON "equipment"("equipment_code");
CREATE UNIQUE INDEX "equipment_mfg_serial_active_uq" ON "equipment" (lower("manufacturer"), lower("serial_number")) WHERE "deleted_at" IS NULL;
CREATE INDEX "equipment_current_status_department_id_idx" ON "equipment"("current_status", "department_id");
CREATE INDEX "equipment_next_due_date_active_idx" ON "equipment"("next_due_date") WHERE "deleted_at" IS NULL;
CREATE INDEX "equipment_deleted_at_idx" ON "equipment"("deleted_at");
CREATE INDEX "equipment_status_history_equipment_id_changed_at_idx" ON "equipment_status_history"("equipment_id", "changed_at");

-- Data integrity constraint (AC-EQ-03)
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_calibration_interval_check"
  CHECK (NOT "calibration_required" OR ("calibration_interval_days" IS NOT NULL AND "calibration_interval_days" > 0));

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "equipment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_status_history" ADD CONSTRAINT "equipment_status_history_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_status_history" ADD CONSTRAINT "equipment_status_history_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only trigger for equipment_status_history
CREATE OR REPLACE FUNCTION reject_equipment_status_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'equipment_status_history is append-only; % is not permitted', TG_OP
    USING ERRCODE = '23001';
END;
$$;

CREATE TRIGGER equipment_status_history_reject_mutation
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "equipment_status_history"
  EXECUTE FUNCTION reject_equipment_status_history_mutation();

-- Least-privilege grants for toolcare_app (SEC-08)
REVOKE ALL ON TABLE "equipment", "equipment_status_history" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE "equipment" TO toolcare_app;
GRANT SELECT, INSERT ON TABLE "equipment_status_history" TO toolcare_app;
