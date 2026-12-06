-- ============================================================================
-- IRONCORE Gym Management System — MySQL 8.0 Relational Database Schema (v2)
-- Compatible with MySQL Workbench
-- Includes all 12 relational tables:
--   membership_plans, trainers, members, users, attendance, payments,
--   notifications, fitness_progress, workout_plans, diet_plans,
--   feedback_ratings, activity_logs
-- ============================================================================

CREATE DATABASE IF NOT EXISTS gym_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gym_management;

-- 1. Membership Plans (Monthly, Quarterly, Half-Yearly, Yearly)
CREATE TABLE IF NOT EXISTS membership_plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  duration_months INT UNSIGNED NOT NULL,
  price DECIMAL(10, 2) NOT NULL,
  description VARCHAR(300) NOT NULL,
  features TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Certified Gym Trainers & Coaches
CREATE TABLE IF NOT EXISTS trainers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trainer_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  phone VARCHAR(40) NOT NULL,
  specialty VARCHAR(120) NOT NULL,
  certification VARCHAR(150) NOT NULL,
  experience_years TINYINT UNSIGNED NOT NULL DEFAULT 2,
  bio TEXT NULL,
  photo_url VARCHAR(512) NULL,
  hourly_rate DECIMAL(10, 2) NOT NULL DEFAULT 1000.00,
  status ENUM('Active', 'On Leave', 'Inactive') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_trainers_status (status),
  INDEX idx_trainers_specialty (specialty)
) ENGINE=InnoDB;

-- 3. Gym Members (Unique member_code powers QR Pass: IRONCORE:MEMBER:<code>)
CREATE TABLE IF NOT EXISTS members (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  phone VARCHAR(40) NOT NULL,
  gender ENUM('Male', 'Female', 'Non-Binary', 'Other') NOT NULL,
  age TINYINT UNSIGNED NOT NULL,
  photo_url VARCHAR(512) NULL,
  emergency_contact VARCHAR(150) NULL,
  notes TEXT NULL,
  joining_date DATE NOT NULL,
  plan_id INT UNSIGNED NULL,
  trainer_id INT UNSIGNED NULL,
  plan_start_date DATE NOT NULL,
  plan_expiry_date DATE NOT NULL,
  status ENUM('Active', 'Expired', 'Suspended') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_members_plan
    FOREIGN KEY (plan_id) REFERENCES membership_plans(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_members_trainer
    FOREIGN KEY (trainer_id) REFERENCES trainers(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_members_email (email),
  INDEX idx_members_status (status),
  INDEX idx_members_expiry (plan_expiry_date),
  INDEX idx_members_plan_id (plan_id),
  INDEX idx_members_trainer_id (trainer_id)
) ENGINE=InnoDB;

-- 4. Role-Based Users (Admin, Trainer, Member) & Facility Configuration
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uid VARCHAR(191) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  role ENUM('admin', 'trainer', 'member') NOT NULL DEFAULT 'admin',
  linked_trainer_id INT UNSIGNED NULL,
  linked_member_id INT UNSIGNED NULL,
  gym_name VARCHAR(120) NOT NULL DEFAULT 'IRONCORE Athletics',
  gym_address VARCHAR(255) NOT NULL DEFAULT '42 Indiranagar 100ft Road, Bengaluru 560038',
  gym_phone VARCHAR(40) NOT NULL DEFAULT '+91 80 4123 8910',
  currency ENUM('INR', 'USD', 'EUR', 'GBP') NOT NULL DEFAULT 'INR',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_trainer
    FOREIGN KEY (linked_trainer_id) REFERENCES trainers(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_users_member
    FOREIGN KEY (linked_member_id) REFERENCES members(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_users_email (email),
  INDEX idx_users_role (role)
) ENGINE=InnoDB;

-- 5. Daily Attendance Logs (Supports Manual & QR Scanner Check-In/Out)
CREATE TABLE IF NOT EXISTS attendance (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  attendance_date DATE NOT NULL,
  check_in_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  check_out_time DATETIME NULL,
  duration_minutes INT UNSIGNED NULL,
  notes VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_attendance_member
    FOREIGN KEY (member_id) REFERENCES members(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_attendance_member_id (member_id),
  INDEX idx_attendance_date (attendance_date)
) ENGINE=InnoDB;

-- 6. Payments & Revenue Ledger (PDF Invoice Generation Source)
CREATE TABLE IF NOT EXISTS payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_number VARCHAR(64) NOT NULL UNIQUE,
  member_id INT UNSIGNED NOT NULL,
  plan_id INT UNSIGNED NULL,
  amount DECIMAL(10, 2) NOT NULL,
  payment_method ENUM('Card', 'Cash', 'UPI', 'Bank Transfer') NOT NULL,
  payment_date DATE NOT NULL,
  status ENUM('Paid', 'Pending', 'Refunded') NOT NULL DEFAULT 'Paid',
  notes VARCHAR(300) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_member
    FOREIGN KEY (member_id) REFERENCES members(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_payments_plan
    FOREIGN KEY (plan_id) REFERENCES membership_plans(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_payments_member_id (member_id),
  INDEX idx_payments_date (payment_date),
  INDEX idx_payments_status (status)
) ENGINE=InnoDB;

-- 7. Membership Expiry Notifications & Automatic Reminders
CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  type ENUM('expiry_reminder', 'expired_alert', 'general') NOT NULL DEFAULT 'expiry_reminder',
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  channel VARCHAR(60) NOT NULL DEFAULT 'In-App & Email',
  status ENUM('Unread', 'Read', 'Sent') NOT NULL DEFAULT 'Unread',
  due_date DATE NOT NULL,
  sent_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_member
    FOREIGN KEY (member_id) REFERENCES members(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_notifications_member_id (member_id),
  INDEX idx_notifications_status (status),
  INDEX idx_notifications_due_date (due_date)
) ENGINE=InnoDB;

-- 8. Fitness Progress Tracking (Weight, Automated BMI, Body Measurements)
CREATE TABLE IF NOT EXISTS fitness_progress (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  recorded_date DATE NOT NULL,
  weight_kg DECIMAL(5, 2) NOT NULL,
  height_cm DECIMAL(5, 2) NOT NULL,
  bmi DECIMAL(4, 1) NOT NULL,
  body_fat_pct DECIMAL(4, 1) NULL,
  chest_cm DECIMAL(5, 1) NULL,
  waist_cm DECIMAL(5, 1) NULL,
  arms_cm DECIMAL(5, 1) NULL,
  thighs_cm DECIMAL(5, 1) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_progress_member
    FOREIGN KEY (member_id) REFERENCES members(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_progress_member_id (member_id),
  INDEX idx_progress_recorded_date (recorded_date)
) ENGINE=InnoDB;

-- 9. Workout Planner (Weekly Exercise Schedules)
CREATE TABLE IF NOT EXISTS workout_plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  trainer_id INT UNSIGNED NULL,
  title VARCHAR(160) NOT NULL,
  goal VARCHAR(120) NOT NULL,
  difficulty ENUM('Beginner', 'Intermediate', 'Advanced') NOT NULL DEFAULT 'Intermediate',
  day_of_week ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday') NOT NULL,
  exercises_json JSON NOT NULL,
  duration_minutes INT UNSIGNED NOT NULL DEFAULT 60,
  notes TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_workouts_member
    FOREIGN KEY (member_id) REFERENCES members(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_workouts_trainer
    FOREIGN KEY (trainer_id) REFERENCES trainers(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_workouts_member_id (member_id),
  INDEX idx_workouts_trainer_id (trainer_id),
  INDEX idx_workouts_day (day_of_week)
) ENGINE=InnoDB;

-- 10. Diet Planner (Daily Meal & Macro Schedules)
CREATE TABLE IF NOT EXISTS diet_plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  trainer_id INT UNSIGNED NULL,
  title VARCHAR(160) NOT NULL,
  goal VARCHAR(120) NOT NULL,
  daily_calories INT UNSIGNED NOT NULL,
  protein_grams INT UNSIGNED NOT NULL,
  carbs_grams INT UNSIGNED NOT NULL,
  fat_grams INT UNSIGNED NOT NULL,
  hydration_liters DECIMAL(3, 1) NOT NULL DEFAULT 3.0,
  meals_json JSON NOT NULL,
  notes TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_diet_member
    FOREIGN KEY (member_id) REFERENCES members(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_diet_trainer
    FOREIGN KEY (trainer_id) REFERENCES trainers(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_diet_member_id (member_id),
  INDEX idx_diet_trainer_id (trainer_id)
) ENGINE=InnoDB;

-- 11. Member Feedback & Trainer Ratings
CREATE TABLE IF NOT EXISTS feedback_ratings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  trainer_id INT UNSIGNED NULL,
  rating TINYINT UNSIGNED NOT NULL CHECK (rating BETWEEN 1 AND 5),
  category ENUM('Trainer', 'Facility', 'Equipment', 'Classes') NOT NULL DEFAULT 'Trainer',
  comment TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_feedback_member
    FOREIGN KEY (member_id) REFERENCES members(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_feedback_trainer
    FOREIGN KEY (trainer_id) REFERENCES trainers(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_feedback_member_id (member_id),
  INDEX idx_feedback_trainer_id (trainer_id),
  INDEX idx_feedback_category (category)
) ENGINE=InnoDB;

-- 12. Audit Activity Log (Tracks who created, edited, renewed, or deleted records)
CREATE TABLE IF NOT EXISTS activity_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_uid VARCHAR(191) NOT NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_email VARCHAR(191) NOT NULL,
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(32) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NULL,
  entity_label VARCHAR(180) NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_activity_created_at (created_at),
  INDEX idx_activity_entity_type (entity_type),
  INDEX idx_activity_action (action)
) ENGINE=InnoDB;

-- Seed Standard IRONCORE Membership Plans (INR ₹)
INSERT IGNORE INTO membership_plans (name, duration_months, price, description, features, is_active) VALUES
('Monthly', 1, 1499.00, 'Flexible month-to-month access for short-term training cycles.', 'Unlimited strength & cardio floor access|Locker & rain shower facilities|Initial movement screen', 1),
('Quarterly', 3, 3999.00, 'Three-month structured block ideal for seasonal progression.', 'Unlimited strength & cardio floor access|Locker & sauna access|2 personal training check-ins|Free guest pass (1/mo)', 1),
('Half-Yearly', 6, 7499.00, 'Six-month commitment with recovery suite and coaching credits.', 'Unlimited 24/7 facility access|Cold plunge & infrared sauna|4 personal training sessions|InBody composition scans', 1),
('Yearly', 12, 13999.00, 'Full-year all-access pass with priority coaching and maximum savings.', 'Unlimited 24/7 facility access|Full recovery suite & dedicated locker|8 personal training sessions|Monthly InBody analytics|Unlimited guest passes', 1);

-- Seed Starter Certified Trainers (Hourly Rates in INR ₹)
INSERT IGNORE INTO trainers (trainer_code, full_name, email, phone, specialty, certification, experience_years, hourly_rate, status, bio) VALUES
('TR-101', 'Vikram Rathore', 'vikram.rathore@ironcore.fit', '+91 98201 10101', 'Strength & Powerlifting', 'NSCA-CSCS', 8, 1200.00, 'Active', 'Competitive powerlifter specializing in barbell biomechanics and periodized strength blocks.'),
('TR-102', 'Divya Menon', 'divya.menon@ironcore.fit', '+91 98450 10102', 'Hypertrophy & Body Recomposition', 'NASM-CPT, ISSN-SNS', 6, 1000.00, 'Active', 'Focuses on sustainable hypertrophy programming and macro-aligned nutrition.'),
('TR-103', 'Kabir Mehta', 'kabir.mehta@ironcore.fit', '+91 98110 10103', 'Athletic Conditioning & HIIT', 'ACE-CPT, CrossFit L2', 5, 950.00, 'Active', 'Designs metabolic conditioning and functional turf circuits for speed and endurance.'),
('TR-104', 'Ananya Rao', 'ananya.rao@ironcore.fit', '+91 98490 10104', 'Mobility, Core & Injury Rehab', 'NASM-CES, RYT-200', 7, 900.00, 'Active', 'Corrective exercise specialist helping lifters restore shoulder, hip, and thoracic mobility.');
