-- AlterTable
ALTER TABLE "api_keys" ADD COLUMN     "monthly_token_budget" INTEGER;

ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_monthly_token_budget_check" CHECK ("monthly_token_budget" > 0);
