# Kaitlyn Edejer

React and Vite site for Yoga Sculpt bookings, private events and brand inquiries. Public links and services live in `src/content.js`. Keep the original anchors for existing bookmarks. Social bios can link directly to `/#sculpt`, `/#brands` or `/#links`.

## Run locally

Use Node 24. Install with `npm ci`, then run `npm run dev`. Check with `npm test`, `npm run lint` and `npm run build`. Use `npm run preview -- --host 127.0.0.1 --port 4782` to exercise the production bundle. Both local modes serve the same schedule handler as Vercel.

## Class dates

The Mat’s [Vallejo calendar](https://www.thematwellness.com/vallejo) uses Mariana Tek. The server requests the public calendar for instructor 6139 (KK Edejer) at location 48717. It returns at most six upcoming classes in the next 32 days. Dates use Pacific time. Only successful responses are cached, for ten minutes. The studio owns availability, accounts, reservations, waitlisting and payments. No credentials are needed.

Keep `api/classes.js` and `server/classes.js` with the Vite project when releasing. Serving just the static dist folder leaves the full studio link working but cannot refresh class dates. If the calendar changes, verify a listed date, instructor and time on the studio’s reservation screen and test a waitlisted class, a future opening and an unavailable feed.

## Brand inquiries

The form builds an email draft locally. A sender can also copy the complete brief. No mail is sent or stored by this site. [Kaitlyn Edejer Collective](https://www.kaitlynedejercollective.com/) lists content creation, photography, management and consulting. The sponsored post option uses management from her creator profiles. Confirm the destinations again if representation changes. Private class inquiries go to Kaitlyn’s public Google Form.

## Content sources

Checked December 21, 2026. The personal and instructor links come from [Linktree](https://linktr.ee/kaitlynedejer), [Instagram](https://www.instagram.com/kaitlynedejer/), [TikTok](https://www.tiktok.com/@kaitlynedejer) and [Sculpt with Kaitlyn](https://www.instagram.com/sculptwithkaitlyn/). Past partners are listed in her [USF interview](https://www.usfca.edu/news/kaitlyn-edejer). The two Sculpt images are from her [class](https://ugc.production.linktr.ee/f316896c-ec9c-46bf-a3a6-f64beaea3971_IMG-8210.jpeg) and [event](https://ugc.production.linktr.ee/4b0f0a99-6fd8-4e33-9ed8-7886a5fd7db6_IMG-8216.jpeg) links. The Selected work clips and the most-viewed list are her own public TikTok and Instagram posts; each links to the original. View counts were read off the public posts in December 2026 and are stored with that date in `src/content.js`. Web copies of the clips are in `public/video` (H.264, muted until tapped). The Sculpt and Sip & Sculpt clips are cut from her own class footage. Other gallery images are from the original site, replaced with full-size copies of the same shots.

## Motion

Sections ease in on scroll and clips play only while on screen (`src/motion.js`). Sound plays only after a tap, one clip at a time, and stops when the clip leaves the screen. With reduced motion turned on, nothing autoplays and everything shows at once.
