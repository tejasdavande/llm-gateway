-- CreateTable
CREATE TABLE "prompts" (
    "name" VARCHAR(100) NOT NULL,
    "active_version" INTEGER NOT NULL,
    "latest_version" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prompts_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "prompt_versions" (
    "prompt_name" VARCHAR(100) NOT NULL,
    "version" INTEGER NOT NULL,
    "template" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prompt_versions_pkey" PRIMARY KEY ("prompt_name","version")
);

-- AddForeignKey
ALTER TABLE "prompt_versions" ADD CONSTRAINT "prompt_versions_prompt_name_fkey" FOREIGN KEY ("prompt_name") REFERENCES "prompts"("name") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "prompts" ADD CONSTRAINT "prompts_active_version_check" CHECK ("active_version" BETWEEN 1 AND "latest_version");
