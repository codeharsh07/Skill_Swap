# SkillSwap

A peer skill-exchange web app. You start with 10 credits. You find an offer in the marketplace, book a session, and pay with credits. When the session ends, you rate your mentor once. Mentors earn credits when they complete a session.

**Live demo:** https://skillswap-u2rl2v-preview.freebuff.site
**Roll number:** 2601070100

## What it does

- **Skill Marketplace** — 15 offers with search, filter by category and level, and sort by rating or cost. Fully booked offers are locked. You cannot book your own offer.
- **Credit Wallet** — live balance and a full record of every credit in and out, with the booking ID. Export to CSV.
- **Session Booking** — up to 3 active bookings, no double-booking, and no time clash. Each booking gets a unique ID (SS-1001, SS-1002, …).
- **My Sessions** — cancel with the 2-hour rule: full refund before, 50% after. Rate a session once when it is complete.
- **Mentor Desk** — add an offer and mark a session complete after its start time to earn credits.

## Built with

Plain HTML, CSS and JavaScript. No backend and no build step. All data is saved in the browser (localStorage), so it stays after a refresh.

## Run it

Open `index.html` in a browser, or serve the folder:

```
python3 -m http.server 3000
```

Then open http://localhost:3000.

## Demo data

Six members: Aarav 5, Bilal 4, Chloe 8, Divya 10, Ethan 7, Fatima 15 credits. Switch member from the header. "Reset demo" restores the starting data.

## Notes

- Data is per browser, so each device has its own copy of the demo data.
- All data is fictional.
