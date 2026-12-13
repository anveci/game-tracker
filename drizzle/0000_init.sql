CREATE TABLE "arc_roles" (
	"arc_id" integer NOT NULL,
	"character_id" integer NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"involvement" text DEFAULT 'supporting' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"outcome" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL,
	CONSTRAINT "arc_roles_arc_id_character_id_pk" PRIMARY KEY("arc_id","character_id"),
	CONSTRAINT "arc_roles_involvement_check" CHECK ("arc_roles"."involvement" in ('major', 'supporting', 'cameo', 'mentioned'))
);
--> statement-breakpoint
ALTER TABLE "arc_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "arcs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "arcs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'idea' NOT NULL,
	"numbered" boolean DEFAULT true NOT NULL,
	"sort_index" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL,
	CONSTRAINT "arcs_status_check" CHECK ("arcs"."status" in ('idea', 'outlined', 'written', 'done'))
);
--> statement-breakpoint
ALTER TABLE "arcs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "characters" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "characters_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"role" text DEFAULT 'supporting' NOT NULL,
	"status" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"personality" text DEFAULT '' NOT NULL,
	"weapon" text DEFAULT '' NOT NULL,
	"abilities" text DEFAULT '' NOT NULL,
	"backstory" text DEFAULT '' NOT NULL,
	"goals" text DEFAULT '' NOT NULL,
	"details" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_event" text DEFAULT '' NOT NULL,
	"last_event_arc_id" integer,
	"playable" boolean DEFAULT false NOT NULL,
	"game_class" text DEFAULT '' NOT NULL,
	"level" integer,
	"faction" text DEFAULT '' NOT NULL,
	"stats" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"equipment" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"portrait" "bytea",
	"portrait_type" text,
	"portrait_version" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL,
	CONSTRAINT "characters_role_check" CHECK ("characters"."role" in ('protagonist', 'antagonist', 'supporting', 'minor')),
	CONSTRAINT "characters_level_check" CHECK ("characters"."level" is null or "characters"."level" >= 0)
);
--> statement-breakpoint
ALTER TABLE "characters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "games" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "games_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"genre" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "games" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "maps" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "maps_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"name" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"seed" text DEFAULT '' NOT NULL,
	"generator" jsonb NOT NULL,
	"settings" jsonb NOT NULL,
	"terrain" text NOT NULL,
	"paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"locations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"thumbnail" text DEFAULT '' NOT NULL,
	"combine" jsonb,
	"combine_base" jsonb,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL,
	CONSTRAINT "maps_size_check" CHECK ("maps"."width" between 32 and 1024 and "maps"."height" between 32 and 1024)
);
--> statement-breakpoint
ALTER TABLE "maps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"username_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quest_cast" (
	"quest_id" integer NOT NULL,
	"character_id" integer NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	CONSTRAINT "quest_cast_quest_id_character_id_pk" PRIMARY KEY("quest_id","character_id")
);
--> statement-breakpoint
ALTER TABLE "quest_cast" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quest_prerequisites" (
	"quest_id" integer NOT NULL,
	"requires_id" integer NOT NULL,
	CONSTRAINT "quest_prerequisites_quest_id_requires_id_pk" PRIMARY KEY("quest_id","requires_id"),
	CONSTRAINT "quest_prerequisites_self_check" CHECK ("quest_prerequisites"."quest_id" <> "quest_prerequisites"."requires_id")
);
--> statement-breakpoint
ALTER TABLE "quest_prerequisites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "quests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"kind" text DEFAULT 'side' NOT NULL,
	"arc_id" integer,
	"title" text DEFAULT '' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'idea' NOT NULL,
	"giver_id" integer,
	"objectives" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rewards" text DEFAULT '' NOT NULL,
	"consequences" text DEFAULT '' NOT NULL,
	"recommended_level" integer,
	"places" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_index" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL,
	CONSTRAINT "quests_kind_check" CHECK ("quests"."kind" in ('main', 'side')),
	CONSTRAINT "quests_status_check" CHECK ("quests"."status" in ('idea', 'designed', 'written', 'implemented', 'cut')),
	CONSTRAINT "quests_level_check" CHECK ("quests"."recommended_level" is null or "quests"."recommended_level" >= 0)
);
--> statement-breakpoint
ALTER TABLE "quests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "relationships" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "relationships_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"from_id" integer NOT NULL,
	"to_id" integer NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"mutual" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL,
	CONSTRAINT "relationships_self_check" CHECK ("relationships"."from_id" <> "relationships"."to_id"),
	CONSTRAINT "relationships_kind_check" CHECK ("relationships"."kind" in ('ally', 'friend', 'family', 'romance', 'mentor', 'rival', 'enemy', 'other'))
);
--> statement-breakpoint
ALTER TABLE "relationships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "voice_lines" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "voice_lines_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"character_id" integer NOT NULL,
	"kind" text DEFAULT 'key' NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"context" text DEFAULT '' NOT NULL,
	"arc_id" integer,
	"quest_id" integer,
	"sort_index" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL,
	CONSTRAINT "voice_lines_kind_check" CHECK ("voice_lines"."kind" in ('key', 'catchphrase', 'bark', 'greeting'))
);
--> statement-breakpoint
ALTER TABLE "voice_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whiteboard_elements" (
	"board_id" integer NOT NULL,
	"element_id" text NOT NULL,
	"version" integer NOT NULL,
	"version_nonce" integer NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whiteboard_elements_board_id_element_id_pk" PRIMARY KEY("board_id","element_id")
);
--> statement-breakpoint
ALTER TABLE "whiteboard_elements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whiteboard_files" (
	"board_id" integer NOT NULL,
	"file_id" text NOT NULL,
	"mime_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whiteboard_files_board_id_file_id_pk" PRIMARY KEY("board_id","file_id")
);
--> statement-breakpoint
ALTER TABLE "whiteboard_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whiteboards" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "whiteboards_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whiteboards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "arc_roles" ADD CONSTRAINT "arc_roles_arc_id_arcs_id_fk" FOREIGN KEY ("arc_id") REFERENCES "public"."arcs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arc_roles" ADD CONSTRAINT "arc_roles_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arcs" ADD CONSTRAINT "arcs_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_last_event_arc_id_arcs_id_fk" FOREIGN KEY ("last_event_arc_id") REFERENCES "public"."arcs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maps" ADD CONSTRAINT "maps_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quest_cast" ADD CONSTRAINT "quest_cast_quest_id_quests_id_fk" FOREIGN KEY ("quest_id") REFERENCES "public"."quests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quest_cast" ADD CONSTRAINT "quest_cast_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quest_prerequisites" ADD CONSTRAINT "quest_prerequisites_quest_id_quests_id_fk" FOREIGN KEY ("quest_id") REFERENCES "public"."quests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quest_prerequisites" ADD CONSTRAINT "quest_prerequisites_requires_id_quests_id_fk" FOREIGN KEY ("requires_id") REFERENCES "public"."quests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_arc_id_arcs_id_fk" FOREIGN KEY ("arc_id") REFERENCES "public"."arcs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_giver_id_characters_id_fk" FOREIGN KEY ("giver_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_from_id_characters_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_to_id_characters_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_lines" ADD CONSTRAINT "voice_lines_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_lines" ADD CONSTRAINT "voice_lines_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_lines" ADD CONSTRAINT "voice_lines_arc_id_arcs_id_fk" FOREIGN KEY ("arc_id") REFERENCES "public"."arcs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_lines" ADD CONSTRAINT "voice_lines_quest_id_quests_id_fk" FOREIGN KEY ("quest_id") REFERENCES "public"."quests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whiteboard_elements" ADD CONSTRAINT "whiteboard_elements_board_id_whiteboards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."whiteboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whiteboard_files" ADD CONSTRAINT "whiteboard_files_board_id_whiteboards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."whiteboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whiteboards" ADD CONSTRAINT "whiteboards_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "arc_roles_character_idx" ON "arc_roles" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "arcs_game_idx" ON "arcs" USING btree ("game_id","sort_index");--> statement-breakpoint
CREATE INDEX "characters_game_idx" ON "characters" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "characters_last_event_arc_idx" ON "characters" USING btree ("last_event_arc_id");--> statement-breakpoint
CREATE INDEX "maps_game_idx" ON "maps" USING btree ("game_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "players_username_key_idx" ON "players" USING btree ("username_key");--> statement-breakpoint
CREATE INDEX "quest_cast_character_idx" ON "quest_cast" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "quest_prerequisites_requires_idx" ON "quest_prerequisites" USING btree ("requires_id");--> statement-breakpoint
CREATE INDEX "quests_game_idx" ON "quests" USING btree ("game_id","kind","sort_index");--> statement-breakpoint
CREATE INDEX "quests_arc_idx" ON "quests" USING btree ("arc_id");--> statement-breakpoint
CREATE INDEX "quests_giver_idx" ON "quests" USING btree ("giver_id");--> statement-breakpoint
CREATE INDEX "relationships_game_idx" ON "relationships" USING btree ("game_id");--> statement-breakpoint
CREATE UNIQUE INDEX "relationships_pair_idx" ON "relationships" USING btree ("from_id","to_id");--> statement-breakpoint
CREATE INDEX "relationships_to_idx" ON "relationships" USING btree ("to_id");--> statement-breakpoint
CREATE INDEX "voice_lines_character_idx" ON "voice_lines" USING btree ("character_id","sort_index");--> statement-breakpoint
CREATE INDEX "voice_lines_game_idx" ON "voice_lines" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "voice_lines_arc_idx" ON "voice_lines" USING btree ("arc_id");--> statement-breakpoint
CREATE INDEX "voice_lines_quest_idx" ON "voice_lines" USING btree ("quest_id");--> statement-breakpoint
CREATE INDEX "whiteboards_game_idx" ON "whiteboards" USING btree ("game_id");