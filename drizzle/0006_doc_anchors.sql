ALTER TABLE "board_docs" ADD COLUMN "anchor_text" text;--> statement-breakpoint
ALTER TABLE "board_docs" ADD COLUMN "anchor_occurrence" integer DEFAULT 0 NOT NULL;