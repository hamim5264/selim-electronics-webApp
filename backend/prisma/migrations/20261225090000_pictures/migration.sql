-- Pictures everybody may see: people's own photos, and a shop's logo and tab icon. Only the key of the file is kept.
-- The tables' row-level security and grants stay as they are: people change their own photo in the sign-in scope, a
-- website's customer in the shop's scope, and a shop's logo is written in the platform scope when its settings are saved.
ALTER TABLE "users" ADD COLUMN "avatar_key" TEXT;
ALTER TABLE "platform_users" ADD COLUMN "avatar_key" TEXT;
ALTER TABLE "store_customers" ADD COLUMN "avatar_key" TEXT;
ALTER TABLE "tenants" ADD COLUMN "logo_key" TEXT, ADD COLUMN "favicon_key" TEXT;
