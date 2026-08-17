CREATE TYPE "public"."rules_mode" AS ENUM('blacklist', 'whitelist');--> statement-breakpoint
CREATE TYPE "public"."rules_type" AS ENUM('ip', 'domain', 'port');--> statement-breakpoint
CREATE TYPE "public"."usersRoles" AS ENUM('admin', 'user');--> statement-breakpoint
CREATE TABLE "rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"type" "rules_type" NOT NULL,
	"mode" "rules_mode" NOT NULL,
	"value" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"password" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"usersRoles" "usersRoles" DEFAULT 'user' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rules" ADD CONSTRAINT "rules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "unique_user_id_type_value" ON "rules" USING btree ("user_id","type","value");