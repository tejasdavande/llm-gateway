-- AlterTable
ALTER TABLE "completion_records" ADD COLUMN     "cost_usd" DECIMAL(20,12);

-- CreateTable
CREATE TABLE "model_prices" (
    "model" TEXT NOT NULL,
    "input_usd_per_million" DECIMAL(12,6) NOT NULL,
    "output_usd_per_million" DECIMAL(12,6) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "model_prices_pkey" PRIMARY KEY ("model")
);


ALTER TABLE "model_prices" ADD CONSTRAINT "model_prices_not_negative_check" CHECK ("input_usd_per_million" >= 0 AND "output_usd_per_million" >= 0);
