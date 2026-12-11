-- shop_applications is a global table: the shop it creates is a reference, not an owner,
-- so the column must not be called tenant_id (the RLS check treats tenant_id as "shop-owned").
ALTER TABLE "shop_applications" RENAME COLUMN "tenant_id" TO "approved_tenant_id";
