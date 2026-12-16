CREATE TABLE "designs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "designs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"mime_type" text NOT NULL,
	"drive_id" text,
	"data" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_status" CHECK ("designs"."status" in ('draft', 'final')),
	CONSTRAINT "design_source" CHECK (num_nonnulls("designs"."drive_id", "designs"."data") = 1)
);
--> statement-breakpoint
ALTER TABLE "designs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "designs" ADD CONSTRAINT "designs_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "designs_game_idx" ON "designs" USING btree ("game_id");