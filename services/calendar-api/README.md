# BCalendar API

Owner calendars/events/tasks, recurrence, resource conflicts, explicit sharing, guest RSVP and ICS interoperability for calendar-web. See `../../docs/PEOPLE-MAIL-UNIFIED-2026-COVERAGE.md` for limits and evidence.

Configure the same random `CALENDAR_INTERNAL_SECRET` of at least 32 characters on API and web proxy, a private single-writer `CALENDAR_DATA_ROOT` and trusted `PLATFORM_API_ORIGIN` in the web app. The proxy verifies the session with BazID `/v1/bazid/me` and sends a signed product/method/path/owner token. Start with `npm run dev --workspace=@bazaara/calendar-api` and `npm run dev --workspace=@bazaara/calendar-web` after creating `.env` files.

Sharing permissions are `freebusy`, `details`, `edit` and `manage`; revocation uses `remove`. `/v1/freebusy` checks the verified viewer's grants and defaults to anonymous occupied times. Shared event PUT and sharing POST use the `owner` query parameter with separate grant checks; an arbitrary owner query grants no authority. `/v1/invitations` lists events explicitly inviting the verified BazID and `/v1/rsvp` permits only that guest to respond or propose a time. Resource conflict checking currently covers the first year of proposed recurrence. External connectors, invitation delivery, persistent reminders and distributed JSON writers are absent.

Run `npm test --workspace=@bazaara/calendar-api` and the optional three-product browser integration test `node apps/calendar-web/test/people-browser-smoke.cjs` from the repository root after building all three web apps.
