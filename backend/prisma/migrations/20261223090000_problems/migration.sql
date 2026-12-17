-- CreateTable
CREATE TABLE "platform_problems" (
    "id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stack" TEXT NOT NULL DEFAULT '',
    "times" INTEGER NOT NULL DEFAULT 1,
    "first_at" TIMESTAMPTZ(3) NOT NULL,
    "last_at" TIMESTAMPTZ(3) NOT NULL,
    "shop_id" UUID,
    "request_id" TEXT,
    "version" TEXT NOT NULL DEFAULT '',
    "came_back" BOOLEAN NOT NULL DEFAULT false,
    "fixed_at" TIMESTAMPTZ(3),
    "fixed_by" TEXT,

    CONSTRAINT "platform_problems_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_problems_fingerprint_key" ON "platform_problems"("fingerprint");

-- CreateIndex
CREATE INDEX "platform_problems_fixed_at_last_at_idx" ON "platform_problems"("fixed_at", "last_at");

alter table platform_problems add constraint platform_problems_source_ok check (source in ('server', 'job', 'screen'));
-- Only Super Admin. No tenant_id on purpose: a shop has no way to reach it.
select app.force_rls('platform_problems'); select app.enable_platform_access('platform_problems'); select app.grant_app('platform_problems', 'platform_ephemeral');
