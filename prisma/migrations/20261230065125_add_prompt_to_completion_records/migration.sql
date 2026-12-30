-- AlterTable
ALTER TABLE "completion_records" ADD COLUMN     "prompt_name" VARCHAR(100),
ADD COLUMN     "prompt_version" INTEGER;

