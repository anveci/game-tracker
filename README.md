# Game Tracker

Plan a game's story with your team: characters (sheets, stats, relationships, voice lines), the main
progression arc by arc with every character's role in each, main and side quests, World Editor's map
maker, and whiteboards everyone draws on at once. Everyone signs in with their own username and the
team's shared password, and sees each other's changes live.

## Setup

1. **Supabase** (project `jwqzooqtzsatkapfhrbv`; the tables and Realtime policies are already applied):
   - Authentication → Sign In / Providers: turn **off** "Allow new users to sign up". Accounts are made
     by the app's server after the shared password checks out.
   - Realtime → Settings: turn **off** "Allow public access", so only signed-in users can join channels.
2. **`.env`** (already has the project URL, publishable key and a generated `AUTH_SECRET`); fill in:
   - `DATABASE_URL` and `DIRECT_URL`: Project → Connect → ORMs (transaction pooler, port 6543, and
     session pooler, port 5432), with the database password.
   - `SUPABASE_SECRET_KEY`: Project Settings → API Keys → secret key.
   - `APP_PASSWORD`: the password your team will share. Make it long.
3. `npm install`, then `npm run dev` and open http://127.0.0.1:3300.

## What's where

- **Characters**: the full sheet (profile, game stats/skills/equipment, their part in each arc,
  relationships, voice lines).
- **Story**: the main progression as arcs you drag into order; each arc's cast with their role,
  involvement and outcome, its quests, and a grid of who's in which arc.
- **Quests**: main and side quests by arc, with steps, giver and cast, what must be done first,
  rewards, consequences and places on your maps.
- **Maps**: World Editor's generator and editor. Map saves are whole, so if two people change the same
  map at once the second is asked which version to keep; the editor shows who else has it open.
- **Whiteboards**: Excalidraw boards, live for everyone on them (shapes, cursors, images).

## Deploying to Vercel

Import the repository and add the same environment variables as in `.env` (all of them, `DIRECT_URL`
only matters for migrations). Changing `APP_PASSWORD` later just changes what people type; changing
`AUTH_SECRET` is fine too, each account is updated on its next sign-in.

## Scripts

- `npm run dev` / `build` / `start`, `npm run typecheck`, `npm run lint`
- `npm run db:generate` after editing `src/db/schema.ts`; `npm run db:migrate` to apply
