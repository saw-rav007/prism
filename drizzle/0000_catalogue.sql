CREATE TYPE "public"."brand" AS ENUM('fern-and-flint', 'nocturne', 'paloma');--> statement-breakpoint
CREATE TABLE "attributes" (
	"sku" text PRIMARY KEY NOT NULL,
	"colour" text NOT NULL,
	"material" text NOT NULL,
	"size" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"brand" "brand" NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "categories_brand_slug_pk" PRIMARY KEY("brand","slug")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" integer PRIMARY KEY NOT NULL,
	"brand" "brand" NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"rating_tenths" smallint NOT NULL,
	"rating_count" integer NOT NULL,
	"popularity" integer NOT NULL,
	CONSTRAINT "products_rating_range" CHECK (("products"."rating_count" = 0 AND "products"."rating_tenths" = 0) OR
          ("products"."rating_count" > 0 AND "products"."rating_tenths" BETWEEN 10 AND 50)),
	CONSTRAINT "products_popularity_nonnegative" CHECK ("products"."popularity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "variants" (
	"sku" text PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"price_cents" integer NOT NULL,
	"stock" integer NOT NULL,
	CONSTRAINT "variants_price_nonnegative" CHECK ("variants"."price_cents" >= 0),
	CONSTRAINT "variants_stock_range" CHECK ("variants"."stock" BETWEEN 0 AND 65535)
);
--> statement-breakpoint
ALTER TABLE "attributes" ADD CONSTRAINT "attributes_sku_variants_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."variants"("sku") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_brand_category_categories_brand_slug_fk" FOREIGN KEY ("brand","category") REFERENCES "public"."categories"("brand","slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_brand_category_idx" ON "products" USING btree ("brand","category");--> statement-breakpoint
CREATE INDEX "variants_product_id_idx" ON "variants" USING btree ("product_id");