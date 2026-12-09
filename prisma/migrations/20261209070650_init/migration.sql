-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "auth_issuer" TEXT NOT NULL,
    "auth_subject" TEXT NOT NULL,
    "email" TEXT,
    "display_name" TEXT NOT NULL DEFAULT '',
    "password_hash" TEXT,
    "ui_locale" TEXT NOT NULL DEFAULT 'ja-JP',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Tokyo',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "csrf_token" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_failures" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_failures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "user_id" UUID NOT NULL,
    "target_language" TEXT NOT NULL DEFAULT 'en-US',
    "support_language" TEXT NOT NULL DEFAULT 'ja-JP',
    "level" TEXT NOT NULL DEFAULT 'beginner',
    "daily_minutes" INTEGER NOT NULL DEFAULT 5,
    "voice_enabled" BOOLEAN NOT NULL DEFAULT true,
    "show_translation" BOOLEAN NOT NULL DEFAULT true,
    "slow_speech" BOOLEAN NOT NULL DEFAULT false,
    "accent" TEXT NOT NULL DEFAULT 'en-US',
    "feedback_mode" TEXT NOT NULL DEFAULT 'after_session',
    "store_audio" BOOLEAN NOT NULL DEFAULT false,
    "memory_enabled" BOOLEAN NOT NULL DEFAULT true,
    "history_retention" TEXT NOT NULL DEFAULT '90d',
    "daily_limit_jpy" INTEGER NOT NULL DEFAULT 120,
    "monthly_limit_jpy" INTEGER NOT NULL DEFAULT 2000,
    "session_minutes" INTEGER NOT NULL DEFAULT 5,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "scenario_packs" (
    "id" UUID NOT NULL,
    "pack_key" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "support_language" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "source" TEXT NOT NULL DEFAULT 'import',
    "status" TEXT NOT NULL DEFAULT 'active',
    "checksum" TEXT NOT NULL,
    "schema_version" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scenario_packs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scenarios" (
    "id" UUID NOT NULL,
    "pack_id" UUID NOT NULL,
    "scene_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "estimated_minutes" INTEGER NOT NULL,
    "goal" TEXT NOT NULL,
    "ai_role" JSONB NOT NULL,
    "facts" JSONB NOT NULL DEFAULT '[]',
    "success_conditions" JSONB NOT NULL,
    "rules" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "phrases" (
    "id" UUID NOT NULL,
    "scenario_id" UUID NOT NULL,
    "phrase_key" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "intent" TEXT NOT NULL,
    "source_text" TEXT NOT NULL,
    "target_text" TEXT NOT NULL,
    "alternatives" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "audio_text" TEXT,
    "tags" TEXT[],

    CONSTRAINT "phrases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "phrase_attempts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phrase_id" UUID NOT NULL,
    "direction" TEXT NOT NULL,
    "recognized_text" TEXT,
    "corrected_text" TEXT,
    "correctness" DOUBLE PRECISION,
    "self_rating" TEXT,
    "pronunciation_json" JSONB,
    "hint_used" BOOLEAN NOT NULL DEFAULT false,
    "latency_ms" INTEGER,
    "attempted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phrase_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "scenario_id" UUID NOT NULL,
    "pack_version" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "duration_min" INTEGER NOT NULL DEFAULT 5,
    "state" JSONB NOT NULL DEFAULT '{}',
    "variant" JSONB NOT NULL DEFAULT '{}',
    "memory_ids" TEXT[],
    "hint_count" INTEGER NOT NULL DEFAULT 0,
    "repeat_count" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ,
    "outcome" TEXT,
    "summary" TEXT,
    "feedback_json" JSONB,
    "cost_estimate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "input_seconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "output_chars" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "conversation_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_turns" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "sequence_no" INTEGER NOT NULL,
    "speaker" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "translation" TEXT,
    "corrected_text" TEXT,
    "idempotency_key" TEXT,
    "stt_confidence" DOUBLE PRECISION,
    "pronunciation_json" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_turns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_memories" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "memory_type" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "example" TEXT,
    "tags" TEXT[],
    "evidence_session_id" UUID,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "importance" INTEGER NOT NULL DEFAULT 2,
    "use_count" INTEGER NOT NULL DEFAULT 0,
    "last_used_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_memories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pack_imports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "pack_key" TEXT,
    "version" TEXT,
    "checksum" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "validation_report" JSONB NOT NULL,
    "imported_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pack_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_usage" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "input_units" DOUBLE PRECISION NOT NULL,
    "output_units" DOUBLE PRECISION NOT NULL,
    "cost_usd" DOUBLE PRECISION NOT NULL,
    "request_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_issuer_auth_subject_key" ON "users"("auth_issuer", "auth_subject");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "login_failures_email_created_at_idx" ON "login_failures"("email", "created_at");

-- CreateIndex
CREATE INDEX "scenario_packs_status_idx" ON "scenario_packs"("status");

-- CreateIndex
CREATE UNIQUE INDEX "scenario_packs_pack_key_version_key" ON "scenario_packs"("pack_key", "version");

-- CreateIndex
CREATE UNIQUE INDEX "scenarios_pack_id_scene_key_key" ON "scenarios"("pack_id", "scene_key");

-- CreateIndex
CREATE INDEX "phrases_scenario_id_intent_idx" ON "phrases"("scenario_id", "intent");

-- CreateIndex
CREATE INDEX "phrase_attempts_user_id_attempted_at_idx" ON "phrase_attempts"("user_id", "attempted_at" DESC);

-- CreateIndex
CREATE INDEX "conversation_sessions_user_id_started_at_idx" ON "conversation_sessions"("user_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "conversation_sessions_status_idx" ON "conversation_sessions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_turns_session_id_sequence_no_key" ON "conversation_turns"("session_id", "sequence_no");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_turns_session_id_idempotency_key_key" ON "conversation_turns"("session_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "learning_memories_user_id_language_memory_type_idx" ON "learning_memories"("user_id", "language", "memory_type");

-- CreateIndex
CREATE INDEX "pack_imports_user_id_imported_at_idx" ON "pack_imports"("user_id", "imported_at" DESC);

-- CreateIndex
CREATE INDEX "api_usage_user_id_created_at_idx" ON "api_usage"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "api_usage_user_id_request_id_operation_key" ON "api_usage"("user_id", "request_id", "operation");

-- CreateIndex
CREATE INDEX "audit_events_user_id_created_at_idx" ON "audit_events"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_failures" ADD CONSTRAINT "login_failures_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "scenario_packs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phrases" ADD CONSTRAINT "phrases_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phrase_attempts" ADD CONSTRAINT "phrase_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phrase_attempts" ADD CONSTRAINT "phrase_attempts_phrase_id_fkey" FOREIGN KEY ("phrase_id") REFERENCES "phrases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "conversation_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_memories" ADD CONSTRAINT "learning_memories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pack_imports" ADD CONSTRAINT "pack_imports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_usage" ADD CONSTRAINT "api_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
