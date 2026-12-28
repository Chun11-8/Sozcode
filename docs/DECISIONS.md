# Decisions: answers to the planning questions

## Setup
| Question | Decision | In plain words |
|---|---|---|
| setup.sql is missing | It is at db/setup.sql | Run it first. Never edit it |
| Unpack the docs into the repo? | Yes, as the first commit | AGENTS.md, docs/, db/setup.sql |
| Local or hosted database? | Local PostgreSQL | No Supabase. No Docker needed if PostgreSQL is installed |
| How to verify the UI? | Android development build on a phone or emulator | A web preview cannot prove offline files or Wi-Fi rules. iOS: write "not tested" in README unless tested |

## Scope
| Item | Decision |
|---|---|
| S7 "Tell the school why" | Build it |
| D5 background download | Later. Waiting downloads start when the app is open on Wi-Fi |
| D10 monthly budget | Later |
| N2 mark notice as read | Later |

## Attendance
- Required attendance: 75% (setting). Count by sessions (setting can switch to hours).
- Hours basis uses the 15 hours of planned classes, not the 16 hours on the course. Ask the client.
- Message when 75% cannot be reached: "Talk to the school. If you attend all other classes, you will
  have 73%. The school rule is 75%."
  The numbers come from the server. Never write them into the code.

## Video
- Done at 90% (setting).
- Aung's record: 420 of 600 seconds = 70%. Confirmed in setup.sql. It is the YouTube item R3.
  Assume 0-420 was watched.
- The sample YouTube link is not real. Pick a real video about 10 minutes long, and set it in the seed.
- The server takes the video length from material_files, not from the phone.
- youtube_mb_per_minute = 5 is only for the "about X MB" estimate. Progress comes from the player position.
  The phone reports it, so it cannot be fully proven. Say this in README.

## Offline and sign out
- Saved item past its closing date while offline: keep it in the list, locked, with "This item is closed."
  When online and the server confirms, delete the file and remove it.
- Sign out with unsent progress: "Some progress is not sent yet. If you sign out, you will lose it."
  Buttons: "Stay signed in" (main) and "Sign out anyway".

## Data meter and PDF
- Count API response sizes under "App data" (not "App updates"). It is an estimate.
- PDF: use a library that works in an Expo development build. Check its docs and Android support first,
  and tell me the choice before installing.

## Changes to your proposed plan
1. Replace Supabase with a Node.js API plus PostgreSQL.
2. Put demo data (class links, Aung's range, passwords) in db/seed/, not in migrations.
3. record_watch takes (run, item, ranges). No duration from the phone.
