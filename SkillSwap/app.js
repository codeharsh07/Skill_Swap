/* SkillSwap — peer skill exchange with time credits.
   All rules (booking, cancel, complete, rating) live in one place and every
   credit movement is written to the ledger, so a balance can never disagree
   with its history. Data is kept in localStorage. */

const ROLL_NUMBER = "2601070100";
const DB_KEY = "skillswap.v2";
const START_CREDITS = 10;
const ACTIVE_LIMIT = 3;
const CATEGORIES = ["Programming", "Languages", "Design", "Music", "Math", "Science", "Writing"];
const CATEGORY_ICON = {
  Programming: "\u{1F4BB}", Languages: "\u{1F5E3}\uFE0F", Design: "\u{1F3A8}",
  Music: "\u{1F3B8}", Math: "\u{1F4D0}", Science: "\u{1F52C}", Writing: "\u270D\uFE0F",
};
const LEVELS = ["Beginner", "Intermediate", "Advanced"];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const DAY = 86400000;
const nowISO = () => new Date().toISOString();

// ISO string at a given day offset and local hour/minute.
function at(daysFromNow, hour = 10, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}
const hoursFromNow = (h) => new Date(Date.now() + h * 3600000).toISOString();

function fmtDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
function fmtDateTime(iso) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}
function fmtDuration(min) { return min === 60 ? "1 hour" : `${min} min`; }
const hoursUntil = (iso) => (new Date(iso).getTime() - Date.now()) / 3600000;

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
let state = null;
let view = "market";

function save() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Could not save", e);
  }
}

function load() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.v === 1 && Array.isArray(parsed.offers) && parsed.offers.length) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Bad saved data, reseeding", e);
  }
  return seed();
}

/* ------------------------------------------------------------------ */
/* Demo data                                                           */
/* ------------------------------------------------------------------ */
function seed() {
  const members = [
    { id: "m1", name: "Aarav Menon", initials: "AM" },
    { id: "m2", name: "Bilal Haddad", initials: "BH" },
    { id: "m3", name: "Chloe Martin", initials: "CM" },
    { id: "m4", name: "Divya Rao", initials: "DR" },
    { id: "m5", name: "Ethan Cole", initials: "EC" },
    { id: "m6", name: "Fatima Noor", initials: "FN" },
  ];

  const st = {
    v: 1,
    currentMemberId: "m1",
    nextBookingNo: 1001,
    members,
    offers: [],
    bookings: [],
    ledger: [],
  };

  const addOffer = (o, slotPlan, ratings) => {
    const offer = {
      id: "o" + (st.offers.length + 1),
      title: o.title,
      mentorId: o.mentorId,
      category: o.category,
      level: o.level,
      duration: o.duration,
      cost: o.cost,
      description: o.description || "",
      slots: slotPlan.map((s, i) => ({ id: "", start: s, bookingId: null })),
      ratingSum: ratings ? ratings[0] : 0,
      ratingCount: ratings ? ratings[1] : 0,
    };
    offer.slots.forEach((s, i) => (s.id = offer.id + "-s" + (i + 1)));
    st.offers.push(offer);
    return offer;
  };

  // 15 offers: at least 12 required, one of them fully booked.
  addOffer({ title: "React Components from Scratch", mentorId: "m1", category: "Programming", level: "Advanced", duration: 60, cost: 4, description: "Props, state, hooks and a small project review." }, [at(1, 10), at(3, 15), at(5, 9)], [23, 5]);
  addOffer({ title: "Python for Absolute Beginners", mentorId: "m2", category: "Programming", level: "Beginner", duration: 60, cost: 2, description: "Variables, loops and your first script." }, [at(1, 13), at(2, 10), at(4, 16)], [36, 8]);
  addOffer({ title: "Conversational Spanish", mentorId: "m3", category: "Languages", level: "Intermediate", duration: 30, cost: 2, description: "Small talk, ordering food and travel phrases." }, [at(1, 17), at(3, 12)], [19, 4]);
  addOffer({ title: "UI Design in Figma", mentorId: "m4", category: "Design", level: "Beginner", duration: 60, cost: 3, description: "Layouts, spacing and colour basics in Figma." }, [at(2, 11), at(5, 14), at(6, 10)], [28, 6]);
  addOffer({ title: "Guitar Chords for Beginners", mentorId: "m5", category: "Music", level: "Beginner", duration: 30, cost: 1, description: "Four open chords and a simple strumming pattern." }, [at(1, 18), at(4, 18)], [12, 3]);
  addOffer({ title: "Calculus: Limits and Derivatives", mentorId: "m6", category: "Math", level: "Advanced", duration: 60, cost: 5, description: "Limits, chain rule and exam-style questions." }, [at(2, 9), at(5, 11)], [27, 6]);
  addOffer({ title: "Essay Writing Clinic", mentorId: "m1", category: "Writing", level: "Intermediate", duration: 30, cost: 2, description: "Structure, thesis statements and proofreading." }, [at(2, 16), at(6, 13)], [17, 4]);
  addOffer({ title: "Intro to Data Science", mentorId: "m2", category: "Programming", level: "Intermediate", duration: 60, cost: 4, description: "Pandas basics and a small data cleaning task." }, [at(3, 10), at(6, 15)], [22, 5]);
  addOffer({ title: "French Pronunciation", mentorId: "m3", category: "Languages", level: "Beginner", duration: 30, cost: 1, description: "Nasal sounds, rhythm and reading aloud." }, [at(1, 9), at(4, 9)], [9, 2]);
  addOffer({ title: "Logo Design Sprint", mentorId: "m4", category: "Design", level: "Advanced", duration: 60, cost: 4, description: "Sketch to vector mark in one session." }, [at(3, 14), at(6, 11)], [24, 5]);
  addOffer({ title: "Music Theory Crash Course", mentorId: "m5", category: "Music", level: "Intermediate", duration: 60, cost: 3, description: "Scales, intervals and reading sheet music." }, [at(2, 13), at(5, 17)], [14, 3]);
  addOffer({ title: "Physics Problem Solving", mentorId: "m6", category: "Science", level: "Advanced", duration: 60, cost: 5, description: "Forces, energy and kinematics drills." }, [at(3, 9), at(6, 9)], [20, 4]);
  addOffer({ title: "Public Speaking Practice", mentorId: "m1", category: "Writing", level: "Beginner", duration: 30, cost: 2, description: "Pacing, slides and a mock talk with feedback." }, [at(1, 12), at(4, 12)], [11, 3]);
  addOffer({ title: "Japanese for Travel", mentorId: "m3", category: "Languages", level: "Beginner", duration: 30, cost: 2, description: "Greetings, directions and train tickets." }, [at(2, 14), at(5, 15)], [16, 4]);
  addOffer({ title: "Excel Power Tricks", mentorId: "m4", category: "Programming", level: "Intermediate", duration: 30, cost: 2, description: "Pivot tables, lookups and shortcuts." }, [at(2, 10), at(4, 15)], [13, 3]);

  const offer = (i) => st.offers[i];
  const addLedger = (memberId, type, amount, date, description, bookingId = null) => {
    st.ledger.push({ id: "L" + (st.ledger.length + 1), memberId, type, amount, date, description, bookingId });
  };
  const addBooking = ({ id, offerIdx, learnerId, slotId = null, start, cost, status = "Booked", refund = 0 }) => {
    const of = offer(offerIdx);
    st.bookings.push({
      id, offerId: of.id, learnerId, slotId, start: start || of.slots[0].start,
      cost, duration: of.duration, status, rating: null,
      createdAt: new Date(new Date(start || of.slots[0].start).getTime() - DAY).toISOString(),
    });
    addLedger(learnerId, "booking", -cost,
      new Date(new Date(start || of.slots[0].start).getTime() - DAY).toISOString(),
      `Booked “${of.title}”`, id);
    if (status === "Completed") {
      addLedger(of.mentorId, "earning", cost, start, `Taught “${of.title}”`, id);
    }
    if (status === "Cancelled" && refund > 0) {
      addLedger(learnerId, "refund", refund, new Date(new Date(start).getTime() - 6 * 3600000).toISOString(),
        `Refund for “${of.title}”`, id);
    }
    return st.bookings[st.bookings.length - 1];
  };

  // Fully booked offer (index 14 = Excel Power Tricks): both slots taken.
  offer(14).slots[0].bookingId = "SS-2001";
  offer(14).slots[1].bookingId = "SS-2002";
  addBooking({ id: "SS-2001", offerIdx: 14, learnerId: "m2", slotId: offer(14).slots[0].id, start: offer(14).slots[0].start, cost: 2 });
  addBooking({ id: "SS-2002", offerIdx: 14, learnerId: "m5", slotId: offer(14).slots[1].id, start: offer(14).slots[1].start, cost: 2 });

  // A finished session: m1 learned physics from m6, credits already paid to m6.
  addBooking({ id: "SS-2003", offerIdx: 11, learnerId: "m1", start: at(-2, 14), cost: 5, status: "Completed" });
  // An older finished session: m2 learned React from m1.
  addBooking({ id: "SS-2004", offerIdx: 0, learnerId: "m2", start: at(-3, 10), cost: 4, status: "Completed" });
  // m1 still has to teach this one: m6 booked Essay Writing Clinic (past start, so it can be completed).
  addBooking({ id: "SS-2005", offerIdx: 6, learnerId: "m6", start: at(-1, 16), cost: 2 });
  // A cancelled session with a 50% refund (cost 2 -> refund 1).
  addBooking({ id: "SS-2006", offerIdx: 2, learnerId: "m5", start: at(-5, 12), cost: 2, status: "Cancelled", refund: 1 });
  // A past session still waiting to be completed by m2 (Python offer).
  addBooking({ id: "SS-2007", offerIdx: 1, learnerId: "m3", start: at(-1, 10), cost: 2 });
  // m1 has one active booking so the wallet and My Sessions are not empty.
  offer(7).slots[0].bookingId = "SS-2008";
  addBooking({ id: "SS-2008", offerIdx: 7, learnerId: "m1", slotId: offer(7).slots[0].id, start: offer(7).slots[0].start, cost: 4 });

  return st;
}

/* ------------------------------------------------------------------ */
/* Domain queries                                                      */
/* ------------------------------------------------------------------ */
const memberById = (id) => state.members.find((m) => m.id === id);
const offerById = (id) => state.offers.find((o) => o.id === id);
const currentMember = () => memberById(state.currentMemberId);

// Balance = 10 starting credits + every ledger entry. Never stored.
function balanceOf(memberId) {
  const sum = state.ledger.filter((l) => l.memberId === memberId).reduce((a, l) => a + l.amount, 0);
  return START_CREDITS + sum;
}
const openSlots = (offer) => offer.slots.filter((s) => !s.bookingId && new Date(s.start) > new Date());
const avgRating = (offer) => (offer.ratingCount ? offer.ratingSum / offer.ratingCount : null);
const activeBookings = (memberId) => state.bookings.filter((b) => b.learnerId === memberId && b.status === "Booked");
const myBookings = () => state.bookings.filter((b) => b.learnerId === state.currentMemberId).sort((a, b) => new Date(b.start) - new Date(a.start));
const mentorBookings = () => state.bookings
  .filter((b) => offerById(b.offerId)?.mentorId === state.currentMemberId)
  .sort((a, b) => new Date(a.start) - new Date(b.start));

function newBookingId() {
  let id;
  do {
    id = "SS-" + state.nextBookingNo++;
  } while (state.bookings.some((b) => b.id === id));
  return id;
}

function addLedger(memberId, type, amount, description, bookingId) {
  state.ledger.push({
    id: "L" + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100),
    memberId, type, amount, date: nowISO(), description, bookingId: bookingId || null,
  });
}

/* ------------------------------------------------------------------ */
/* Actions (all validation happens here)                               */
/* ------------------------------------------------------------------ */
function bookSlot(offerId, slotId) {
  const offer = offerById(offerId);
  const me = currentMember();
  if (!offer) return { ok: false, msg: "This offer no longer exists." };

  if (offer.mentorId === me.id) return { ok: false, msg: "You cannot book your own offer." };

  const slot = offer.slots.find((s) => s.id === slotId);
  if (!slot) return { ok: false, msg: "That time slot does not exist." };
  if (slot.bookingId) return { ok: false, msg: "This slot is already booked by someone else. Pick another time." };
  if (new Date(slot.start) <= new Date()) return { ok: false, msg: "This slot is in the past. Pick a future time." };

  const balance = balanceOf(me.id);
  if (balance < offer.cost) {
    return { ok: false, msg: `Not enough credits. This session costs ${offer.cost} and you have ${balance}.` };
  }

  const active = activeBookings(me.id);
  if (active.length >= ACTIVE_LIMIT) {
    return { ok: false, msg: `Booking limit reached. You already have ${ACTIVE_LIMIT} active bookings. Cancel or complete one first.` };
  }

  const start = new Date(slot.start).getTime();
  const end = start + offer.duration * 60000;
  const clash = active.find((b) => {
    const s = new Date(b.start).getTime();
    const e = s + b.duration * 60000;
    return start < e && end > s;
  });
  if (clash) {
    const other = offerById(clash.offerId);
    return { ok: false, msg: `Time clash: you already have “${other ? other.title : "a session"}” at ${fmtDateTime(clash.start)}.` };
  }

  const id = newBookingId();
  slot.bookingId = id;
  state.bookings.push({
    id, offerId, learnerId: me.id, slotId, start: slot.start, cost: offer.cost,
    duration: offer.duration, status: "Booked", rating: null, createdAt: nowISO(),
  });
  addLedger(me.id, "booking", -offer.cost, `Booked “${offer.title}”`, id);
  save();
  return { ok: true, id, msg: `Booked! Your booking ID is ${id}.` };
}

function cancelBooking(bookingId) {
  const b = state.bookings.find((x) => x.id === bookingId);
  if (!b) return { ok: false, msg: "Booking not found." };
  if (b.learnerId !== state.currentMemberId) return { ok: false, msg: "This is not your booking." };
  if (b.status === "Completed") return { ok: false, msg: "A completed session cannot be cancelled." };
  if (b.status === "Cancelled") return { ok: false, msg: "This session is already cancelled." };
  if (new Date(b.start) <= new Date()) {
    return { ok: false, msg: "This session has already started, so it cannot be cancelled." };
  }

  const hours = hoursUntil(b.start);
  const refund = hours >= 2 ? b.cost : Math.floor(b.cost / 2);
  b.status = "Cancelled";

  const offer = offerById(b.offerId);
  const slot = offer?.slots.find((s) => s.id === b.slotId);
  if (slot) slot.bookingId = null; // slot becomes available again

  if (refund > 0) {
    const label = hours >= 2 ? "Full refund" : "50% refund (rounded down)";
    addLedger(b.learnerId, "refund", refund, `${label} for “${offer ? offer.title : "session"}”`, b.id);
  }
  save();
  return {
    ok: true,
    msg: refund > 0
      ? `Session cancelled. Refund: ${refund} credit${refund === 1 ? "" : "s"} (${hours >= 2 ? "full refund" : "50% refund"}). Slot is open again.`
      : "Session cancelled. No refund is due (50% of 1 credit rounds down to 0). Slot is open again.",
  };
}

function completeBooking(bookingId) {
  const b = state.bookings.find((x) => x.id === bookingId);
  if (!b) return { ok: false, msg: "Booking not found." };
  const offer = offerById(b.offerId);
  if (!offer) return { ok: false, msg: "Offer not found." };
  if (offer.mentorId !== state.currentMemberId) return { ok: false, msg: "Only the mentor can complete this session." };
  if (b.status === "Cancelled") return { ok: false, msg: "A cancelled session cannot be completed." };
  if (b.status === "Completed") return { ok: false, msg: "This session is already completed." };
  if (new Date(b.start) > new Date()) {
    return { ok: false, msg: `You can complete this session only after it starts (${fmtDateTime(b.start)}).` };
  }

  b.status = "Completed";
  addLedger(offer.mentorId, "earning", b.cost, `Taught “${offer.title}”`, b.id);
  save();
  return { ok: true, msg: `Session completed. ${b.cost} credit${b.cost === 1 ? "" : "s"} added to your wallet.` };
}

function rateBooking(bookingId, value) {
  const b = state.bookings.find((x) => x.id === bookingId);
  const score = Number(value);
  if (!b) return { ok: false, msg: "Booking not found." };
  if (b.learnerId !== state.currentMemberId) return { ok: false, msg: "Only the learner can rate this session." };
  if (b.status !== "Completed") return { ok: false, msg: "You can rate a session only after it is completed." };
  if (b.rating) return { ok: false, msg: `You already rated this session (${b.rating}/5).` };
  if (!Number.isInteger(score) || score < 1 || score > 5) return { ok: false, msg: "Choose a rating from 1 to 5." };

  b.rating = score;
  const offer = offerById(b.offerId);
  if (offer) {
    offer.ratingSum += score;
    offer.ratingCount += 1;
  }
  save();
  return { ok: true, msg: `Thanks! You rated this session ${score}/5.` };
}

function createOffer(form) {
  const title = form.title.trim();
  const category = form.category;
  const level = form.level;
  const duration = Number(form.duration);
  const cost = Number(form.cost);
  const slotValues = form.slots.filter((s) => s);

  if (title.length < 3) return { ok: false, msg: "Add a title with at least 3 characters." };
  if (title.length > 80) return { ok: false, msg: "Keep the title under 80 characters." };
  if (!CATEGORIES.includes(category)) return { ok: false, msg: "Choose a category." };
  if (!LEVELS.includes(level)) return { ok: false, msg: "Choose a level." };
  if (![30, 60].includes(duration)) return { ok: false, msg: "Duration must be 30 or 60 minutes." };
  if (!Number.isInteger(cost) || cost < 1 || cost > 5) return { ok: false, msg: "Credit cost must be a whole number from 1 to 5." };
  if (slotValues.length === 0) return { ok: false, msg: "Add at least one time slot." };

  const times = [];
  for (const v of slotValues) {
    const d = new Date(v);
    if (isNaN(d.getTime())) return { ok: false, msg: "One time slot is not a valid date and time." };
    if (d.getTime() <= Date.now()) return { ok: false, msg: "Every time slot must be in the future." };
    times.push(d.toISOString());
  }

  const offer = {
    id: "o" + (Date.now().toString(36)),
    title, mentorId: state.currentMemberId, category, level, duration, cost,
    description: form.description.trim(),
    slots: times.map((t, i) => ({ id: "", start: t, bookingId: null })),
    ratingSum: 0, ratingCount: 0,
  };
  offer.slots.forEach((s, i) => (s.id = offer.id + "-s" + (i + 1)));
  state.offers.unshift(offer);
  save();
  return { ok: true, msg: `Offer “${title}” published with ${times.length} time slot${times.length === 1 ? "" : "s"}.` };
}

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */
function toast(msg, type = "") {
  const box = $("#toasts");
  while (box.children.length >= 3) box.firstElementChild.remove();
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.textContent = msg;
  el.title = "Click to dismiss";
  el.addEventListener("click", () => el.remove());
  box.appendChild(el);
  setTimeout(() => el.remove(), 4600);
}

function ratingHTML(offer) {
  const avg = avgRating(offer);
  if (avg === null) return `<span class="rating"><span class="star">☆</span> New <small>(no ratings)</small></span>`;
  return `<span class="rating"><span class="star">★</span> ${avg.toFixed(1)} <small>(${offer.ratingCount})</small></span>`;
}

function emptyState(title, text) {
  return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;
}

function refreshChrome() {
  const me = currentMember();
  const credits = balanceOf(me.id);
  document.querySelectorAll("#roll-number, #roll-number-foot, .js-roll").forEach((el) => {
    el.textContent = ROLL_NUMBER;
  });
  $("#header-balance").textContent = `${credits} credit${credits === 1 ? "" : "s"}`;
  const avatar = $("#member-avatar");
  avatar.textContent = me.initials;
  avatar.title = me.name;
  $("#sessions-count").textContent = String(
    myBookings().filter((b) => b.status === "Booked").length || ""
  );
  document.querySelectorAll(".tab").forEach((t) => {
    t.setAttribute("aria-selected", String(t.dataset.tab === view));
  });
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */
let filters = { q: "", category: "", level: "", sort: "rating" };

function renderMarketplace() {
  const me = currentMember();
  let list = state.offers.slice();

  const q = filters.q.trim().toLowerCase();
  if (q) {
    list = list.filter((o) =>
      o.title.toLowerCase().includes(q) || (memberById(o.mentorId)?.name || "").toLowerCase().includes(q)
    );
  }
  if (filters.category) list = list.filter((o) => o.category === filters.category);
  if (filters.level) list = list.filter((o) => o.level === filters.level);

  const sorters = {
    rating: (a, b) => (avgRating(b) ?? -1) - (avgRating(a) ?? -1),
    cost_asc: (a, b) => a.cost - b.cost,
    cost_desc: (a, b) => b.cost - a.cost,
    title: (a, b) => a.title.localeCompare(b.title),
  };
  list.sort(sorters[filters.sort] || sorters.rating);

  const cards = list.map((o) => {
    const open = openSlots(o);
    const full = open.length === 0;
    const mine = o.mentorId === me.id;
    const mentor = memberById(o.mentorId);
    return `
      <article class="offer-card ${full ? "is-full" : ""}">
        <div class="offer-top">
          <span class="cat-icon" aria-hidden="true">${CATEGORY_ICON[o.category] || "\u{1F4DA}"}</span>
          <div class="offer-head-text">
            <h3>${esc(o.title)}</h3>
            <p class="mentor-line">
              <span class="mini-avatar">${esc(mentor?.initials || "?")}</span>
              ${esc(mentor?.name || "Unknown")}${mine ? " (you)" : ""}
            </p>
          </div>
          <span class="badge credits">${o.cost} cr</span>
        </div>
        <div class="badges">
          <span class="badge">${esc(o.category)}</span>
          <span class="badge level-${esc(o.level)}">${esc(o.level)}</span>
          <span class="badge">${esc(fmtDuration(o.duration))}</span>
          ${full ? '<span class="badge full">Fully Booked</span>' : ""}
        </div>
        ${o.description ? `<p class="sub">${esc(o.description)}</p>` : ""}
        <div class="offer-meta">
          ${ratingHTML(o)}
          <span class="slot-note ${full ? "none" : ""}">${full ? "No open slots" : `${open.length} open slot${open.length === 1 ? "" : "s"}`}</span>
        </div>
        <div class="offer-foot">
          <button class="btn btn-sm ${full || mine ? "btn-ghost" : ""}" data-action="open-offer" data-id="${o.id}" ${full || mine ? "disabled" : ""}>
            ${mine ? "Your offer" : full ? "Fully booked" : "Book a slot"}
          </button>
        </div>
      </article>`;
  }).join("");

  const openOfferCount = state.offers.filter((o) => openSlots(o).length > 0).length;
  const activeCount = activeBookings(me.id).length;
  const taught = state.bookings.filter((b) =>
    b.status === "Completed" && offerById(b.offerId)?.mentorId === me.id).length;
  const learned = myBookings().filter((b) => b.status === "Completed").length;

  const activeChips = [];
  if (filters.q.trim()) activeChips.push({ key: "q", label: `Search: ${filters.q.trim()}` });
  if (filters.category) activeChips.push({ key: "category", label: filters.category });
  if (filters.level) activeChips.push({ key: "level", label: filters.level });

  $("#view").innerHTML = `
    <section class="hero">
      <div class="hero-top">
        <span class="eyebrow">Peer skill exchange · time credits</span>
        <span class="hero-roll">Roll No <strong class="js-roll">${esc(ROLL_NUMBER)}</strong></span>
      </div>
      <h2>Teach one hour. Learn one hour.</h2>
      <p>Every student starts with 10 credits. Teach to earn more, then spend them on a new skill.
        All bookings, refunds and earnings are tracked for you.</p>
      <div class="hero-progress">
        <div class="progress-label"><span>Active bookings</span><strong>${activeCount} of ${ACTIVE_LIMIT}</strong></div>
        <div class="progress"><span style="width:${Math.round((activeCount / ACTIVE_LIMIT) * 100)}%"></span></div>
      </div>
      <div class="hero-stats">
        <div class="stat"><span class="stat-num">${balanceOf(me.id)}</span><span class="stat-label">Your credits</span></div>
        <div class="stat"><span class="stat-num">${openOfferCount}</span><span class="stat-label">Open offers</span></div>
        <div class="stat"><span class="stat-num">${taught}</span><span class="stat-label">Taught</span></div>
        <div class="stat"><span class="stat-num">${learned}</span><span class="stat-label">Learned</span></div>
      </div>
    </section>

    <div class="section-head">
      <div>
        <span class="eyebrow-line">Explore</span>
        <h2>Skill marketplace</h2>
        <p>${state.offers.length} offers from ${state.members.length} members. Search, filter and book in a few clicks.</p>
      </div>
      <span class="count-badge">${list.length} of ${state.offers.length} offers</span>
    </div>

    <div class="toolbar">
      <div class="field">
        <label for="f-q">Search</label>
        <input id="f-q" type="search" placeholder="Skill or mentor name" value="${esc(filters.q)}" />
      </div>
      <div class="field">
        <label for="f-cat">Category</label>
        <select id="f-cat">
          <option value="">All categories</option>
          ${CATEGORIES.map((c) => `<option value="${c}" ${filters.category === c ? "selected" : ""}>${c}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="f-level">Level</label>
        <select id="f-level">
          <option value="">All levels</option>
          ${LEVELS.map((l) => `<option value="${l}" ${filters.level === l ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="f-sort">Sort by</label>
        <select id="f-sort">
          <option value="rating" ${filters.sort === "rating" ? "selected" : ""}>Rating: high to low</option>
          <option value="cost_asc" ${filters.sort === "cost_asc" ? "selected" : ""}>Credits: low to high</option>
          <option value="cost_desc" ${filters.sort === "cost_desc" ? "selected" : ""}>Credits: high to low</option>
          <option value="title" ${filters.sort === "title" ? "selected" : ""}>Title: A to Z</option>
        </select>
      </div>
      <span class="count">${list.length} shown</span>
    </div>

    <div class="chips" id="chips" ${activeChips.length ? "" : "hidden"}>
      ${activeChips.map((c) => `<span class="chip">${esc(c.label)}<button data-clear-filter="${c.key}" aria-label="Remove filter ${esc(c.label)}">×</button></span>`).join("")}
      <button class="chip-clear" data-clear-filter="all">Clear all</button>
    </div>

    ${list.length ? `<div class="offer-grid">${cards}</div>`
      : emptyState("No offers match", "Try another word, or remove a filter to see all offers.")}
  `;

  $("#f-q").addEventListener("input", (e) => {
    filters.q = e.target.value;
    const pos = e.target.selectionStart;
    renderMarketplace();
    const input = $("#f-q");
    input.focus();
    input.setSelectionRange(pos, pos);
  });
  const keep = (e) => { e.target.blur(); };
  $("#f-cat").addEventListener("change", (e) => { filters.category = e.target.value; keep(e); renderMarketplace(); });
  $("#f-level").addEventListener("change", (e) => { filters.level = e.target.value; keep(e); renderMarketplace(); });
  $("#f-sort").addEventListener("change", (e) => { filters.sort = e.target.value; keep(e); renderMarketplace(); });
  $("#chips").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-clear-filter]");
    if (!btn) return;
    const key = btn.dataset.clearFilter;
    if (key === "all") filters = { q: "", category: "", level: "", sort: filters.sort };
    else filters[key] = "";
    renderMarketplace();
  });
}

function renderWallet() {
  const me = currentMember();
  const entries = state.ledger
    .filter((l) => l.memberId === me.id)
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  const rows = entries.map((l) => {
    const booking = l.bookingId ? state.bookings.find((b) => b.id === l.bookingId) : null;
    const offer = booking ? offerById(booking.offerId) : null;
    return `<tr>
      <td>${esc(fmtDate(l.date))}</td>
      <td><span class="status ${l.type === "earning" ? "Completed" : l.type === "refund" ? "Booked" : "Cancelled"}">${esc(l.type)}</span></td>
      <td>${esc(l.description)}${offer ? `<div class="sub">${esc(offer.title)}</div>` : ""}</td>
      <td class="mono">${esc(l.bookingId || "—")}</td>
      <td class="num ${l.amount >= 0 ? "amount-pos" : "amount-neg"}">${l.amount > 0 ? "+" : ""}${l.amount}</td>
    </tr>`;
  }).join("");

  const earned = entries.filter((l) => l.type === "earning").reduce((a, l) => a + l.amount, 0);
  const spent = entries.filter((l) => l.type === "booking").reduce((a, l) => a + Math.abs(l.amount), 0);
  const refunded = entries.filter((l) => l.type === "refund").reduce((a, l) => a + l.amount, 0);
  const balance = balanceOf(me.id);
  const ledgerSum = entries.reduce((a, l) => a + l.amount, 0);

  $("#view").innerHTML = `
    <div class="section-head">
      <div>
        <span class="eyebrow-line">Wallet</span>
        <h2>Credit wallet</h2>
        <p>${esc(me.name)} · the balance is exactly 10 starting credits plus every entry below.</p>
      </div>
      <span class="count-badge">${balance} credits available</span>
    </div>

    <div class="wallet-top">
      <div class="balance-card">
        <span class="label">Current balance</span>
        <span class="amount" id="balance-amount">${balance}</span>
        <span class="note">credits · ${entries.length} transaction${entries.length === 1 ? "" : "s"}</span>
        <span class="note">10 starting + ${ledgerSum >= 0 ? "+" : ""}${ledgerSum} from the ledger = ${balance}</span>
      </div>
      <div class="card" style="display:flex;flex-direction:column;gap:12px;justify-content:center">
        <div class="tiles">
          <div class="tile">
            <div class="t-label">Earned by teaching</div>
            <div class="t-value amount-pos">+${earned}</div>
          </div>
          <div class="tile">
            <div class="t-label">Spent on sessions</div>
            <div class="t-value amount-neg">−${spent}</div>
          </div>
          <div class="tile">
            <div class="t-label">Refunds</div>
            <div class="t-value" style="color:var(--brand-dark)">+${refunded}</div>
          </div>
        </div>
        <p class="sub">Cancel at least 2 hours before the start for a full refund. Under 2 hours you get half back, rounded down.</p>
      </div>
    </div>

    <div class="card ledger-card">
      <div class="ledger-head">
        <h3>Transaction history</h3>
        <button class="btn btn-ghost btn-sm" data-action="export-csv">Export CSV</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Type</th><th>Detail</th><th>Booking</th><th class="num">Credits</th></tr></thead>
          <tbody>
            ${rows || `<tr><td colspan="5"><div class="sub">No transactions yet. Book a session to see the first entry.</div></td></tr>`}
            <tr>
              <td>—</td><td><span class="status Booked">starting</span></td>
              <td>New member welcome credits</td><td class="mono">—</td>
              <td class="num amount-pos">+${START_CREDITS}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}

let sessionFilter = "all";

function renderSessions() {
  const me = currentMember();
  const all = myBookings();
  const counts = { all: all.length, Booked: 0, Completed: 0, Cancelled: 0 };
  all.forEach((b) => { counts[b.status] += 1; });
  const list = sessionFilter === "all" ? all : all.filter((b) => b.status === sessionFilter);

  const next = all
    .filter((b) => b.status === "Booked" && new Date(b.start) > new Date())
    .sort((a, b) => new Date(a.start) - new Date(b.start))[0];

  const cards = list.map((b) => {
    const offer = offerById(b.offerId);
    const mentor = offer ? memberById(offer.mentorId) : null;
    const canCancel = b.status === "Booked" && new Date(b.start) > new Date();
    const hours = hoursUntil(b.start);
    const refundPreview = hours >= 2 ? b.cost : Math.floor(b.cost / 2);
    const canRate = b.status === "Completed" && !b.rating;

    return `
      <div class="session-card status-${b.status}">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h3>${esc(offer ? offer.title : "Removed offer")}</h3>
            <span class="status ${b.status}">${b.status}</span>
            ${b.rating ? `<span class="rating"><span class="star">★</span> ${b.rating}/5</span>` : ""}
          </div>
          <div class="session-meta">
            <span class="mono">${esc(b.id)}</span>
            <span>Mentor: ${esc(mentor?.name || "—")}</span>
            <span>${esc(fmtDateTime(b.start))} · ${esc(fmtDuration(b.duration))}</span>
            <span>${b.cost} credit${b.cost === 1 ? "" : "s"}</span>
          </div>
        </div>
        <div class="session-actions">
          ${canCancel ? `<button class="btn btn-danger btn-sm" data-action="cancel" data-id="${b.id}">Cancel · refund ${refundPreview}</button>` : ""}
          ${b.status === "Booked" && !canCancel ? `<span class="sub">Already started — cannot cancel</span>` : ""}
          ${canRate ? `
            <div class="rate-box">
              <label class="sub" for="rate-${b.id}">Rate</label>
              <select id="rate-${b.id}" data-rate="${b.id}" aria-label="Rating for ${esc(b.id)}">
                <option value="">—</option>
                ${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n}</option>`).join("")}
              </select>
              <button class="btn btn-soft btn-sm" data-action="rate" data-id="${b.id}">Send</button>
            </div>` : ""}
        </div>
      </div>`;
  }).join("");

  const emptyText = {
    all: "Book a slot in the marketplace and it will show up here.",
    Booked: "You have no active bookings. Book one from the marketplace.",
    Completed: "No completed sessions yet. A mentor marks a session completed after it starts.",
    Cancelled: "No cancelled sessions.",
  };

  $("#view").innerHTML = `
    <div class="section-head">
      <div>
        <span class="eyebrow-line">Schedule</span>
        <h2>My sessions</h2>
        <p>${esc(me.name)} · ${activeBookings(me.id).length} of ${ACTIVE_LIMIT} active bookings used.</p>
      </div>
      <button class="btn btn-soft btn-sm" data-tab-jump="market">Find a session</button>
    </div>

    ${next ? (() => {
      const nextOffer = offerById(next.offerId);
      const nextMentor = nextOffer ? memberById(nextOffer.mentorId) : null;
      const hours = hoursUntil(next.start);
      const when = hours < 1 ? "in less than 1 hour" : hours < 24 ? `in ${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}` : `in ${Math.round(hours / 24)} day${Math.round(hours / 24) === 1 ? "" : "s"}`;
      return `<div class="up-next">
        <div class="cal"><span class="d">${new Date(next.start).getDate()}</span><span class="m">${new Date(next.start).toLocaleString(undefined, { month: "short" })}</span></div>
        <div>
          <div class="what">${esc(nextOffer ? nextOffer.title : "Session")}</div>
          <div class="meta">with ${esc(nextMentor?.name || "—")} · ${esc(fmtDateTime(next.start))} · ${next.cost} credit${next.cost === 1 ? "" : "s"}</div>
        </div>
        <div class="when">
          <div class="label">Up next</div>
          <div class="clock">${esc(when)}</div>
        </div>
      </div>`;
    })() : ""}

    <div class="session-filters">
      ${["all", "Booked", "Completed", "Cancelled"].map((k) => `
        <button class="pill" data-session-filter="${k}" aria-pressed="${sessionFilter === k}">
          ${k === "all" ? "All" : k}<span>${counts[k]}</span>
        </button>`).join("")}
    </div>

    ${list.length ? `<div class="session-list">${cards}</div>`
      : emptyState(sessionFilter === "all" ? "No sessions yet" : `No ${sessionFilter.toLowerCase()} sessions`, emptyText[sessionFilter])}

    <div class="hint" style="margin-top:14px">
      Refunds: full at least 2 hours before the start, half (rounded down) after that. A cancelled slot opens again.
      You can rate a session once, and only after the mentor marks it completed.
    </div>
  `;
}

function renderMentor() {
  const me = currentMember();
  const myOffers = state.offers.filter((o) => o.mentorId === me.id);
  const bookings = mentorBookings();

  const offerItems = myOffers.length ? myOffers.map((o) => {
    const open = openSlots(o);
    const paid = bookings.filter((b) => b.offerId === o.id && b.status === "Completed").length;
    return `<div class="mini-item">
      <div>
        <h4>${esc(o.title)}</h4>
        <div class="sub">${esc(o.category)} · ${esc(o.level)} · ${esc(fmtDuration(o.duration))} · ${o.cost} cr ·
          ${open.length} open slot${open.length === 1 ? "" : "s"} · ${paid} completed</div>
      </div>
      ${ratingHTML(o)}
    </div>`;
  }).join("") : emptyState("No offers yet", "Publish your first offer with the form above.");

  const rows = bookings.map((b) => {
    const offer = offerById(b.offerId);
    const learner = memberById(b.learnerId);
    const started = new Date(b.start) <= new Date();
    const canComplete = b.status === "Booked" && started;
    return `<tr>
      <td class="mono">${esc(b.id)}</td>
      <td>${esc(offer ? offer.title : "—")}<div class="sub">${esc(learner?.name || "—")}</div></td>
      <td>${esc(fmtDateTime(b.start))}</td>
      <td class="num">${b.cost}</td>
      <td><span class="status ${b.status}">${b.status}</span></td>
      <td class="num">
        ${canComplete ? `<button class="btn btn-success btn-sm" data-action="complete" data-id="${b.id}">Mark completed</button>`
          : b.status === "Booked" ? `<span class="sub">After start</span>`
          : `<span class="sub">—</span>`}
      </td>
    </tr>`;
  }).join("");

  $("#view").innerHTML = `
    <div class="section-head">
      <div>
        <h2>Mentor desk</h2>
        <p>${esc(me.name)} · you earn credits only when you mark a session completed.</p>
      </div>
    </div>

    <div class="mentor-grid">
      <section class="card">
        <div class="card-head">
          <div>
            <h3>Create a new offer</h3>
            <p>Students book one time slot each. You earn credits when you complete the session.</p>
          </div>
        </div>
        <form id="offer-form" novalidate>
          <div class="form-grid">
            <div class="field span-2">
              <label for="o-title">Title</label>
              <input id="o-title" name="title" placeholder="e.g. Intro to Photoshop" />
            </div>
            <div class="field">
              <label for="o-category">Category</label>
              <select id="o-category" name="category">
                ${CATEGORIES.map((c) => `<option>${c}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label for="o-level">Level</label>
              <select id="o-level" name="level">
                ${LEVELS.map((l) => `<option ${l === "Beginner" ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label for="o-duration">Duration</label>
              <select id="o-duration" name="duration">
                <option value="30">30 minutes</option>
                <option value="60" selected>60 minutes</option>
              </select>
            </div>
            <div class="field">
              <label for="o-cost">Credit cost (1–5)</label>
              <input id="o-cost" name="cost" type="number" min="1" max="5" step="1" value="2" />
              <span class="form-note">1 = quick help, 5 = deep session</span>
            </div>
            <div class="field span-2">
              <label for="o-desc">Short description (optional)</label>
              <input id="o-desc" name="description" placeholder="What will you cover?" />
            </div>
            <div class="field span-2">
              <label>Time slots (at least one, in the future)</label>
              <span class="form-note">Add every time you can teach. Each slot holds one learner.</span>
              <div class="slot-rows" id="slot-rows"></div>
              <button type="button" class="btn btn-ghost btn-sm" id="add-slot" style="margin-top:8px">+ Add another slot</button>
            </div>
          </div>
          <p class="form-error" id="offer-error"></p>
          <button class="btn btn-block" type="submit">Publish offer</button>
        </form>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>Bookings on your offers</h3>
            <p>Earliest first. Mark a session completed only after it starts.</p>
          </div>
          <span class="count-badge">${bookings.length}</span>
        </div>
        ${bookings.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Booking</th><th>Skill / learner</th><th>Start</th><th class="num">Credits</th><th>Status</th><th class="num">Action</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>` : emptyState("No bookings yet", "When someone books your offer it appears here, earliest first.")}
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="card-head">
        <div>
          <h3>Your offers</h3>
          <p>Open slots and the rating students gave you.</p>
        </div>
        <span class="count-badge">${myOffers.length}</span>
      </div>
      <div class="mini-list">${offerItems}</div>
    </section>
  `;

  // Slot rows
  const rowsBox = $("#slot-rows");
  const addRow = (value) => {
    const div = document.createElement("div");
    div.className = "slot-row";
    div.innerHTML = `<input type="datetime-local" class="slot-input" value="${value}" />
      <button type="button" class="btn btn-ghost btn-sm" data-remove-slot>Remove</button>`;
    rowsBox.appendChild(div);
  };
  const localValue = (d) => {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const tomorrow = new Date(Date.now() + DAY);
  tomorrow.setHours(10, 0, 0, 0);
  addRow(localValue(tomorrow));

  $("#add-slot").addEventListener("click", () => addRow(""));
  rowsBox.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-slot]");
    if (!btn) return;
    if (rowsBox.children.length === 1) {
      toast("Keep at least one time slot row.", "error");
      return;
    }
    btn.closest(".slot-row").remove();
  });

  $("#offer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = {
      title: $("#o-title").value,
      category: $("#o-category").value,
      level: $("#o-level").value,
      duration: $("#o-duration").value,
      cost: $("#o-cost").value,
      description: $("#o-desc").value,
      slots: Array.from(document.querySelectorAll(".slot-input")).map((i) => i.value),
    };
    const result = createOffer(form);
    $("#offer-error").textContent = result.ok ? "" : result.msg;
    if (result.ok) {
      toast(result.msg, "success");
      render();
    } else {
      toast(result.msg, "error");
    }
  });
}

/* ------------------------------------------------------------------ */
/* Offer modal                                                         */
/* ------------------------------------------------------------------ */
function openOfferModal(offerId) {
  const offer = offerById(offerId);
  if (!offer) return;
  const slots = openSlots(offer).sort((a, b) => new Date(a.start) - new Date(b.start));
  const mentor = memberById(offer.mentorId);

  $("#modal-body").innerHTML = `
    <h3 id="modal-title" style="font-size:1.15rem;padding-right:20px">${esc(offer.title)}</h3>
    <p class="sub" style="margin-top:4px">with ${esc(mentor?.name || "—")} · ${esc(offer.category)} · ${esc(offer.level)} ·
      ${esc(fmtDuration(offer.duration))} · <strong>${offer.cost} credit${offer.cost === 1 ? "" : "s"}</strong></p>
    ${offer.description ? `<p class="sub" style="margin-top:6px">${esc(offer.description)}</p>` : ""}
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">
      ${ratingHTML(offer)}
      <span class="sub">Your balance: <strong>${balanceOf(state.currentMemberId)}</strong> credits</span>
    </div>
    <p class="form-error" id="book-error" style="min-height:0;margin-top:6px"></p>
    <div class="slot-list">
      ${slots.length ? slots.map((s) => `
        <button class="slot-pick" data-action="book" data-offer="${offer.id}" data-slot="${s.id}">
          <span>${esc(fmtDateTime(s.start))}</span>
          <span class="go">Book · ${offer.cost} cr</span>
        </button>`).join("")
        : `<div class="empty"><h3>Fully Booked</h3><p>Every time slot is taken. Check back later.</p></div>`}
    </div>
    <p class="sub">Booking takes the credits now. If you cancel at least 2 hours before the start you get a full refund.</p>
  `;
  $("#modal").hidden = false;
}

function openReceipt(result, offerId) {
  const offer = offerById(offerId);
  $("#modal-body").innerHTML = `
    <h3 id="modal-title" style="font-size:1.15rem">Booking confirmed</h3>
    <div class="receipt">
      <p class="sub">Your booking ID</p>
      <p class="id" id="receipt-id">${esc(result.id)}</p>
      <p style="margin-top:8px">${esc(offer ? offer.title : "")}</p>
      <p class="sub">${esc(result.msg)}</p>
    </div>
    <p class="sub" style="margin-top:12px">Credits were taken from your wallet and the ledger shows the entry.
      Cancel from “My Sessions” if you change your mind.</p>
    <div style="display:flex;gap:8px;margin-top:14px">
      <button class="btn btn-soft" data-action="goto" data-tab="sessions">Go to My Sessions</button>
      <button class="btn btn-ghost" data-action="modal-close">Close</button>
    </div>
  `;
  $("#modal").hidden = false;
}

/* ------------------------------------------------------------------ */
/* Render + events                                                     */
/* ------------------------------------------------------------------ */
function render() {
  const memberSelect = $("#member-select");
  const options = state.members.map((m) =>
    `<option value="${m.id}" ${m.id === state.currentMemberId ? "selected" : ""}>${esc(m.name)}</option>`
  ).join("");
  if (memberSelect.innerHTML !== options) memberSelect.innerHTML = options;
  memberSelect.value = state.currentMemberId;

  refreshChrome();
  if (view === "market") renderMarketplace();
  else if (view === "wallet") renderWallet();
  else if (view === "sessions") renderSessions();
  else renderMentor();
}

function setView(next) {
  view = next;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function exportCSV() {
  const me = currentMember();
  const entries = state.ledger.filter((l) => l.memberId === me.id)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const lines = [["date", "type", "detail", "booking_id", "credits"]];
  lines.push(["", "starting", "New member welcome credits", "", String(START_CREDITS)]);
  entries.forEach((l) => lines.push([
    new Date(l.date).toISOString(), l.type, l.description.replace(/"/g, "'"), l.bookingId || "", String(l.amount),
  ]));
  lines.push(["", "", "BALANCE", "", String(balanceOf(me.id))]);
  const csv = lines.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `skillswap-ledger-${me.name.replace(/\s+/g, "-").toLowerCase()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast("Ledger exported as CSV.", "success");
}

document.addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (tab) { setView(tab.dataset.tab); return; }

  const pill = e.target.closest("[data-session-filter]");
  if (pill) { sessionFilter = pill.dataset.sessionFilter; renderSessions(); return; }

  const jump = e.target.closest("[data-tab-jump]");
  if (jump) { setView(jump.dataset.tabJump); return; }

  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;

  if (action === "open-offer") {
    openOfferModal(el.dataset.id);
  } else if (action === "book") {
    const result = bookSlot(el.dataset.offer, el.dataset.slot);
    if (result.ok) {
      render();
      openReceipt(result, el.dataset.offer);
      toast(result.msg, "success");
    } else {
      const box = $("#book-error");
      if (box) box.textContent = result.msg;
      toast(result.msg, "error");
    }
  } else if (action === "cancel") {
    if (confirm("Cancel this session? The refund follows the 2-hour rule.")) {
      const result = cancelBooking(el.dataset.id);
      toast(result.msg, result.ok ? "success" : "error");
      if (result.ok) render();
    }
  } else if (action === "complete") {
    const result = completeBooking(el.dataset.id);
    toast(result.msg, result.ok ? "success" : "error");
    if (result.ok) render();
  } else if (action === "rate") {
    const select = document.querySelector(`[data-rate="${el.dataset.id}"]`);
    const result = rateBooking(el.dataset.id, select ? select.value : "");
    toast(result.msg, result.ok ? "success" : "error");
    if (result.ok) render();
  } else if (action === "modal-close") {
    $("#modal").hidden = true;
  } else if (action === "goto") {
    $("#modal").hidden = true;
    setView(el.dataset.tab);
  } else if (action === "reset") {
    if (confirm("Reset the demo? All bookings, ratings and offers you made will be removed.")) {
      state = seed();
      save();
      render();
      toast("Demo data restored.", "success");
    }
  } else if (action === "export-csv") {
    exportCSV();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#modal").hidden) $("#modal").hidden = true;
});

$("#modal").addEventListener("click", (e) => {
  if (e.target.id === "modal") $("#modal").hidden = true;
});

$("#member-select").addEventListener("change", (e) => {
  state.currentMemberId = e.target.value;
  save();
  render();
  const m = currentMember();
  toast(`Now acting as ${m.name} (${balanceOf(m.id)} credits).`);
});

/* Start */
state = load();
save();
render();
