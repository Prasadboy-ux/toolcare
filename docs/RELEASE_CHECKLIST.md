# ToolCare — Release Checklist

## Documentation
- [ ] PRD, TRD, DATABASE_DESIGN, API_SPECIFICATION and AUTHENTICATION_AUTHORIZATION approved
- [ ] Open assumptions resolved or accepted in DOCUMENTATION_REVIEW.md
- [ ] CHANGELOG updated

## Build and Quality
- [ ] CI green on the release commit
- [ ] Unit and integration tests pass
- [ ] E2E tests pass on desktop and mobile viewports
- [ ] Coverage floor met
- [ ] Type check and lint clean

## Security
- [ ] Dependency audit has no open high or critical findings
- [ ] Authorization matrix tests pass
- [ ] Upload validation tests pass
- [ ] Security headers verified on staging
- [ ] Secrets not present in repository history scan
- [ ] Third-party penetration test completed or formally accepted as a risk (D-08)

## Data Integrity
- [ ] Append-only enforcement tests pass
- [ ] Audit coverage check passes
- [ ] Migration tested on a copy of staging data

## Operations
- [ ] Backup taken and verified before deployment
- [ ] Restore drill completed in the last quarter
- [ ] Monitoring and alerts configured
- [ ] Rollback procedure rehearsed

## Business
- [ ] UAT plan completed and signed (UAT_PLAN.md)
- [ ] No open Critical or High defects
- [ ] Users trained on the workflows they use
- [ ] Owner and QA_MANAGER sign-off recorded with date

## Claims
- [ ] Release notes do not claim compliance or accreditation
