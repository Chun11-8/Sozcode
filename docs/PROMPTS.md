# Prompts for Antigravity (one at a time, Planning mode)

0. "I answered your questions in docs/DECISIONS.md. We use plain PostgreSQL with our own Node.js API,
   not Supabase. Read AGENTS.md and all of docs/. Update your plan. Do not code yet."
1. "Phase 1: database. Migrations, the n2hub_api role, Row Level Security, functions, seed data and the
   three logins. Add one command that resets the database. Write security tests that connect as n2hub_api."
2. "Phase 2: API. Login, tokens, endpoints and protected files. Test that one learner cannot get another's
   data or files."
3. "Phase 3: app login, navigation, design, Home, Course and viewers (L1-L5, M1-M4, M6-M8)."
4. "Phase 4: video progress and Progress screen (M5, V1-V6, P1-P4)."
5. "Phase 5: offline, downloads and data meter (D1-D9, D11, O1-O6)."
6. "Phase 6: Stay On Track and notices (S1-S8, N1)."
7. "Phase 7: run all tests in section 12, check UI rules in section 8 on a small Android screen, and write
   the README (setup under 15 minutes, test logins, done, not done, assumptions)."

After each phase ask: "Explain this like I will be questioned on it. What could break, and why this design?"
