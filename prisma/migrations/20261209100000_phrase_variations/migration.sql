-- 言い回しの多様化：フレーズごとの別表現キャッシュ
CREATE TABLE "phrase_variations" (
    "phrase_id" UUID NOT NULL,
    "variations" JSONB NOT NULL DEFAULT '[]',
    "model" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "phrase_variations_pkey" PRIMARY KEY ("phrase_id")
);
ALTER TABLE "phrase_variations" ADD CONSTRAINT "phrase_variations_phrase_id_fkey" FOREIGN KEY ("phrase_id") REFERENCES "phrases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
