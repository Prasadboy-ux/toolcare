-- CreateEnum
CREATE TYPE "IsoApplicabilityMode" AS ENUM ('APPLICABLE', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "IsoComplianceStatus" AS ENUM ('NOT_APPLICABLE', 'NOT_IMPLEMENTED', 'PARTIALLY_IMPLEMENTED', 'IMPLEMENTED', 'EVIDENCE_PENDING', 'VERIFIED', 'REQUIRES_REVIEW');

-- CreateEnum
CREATE TYPE "CalibrationWorkflowMode" AS ENUM ('OUTSOURCED', 'INTERNAL_CALIBRATION', 'HYBRID');

-- CreateEnum
CREATE TYPE "CalibrationStage" AS ENUM ('REQUESTED', 'REQUEST_REVIEWED', 'EQUIPMENT_PREPARED', 'DISPATCHED_OR_IN_LAB', 'CALIBRATION_PERFORMED', 'CERTIFICATE_RECEIVED', 'TECHNICAL_REVIEWED', 'ACCEPTANCE_EVALUATED', 'APPROVED', 'RELEASED', 'HISTORY_UPDATED', 'NEXT_SCHEDULED');

-- CreateEnum
CREATE TYPE "TraceabilityVerificationStatus" AS ENUM ('VERIFIED', 'PENDING', 'WARNING', 'INVALID', 'MISSING');

-- CreateEnum
CREATE TYPE "UncertaintyComponentType" AS ENUM ('TYPE_A', 'TYPE_B');

-- CreateEnum
CREATE TYPE "ProbabilityDistribution" AS ENUM ('NORMAL', 'RECTANGULAR', 'TRIANGULAR', 'U_SHAPED', 'LOG_NORMAL', 'STUDENT_T');

-- CreateEnum
CREATE TYPE "SupplierQualificationStatus" AS ENUM ('PENDING', 'QUALIFIED', 'CONDITIONAL', 'SUSPENDED', 'DISQUALIFIED');

-- CreateEnum
CREATE TYPE "NonconformityStatus" AS ENUM ('OPEN', 'CONTAINMENT', 'IMPACT_ASSESSMENT', 'CAPA_ASSIGNED', 'EFFECTIVENESS_CHECK', 'PENDING_RELEASE', 'CLOSED');

-- CreateEnum
CREATE TYPE "CapaStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'IMPLEMENTED', 'VERIFIED_EFFECTIVE', 'INEFFECTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('RECEIVED', 'INVESTIGATING', 'RESPONSE_SENT', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ControlledDocType" AS ENUM ('SOP', 'WORK_INSTRUCTION', 'CALIBRATION_PROCEDURE', 'CALIBRATION_CERTIFICATE', 'EQUIPMENT_SPEC', 'SUPPLIER_ACCREDITATION', 'TRAINING_RECORD', 'INTERNAL_AUDIT_RECORD', 'POLICY', 'FORM');

-- CreateEnum
CREATE TYPE "DocumentRevisionStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'OBSOLETE');

-- CreateEnum
CREATE TYPE "RiskStatus" AS ENUM ('IDENTIFIED', 'MITIGATING', 'MONITORED', 'CLOSED');

-- CreateEnum
CREATE TYPE "InternalAuditStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'FINDINGS_OPEN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ManagementReviewStatus" AS ENUM ('PLANNED', 'HELD', 'ACTIONS_OPEN', 'CLOSED');

-- AlterTable
ALTER TABLE "calibration_records" ADD COLUMN     "calibration_provider_id" UUID,
ADD COLUMN     "calibration_request_id" UUID,
ADD COLUMN     "certificate_number" VARCHAR(120),
ADD COLUMN     "decision_rule" VARCHAR(300),
ADD COLUMN     "humidity_pct" DECIMAL(5,2),
ADD COLUMN     "temperature_c" DECIMAL(6,2),
ADD COLUMN     "uncertainty_summary" VARCHAR(300);

-- AlterTable
ALTER TABLE "equipment" ADD COLUMN     "accuracy_spec" VARCHAR(200),
ADD COLUMN     "calibration_workflow_mode" "CalibrationWorkflowMode" NOT NULL DEFAULT 'OUTSOURCED',
ADD COLUMN     "custodian_user_id" UUID,
ADD COLUMN     "ilac_g24_review_date" DATE,
ADD COLUMN     "interval_justification" TEXT,
ADD COLUMN     "measurement_range" VARCHAR(200),
ADD COLUMN     "purchase_date" DATE,
ADD COLUMN     "resolution" VARCHAR(120),
ADD COLUMN     "retired_at" TIMESTAMPTZ(3),
ADD COLUMN     "retirement_reason" VARCHAR(500);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "last_login_at" TIMESTAMPTZ(3),
ADD COLUMN     "mfa_enforced_by_admin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mfa_pending_secret_encrypted" BYTEA;

-- CreateTable
CREATE TABLE "laboratories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "accreditation_body" VARCHAR(150),
    "accreditation_number" VARCHAR(120),
    "activity_scope_summary" TEXT NOT NULL,
    "director_user_id" UUID,
    "is_accredited_lab" BOOLEAN NOT NULL DEFAULT false,
    "org_chart_summary" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laboratories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "impartiality_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "record_type" VARCHAR(40) NOT NULL,
    "risk_description" TEXT,
    "conflict_declared" BOOLEAN NOT NULL DEFAULT false,
    "conflict_details" TEXT,
    "confidentiality_signed" BOOLEAN NOT NULL DEFAULT false,
    "acknowledged_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "next_review_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "impartiality_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "iso_compliance_requirements" (
    "id" UUID NOT NULL,
    "standard_id" VARCHAR(40) NOT NULL DEFAULT 'ISO/IEC 17025',
    "edition_year" VARCHAR(10) NOT NULL DEFAULT '2017',
    "clause_number" VARCHAR(20) NOT NULL,
    "parent_clause" VARCHAR(10) NOT NULL,
    "requirement_title" VARCHAR(250) NOT NULL,
    "applicability" "IsoApplicabilityMode" NOT NULL DEFAULT 'APPLICABLE',
    "implementation_status" "IsoComplianceStatus" NOT NULL DEFAULT 'NOT_IMPLEMENTED',
    "responsible_department_id" UUID,
    "responsible_user_id" UUID,
    "supporting_procedure" VARCHAR(255),
    "related_records_summary" VARCHAR(300),
    "gap_description" TEXT,
    "corrective_action_ref" VARCHAR(120),
    "verification_status" VARCHAR(30) NOT NULL DEFAULT 'UNVERIFIED',
    "verified_by_user_id" UUID,
    "last_reviewed_at" TIMESTAMPTZ(3),
    "next_review_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "iso_compliance_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "iso_compliance_evidences" (
    "id" UUID NOT NULL,
    "requirement_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "evidence_type" VARCHAR(60) NOT NULL,
    "reference_path" VARCHAR(255),
    "certificate_id" UUID,
    "document_revision_id" UUID,
    "submitted_by_user_id" UUID NOT NULL,
    "notes" TEXT,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "iso_compliance_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "personnel_competencies" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "activity_scope" VARCHAR(200) NOT NULL,
    "qualification_level" VARCHAR(120) NOT NULL,
    "education_summary" VARCHAR(250),
    "assessment_outcome" VARCHAR(60) NOT NULL,
    "assessed_on" DATE NOT NULL,
    "is_authorized" BOOLEAN NOT NULL DEFAULT false,
    "authorized_by_user_id" UUID,
    "authorized_at" TIMESTAMPTZ(3),
    "expires_on" DATE,
    "revoked_at" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "personnel_competencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "course_title" VARCHAR(200) NOT NULL,
    "provider_name" VARCHAR(150) NOT NULL,
    "completed_on" DATE NOT NULL,
    "effectiveness_eval" TEXT,
    "verified_by_user_id" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "environmental_zones" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "department_id" UUID,
    "monitoring_equipment_id" UUID,
    "temp_min_c" DECIMAL(6,2) NOT NULL,
    "temp_max_c" DECIMAL(6,2) NOT NULL,
    "humidity_min_pct" DECIMAL(5,2) NOT NULL,
    "humidity_max_pct" DECIMAL(5,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "environmental_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "environmental_logs" (
    "id" UUID NOT NULL,
    "zone_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by_user_id" UUID NOT NULL,
    "temperature_c" DECIMAL(6,2) NOT NULL,
    "humidity_pct" DECIMAL(5,2) NOT NULL,
    "is_excursion" BOOLEAN NOT NULL DEFAULT false,
    "excursion_notes" TEXT,
    "corrective_action_taken" TEXT,

    CONSTRAINT "environmental_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calibration_providers" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "contact_email" VARCHAR(255),
    "phone" VARCHAR(50),
    "address" VARCHAR(300),
    "accreditation_body" VARCHAR(150),
    "accreditation_number" VARCHAR(120),
    "accredited_until" DATE,
    "qualification_status" "SupplierQualificationStatus" NOT NULL DEFAULT 'PENDING',
    "performance_score" INTEGER,
    "last_evaluated_on" DATE,
    "next_evaluation_on" DATE,
    "notes" TEXT,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "calibration_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_accreditation_scopes" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "quantity_measured" VARCHAR(120) NOT NULL,
    "instrument_category" VARCHAR(120) NOT NULL,
    "min_range" DECIMAL(18,6),
    "max_range" DECIMAL(18,6),
    "unit" VARCHAR(40) NOT NULL,
    "cmc_uncertainty" VARCHAR(150) NOT NULL,
    "verified_on" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "provider_accreditation_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reference_standards" (
    "id" UUID NOT NULL,
    "standard_code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "manufacturer" VARCHAR(120) NOT NULL,
    "serial_number" VARCHAR(120) NOT NULL,
    "parameter" VARCHAR(120) NOT NULL,
    "measurement_range" VARCHAR(150) NOT NULL,
    "calibration_cert_number" VARCHAR(120),
    "calibrated_by_provider_id" UUID,
    "calibrated_on" DATE,
    "expires_on" DATE,
    "nmi_traceability_ref" VARCHAR(255),
    "uncertainty_statement" VARCHAR(255),
    "equipment_id" UUID,
    "status" VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reference_standards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "traceability_links" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "calibration_record_id" UUID NOT NULL,
    "provider_id" UUID,
    "certificate_id" UUID,
    "reference_standard_id" UUID,
    "parent_link_id" UUID,
    "si_evidence_ref" VARCHAR(255),
    "verification_status" "TraceabilityVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verification_warnings" JSONB,
    "verified_by_user_id" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "traceability_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calibration_requests" (
    "id" UUID NOT NULL,
    "request_code" VARCHAR(60) NOT NULL,
    "equipment_id" UUID NOT NULL,
    "workflow_mode" "CalibrationWorkflowMode" NOT NULL DEFAULT 'OUTSOURCED',
    "current_stage" "CalibrationStage" NOT NULL DEFAULT 'REQUESTED',
    "requested_by_user_id" UUID NOT NULL,
    "assigned_provider_id" UUID,
    "requested_due_date" DATE,
    "acceptance_requirements" TEXT NOT NULL,
    "sampling_required" BOOLEAN NOT NULL DEFAULT false,
    "sampling_notes" TEXT,
    "intake_condition" VARCHAR(300),
    "storage_location_note" VARCHAR(200),
    "dispatch_tracking_ref" VARCHAR(120),
    "technical_reviewer_id" UUID,
    "technical_review_notes" TEXT,
    "approved_by_user_id" UUID,
    "released_by_user_id" UUID,
    "release_notes" TEXT,
    "stage_history" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "calibration_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intermediate_checks" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "reference_standard_id" UUID,
    "checked_on" DATE NOT NULL,
    "checked_by_user_id" UUID NOT NULL,
    "check_method" VARCHAR(180) NOT NULL,
    "measured_value" DECIMAL(18,6) NOT NULL,
    "reference_value" DECIMAL(18,6) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "drift_value" DECIMAL(18,6) NOT NULL,
    "tolerance_limit" DECIMAL(18,6) NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "control_notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intermediate_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uncertainty_budgets" (
    "id" UUID NOT NULL,
    "budget_code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "measurand" VARCHAR(150) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "equipment_id" UUID,
    "calibration_record_id" UUID,
    "method_procedure_ref" VARCHAR(150) NOT NULL,
    "calculation_methodology" TEXT NOT NULL,
    "combined_uncertainty" DECIMAL(20,8) NOT NULL,
    "effective_dof" DECIMAL(14,4) NOT NULL,
    "coverage_factor_k" DECIMAL(8,4) NOT NULL,
    "coverage_probability_pct" DECIMAL(5,2) NOT NULL DEFAULT 95.45,
    "expanded_uncertainty" DECIMAL(20,8) NOT NULL,
    "version_number" INTEGER NOT NULL DEFAULT 1,
    "status" VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    "prepared_by_user_id" UUID NOT NULL,
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "uncertainty_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uncertainty_components" (
    "id" UUID NOT NULL,
    "budget_id" UUID NOT NULL,
    "symbol" VARCHAR(30) NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "component_type" "UncertaintyComponentType" NOT NULL,
    "distribution" "ProbabilityDistribution" NOT NULL,
    "input_value" DECIMAL(20,8) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "divisor" DECIMAL(12,6) NOT NULL,
    "sensitivity_coeff" DECIMAL(14,6) NOT NULL DEFAULT 1,
    "degrees_of_freedom" INTEGER,
    "standard_uncertainty" DECIMAL(20,8) NOT NULL,
    "contribution_pct" DECIMAL(6,2) NOT NULL,
    "source_reference" VARCHAR(200),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "uncertainty_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nonconformities" (
    "id" UUID NOT NULL,
    "nc_number" VARCHAR(60) NOT NULL,
    "equipment_id" UUID,
    "calibration_record_id" UUID,
    "source_type" VARCHAR(50) NOT NULL,
    "status" "NonconformityStatus" NOT NULL DEFAULT 'OPEN',
    "severity" VARCHAR(20) NOT NULL DEFAULT 'HIGH',
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "as_found_condition" TEXT,
    "immediate_containment" TEXT,
    "impact_assessment_summary" TEXT,
    "affected_records_scope" TEXT,
    "customer_notified" BOOLEAN NOT NULL DEFAULT false,
    "customer_notified_at" TIMESTAMPTZ(3),
    "root_cause_analysis" TEXT,
    "release_decision" VARCHAR(60),
    "released_by_user_id" UUID,
    "released_at" TIMESTAMPTZ(3),
    "opened_by_user_id" UUID NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "nonconformities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corrective_actions" (
    "id" UUID NOT NULL,
    "capa_code" VARCHAR(60) NOT NULL,
    "nonconformity_id" UUID,
    "internal_audit_id" UUID,
    "complaint_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "action_plan" TEXT NOT NULL,
    "root_cause_summary" TEXT,
    "owner_user_id" UUID NOT NULL,
    "target_date" DATE NOT NULL,
    "implemented_at" TIMESTAMPTZ(3),
    "effectiveness_review_notes" TEXT,
    "verified_effective_by_user_id" UUID,
    "verified_effective_at" TIMESTAMPTZ(3),
    "status" "CapaStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "corrective_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "complaints" (
    "id" UUID NOT NULL,
    "complaint_number" VARCHAR(60) NOT NULL,
    "complainant_name" VARCHAR(180) NOT NULL,
    "complainant_contact" VARCHAR(255),
    "received_on" DATE NOT NULL,
    "summary" TEXT NOT NULL,
    "equipment_id" UUID,
    "investigation_notes" TEXT,
    "assigned_user_id" UUID,
    "response_sent_on" DATE,
    "resolution_summary" TEXT,
    "closed_by_user_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "status" "ComplaintStatus" NOT NULL DEFAULT 'RECEIVED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "controlled_documents" (
    "id" UUID NOT NULL,
    "doc_code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "doc_type" "ControlledDocType" NOT NULL,
    "department_id" UUID,
    "owner_user_id" UUID NOT NULL,
    "is_confidential" BOOLEAN NOT NULL DEFAULT false,
    "retention_years" INTEGER NOT NULL DEFAULT 7,
    "current_revision_id" UUID,
    "is_obsolete" BOOLEAN NOT NULL DEFAULT false,
    "obsoleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "controlled_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_revisions" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "status" "DocumentRevisionStatus" NOT NULL DEFAULT 'DRAFT',
    "summary_of_changes" TEXT NOT NULL,
    "original_filename" VARCHAR(255),
    "storage_key" VARCHAR(255),
    "mime_type" VARCHAR(100),
    "size_bytes" BIGINT,
    "sha256" CHAR(64),
    "distributed_to_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "drafted_by_user_id" UUID NOT NULL,
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_register_entries" (
    "id" UUID NOT NULL,
    "risk_code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "category" VARCHAR(80) NOT NULL,
    "description" TEXT NOT NULL,
    "likelihood" INTEGER NOT NULL,
    "impact" INTEGER NOT NULL,
    "risk_score" INTEGER NOT NULL,
    "mitigation_plan" TEXT NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "status" "RiskStatus" NOT NULL DEFAULT 'IDENTIFIED',
    "review_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "risk_register_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "internal_audits" (
    "id" UUID NOT NULL,
    "audit_code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "scope_clauses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scheduled_date" DATE NOT NULL,
    "conducted_date" DATE,
    "lead_auditor_user_id" UUID NOT NULL,
    "summary" TEXT,
    "findings_count" INTEGER NOT NULL DEFAULT 0,
    "nonconformities_raised" INTEGER NOT NULL DEFAULT 0,
    "status" "InternalAuditStatus" NOT NULL DEFAULT 'PLANNED',
    "closed_by_user_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "internal_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "management_reviews" (
    "id" UUID NOT NULL,
    "review_code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "meeting_date" DATE NOT NULL,
    "chaired_by_user_id" UUID NOT NULL,
    "attendees_summary" TEXT NOT NULL,
    "inputs_summary" TEXT NOT NULL,
    "outputs_summary" TEXT NOT NULL,
    "improvement_decisions" TEXT,
    "resource_decisions" TEXT,
    "status" "ManagementReviewStatus" NOT NULL DEFAULT 'PLANNED',
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "management_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "laboratories_code_key" ON "laboratories"("code");

-- CreateIndex
CREATE INDEX "impartiality_records_user_id_acknowledged_at_idx" ON "impartiality_records"("user_id", "acknowledged_at");

-- CreateIndex
CREATE UNIQUE INDEX "iso_compliance_requirements_clause_number_key" ON "iso_compliance_requirements"("clause_number");

-- CreateIndex
CREATE INDEX "iso_compliance_requirements_parent_clause_implementation_st_idx" ON "iso_compliance_requirements"("parent_clause", "implementation_status");

-- CreateIndex
CREATE INDEX "iso_compliance_evidences_requirement_id_submitted_at_idx" ON "iso_compliance_evidences"("requirement_id", "submitted_at");

-- CreateIndex
CREATE INDEX "personnel_competencies_user_id_is_authorized_idx" ON "personnel_competencies"("user_id", "is_authorized");

-- CreateIndex
CREATE INDEX "training_records_user_id_completed_on_idx" ON "training_records"("user_id", "completed_on");

-- CreateIndex
CREATE UNIQUE INDEX "environmental_zones_code_key" ON "environmental_zones"("code");

-- CreateIndex
CREATE INDEX "environmental_logs_zone_id_recorded_at_idx" ON "environmental_logs"("zone_id", "recorded_at" DESC);

-- CreateIndex
CREATE INDEX "environmental_logs_is_excursion_recorded_at_idx" ON "environmental_logs"("is_excursion", "recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "calibration_providers_code_key" ON "calibration_providers"("code");

-- CreateIndex
CREATE INDEX "calibration_providers_qualification_status_deleted_at_idx" ON "calibration_providers"("qualification_status", "deleted_at");

-- CreateIndex
CREATE INDEX "provider_accreditation_scopes_provider_id_is_active_idx" ON "provider_accreditation_scopes"("provider_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "reference_standards_standard_code_key" ON "reference_standards"("standard_code");

-- CreateIndex
CREATE INDEX "reference_standards_expires_on_status_idx" ON "reference_standards"("expires_on", "status");

-- CreateIndex
CREATE INDEX "traceability_links_equipment_id_calibration_record_id_idx" ON "traceability_links"("equipment_id", "calibration_record_id");

-- CreateIndex
CREATE INDEX "traceability_links_verification_status_idx" ON "traceability_links"("verification_status");

-- CreateIndex
CREATE UNIQUE INDEX "calibration_requests_request_code_key" ON "calibration_requests"("request_code");

-- CreateIndex
CREATE INDEX "calibration_requests_equipment_id_current_stage_idx" ON "calibration_requests"("equipment_id", "current_stage");

-- CreateIndex
CREATE INDEX "intermediate_checks_equipment_id_checked_on_idx" ON "intermediate_checks"("equipment_id", "checked_on" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "uncertainty_budgets_budget_code_key" ON "uncertainty_budgets"("budget_code");

-- CreateIndex
CREATE INDEX "uncertainty_budgets_equipment_id_status_idx" ON "uncertainty_budgets"("equipment_id", "status");

-- CreateIndex
CREATE INDEX "uncertainty_components_budget_id_sort_order_idx" ON "uncertainty_components"("budget_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "nonconformities_nc_number_key" ON "nonconformities"("nc_number");

-- CreateIndex
CREATE INDEX "nonconformities_status_severity_idx" ON "nonconformities"("status", "severity");

-- CreateIndex
CREATE INDEX "nonconformities_equipment_id_idx" ON "nonconformities"("equipment_id");

-- CreateIndex
CREATE UNIQUE INDEX "corrective_actions_capa_code_key" ON "corrective_actions"("capa_code");

-- CreateIndex
CREATE INDEX "corrective_actions_status_target_date_idx" ON "corrective_actions"("status", "target_date");

-- CreateIndex
CREATE UNIQUE INDEX "complaints_complaint_number_key" ON "complaints"("complaint_number");

-- CreateIndex
CREATE INDEX "complaints_status_received_on_idx" ON "complaints"("status", "received_on");

-- CreateIndex
CREATE UNIQUE INDEX "controlled_documents_doc_code_key" ON "controlled_documents"("doc_code");

-- CreateIndex
CREATE INDEX "controlled_documents_doc_type_is_obsolete_idx" ON "controlled_documents"("doc_type", "is_obsolete");

-- CreateIndex
CREATE UNIQUE INDEX "document_revisions_storage_key_key" ON "document_revisions"("storage_key");

-- CreateIndex
CREATE INDEX "document_revisions_document_id_status_idx" ON "document_revisions"("document_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "document_revisions_document_id_revision_number_key" ON "document_revisions"("document_id", "revision_number");

-- CreateIndex
CREATE UNIQUE INDEX "risk_register_entries_risk_code_key" ON "risk_register_entries"("risk_code");

-- CreateIndex
CREATE INDEX "risk_register_entries_status_risk_score_idx" ON "risk_register_entries"("status", "risk_score");

-- CreateIndex
CREATE UNIQUE INDEX "internal_audits_audit_code_key" ON "internal_audits"("audit_code");

-- CreateIndex
CREATE INDEX "internal_audits_status_scheduled_date_idx" ON "internal_audits"("status", "scheduled_date");

-- CreateIndex
CREATE UNIQUE INDEX "management_reviews_review_code_key" ON "management_reviews"("review_code");

-- CreateIndex
CREATE INDEX "management_reviews_status_meeting_date_idx" ON "management_reviews"("status", "meeting_date");

-- CreateIndex
CREATE UNIQUE INDEX "calibration_records_calibration_request_id_key" ON "calibration_records"("calibration_request_id");

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_custodian_user_id_fkey" FOREIGN KEY ("custodian_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_calibration_request_id_fkey" FOREIGN KEY ("calibration_request_id") REFERENCES "calibration_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_records" ADD CONSTRAINT "calibration_records_calibration_provider_id_fkey" FOREIGN KEY ("calibration_provider_id") REFERENCES "calibration_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratories" ADD CONSTRAINT "laboratories_director_user_id_fkey" FOREIGN KEY ("director_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impartiality_records" ADD CONSTRAINT "impartiality_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iso_compliance_requirements" ADD CONSTRAINT "iso_compliance_requirements_responsible_department_id_fkey" FOREIGN KEY ("responsible_department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iso_compliance_requirements" ADD CONSTRAINT "iso_compliance_requirements_responsible_user_id_fkey" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iso_compliance_requirements" ADD CONSTRAINT "iso_compliance_requirements_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iso_compliance_evidences" ADD CONSTRAINT "iso_compliance_evidences_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "iso_compliance_requirements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iso_compliance_evidences" ADD CONSTRAINT "iso_compliance_evidences_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iso_compliance_evidences" ADD CONSTRAINT "iso_compliance_evidences_document_revision_id_fkey" FOREIGN KEY ("document_revision_id") REFERENCES "document_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iso_compliance_evidences" ADD CONSTRAINT "iso_compliance_evidences_submitted_by_user_id_fkey" FOREIGN KEY ("submitted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_competencies" ADD CONSTRAINT "personnel_competencies_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personnel_competencies" ADD CONSTRAINT "personnel_competencies_authorized_by_user_id_fkey" FOREIGN KEY ("authorized_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_records" ADD CONSTRAINT "training_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_records" ADD CONSTRAINT "training_records_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environmental_zones" ADD CONSTRAINT "environmental_zones_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environmental_zones" ADD CONSTRAINT "environmental_zones_monitoring_equipment_id_fkey" FOREIGN KEY ("monitoring_equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environmental_logs" ADD CONSTRAINT "environmental_logs_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "environmental_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environmental_logs" ADD CONSTRAINT "environmental_logs_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_accreditation_scopes" ADD CONSTRAINT "provider_accreditation_scopes_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "calibration_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_standards" ADD CONSTRAINT "reference_standards_calibrated_by_provider_id_fkey" FOREIGN KEY ("calibrated_by_provider_id") REFERENCES "calibration_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_standards" ADD CONSTRAINT "reference_standards_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traceability_links" ADD CONSTRAINT "traceability_links_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traceability_links" ADD CONSTRAINT "traceability_links_calibration_record_id_fkey" FOREIGN KEY ("calibration_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traceability_links" ADD CONSTRAINT "traceability_links_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "calibration_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traceability_links" ADD CONSTRAINT "traceability_links_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traceability_links" ADD CONSTRAINT "traceability_links_reference_standard_id_fkey" FOREIGN KEY ("reference_standard_id") REFERENCES "reference_standards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traceability_links" ADD CONSTRAINT "traceability_links_parent_link_id_fkey" FOREIGN KEY ("parent_link_id") REFERENCES "traceability_links"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traceability_links" ADD CONSTRAINT "traceability_links_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_requests" ADD CONSTRAINT "calibration_requests_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_requests" ADD CONSTRAINT "calibration_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_requests" ADD CONSTRAINT "calibration_requests_assigned_provider_id_fkey" FOREIGN KEY ("assigned_provider_id") REFERENCES "calibration_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_requests" ADD CONSTRAINT "calibration_requests_technical_reviewer_id_fkey" FOREIGN KEY ("technical_reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_requests" ADD CONSTRAINT "calibration_requests_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calibration_requests" ADD CONSTRAINT "calibration_requests_released_by_user_id_fkey" FOREIGN KEY ("released_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intermediate_checks" ADD CONSTRAINT "intermediate_checks_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intermediate_checks" ADD CONSTRAINT "intermediate_checks_reference_standard_id_fkey" FOREIGN KEY ("reference_standard_id") REFERENCES "reference_standards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intermediate_checks" ADD CONSTRAINT "intermediate_checks_checked_by_user_id_fkey" FOREIGN KEY ("checked_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uncertainty_budgets" ADD CONSTRAINT "uncertainty_budgets_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uncertainty_budgets" ADD CONSTRAINT "uncertainty_budgets_calibration_record_id_fkey" FOREIGN KEY ("calibration_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uncertainty_budgets" ADD CONSTRAINT "uncertainty_budgets_prepared_by_user_id_fkey" FOREIGN KEY ("prepared_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uncertainty_budgets" ADD CONSTRAINT "uncertainty_budgets_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uncertainty_components" ADD CONSTRAINT "uncertainty_components_budget_id_fkey" FOREIGN KEY ("budget_id") REFERENCES "uncertainty_budgets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nonconformities" ADD CONSTRAINT "nonconformities_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nonconformities" ADD CONSTRAINT "nonconformities_calibration_record_id_fkey" FOREIGN KEY ("calibration_record_id") REFERENCES "calibration_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nonconformities" ADD CONSTRAINT "nonconformities_opened_by_user_id_fkey" FOREIGN KEY ("opened_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nonconformities" ADD CONSTRAINT "nonconformities_released_by_user_id_fkey" FOREIGN KEY ("released_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_nonconformity_id_fkey" FOREIGN KEY ("nonconformity_id") REFERENCES "nonconformities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_internal_audit_id_fkey" FOREIGN KEY ("internal_audit_id") REFERENCES "internal_audits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "complaints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_verified_effective_by_user_id_fkey" FOREIGN KEY ("verified_effective_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_assigned_user_id_fkey" FOREIGN KEY ("assigned_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_closed_by_user_id_fkey" FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controlled_documents" ADD CONSTRAINT "controlled_documents_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "controlled_documents" ADD CONSTRAINT "controlled_documents_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_revisions" ADD CONSTRAINT "document_revisions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "controlled_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_revisions" ADD CONSTRAINT "document_revisions_drafted_by_user_id_fkey" FOREIGN KEY ("drafted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_revisions" ADD CONSTRAINT "document_revisions_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_register_entries" ADD CONSTRAINT "risk_register_entries_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_audits" ADD CONSTRAINT "internal_audits_lead_auditor_user_id_fkey" FOREIGN KEY ("lead_auditor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_audits" ADD CONSTRAINT "internal_audits_closed_by_user_id_fkey" FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "management_reviews" ADD CONSTRAINT "management_reviews_chaired_by_user_id_fkey" FOREIGN KEY ("chaired_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "management_reviews" ADD CONSTRAINT "management_reviews_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- V2 Domain Check Constraints
ALTER TABLE "risk_register_entries"
  ADD CONSTRAINT "risk_register_likelihood_ck" CHECK ("likelihood" BETWEEN 1 AND 5),
  ADD CONSTRAINT "risk_register_impact_ck" CHECK ("impact" BETWEEN 1 AND 5),
  ADD CONSTRAINT "risk_register_score_ck" CHECK ("risk_score" = "likelihood" * "impact");

ALTER TABLE "environmental_zones"
  ADD CONSTRAINT "env_zone_temp_bounds_ck" CHECK ("temp_min_c" < "temp_max_c"),
  ADD CONSTRAINT "env_zone_humidity_bounds_ck" CHECK ("humidity_min_pct" >= 0 AND "humidity_max_pct" <= 100 AND "humidity_min_pct" < "humidity_max_pct");

ALTER TABLE "uncertainty_budgets"
  ADD CONSTRAINT "uncertainty_coverage_factor_ck" CHECK ("coverage_factor_k" > 0),
  ADD CONSTRAINT "uncertainty_combined_nonneg_ck" CHECK ("combined_uncertainty" >= 0),
  ADD CONSTRAINT "uncertainty_expanded_nonneg_ck" CHECK ("expanded_uncertainty" >= 0);

ALTER TABLE "uncertainty_components"
  ADD CONSTRAINT "uncertainty_divisor_pos_ck" CHECK ("divisor" > 0),
  ADD CONSTRAINT "uncertainty_stddev_nonneg_ck" CHECK ("standard_uncertainty" >= 0);

CREATE INDEX IF NOT EXISTS "equipment_retired_at_idx" ON "equipment"("retired_at") WHERE "retired_at" IS NOT NULL;

-- Immutability & Controlled Amendment Triggers (ISO 7.5, 7.6, 8.3, 8.4)
CREATE OR REPLACE FUNCTION prevent_technical_record_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ToolCare V2: Technical and quality records (%) are append-only; deletion or truncation is prohibited.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION guard_document_revision_immutability() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ToolCare V2: Document revisions cannot be deleted; mark obsolete instead.';
  END IF;
  IF OLD.status = 'OBSOLETE' THEN
    RAISE EXCEPTION 'ToolCare V2: Obsolete document revisions are permanently immutable.';
  END IF;
  IF OLD.status = 'APPROVED' THEN
    IF NEW.status <> 'OBSOLETE' THEN
      RAISE EXCEPTION 'ToolCare V2: Approved document revisions cannot be modified; create a new revision or transition status to OBSOLETE.';
    END IF;
    IF NEW.document_id IS DISTINCT FROM OLD.document_id
       OR NEW.revision_number IS DISTINCT FROM OLD.revision_number
       OR NEW.summary_of_changes IS DISTINCT FROM OLD.summary_of_changes
       OR NEW.original_filename IS DISTINCT FROM OLD.original_filename
       OR NEW.storage_key IS DISTINCT FROM OLD.storage_key
       OR NEW.mime_type IS DISTINCT FROM OLD.mime_type
       OR NEW.size_bytes IS DISTINCT FROM OLD.size_bytes
       OR NEW.sha256 IS DISTINCT FROM OLD.sha256
       OR NEW.drafted_by_user_id IS DISTINCT FROM OLD.drafted_by_user_id
       OR NEW.approved_by_user_id IS DISTINCT FROM OLD.approved_by_user_id
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
      RAISE EXCEPTION 'ToolCare V2: Approved document revision metadata, checksum and file references are immutable.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION guard_uncertainty_budget_immutability() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ToolCare V2: Uncertainty budgets cannot be deleted; supersede instead.';
  END IF;
  IF OLD.status = 'SUPERSEDED' THEN
    RAISE EXCEPTION 'ToolCare V2: Superseded uncertainty budgets are permanently immutable.';
  END IF;
  IF OLD.status = 'APPROVED' AND NEW.status <> 'SUPERSEDED' THEN
    RAISE EXCEPTION 'ToolCare V2: Approved uncertainty budgets cannot be edited silently; create a new revision or mark SUPERSEDED.';
  END IF;
  IF OLD.status = 'APPROVED' AND (
    NEW.combined_uncertainty IS DISTINCT FROM OLD.combined_uncertainty
    OR NEW.effective_dof IS DISTINCT FROM OLD.effective_dof
    OR NEW.coverage_factor_k IS DISTINCT FROM OLD.coverage_factor_k
    OR NEW.expanded_uncertainty IS DISTINCT FROM OLD.expanded_uncertainty
    OR NEW.method_procedure_ref IS DISTINCT FROM OLD.method_procedure_ref
    OR NEW.calculation_methodology IS DISTINCT FROM OLD.calculation_methodology
    OR NEW.approved_by_user_id IS DISTINCT FROM OLD.approved_by_user_id
    OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
  ) THEN
    RAISE EXCEPTION 'ToolCare V2: Approved uncertainty numerical results are immutable.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION guard_uncertainty_component_lock() RETURNS trigger AS $$
DECLARE
  budget_status VARCHAR(20);
BEGIN
  SELECT status INTO budget_status FROM uncertainty_budgets WHERE id = COALESCE(NEW.budget_id, OLD.budget_id);
  IF budget_status IN ('APPROVED', 'SUPERSEDED') THEN
    RAISE EXCEPTION 'ToolCare V2: Components of an % uncertainty budget cannot be altered.', budget_status;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_doc_revisions_guard
  BEFORE UPDATE OR DELETE ON "document_revisions"
  FOR EACH ROW EXECUTE FUNCTION guard_document_revision_immutability();

CREATE TRIGGER trg_doc_revisions_no_truncate
  BEFORE TRUNCATE ON "document_revisions"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

CREATE TRIGGER trg_impartiality_no_del
  BEFORE DELETE OR TRUNCATE ON "impartiality_records"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

CREATE TRIGGER trg_env_logs_no_del
  BEFORE DELETE OR TRUNCATE ON "environmental_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

CREATE TRIGGER trg_intermediate_checks_no_del
  BEFORE DELETE OR TRUNCATE ON "intermediate_checks"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

CREATE TRIGGER trg_uncertainty_budgets_guard
  BEFORE UPDATE OR DELETE ON "uncertainty_budgets"
  FOR EACH ROW EXECUTE FUNCTION guard_uncertainty_budget_immutability();

CREATE TRIGGER trg_uncertainty_budgets_no_truncate
  BEFORE TRUNCATE ON "uncertainty_budgets"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_technical_record_delete();

CREATE TRIGGER trg_uncertainty_components_lock
  BEFORE INSERT OR UPDATE OR DELETE ON "uncertainty_components"
  FOR EACH ROW EXECUTE FUNCTION guard_uncertainty_component_lock();

-- Least-privilege runtime grants for toolcare_app (SEC-08)
REVOKE ALL ON TABLE
  "laboratories",
  "impartiality_records",
  "iso_compliance_requirements",
  "iso_compliance_evidences",
  "personnel_competencies",
  "training_records",
  "environmental_zones",
  "environmental_logs",
  "calibration_providers",
  "provider_accreditation_scopes",
  "reference_standards",
  "traceability_links",
  "calibration_requests",
  "intermediate_checks",
  "uncertainty_budgets",
  "uncertainty_components",
  "nonconformities",
  "corrective_actions",
  "complaints",
  "controlled_documents",
  "document_revisions",
  "risk_register_entries",
  "internal_audits",
  "management_reviews"
FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE ON TABLE
  "laboratories",
  "iso_compliance_requirements",
  "iso_compliance_evidences",
  "personnel_competencies",
  "training_records",
  "environmental_zones",
  "calibration_providers",
  "provider_accreditation_scopes",
  "reference_standards",
  "traceability_links",
  "calibration_requests",
  "uncertainty_budgets",
  "nonconformities",
  "corrective_actions",
  "complaints",
  "controlled_documents",
  "document_revisions",
  "risk_register_entries",
  "internal_audits",
  "management_reviews"
TO toolcare_app;

-- Append-only logs: INSERT & SELECT only for runtime role
GRANT SELECT, INSERT ON TABLE
  "impartiality_records",
  "environmental_logs",
  "intermediate_checks"
TO toolcare_app;

-- Draft uncertainty components may be replaced while parent budget is DRAFT (enforced by trigger)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "uncertainty_components" TO toolcare_app;