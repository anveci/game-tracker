-- Docs made from whiteboards are edited together over their own private channel, doc:<id> (Yjs
-- updates and cursors). Same rule as game:<id> and board:<id>: any signed-in player may use them.
drop policy if exists "players receive app channels" on realtime.messages;
--> statement-breakpoint
drop policy if exists "players send on app channels" on realtime.messages;
--> statement-breakpoint
create policy "players receive app channels"
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^(game|board|doc):[0-9]+$'
);
--> statement-breakpoint
create policy "players send on app channels"
on realtime.messages
for insert
to authenticated
with check (
  realtime.messages.extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^(game|board|doc):[0-9]+$'
);
