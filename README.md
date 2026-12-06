# IRONCORE — Gym Management System

A full-stack Gym Management System built with React, Vite, Express.js, TypeScript, and a relational SQL database (Cloud SQL PostgreSQL via Drizzle ORM in AI Studio, plus a complete 11-table MySQL 8.0 / MySQL Workbench `database/schema.sql` script for local MySQL demonstrations).

## Core & Upgraded Modules

1. **Role-Based Dashboards & Authentication (Admin / Trainer / Member)** — Google Sign-In (Firebase Authentication) and local email/password login with server-side salted `scrypt` password hashing, HMAC-signed bearer tokens held in memory, server-side RBAC enforcement, Admin role-account provisioning in Settings, and dedicated dashboards for Admin, Trainer, and Member portals.
2. **Operations Dashboard** — Real-time KPI cards (Total Members, Active, Expired, Today's Attendance, Monthly Revenue), 6-month revenue trajectory area chart, membership tier breakdown, 7-day check-in volume chart, and recent member registrations.
3. **Member Management & Unique QR Passes** — Full CRUD directory with live search, status/plan filters, trainer assignment, member detail drawer, scannable unique QR code pass (`IRONCORE:MEMBER:IC-XXXX`) with PNG download, and automatic expiry calculation.
4. **QR Attendance Scanner & Floor Tracking** — Live webcam QR scanning (`jsQR`), QR pass image upload decoding, manual QR payload scanner, automatic smart check-in / check-out toggle with duration tracking, and daily attendance history.
5. **Membership Plans & Expiry Notifications** — Monthly, Quarterly, Half-Yearly, and Yearly tiers with one-click renewals, plus automatic membership expiry scanning (upcoming 14-day & expired alerts), reminder dispatch logs, and read/sent tracking.
6. **Payments & PDF Invoice Generation** — Invoice ledger with Card, Cash, UPI, and Bank Transfer tracking, status updates (`Paid`, `Pending`, `Refunded`), and instant branded IRONCORE PDF payment receipts via `jsPDF`.
7. **Trainer Management** — Certified coach profiles, specialties, hourly rates, live athlete review ratings, and one-click member-to-trainer assignments.
8. **Workout & Diet Planners** — Structured weekly exercise schedules (Mon–Sun sets/reps/rest) and daily nutrition protocols (calories, protein/carbs/fat macros, hydration, and timed meals).
9. **Fitness Progress & Biometric Tracking** — Weight, height, automated BMI classification, body fat percentage, chest/waist/arms/thighs tracking, and interactive progression charts.
10. **AI Fitness Assistant** — Server-side Gemini workout program generator tailored to member goals, experience level, schedule, equipment, and latest BMI, with one-click saving directly into the Workout Planner.
11. **Member Feedback & Trainer Ratings** — 1–5 star ratings across Trainer, Facility, Equipment, and Classes with live trainer scorecards.
12. **Reports & CSV Export** — Member, Attendance, Revenue, and Membership Expiry reports with RFC-4180 safe CSV downloads.

## Project Structure

- `server.ts` — Full-stack Express server mounting REST APIs (`/api/*`) and Vite dev/production frontend on port 3000.
- `src/db/schema.ts` — Drizzle ORM 11-table relational definitions (`users`, `membership_plans`, `trainers`, `members`, `attendance`, `payments`, `notifications`, `fitness_progress`, `workout_plans`, `diet_plans`, `feedback_ratings`).
- `src/db/queries.ts` & `src/db/extendedQueries.ts` — Parameterized SQL queries, analytics aggregation, QR check-in toggle, expiry reminder sync, and role portal aggregators.
- `src/server/routes.ts` & `src/server/extendedRoutes.ts` — Zod-validated REST APIs with server-side RBAC.
- `src/lib/gemini.ts` — Server-side `@google/genai` integration for structured workout plan generation.
- `src/lib/pdfInvoice.ts` — Branded PDF payment invoice generator.
- `database/schema.sql` — Standalone MySQL 8.0 / MySQL Workbench schema script for the `gym_management` database.

## Running Locally

```bash
npm install
npm run dev
```

## Importing into MySQL Workbench (College Project Submission)

1. Open **MySQL Workbench** and connect to your local MySQL 8.0 server.
2. Open `database/schema.sql` (`File -> Open SQL Script...`).
3. Click **Execute** to create the `gym_management` database, all 11 relational tables with foreign keys and indexes, and starter membership plans & trainers.
