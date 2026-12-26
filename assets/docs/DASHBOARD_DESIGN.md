# ToolCare — Dashboard Design

## 1. Principle
Every number is computed from database records at request time. When there are no records, the dashboard shows zero or an empty state, never sample figures.

## 2. Layout (desktop)
Row 1: KPI cards — Total equipment, Calibration due soon (30 days), Overdue calibration, Under maintenance, Out of service, Calibration compliance %.
Row 2: Upcoming calibration schedule (left, 60%), Recent activity (right, 40%).
Row 3: Equipment status distribution (donut), Calibration trend (12-month line or column chart).
Row 4: Department summary table.

Mobile: KPI cards in a 2-column grid, charts stacked, tables become cards.

## 3. Metric Definitions
| Metric | Definition |
|--------|-----------|
| Total equipment | Count of equipment not soft-deleted |
| Calibration due soon | Equipment with calibration_required and next_due_date within the reminder window, not overdue |
| Overdue calibration | calibration_required and next_due_date before today |
| Under maintenance | Current status UNDER_MAINTENANCE |
| Out of service | Current status OUT_OF_SERVICE |
| Calibration compliance % | Count of calibration-required equipment that are not OVERDUE, divided by count of calibration-required equipment. Shown as "n/a" when the denominator is zero. |
| Upcoming schedule | Next 30 calibrations ordered by due date |
| Recent activity | Last 20 audit entries visible to the viewer's role, summarized in plain language |
| Status distribution | Count per current status |
| Calibration trend | Count of calibration records per month by result |
| Department summary | Per department: equipment count, overdue count, out-of-service count |

## 4. Interaction
- Each KPI card links to a filtered equipment list.
- Charts show tooltips with exact values and a table alternative for accessibility.
- Date range selector for trend chart (6, 12, 24 months).

## 5. Performance
Queries use indexes described in DATABASE_DESIGN.md. Results cached for 60 seconds per user only if measured as necessary.

## 6. Role Variations
- VIEWER sees the same dashboard without action links that require edit permissions.
- Recent activity hidden for roles without audit:read. Instead, show "Recent changes" built from equipment and calibration records.

## 7. Charts
Recharts-compatible or equivalent library chosen at implementation; color from the palette with status colors for status charts.
