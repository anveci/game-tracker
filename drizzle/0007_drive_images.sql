ALTER TABLE "whiteboard_files" ALTER COLUMN "data" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "portrait_drive_id" text;--> statement-breakpoint
ALTER TABLE "whiteboard_files" ADD COLUMN "drive_id" text;