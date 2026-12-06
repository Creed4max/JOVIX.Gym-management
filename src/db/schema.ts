import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const trainers = pgTable(
  'trainers',
  {
    id: serial('id').primaryKey(),
    trainerCode: text('trainer_code').notNull().unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull(),
    specialty: text('specialty').notNull(),
    certification: text('certification').notNull(),
    experienceYears: integer('experience_years').notNull().default(3),
    bio: text('bio'),
    photoUrl: text('photo_url'),
    hourlyRate: numeric('hourly_rate', { precision: 10, scale: 2 }).notNull().default('65.00'),
    status: text('status').notNull().default('Active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_trainers_email').on(table.email),
    index('idx_trainers_status').on(table.status),
  ]
);

export const membershipPlans = pgTable('membership_plans', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  durationMonths: integer('duration_months').notNull(),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  description: text('description').notNull(),
  features: text('features').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const members = pgTable(
  'members',
  {
    id: serial('id').primaryKey(),
    memberCode: text('member_code').notNull().unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull(),
    gender: text('gender').notNull(),
    age: integer('age').notNull(),
    photoUrl: text('photo_url'),
    emergencyContact: text('emergency_contact'),
    notes: text('notes'),
    joiningDate: text('joining_date').notNull(),
    planId: integer('plan_id').references(() => membershipPlans.id, {
      onDelete: 'set null',
    }),
    trainerId: integer('trainer_id').references(() => trainers.id, {
      onDelete: 'set null',
    }),
    planStartDate: text('plan_start_date').notNull(),
    planExpiryDate: text('plan_expiry_date').notNull(),
    status: text('status').notNull().default('Active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_members_email').on(table.email),
    index('idx_members_status').on(table.status),
    index('idx_members_expiry').on(table.planExpiryDate),
    index('idx_members_plan_id').on(table.planId),
    index('idx_members_trainer_id').on(table.trainerId),
  ]
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('admin'), // 'admin' | 'trainer' | 'member'
    linkedTrainerId: integer('linked_trainer_id').references(() => trainers.id, {
      onDelete: 'set null',
    }),
    linkedMemberId: integer('linked_member_id').references(() => members.id, {
      onDelete: 'set null',
    }),
    gymName: text('gym_name').notNull().default('IRONCORE Athletics'),
    gymAddress: text('gym_address').notNull().default('42 Indiranagar 100ft Road, Bengaluru 560038'),
    gymPhone: text('gym_phone').notNull().default('+91 80 4123 8910'),
    currency: text('currency').notNull().default('INR'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_users_email').on(table.email)]
);

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    attendanceDate: text('attendance_date').notNull(),
    checkInTime: timestamp('check_in_time').defaultNow().notNull(),
    checkOutTime: timestamp('check_out_time'),
    durationMinutes: integer('duration_minutes'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_attendance_member_id').on(table.memberId),
    index('idx_attendance_date').on(table.attendanceDate),
  ]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    planId: integer('plan_id').references(() => membershipPlans.id, {
      onDelete: 'set null',
    }),
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull(),
    paymentDate: text('payment_date').notNull(),
    status: text('status').notNull().default('Paid'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_member_id').on(table.memberId),
    index('idx_payments_date').on(table.paymentDate),
    index('idx_payments_status').on(table.status),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    type: text('type').notNull().default('expiry_reminder'), // 'expiry_reminder' | 'expired_alert' | 'general'
    title: text('title').notNull(),
    message: text('message').notNull(),
    channel: text('channel').notNull().default('In-App & Email'),
    status: text('status').notNull().default('Unread'), // 'Unread' | 'Read' | 'Sent'
    dueDate: text('due_date').notNull(),
    sentAt: timestamp('sent_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_member_id').on(table.memberId),
    index('idx_notifications_status').on(table.status),
    index('idx_notifications_due_date').on(table.dueDate),
  ]
);

export const fitnessProgress = pgTable(
  'fitness_progress',
  {
    id: serial('id').primaryKey(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    recordedDate: text('recorded_date').notNull(),
    weightKg: numeric('weight_kg', { precision: 6, scale: 2 }).notNull(),
    heightCm: numeric('height_cm', { precision: 6, scale: 2 }).notNull(),
    bmi: numeric('bmi', { precision: 5, scale: 2 }).notNull(),
    bodyFatPct: numeric('body_fat_pct', { precision: 5, scale: 2 }),
    chestCm: numeric('chest_cm', { precision: 6, scale: 2 }),
    waistCm: numeric('waist_cm', { precision: 6, scale: 2 }),
    armsCm: numeric('arms_cm', { precision: 6, scale: 2 }),
    thighsCm: numeric('thighs_cm', { precision: 6, scale: 2 }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_progress_member_id').on(table.memberId),
    index('idx_progress_date').on(table.recordedDate),
  ]
);

export const workoutPlans = pgTable(
  'workout_plans',
  {
    id: serial('id').primaryKey(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    trainerId: integer('trainer_id').references(() => trainers.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    goal: text('goal').notNull(),
    difficulty: text('difficulty').notNull().default('Intermediate'),
    dayOfWeek: text('day_of_week').notNull(),
    exercisesJson: text('exercises_json').notNull(),
    durationMinutes: integer('duration_minutes').notNull().default(60),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_workouts_member_id').on(table.memberId),
    index('idx_workouts_trainer_id').on(table.trainerId),
  ]
);

export const dietPlans = pgTable(
  'diet_plans',
  {
    id: serial('id').primaryKey(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    trainerId: integer('trainer_id').references(() => trainers.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    goal: text('goal').notNull(),
    dailyCalories: integer('daily_calories').notNull(),
    proteinGrams: integer('protein_grams').notNull(),
    carbsGrams: integer('carbs_grams').notNull(),
    fatGrams: integer('fat_grams').notNull(),
    hydrationLiters: numeric('hydration_liters', { precision: 4, scale: 1 }).notNull().default('3.0'),
    mealsJson: text('meals_json').notNull(),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_diet_member_id').on(table.memberId),
    index('idx_diet_trainer_id').on(table.trainerId),
  ]
);

export const feedbackRatings = pgTable(
  'feedback_ratings',
  {
    id: serial('id').primaryKey(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    trainerId: integer('trainer_id').references(() => trainers.id, {
      onDelete: 'set null',
    }),
    rating: integer('rating').notNull(),
    category: text('category').notNull().default('Trainer'), // 'Trainer' | 'Facility' | 'Equipment' | 'Classes'
    comment: text('comment').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_feedback_member_id').on(table.memberId),
    index('idx_feedback_trainer_id').on(table.trainerId),
    index('idx_feedback_category').on(table.category),
  ]
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    actorUid: text('actor_uid').notNull(),
    actorName: text('actor_name').notNull(),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull().default('admin'),
    action: text('action').notNull(), // 'CREATE' | 'UPDATE' | 'DELETE' | 'RENEW' | 'CHECK_IN' | 'CHECK_OUT' | 'ASSIGN' | 'REMIND'
    entityType: text('entity_type').notNull(), // 'Member' | 'Payment' | 'Plan' | 'Trainer' | 'Attendance' | 'Workout' | 'Diet' | 'Progress' | 'Notification' | 'Feedback' | 'User' | 'Settings'
    entityId: text('entity_id'),
    entityLabel: text('entity_label').notNull(),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_activity_logs_created_at').on(table.createdAt),
    index('idx_activity_logs_entity_type').on(table.entityType),
    index('idx_activity_logs_action').on(table.action),
  ]
);

// Relations
export const trainersRelations = relations(trainers, ({ many }) => ({
  members: many(members),
  workoutPlans: many(workoutPlans),
  dietPlans: many(dietPlans),
  feedbackRatings: many(feedbackRatings),
}));

export const membershipPlansRelations = relations(membershipPlans, ({ many }) => ({
  members: many(members),
  payments: many(payments),
}));

export const membersRelations = relations(members, ({ one, many }) => ({
  plan: one(membershipPlans, {
    fields: [members.planId],
    references: [membershipPlans.id],
  }),
  trainer: one(trainers, {
    fields: [members.trainerId],
    references: [trainers.id],
  }),
  attendanceRecords: many(attendance),
  payments: many(payments),
  notifications: many(notifications),
  fitnessProgress: many(fitnessProgress),
  workoutPlans: many(workoutPlans),
  dietPlans: many(dietPlans),
  feedbackRatings: many(feedbackRatings),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  member: one(members, {
    fields: [attendance.memberId],
    references: [members.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  member: one(members, {
    fields: [payments.memberId],
    references: [members.id],
  }),
  plan: one(membershipPlans, {
    fields: [payments.planId],
    references: [membershipPlans.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  member: one(members, {
    fields: [notifications.memberId],
    references: [members.id],
  }),
}));

export const fitnessProgressRelations = relations(fitnessProgress, ({ one }) => ({
  member: one(members, {
    fields: [fitnessProgress.memberId],
    references: [members.id],
  }),
}));

export const workoutPlansRelations = relations(workoutPlans, ({ one }) => ({
  member: one(members, {
    fields: [workoutPlans.memberId],
    references: [members.id],
  }),
  trainer: one(trainers, {
    fields: [workoutPlans.trainerId],
    references: [trainers.id],
  }),
}));

export const dietPlansRelations = relations(dietPlans, ({ one }) => ({
  member: one(members, {
    fields: [dietPlans.memberId],
    references: [members.id],
  }),
  trainer: one(trainers, {
    fields: [dietPlans.trainerId],
    references: [trainers.id],
  }),
}));

export const feedbackRatingsRelations = relations(feedbackRatings, ({ one }) => ({
  member: one(members, {
    fields: [feedbackRatings.memberId],
    references: [members.id],
  }),
  trainer: one(trainers, {
    fields: [feedbackRatings.trainerId],
    references: [trainers.id],
  }),
}));
