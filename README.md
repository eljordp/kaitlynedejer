# Kaitlyn Edejer

React and Vite site for Yoga Sculpt bookings, private events and brand inquiries. Public links and services live in `src/content.js`. Keep the original anchors for existing bookmarks. Social bios can link directly to `/#sculpt`, `/#brands` or `/#links`.

## Run locally

Use Node 24. Install with `npm ci`, then run `npm run dev`. Check with `npm test`, `npm run lint` and `npm run build`. Use `npm run preview -- --host 127.0.0.1 --port 4782` to exercise the production bundle. Both modes serve the Vercel API handlers. Provide local test configuration in the server process environment. Keep service keys out of the browser and out of Git.

## Class dates

Kaitlyn teaches at two studios, both on Mariana Tek: The Mat’s [Vallejo calendar](https://www.thematwellness.com/vallejo) (instructor 6139, KK Edejer, location 48717) and The Pink Room’s [Vacaville calendar](https://www.thepinkroompilates.com/class-schedule) (instructor 6117, Kaitlyn Edejer, location 48717 on its own system). The server requests both public calendars for the next 32 days and returns every class she teaches, Sculpt and Restorative, plus her dashboard events. The page shows the first eight and a button for the rest. Names like “Restorative Yoga-60 MIN” lose the repeated length. The Mat’s class IDs are unchanged; Pink Room IDs start with `pink-` so dashboard notes and hidden classes never collide. If one studio doesn’t load, the response lists it under `missing` and the page links that studio’s calendar. Dates use Pacific time. The site polls every two minutes when visible. The shared schedule cache lasts up to two minutes and expires sooner for a class start or booking window. An open tab can take up to four minutes to reflect a change. Started and cancelled classes are excluded. The studio owns availability, accounts, reservations, waitlisting and payments. No credentials are needed.

Keep `api/classes.js` and `server/classes.js` with the Vite project when releasing. Serving just the static dist folder leaves the full studio link working but cannot refresh class dates. If the calendar changes, verify a listed date, instructor and time on the studio’s reservation screen and test a waitlisted class, a future opening and an unavailable feed.

## Owner dashboard

Visit `/dashboard` and sign in with the owner email and one-time code. Edit copy, contact labels, brand work, statistics, handwritten notes, links and shops. The Media panel lets you choose bundled photos, video and posters. Classes handles notes, hidden dates and one-off events with HTTPS booking links. Times use Pacific time. Hiding a date here leaves its studio listing intact. Refresh reloads the studio dates and most recent 100 briefs.

**Colors & layout** picks one of four color themes (`src/palettes.js`; Wine & blush is the original) and shows, hides and orders Classes, Brand work, About and Shop. The menu, the two buttons at the top and the skip link follow that order. Brand work hidden also hides the past partners band. Shop stays in the footer while it is last; moved up, it becomes its own section. At least one of Classes, Brand work or About always shows. Bookmarks to a hidden section land on the contact links. Settings saved before themes keep the original page. Every theme passes the contrast checks in `tests/look.test.js`, and `src/index.css` `:root` must match the original theme.

**Save draft** keeps edits private across sessions. **Preview** uses the draft and live class dates with external links and sending disabled. **Publish** updates the website after confirmation. **Discard edits** drops only unsaved edits. **Discard draft** returns to the published version. **Restore previous version** swaps the last two published versions once drafts have been cleared. Copy edits you need before reloading after a revision conflict.

Settings use the existing one-row JSONB table. Version 2 keeps published fields at the top level and one private draft and one rollback copy under `history`. Legacy settings normalize on read. Only an authenticated, pinned owner can update a matching revision. A stale dashboard must reload. The public API projects just published content, with dates merged separately.

### Reviewing without credentials

Run `EDITOR_REHEARSAL=1 npm run dev` locally. Vercel previews use the same browser-local rehearsal. Each browser and preview origin has independent storage, an empty inbox, and no real sends. Use the same origin for the dashboard and the site. The studio feeds are public reads. The normal production build always uses the authenticated API. Never configure production credentials in preview.

For a new instance, run `supabase/dashboard.sql`, `supabase/login.sql` and `supabase/inquiries.sql` in this order in a dedicated Supabase project. They create the tables, service-only access and rate limits. Configure these variables on the server only.

- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable key), `SUPABASE_SERVICE_ROLE_KEY` (secret key)
- `ADMIN_EMAIL` for the single owner and `RESEND_API_KEY` with sending access
- `RESEND_FROM` for the verified sender. Before verification the default test sender is limited to the Resend account email, which must match the owner and the direct inquiry address.

The server generates an email code with Supabase Auth and sends it with Resend. The first successful verification pins the owner’s user ID. Changing the email variable alone cannot transfer ownership. Sessions last up to 45 minutes. Use separate nonproduction credentials for development and keep production secrets out of preview branches. After changing environment variables, rebuild from the latest main.

## Brand inquiries

The sender can submit a brief or copy it. Direct submissions are stored in the private inbox first. The server sends one notification with the sender’s reply address. If notification fails the owner still has the brief. Sponsored posts use management’s address. They open an email draft until a verified custom sender is configured. When the form service is unavailable, email and copy remain available. Private class requests use the linked Google Form. The studio handles all bookings.

## Content sources

Checked December 21, 2026. The personal and instructor links come from [Linktree](https://linktr.ee/kaitlynedejer), [Instagram](https://www.instagram.com/kaitlynedejer/), [TikTok](https://www.tiktok.com/@kaitlynedejer) and [Sculpt with Kaitlyn](https://www.instagram.com/sculptwithkaitlyn/). Past partners are listed in her [USF interview](https://www.usfca.edu/news/kaitlyn-edejer). The two Sculpt images are from her [class](https://ugc.production.linktr.ee/f316896c-ec9c-46bf-a3a6-f64beaea3971_IMG-8210.jpeg) and [event](https://ugc.production.linktr.ee/4b0f0a99-6fd8-4e33-9ed8-7886a5fd7db6_IMG-8216.jpeg) links. The Selected work clips and the most-viewed list are her own public TikTok and Instagram posts; each links to the original. View counts were read off the public posts in December 2026 and are stored with that date in `src/content.js`. Web copies of the clips are in `public/video` (H.264, muted until tapped). The Sculpt and Sip & Sculpt clips are cut from her own class footage. Other gallery images are from the original site, replaced with full-size copies of the same shots.

## Motion

Sections ease in on scroll and clips play only while on screen (`src/motion.js`). Sound plays only after a tap, one clip at a time, and stops when the clip leaves the screen. With reduced motion turned on, nothing autoplays and everything shows at once.
