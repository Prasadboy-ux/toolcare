# ToolCare — Architecture

## 1. Architectural Style
A modular monolith built on Next.js. One deployable application, one PostgreSQL database. Microservices are deliberately avoided for V1 because the team is small and the domain is cohesive.

## 2. High-Level Components
```
Browser (desktop / tablet / mobile)
   │ HTTPS
Reverse proxy (TLS termination, security headers, request size limit)
   │
Next.js application
   ├── UI routes (App Router, server components where suitable)
   ├── API route handlers (/api/v1)
   ├── Domain modules: auth, users, departments, equipment, calibration,
   │   maintenance, investigations, certificates, dashboard, audit, notifications
   ├── Authorization layer (policy checks on every server operation)
   └── Background jobs (scheduled reminders, status recalculation)
   │
   ├── PostgreSQL (primary data, audit log table, sessions)
   ├── File storage adapter (private volume or S3-compatible bucket)
   └── SMTP service
```

## 3. Module Boundaries
Each domain module owns its Zod schemas, service functions, and repository functions. Modules call each other only through service interfaces. Authorization is checked in the service layer, not in UI components.

## 4. Key Design Decisions
- AD-01 Modular monolith over microservices. Reason: small team, cohesive domain, simpler operations.
- AD-02 Database-backed sessions over stateless JWT. Reason: immediate revocation for "logout all" and admin session revocation.
- AD-03 Derived equipment status computed by a single rules function, stored with history on each change. Reason: one tested place for status logic.
- AD-04 Append-only calibration records; corrections create superseding records. Reason: data integrity and audit.
- AD-05 Storage adapter pattern for certificates. Reason: allows private volume now and object storage later.
- AD-06 Background scheduling inside the app process for V1 with a single-instance guarantee via database lock. Reason: avoids a separate queue service; revisit when scaling.

## 5. Request Lifecycle
1. Request arrives; middleware checks session cookie and CSRF token on state-changing requests.
2. Route handler validates input with Zod.
3. Service function runs authorization policy for the actor and resource.
4. Transaction performs writes; audit log row written in the same transaction.
5. Response returned with a stable envelope.

## 6. Status Derivation
Implemented as a pure function over equipment fields, latest calibration result, open investigations, and open maintenance records. Called after any relevant write inside the same transaction. Precedence is defined in DATABASE_DESIGN.md section 7.

## 7. Scalability
V1 targets one company with up to several thousand instruments. Vertical scaling plus read indexes is sufficient. Horizontal scaling requires moving the scheduler lock and session store, both already in PostgreSQL, so the path is open.

## 8. Failure Modes
- Database unavailable: application returns 503 and does not show stale status as current.
- SMTP unavailable: reminders queued in the database and retried with backoff.
- Storage unavailable: certificate upload fails with a clear message; no partial record created (transactional upload handling).

## 9. Deployment Topology
See DEPLOYMENT_GUIDE.md.
