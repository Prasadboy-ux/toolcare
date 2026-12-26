# ToolCare — UI/UX Guidelines (Design System)

## 1. Design Principles
- Clarity over decoration: status and due dates are the most important information on every screen.
- Trust: no misleading green where status is not verified.
- Efficiency: frequent tasks reachable in two clicks or fewer.
- Consistency: one component per pattern.

## 2. Color Tokens
| Token | Hex | Use |
|-------|-----|-----|
| --color-navy | #172033 | Primary text on light, sidebar background |
| --color-royal | #4169F5 | Primary actions, links, focus accents |
| --color-cyan | #00BFEA | Secondary accents, charts |
| --color-white | #FFFFFF | Surfaces |
| --color-bg | #F5F7FA | Page background |
| --color-border | #E8ECF2 | Dividers, input borders |

Semantic status colors (added, not from the brand palette, to keep status distinguishable):
| Status | Foreground | Background |
|--------|-----------|-----------|
| AVAILABLE | #0F7B4B | #E6F6EE |
| CALIBRATION_DUE | #8A5A00 | #FFF4DB |
| OVERDUE | #B42318 | #FDECEA |
| UNDER_MAINTENANCE | #3B4A6B | #E9EDF5 |
| OUT_OF_SERVICE | #7A1F1F | #F6E3E3 |
Every status also carries a text label and an icon; color alone never conveys status (WCAG 1.4.1).

Gradients: avoided, except a single subtle gradient permitted on the login hero if the owner approves.

## 3. Typography
- Typeface: Inter (variable), with system UI fallbacks.
- Scale: 12, 14, 16, 18, 20, 24, 30 px. Body 14 px for dense tables, 16 px for forms.
- Line height: 1.5 body, 1.25 headings.
- Numeric tables use tabular figures.

## 4. Spacing and Layout
- 4 px base grid. Common steps: 4, 8, 12, 16, 24, 32, 48.
- Content max width 1440 px on desktop.
- Cards: 12 px radius, 1 px border token, subtle shadow (0 1px 2px rgba(23,32,51,0.06)).

## 5. Components
- Buttons: primary, secondary, ghost, destructive. Minimum height 40 px on desktop, 44 px touch.
- Inputs: label always visible; helper and error text below; error uses icon and text.
- Tables: sticky header, sortable columns, row actions in a menu, empty state with a clear next action.
- Status badge: icon + label + semantic color.
- Modal dialogs: used for confirmations only, never for long forms.
- Destructive confirmation: type-to-confirm for permanent-looking actions; standard confirm for soft delete.
- Toasts: success and non-critical information; errors stay inline.

## 6. Motion
- Duration 150 to 200 ms, ease-out.
- Respect prefers-reduced-motion.
- No decorative looping animation.

## 7. Iconography
Single icon set (Lucide), 16 px in tables, 20 px in navigation.

## 8. Content and Language
- Plain English labels; consistent verbs (Record, Schedule, Upload, Release).
- Dates: DD MMM YYYY in tables (e.g., 01 Dec 2026).
- Times shown in configured time zone with abbreviation.

## 9. Accessibility
- WCAG 2.1 AA contrast minimums (4.5:1 text, 3:1 UI components).
- Keyboard operable everything; visible focus ring in royal blue.
- Form errors announced to screen readers.
- Tables have proper header associations.

## 10. Responsive Behavior
Summarized in DESIGN_SPECIFICATION.md.

## 11. Login Page Specification
- Centered card, brand mark, product name and tagline.
- Identifier field, password field with visibility toggle (button labeled "Show password", state announced).
- Generic error text.
- No registration link. Link "Forgot password" leads to the same generic response.
