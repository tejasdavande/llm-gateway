-- CreateTable
CREATE TABLE "completion_records" (
    "id" UUID NOT NULL,
    "api_key_id" UUID NOT NULL,
    "requested_model" TEXT NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "model" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "cached" BOOLEAN NOT NULL,
    "latency_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "completion_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "completion_records_api_key_id_created_at_id_idx" ON "completion_records"("api_key_id", "created_at", "id");

-- AddForeignKey
ALTER TABLE "completion_records" ADD CONSTRAINT "completion_records_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

