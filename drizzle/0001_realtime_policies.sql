-- Realtime authorization for private channels (see src/lib/realtime.ts). Every signed-in user is a
-- player: accounts are only made by /api/auth/login after the shared password checks out. So any
-- authenticated user may join, send to and track presence on the app's own topics:
--   game:<id>   "something changed" hints, so other people's pages refresh
--   board:<id>  a whiteboard's live element updates, cursors and who's on it
create policy "players receive app channels"
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^(game|board):[0-9]+$'
);
--> statement-breakpoint
create policy "players send on app channels"
on realtime.messages
for insert
to authenticated
with check (
  realtime.messages.extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^(game|board):[0-9]+$'
);
