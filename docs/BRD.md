# ToolCare — Business Requirements Document (BRD)

**Version:** 0.1 (Draft)

## 1. Business Context
Manufacturing sites depend on measuring instruments whose accuracy affects product quality. Missed calibrations, lost certificates and undocumented failures create quality risk, audit findings and rework cost. ToolCare reduces these risks by providing a controlled record of instruments and their calibration status.

## 2. Business Objectives
- BO-1: Reduce the number of instruments used past their calibration due date.
- BO-2: Make calibration evidence retrievable within minutes during internal and external audits.
- BO-3: Ensure failed calibrations trigger a documented investigation.
- BO-4: Give management a trustworthy view of equipment availability.
- BO-5: Provide a foundation that can later expand to machines and factory equipment.

## 3. Business Requirements
| ID | Requirement | Priority |
|----|-------------|----------|
| BR-01 | Maintain a complete register of measuring instruments | Must |
| BR-02 | Schedule and track calibration due dates | Must |
| BR-03 | Preserve complete, unaltered calibration history | Must |
| BR-04 | Attach and retrieve calibration certificates | Must |
| BR-05 | Trigger investigation on failed calibration | Must |
| BR-06 | Track preventive and corrective maintenance | Must |
| BR-07 | Control who can create accounts and access data | Must |
| BR-08 | Provide dashboard and CSV export | Should |
| BR-09 | Send calibration reminders | Should |
| BR-10 | Support future machine and factory equipment | Could (future) |

## 4. Stakeholders
- Sponsor and product owner: company management (to be named by the owner).
- QA Manager: approves releases and equipment release from out-of-service.
- QA Engineers and Technicians: daily users.
- Department Heads: consumers of status reports.
- IT administrator: owns accounts, backups and deployment.

## 5. Business Rules
- BR-RULE-01 Equipment is never presented as available when out of service, overdue or under maintenance.
- BR-RULE-02 Calibration history is append-only in business terms.
- BR-RULE-03 Only authorized administrators create user accounts.
- BR-RULE-04 Acceptance criteria are defined by the company per equipment, not by the software vendor.
- BR-RULE-05 Release from out-of-service after a failed calibration requires a QA_MANAGER or ADMIN decision recorded in the system.

## 6. Benefits (qualitative until baselined)
- Clearer ownership of calibration tasks.
- Faster audit evidence retrieval.
- Documented investigation trail for failures.
- Reduced reliance on personal spreadsheets.
Quantified benefits are not claimed; they must be baselined during the pilot.

## 7. Costs and Investment (placeholder)
Hosting, email service, backup storage and development effort are not estimated in this version. Owner to provide budget parameters.

## 8. Compliance Context
ToolCare supports record-keeping workflows relevant to ISO 9001:2015, IATF 16949:2016 and ISO/IEC 17025 practices. ToolCare does not itself make a company compliant or accredited. Compliance remains the responsibility of the organization and its certification or accreditation bodies.

## 9. Risks
See RISK_REGISTER.md.

## 10. Assumptions and Open Items
See DOCUMENTATION_REVIEW.md.
