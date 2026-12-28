# N2 Hub Learner App: rules for every task
Read docs/REQUIREMENTS.md and docs/DECISIONS.md before planning or writing code.

## Stack
- Mobile: Expo (React Native) + TypeScript, Expo Router, Android development build first.
- Backend: Node.js + TypeScript REST API in server/.
- Database: PostgreSQL 14+ (plain PostgreSQL, NOT Supabase). The app never connects to it directly.
- On the phone: expo-sqlite, expo-file-system, NetInfo, secure store.
- Check current official docs for every library. Do not rely on remembered APIs.

## Must follow
- Never edit db/setup.sql. Schema changes go in db/migrations/. Demo data goes in db/seed/.
- Permissions are enforced by PostgreSQL Row Level Security AND the API. Never only by the app.
- The API connects as a limited role (not the owner, not superuser, no BYPASSRLS).
- Parameterised queries only. Never build SQL by joining strings.
- No passwords or secrets in Git or in the app. Use .env and commit .env.example.
- School rules are settings in the database, never numbers in code.
- Simple English on every screen.

## How to work
- Plan first and wait for my approval. One phase at a time. Test, then commit.
- After each phase, explain the code and the reasons in plain words.
- If a requirement is unclear, ask me. Do not guess.
