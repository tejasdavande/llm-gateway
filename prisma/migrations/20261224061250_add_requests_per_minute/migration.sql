-- AlterTable
ALTER TABLE "api_keys" ADD COLUMN     "requests_per_minute" INTEGER;


ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_requests_per_minute_check" CHECK ("requests_per_minute" > 0);
