-- F-006: Persist documented pairwise correlation pairs and GUM assumption disclosure.
ALTER TABLE "uncertainty_budgets"
  ADD COLUMN "correlation_pairs_json" JSONB,
  ADD COLUMN "correlation_assumption" VARCHAR(400);

-- F-032: Database-level prohibition against uncertainty budget self-approval.
ALTER TABLE "uncertainty_budgets"
  ADD CONSTRAINT "uncertainty_budgets_no_self_approval_chk"
  CHECK ("approved_by_user_id" IS NULL OR "approved_by_user_id" <> "prepared_by_user_id");

-- F-018 defense-in-depth: Investigation decision actor must differ from opener at database level.
ALTER TABLE "investigations"
  ADD CONSTRAINT "investigations_no_self_decision_chk"
  CHECK ("decided_by_user_id" IS NULL OR "decided_by_user_id" <> "opened_by_user_id");

-- F-033: Database-level date ordering and metrology observation physical bounds.
ALTER TABLE "calibration_records"
  ADD CONSTRAINT "calibration_records_due_after_performed_chk"
    CHECK ("next_due_date" IS NULL OR "next_due_date" >= "performed_on"),
  ADD CONSTRAINT "calibration_records_humidity_range_chk"
    CHECK ("humidity_pct" IS NULL OR ("humidity_pct" >= 0 AND "humidity_pct" <= 100)),
  ADD CONSTRAINT "calibration_records_temperature_range_chk"
    CHECK ("temperature_c" IS NULL OR ("temperature_c" >= -100 AND "temperature_c" <= 200));

ALTER TABLE "measurement_observations"
  ADD CONSTRAINT "measurement_observations_tolerance_order_chk"
    CHECK ("tolerance_min" IS NULL OR "tolerance_max" IS NULL OR "tolerance_min" <= "tolerance_max"),
  ADD CONSTRAINT "measurement_observations_uncertainty_nonneg_chk"
    CHECK ("expanded_uncertainty" IS NULL OR "expanded_uncertainty" >= 0);
