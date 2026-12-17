-- Messages people send a shop from its website.
CREATE TABLE "store_enquiries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "topic" TEXT NOT NULL DEFAULT '',
    "about" TEXT NOT NULL DEFAULT '',
    "date" DATE,
    "message" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'new',
    "note" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by_name" TEXT,

    CONSTRAINT "store_enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_enquiries_tenant_id_status_at_idx" ON "store_enquiries"("tenant_id", "status", "at");

-- CreateIndex
CREATE UNIQUE INDEX "store_enquiries_tenant_id_id_key" ON "store_enquiries"("tenant_id", "id");

alter table store_enquiries add constraint store_enquiries_check check (status in ('new', 'contacted', 'closed'));
select app.enable_tenant_rls('store_enquiries');  select app.grant_app('store_enquiries', 'record');
