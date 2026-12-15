import {
  AppNotification,
  AvailabilityDay,
  Booking,
  Conversation,
  Dispute,
  EvidencePhoto,
  HandoverStatus,
  Item,
  ItemDraft,
  ItemQuery,
  ItemStatus,
  Message,
  NotificationKind,
  Payment,
  PaymentMethod,
  Review,
  User,
  VerificationStatus,
} from '../types';
import { addDays, eachDay, overlaps, todayISO } from '../utils/date';
import { formatMoney } from '../utils/format';
import { computePrice, isValidDayRate, MIN_PRICE_PER_DAY } from '../utils/pricing';
import { CURRENT_USER, seedBookings, seedItemsResolved, USER_BY_ID, USERS } from './seed';

/**
 * In-memory data store used while the Firestore-backed API is being built.
 * Exposes the same async surface the screens will use against the real API so
 * that swapping the implementation is a single-file change.
 *
 * Booking statuses that reserve an item's calendar.
 */
const RESERVING_STATUSES: Booking['status'][] = [
  'requested', 'accepted', 'paid', 'active', 'returned', 'disputed',
];

const MAX_RENTAL_DAYS = 30;

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ---- state -----------------------------------------------------------------

let items: Item[] = seedItemsResolved();
let bookings: Booking[] = seedBookings();
/** itemId -> explicitly blocked YYYY-MM-DD dates (owner-managed). */
const blockedDates = new Map<string, Set<string>>();

// Week 7–9 collections -----------------------------------------------------------------
let payments: Payment[] = [];
let evidence: EvidencePhoto[] = [];
let reviews: Review[] = [];
let disputes: Dispute[] = [];
let conversations: Conversation[] = [];
let messages: Message[] = [];
/** In-app notification feed (PROJECT_PLAN §11.8). */
let notifications: AppNotification[] = [];
/** Admin-only, in-session verification decisions (demo; real backend pending). */
const userVerification = new Map<string, VerificationStatus>();

let idCounter = 2000;
const nextId = (prefix: string): string => `${prefix}_${(idCounter++).toString(36)}${Date.now().toString(36).slice(-3)}`;

/** Appends an in-app notification for a recipient (PROJECT_PLAN §11.8). */
const notify = (
  userId: string,
  kind: NotificationKind,
  title: string,
  body: string,
  bookingId?: string
): void => {
  notifications = [
    {
      id: nextId('ntf'),
      userId,
      kind,
      title,
      body,
      bookingId,
      read: false,
      createdAt: new Date().toISOString(),
    },
    ...notifications,
  ];
};

/** The signed-in account for local-only features (chat, reviews, disputes…). */
let activeUser: User = CURRENT_USER;

export const setActiveUser = (user: User | null): void => {
  activeUser = user ?? CURRENT_USER;
};

// Seed Week 7–9 state so payment / evidence / review / chat flows demo out of
// the box for every seeded account. Timestamps are relative to app start, so
// they never go stale.
const seedDemoState = (): void => {
  payments = [];
  evidence = [];
  reviews = [];
  disputes = [];
  conversations = [];
  messages = [];
  notifications = [];

  const nowMs = Date.now();
  const minutesAgo = (m: number) => new Date(nowMs - m * 60000).toISOString();

  const seedNotification = (
    userId: string,
    kind: NotificationKind,
    title: string,
    body: string,
    bookingId: string | undefined,
    ago: number,
    read = false
  ): void => {
    notifications.push({
      id: `ntf_${notifications.length + 1}`,
      userId,
      kind,
      title,
      body,
      bookingId,
      read,
      createdAt: minutesAgo(ago),
    });
  };

  // Payments + photo evidence for each seeded booking.
  for (const b of bookings) {
    if (['paid', 'active', 'returned', 'disputed'].includes(b.status)) {
      payments.push({
        id: `pay_${b.id}_rental`,
        bookingId: b.id,
        type: 'rental',
        amount: b.total,
        method: 'upi',
        status: 'succeeded',
        ref: `mock_txn_${b.id}`,
        createdAt: minutesAgo(400),
      });
    }
    // All returned bookings refund the deposit except bk_1009, which stays
    // pending so the "release deposit" flow can be demoed.
    if (b.status === 'returned' && b.id !== 'bk_1009') {
      payments.push({
        id: `pay_${b.id}_refund`,
        bookingId: b.id,
        type: 'refund',
        amount: b.deposit,
        method: 'upi',
        status: 'refunded',
        ref: `mock_refund_${b.id}`,
        createdAt: minutesAgo(380),
      });
    }
    if (['paid', 'active', 'returned', 'disputed'].includes(b.status)) {
      evidence.push({
        id: `ev_${b.id}_before`,
        bookingId: b.id,
        stage: 'before',
        uri: '',
        note: 'Item checked at pickup — condition matches listing.',
        capturedAt: minutesAgo(360),
        capturedBy: b.borrowerId,
      });
    }
    if (['returned', 'disputed'].includes(b.status)) {
      evidence.push({
        id: `ev_${b.id}_after`,
        bookingId: b.id,
        stage: 'after',
        uri: '',
        note: 'Returned in the same condition.',
        capturedAt: minutesAgo(350),
        capturedBy: b.borrowerId,
      });
    }
  }

  // Reviews on completed rentals. Devan's own reviews are left pending so he
  // can try the rating flow, while he still receives reviews from others.
  const reviewComments = [
    'Item was exactly as described and pickup was smooth.',
    'Great communication and returned on time. Would rent again.',
    'Well maintained and easy to coordinate.',
  ];
  let reviewIdx = 0;
  for (const b of bookings) {
    if (!['returned', 'disputed'].includes(b.status)) continue;
    const addReview = (fromId: string, toId: string) => {
      const from = USER_BY_ID[fromId] ?? CURRENT_USER;
      const rating = 5 - (reviewIdx % 2);
      const comment = reviewComments[reviewIdx % reviewComments.length];
      const id = `rv_${b.id}_${fromId}`;
      reviews.push({
        id,
        bookingId: b.id,
        itemId: b.itemId,
        fromUserId: fromId,
        fromUserName: from.name,
        toUserId: toId,
        rating,
        comment,
        createdAt: minutesAgo(340),
      });
      seedNotification(
        toId,
        'review-received',
        'New review',
        `${from.name} rated your ${b.itemTitle} rental ${rating}/5.`,
        b.id,
        330
      );
      reviewIdx += 1;
    };
    if (b.borrowerId !== 'u_devan') addReview(b.borrowerId, b.lenderId);
    if (b.lenderId !== 'u_devan') addReview(b.lenderId, b.borrowerId);
  }

  // Sample disputes for the Disputes screen and the admin console.
  disputes.push(
    {
      id: 'dsp_1001',
      bookingId: 'bk_1090',
      itemId: 'it_drafting',
      itemTitle: 'Drafting Toolkit (Compass + Scales)',
      filedBy: 'u_devan',
      filedByName: 'Devan D',
      reason: 'damage',
      description: 'One set square had a hairline crack. Photos were reviewed by the campus admin team.',
      status: 'resolved',
      resolution: 'Photos confirmed the crack was pre-existing; deposit released in full.',
      createdAt: minutesAgo(9000),
      resolvedAt: minutesAgo(8000),
    },
    {
      id: 'dsp_1002',
      bookingId: 'bk_1009',
      itemId: 'it_gown',
      itemTitle: 'Graduation Gown (Size L)',
      filedBy: 'u_priya',
      filedByName: 'Priya S.',
      reason: 'returned-late',
      description: 'Gown was returned two days after the agreed return date.',
      status: 'under-review',
      createdAt: minutesAgo(3000),
    }
  );

  // Conversations + messages for every seeded booking. Unread alternates
  // between borrower and lender so both sides see message badges.
  let convIdx = 0;
  for (const b of bookings) {
    const convId = `conv_${b.id}`;
    const borrowerText = `Hi! I've booked the ${b.itemTitle} for ${b.startDate}. Is pickup still okay?`;
    const lenderText = `Yes, the ${b.itemTitle} is ready. Let's meet at the pickup point.`;
    const lastFromBorrower = convIdx % 2 === 1;
    const messageAt1 = minutesAgo(30 * (convIdx + 1) + 20);
    const messageAt2 = minutesAgo(30 * (convIdx + 1));
    const first = lastFromBorrower
      ? { senderId: b.lenderId, text: lenderText }
      : { senderId: b.borrowerId, text: borrowerText };
    const second = lastFromBorrower
      ? { senderId: b.borrowerId, text: borrowerText }
      : { senderId: b.lenderId, text: lenderText };

    conversations.push({
      id: convId,
      bookingId: b.id,
      itemTitle: b.itemTitle,
      memberIds: [b.lenderId, b.borrowerId],
      memberNames: { [b.lenderId]: b.lenderName, [b.borrowerId]: b.borrowerName },
      lastMessageAt: messageAt2,
      unreadBy: {
        [b.borrowerId]: lastFromBorrower ? 0 : 1,
        [b.lenderId]: lastFromBorrower ? 1 : 0,
      },
    });
    messages.push(
      { id: `msg_${b.id}_1`, conversationId: convId, senderId: first.senderId, text: first.text, sentAt: messageAt1 },
      { id: `msg_${b.id}_2`, conversationId: convId, senderId: second.senderId, text: second.text, sentAt: messageAt2 }
    );
    const recipient = lastFromBorrower ? b.lenderId : b.borrowerId;
    const senderName = lastFromBorrower ? b.borrowerName : b.lenderName;
    seedNotification(
      recipient,
      'message',
      `New message from ${senderName}`,
      second.text,
      b.id,
      30 * (convIdx + 1)
    );
    convIdx += 1;
  }

  // Notification feed events for each booking lifecycle stage.
  bookings.forEach((b, i) => {
    const ago = 120 + i * 15;
    if (b.status === 'requested') {
      seedNotification(
        b.lenderId,
        'booking-requested',
        'New booking request',
        `${b.borrowerName} requested ${b.itemTitle} (${b.startDate} → ${b.endDate}).`,
        b.id,
        ago
      );
    } else if (b.status === 'accepted') {
      seedNotification(
        b.borrowerId,
        'request-decision',
        'Request accepted',
        `${b.lenderName} accepted your request for ${b.itemTitle}. Pay to confirm.`,
        b.id,
        ago
      );
    } else if (b.status === 'paid') {
      seedNotification(
        b.borrowerId,
        'payment',
        'Payment confirmed',
        `${formatMoney(b.total)} paid for ${b.itemTitle}.`,
        b.id,
        ago
      );
      seedNotification(
        b.borrowerId,
        'pickup-pending',
        'Pickup reminder',
        `Collect ${b.itemTitle} on ${b.startDate}.`,
        b.id,
        ago - 5
      );
      seedNotification(
        b.lenderId,
        'payment',
        'Payment received',
        `${b.borrowerName} paid ${formatMoney(b.total)} for ${b.itemTitle}.`,
        b.id,
        ago - 5
      );
    } else if (b.status === 'active') {
      seedNotification(
        b.borrowerId,
        'payment',
        'Payment confirmed',
        `${formatMoney(b.total)} paid for ${b.itemTitle}.`,
        b.id,
        ago
      );
      seedNotification(
        b.borrowerId,
        'return-pending',
        'Return reminder',
        `${b.itemTitle} is due back by ${b.endDate}. Capture after-photos before returning.`,
        b.id,
        ago - 5
      );
      seedNotification(
        b.lenderId,
        'payment',
        'Payment received',
        `${b.borrowerName} paid ${formatMoney(b.total)} for ${b.itemTitle}.`,
        b.id,
        ago - 5
      );
    } else if (b.status === 'returned') {
      seedNotification(
        b.borrowerId,
        'payment',
        'Payment confirmed',
        `${formatMoney(b.total)} paid for ${b.itemTitle}.`,
        b.id,
        ago
      );
      seedNotification(
        b.lenderId,
        'return-confirmation',
        'Return confirmed',
        `${b.borrowerName} returned ${b.itemTitle}. Return confirmed.`,
        b.id,
        ago - 5
      );
      if (b.id !== 'bk_1009') {
        seedNotification(
          b.borrowerId,
          'deposit-refunded',
          'Deposit refunded',
          `${formatMoney(b.deposit)} deposit refunded for ${b.itemTitle}.`,
          b.id,
          ago - 10
        );
      }
    }
  });

  // Mark a few of the oldest notifications as read so "unread" counts look real.
  const readIds = new Set(notifications.slice(0, 6).map((n) => n.id));
  notifications = notifications.map((n) => (readIds.has(n.id) ? { ...n, read: true } : n));
};

seedDemoState();

const delay = <T>(value: T, ms = 220): Promise<T> =>
  new Promise((resolve) => setTimeout(() => resolve(value), ms));

// ---- helpers ---------------------------------------------------------------

const reservingBookingsFor = (itemId: string): Booking[] =>
  bookings.filter((b) => b.itemId === itemId && RESERVING_STATUSES.includes(b.status));

const isRangeAvailable = (itemId: string, startISO: string, endISO: string): boolean => {
  const blocked = blockedDates.get(itemId);
  if (blocked) {
    for (const d of eachDay(startISO, endISO)) {
      if (blocked.has(d)) return false;
    }
  }
  return !reservingBookingsFor(itemId).some((b) =>
    overlaps(startISO, endISO, b.startDate, b.endDate)
  );
};

const matchesQuery = (item: Item, query: ItemQuery): boolean => {
  if (!query.includeDrafts && item.status !== 'published' && item.ownerId !== query.ownerId) {
    // Non-owners only ever see published listings.
    return false;
  }
  if (query.ownerId && item.ownerId !== query.ownerId) return false;
  if (query.category && query.category !== 'all' && item.category !== query.category) return false;
  if (query.location && item.location !== query.location) return false;
  if (query.q) {
    const needle = query.q.trim().toLowerCase();
    if (needle) {
      const haystack = `${item.title} ${item.description} ${item.location} ${item.category}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
  }
  return true;
};

// ---- API -------------------------------------------------------------------

export const localStore = {
  getCurrentUser: () => delay(activeUser),

  listItems: (query: ItemQuery = {}): Promise<Item[]> =>
    delay(
      items
        .filter((i) => matchesQuery(i, query))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    ),

  getItem: (id: string): Promise<Item> => {
    const item = items.find((i) => i.id === id);
    if (!item) {
      return Promise.reject(new ApiError('NOT_FOUND', 'Item not found', 404));
    }
    return delay(item);
  },

  createItem: (draft: ItemDraft, ownerId = activeUser.id): Promise<Item> => {
    if (!isValidDayRate(draft.pricePerDay)) {
      return Promise.reject(
        new ApiError('PRICE_TOO_LOW', `The minimum price is ₹${MIN_PRICE_PER_DAY} per day.`)
      );
    }
    const owner = USER_BY_ID[ownerId] ?? activeUser;
    const now = new Date().toISOString();
    const item: Item = {
      id: nextId('it'),
      ownerId,
      ownerName: owner.name,
      ownerVerified: owner.verificationStatus === 'verified',
      ownerRating: owner.rating,
      title: draft.title,
      category: draft.category,
      description: draft.description,
      pricePerDay: draft.pricePerDay,
      deposit: draft.deposit,
      location: draft.location,
      conditionNote: draft.conditionNote,
      photos: draft.photos ?? [],
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    items = [item, ...items];
    return delay(item);
  },

  updateItem: (id: string, patch: Partial<ItemDraft> & { status?: ItemStatus }): Promise<Item> => {
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      return Promise.reject(new ApiError('NOT_FOUND', 'Item not found', 404));
    }
    if (patch.pricePerDay !== undefined && !isValidDayRate(patch.pricePerDay)) {
      return Promise.reject(
        new ApiError('PRICE_TOO_LOW', `The minimum price is ₹${MIN_PRICE_PER_DAY} per day.`)
      );
    }
    const updated: Item = { ...items[idx], ...patch, updatedAt: new Date().toISOString() };
    items = [...items.slice(0, idx), updated, ...items.slice(idx + 1)];
    return delay(updated);
  },

  deleteItem: (id: string): Promise<void> => {
    items = items.filter((i) => i.id !== id);
    return delay(undefined);
  },

  setItemStatus: (id: string, status: ItemStatus): Promise<Item> =>
    localStore.updateItem(id, { status }),

  // ---- availability --------------------------------------------------------

  /** Reservations + owner blocks for an item, as raw ranges/dates. */
  getBookedRanges: (itemId: string) =>
    reservingBookingsFor(itemId).map((b) => ({ start: b.startDate, end: b.endDate })),

  getBlockedDates: (itemId: string): string[] =>
    Array.from(blockedDates.get(itemId) ?? []),

  isRangeAvailable,

  /** Day-level availability for a full month grid. */
  getAvailability: (itemId: string, year: number, month: number): Promise<AvailabilityDay[]> => {
    const blocked = blockedDates.get(itemId) ?? new Set<string>();
    const ranges = reservingBookingsFor(itemId);
    const days: AvailabilityDay[] = [];
    const last = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= last; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      let state: AvailabilityDay['state'] = 'open';
      if (blocked.has(iso)) state = 'blocked';
      else if (ranges.some((b) => iso >= b.startDate && iso <= b.endDate)) state = 'booked';
      days.push({ date: iso, state });
    }
    return delay(days);
  },

  // ---- bookings ------------------------------------------------------------

  createBooking: (input: { itemId: string; startDate: string; endDate: string }): Promise<Booking> => {
    const item = items.find((i) => i.id === input.itemId);
    if (!item) {
      return Promise.reject(new ApiError('NOT_FOUND', 'Item not found', 404));
    }
    if (item.status !== 'published') {
      return Promise.reject(new ApiError('NOT_AVAILABLE', 'This item is not currently available.'));
    }
    if (input.startDate < todayISO()) {
      return Promise.reject(new ApiError('PAST_DATE', 'The start date cannot be in the past.'));
    }
    if (input.endDate < input.startDate) {
      return Promise.reject(new ApiError('BAD_RANGE', 'The end date must be on or after the start date.'));
    }
    const price = computePrice(item.pricePerDay, item.deposit, input.startDate, input.endDate);
    if (price.days > MAX_RENTAL_DAYS) {
      return Promise.reject(
        new ApiError('TOO_LONG', `Rentals can be at most ${MAX_RENTAL_DAYS} days.`)
      );
    }
    if (!isRangeAvailable(item.id, input.startDate, input.endDate)) {
      return Promise.reject(
        new ApiError('UNAVAILABLE', 'Those dates are already booked. Please pick another range.', 409)
      );
    }

    const now = new Date().toISOString();
    const booking: Booking = {
      id: nextId('bk'),
      itemId: item.id,
      itemTitle: item.title,
      itemPhoto: item.photos[0],
      lenderId: item.ownerId,
      lenderName: item.ownerName,
      borrowerId: activeUser.id,
      borrowerName: activeUser.name,
      startDate: input.startDate,
      endDate: input.endDate,
      rentalFee: price.rentalFee,
      deposit: price.deposit,
      total: price.total,
      status: 'requested',
      createdAt: now,
    };
    bookings = [booking, ...bookings];
    notify(
      booking.lenderId,
      'booking-requested',
      'New booking request',
      `${booking.borrowerName} requested ${booking.itemTitle} (${booking.startDate} → ${booking.endDate}).`,
      booking.id
    );
    return delay(booking, 400);
  },

  listBookings: (opts: { userId?: string; role?: 'borrower' | 'lender' } = {}): Promise<Booking[]> => {
    const userId = opts.userId ?? activeUser.id;
    return delay(
      bookings.filter((b) =>
        opts.role === 'lender' ? b.lenderId === userId : b.borrowerId === userId
      )
    );
  },

  getBooking: (id: string): Promise<Booking> => {
    const booking = bookings.find((b) => b.id === id);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    return delay(booking);
  },

  setBookingStatus: (id: string, status: Booking['status']): Promise<Booking> => {
    const idx = bookings.findIndex((b) => b.id === id);
    if (idx === -1) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    const updated: Booking = { ...bookings[idx], status };
    bookings = [...bookings.slice(0, idx), updated, ...bookings.slice(idx + 1)];
    if (status === 'accepted') {
      notify(
        updated.borrowerId,
        'request-decision',
        'Request accepted',
        `${updated.lenderName} accepted your request for ${updated.itemTitle}. Pay to confirm.`,
        updated.id
      );
    } else if (status === 'declined') {
      notify(
        updated.borrowerId,
        'request-decision',
        'Request declined',
        `${updated.lenderName} declined your request for ${updated.itemTitle}.`,
        updated.id
      );
    }
    return delay(updated);
  },

  acceptBooking: (id: string) => localStore.setBookingStatus(id, 'accepted'),
  declineBooking: (id: string) => localStore.setBookingStatus(id, 'declined'),
  payBooking: (id: string) => localStore.setBookingStatus(id, 'paid'),
  cancelBooking: (id: string) => localStore.setBookingStatus(id, 'cancelled'),

  // ---- payments & deposits -------------------------------------------------

  getPaymentsForBooking: (bookingId: string): Promise<Payment[]> =>
    delay(payments.filter((p) => p.bookingId === bookingId)),

  /** Charges rental + deposit (held) once the lender accepts. Moves to `paid`. */
  payBookingAndCharge: (
    bookingId: string,
    method: PaymentMethod
  ): Promise<{ payment: Payment; booking: Booking }> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    if (booking.status !== 'accepted') {
      return Promise.reject(new ApiError('BAD_STATE', 'Booking must be accepted before payment.'));
    }
    const payment: Payment = {
      id: nextId('pay'),
      bookingId,
      type: 'rental',
      amount: booking.total,
      method,
      status: 'succeeded',
      ref: `mock_txn_${Math.random().toString(36).slice(2, 10)}`,
      createdAt: new Date().toISOString(),
    };
    payments = [payment, ...payments];
    const bookingIdx = bookings.findIndex((b) => b.id === bookingId);
    const paid: Booking = { ...bookings[bookingIdx], status: 'paid' };
    bookings = [...bookings.slice(0, bookingIdx), paid, ...bookings.slice(bookingIdx + 1)];
    notify(
      paid.lenderId,
      'payment',
      'Payment received',
      `${paid.borrowerName} paid ${formatMoney(paid.total)} for ${paid.itemTitle}.`,
      paid.id
    );
    notify(
      paid.borrowerId,
      'pickup-pending',
      'Pickup reminder',
      `Collect ${paid.itemTitle} on ${paid.startDate}.`,
      paid.id
    );
    return delay({ payment, booking: paid }, 900);
  },

  /** Lender releases the held deposit after confirming a clean return. */
  releaseDeposit: (bookingId: string, method: PaymentMethod = 'upi'): Promise<Payment> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    if (booking.status !== 'returned') {
      return Promise.reject(new ApiError('BAD_STATE', 'Deposit can only be released after return.'));
    }
    if (payments.some((p) => p.bookingId === bookingId && p.type === 'refund')) {
      return Promise.reject(new ApiError('ALREADY_RELEASED', 'Deposit already refunded.'));
    }
    const refund: Payment = {
      id: nextId('pay'),
      bookingId,
      type: 'refund',
      amount: booking.deposit,
      method,
      status: 'refunded',
      ref: `mock_refund_${Math.random().toString(36).slice(2, 10)}`,
      createdAt: new Date().toISOString(),
    };
    payments = [refund, ...payments];
    notify(
      booking.borrowerId,
      'deposit-refunded',
      'Deposit refunded',
      `${formatMoney(refund.amount)} deposit refunded for ${booking.itemTitle}.`,
      bookingId
    );
    return delay(refund, 600);
  },

  // ---- photo evidence (condition proof) ------------------------------------

  listEvidence: (bookingId: string): Promise<EvidencePhoto[]> =>
    delay(evidence.filter((e) => e.bookingId === bookingId)),

  addEvidence: (
    bookingId: string,
    stage: EvidencePhoto['stage'],
    uri: string,
    note?: string
  ): Promise<EvidencePhoto> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    const allowed =
      stage === 'before'
        ? ['accepted', 'paid'].includes(booking.status)
        : booking.status === 'active';
    if (!allowed) {
      return Promise.reject(
        new ApiError('BAD_STATE', `"${stage}" photos can't be captured at this stage.`)
      );
    }
    if (evidence.some((e) => e.bookingId === bookingId && e.stage === stage)) {
      return Promise.reject(new ApiError('DUPLICATE', `"${stage}" photos already captured.`));
    }
    const photo: EvidencePhoto = {
      id: nextId('ev'),
      bookingId,
      stage,
      uri,
      note,
      capturedAt: new Date().toISOString(),
      capturedBy: activeUser.id,
    };
    evidence = [photo, ...evidence];
    return delay(photo, 300);
  },

  // ---- handover flow --------------------------------------------------------

  getHandoverStatus: (bookingId: string): Promise<HandoverStatus> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    const ev = evidence.filter((e) => e.bookingId === bookingId);
    const refunded = payments.some((p) => p.bookingId === bookingId && p.type === 'refund');
    const stage: HandoverStatus['stage'] =
      booking.status === 'active'
        ? 'return'
        : booking.status === 'returned'
        ? 'release'
        : 'pickup';
    return delay({
      stage,
      startDate: booking.startDate,
      endDate: booking.endDate,
      beforeCaptured: ev.some((e) => e.stage === 'before'),
      afterCaptured: ev.some((e) => e.stage === 'after'),
      depositHeld: booking.deposit > 0,
      depositAmount: booking.deposit,
      depositRefunded: refunded,
    });
  },

  /** Borrower confirms physical pickup at the meet point. */
  confirmPickup: (bookingId: string): Promise<Booking> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    if (booking.status !== 'paid') {
      return Promise.reject(new ApiError('BAD_STATE', 'Booking must be paid before pickup.'));
    }
    const idx = bookings.findIndex((b) => b.id === bookingId);
    const updated: Booking = {
      ...bookings[idx],
      status: 'active',
      pickupConfirmedAt: new Date().toISOString(),
    };
    bookings = [...bookings.slice(0, idx), updated, ...bookings.slice(idx + 1)];
    notify(
      updated.borrowerId,
      'return-pending',
      'Return reminder',
      `${updated.itemTitle} is due back by ${updated.endDate}. Capture after-photos before returning.`,
      updated.id
    );
    return delay(updated, 400);
  },

  /** Borrower uploads "after" photos and confirms the return. */
  confirmReturn: (bookingId: string): Promise<Booking> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    if (booking.status !== 'active') {
      return Promise.reject(new ApiError('BAD_STATE', 'Booking must be active to return.'));
    }
    if (!evidence.some((e) => e.bookingId === bookingId && e.stage === 'after')) {
      return Promise.reject(new ApiError('EVIDENCE_REQUIRED', 'Capture “after” photos first.'));
    }
    const idx = bookings.findIndex((b) => b.id === bookingId);
    const updated: Booking = {
      ...bookings[idx],
      status: 'returned',
      returnConfirmedAt: new Date().toISOString(),
    };
    bookings = [...bookings.slice(0, idx), updated, ...bookings.slice(idx + 1)];
    notify(
      updated.lenderId,
      'return-confirmation',
      'Return confirmation needed',
      `${updated.borrowerName} returned ${updated.itemTitle}. Confirm to release the deposit.`,
      updated.id
    );
    return delay(updated, 400);
  },

  // ---- reviews ---------------------------------------------------------------

  createReview: (bookingId: string, rating: number, comment: string): Promise<Review> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    if (booking.status !== 'returned') {
      return Promise.reject(new ApiError('BAD_STATE', 'Rate only after the rental is completed.'));
    }
    if (![booking.lenderId, booking.borrowerId].includes(activeUser.id)) {
      return Promise.reject(new ApiError('FORBIDDEN', 'Only rental parties may review.'));
    }
    if (reviews.some((r) => r.bookingId === bookingId && r.fromUserId === activeUser.id)) {
      return Promise.reject(new ApiError('DUPLICATE', 'You already reviewed this rental.'));
    }
    const toUserId = booking.lenderId === activeUser.id ? booking.borrowerId : booking.lenderId;
    const toUserName =
      booking.lenderId === activeUser.id ? booking.borrowerName : booking.lenderName;
    const review: Review = {
      id: nextId('rv'),
      bookingId,
      itemId: booking.itemId,
      fromUserId: activeUser.id,
      fromUserName: activeUser.name,
      toUserId,
      rating: Math.min(5, Math.max(1, Math.round(rating))),
      comment: comment.trim(),
      createdAt: new Date().toISOString(),
    };
    reviews = [review, ...reviews];
    notify(
      toUserId,
      'review-received',
      'New review',
      `${activeUser.name} rated your ${booking.itemTitle} rental ${review.rating}/5.`,
      bookingId
    );
    return delay(review, 300);
  },

  listReviews: (opts: { toUserId?: string; fromUserId?: string } = {}): Promise<Review[]> =>
    delay(
      reviews.filter(
        (r) =>
          (!opts.toUserId || r.toUserId === opts.toUserId) &&
          (!opts.fromUserId || r.fromUserId === opts.fromUserId)
      )
    ),

  // ---- disputes ---------------------------------------------------------------

  fileDispute: (
    bookingId: string,
    reason: Dispute['reason'],
    description: string
  ): Promise<Dispute> => {
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return Promise.reject(new ApiError('NOT_FOUND', 'Booking not found', 404));
    if (disputes.some((d) => d.bookingId === bookingId && d.status !== 'resolved')) {
      return Promise.reject(new ApiError('DUPLICATE', 'An open dispute already exists.'));
    }
    const dispute: Dispute = {
      id: nextId('dp'),
      bookingId,
      itemId: booking.itemId,
      itemTitle: booking.itemTitle,
      filedBy: activeUser.id,
      filedByName: activeUser.name,
      reason,
      description: description.trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    disputes = [dispute, ...disputes];
    const counterParty =
      booking.lenderId === activeUser.id ? booking.borrowerId : booking.lenderId;
    notify(
      counterParty,
      'dispute-update',
      'Dispute opened',
      `A dispute was opened for ${booking.itemTitle}. Our team will review it.`,
      bookingId
    );
    return delay(dispute, 300);
  },

  listDisputes: (opts: { userId?: string } = {}): Promise<Dispute[]> =>
    delay(disputes.filter((d) => !opts.userId || d.filedBy === opts.userId)),

  resolveDispute: (disputeId: string, resolution: string): Promise<Dispute> => {
    const idx = disputes.findIndex((d) => d.id === disputeId);
    if (idx === -1) return Promise.reject(new ApiError('NOT_FOUND', 'Dispute not found', 404));
    const resolved: Dispute = {
      ...disputes[idx],
      status: 'resolved',
      resolution,
      resolvedAt: new Date().toISOString(),
    };
    disputes = [...disputes.slice(0, idx), resolved, ...disputes.slice(idx + 1)];
    notify(
      resolved.filedBy,
      'dispute-update',
      'Dispute resolved',
      `Your dispute for ${resolved.itemTitle} was resolved.`,
      resolved.bookingId
    );
    return delay(resolved, 300);
  },

  // ---- messaging ---------------------------------------------------------------

  ensureConversation: (bookingId: string): Conversation => {
    const existing = conversations.find((c) => c.bookingId === bookingId);
    if (existing) return existing;
    const b = bookings.find((x) => x.id === bookingId)!;
    const conv: Conversation = {
      id: `conv_${bookingId}`,
      bookingId,
      itemTitle: b.itemTitle,
      memberIds: [b.lenderId, b.borrowerId],
      memberNames: { [b.lenderId]: b.lenderName, [b.borrowerId]: b.borrowerName },
      lastMessageAt: new Date().toISOString(),
      unreadBy: { [b.lenderId]: 0, [b.borrowerId]: 0 },
    };
    conversations = [conv, ...conversations];
    return conv;
  },

  listConversations: (userId: string): Promise<Conversation[]> =>
    delay(
      conversations
        .filter((c) => c.memberIds.includes(userId))
        .slice()
        .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    ),

  getConversation: (conversationId: string, userId: string): Promise<{ conversation: Conversation; messages: Message[] }> => {
    const conversation = conversations.find((c) => c.id === conversationId);
    if (!conversation) return Promise.reject(new ApiError('NOT_FOUND', 'Conversation not found', 404));
    const idx = conversations.findIndex((c) => c.id === conversationId);
    conversations[idx] = { ...conversations[idx], unreadBy: { ...conversations[idx].unreadBy, [userId]: 0 } };
    return delay({
      conversation: conversations[idx],
      messages: messages
        .filter((m) => m.conversationId === conversationId)
        .sort((a, b) => a.sentAt.localeCompare(b.sentAt)),
    });
  },

  sendMessage: (conversationId: string, text: string, senderId: string): Promise<Message> => {
    const conv = conversations.find((c) => c.id === conversationId);
    if (!conv) return Promise.reject(new ApiError('NOT_FOUND', 'Conversation not found', 404));
    const message: Message = {
      id: nextId('msg'),
      conversationId,
      senderId,
      text: text.trim(),
      sentAt: new Date().toISOString(),
    };
    messages = [message, ...messages];
    const other = conv.memberIds.find((id) => id !== senderId);
    const idx = conversations.findIndex((c) => c.id === conversationId);
    conversations[idx] = {
      ...conversations[idx],
      lastMessageAt: message.sentAt,
      unreadBy: {
        ...conversations[idx].unreadBy,
        ...(other ? { [other]: (conversations[idx].unreadBy[other] ?? 0) + 1 } : {}),
      },
    };
    if (other) {
      const senderName = conv.memberNames[senderId] ?? 'Someone';
      notify(
        other,
        'message',
        `New message from ${senderName}`,
        message.text.length > 80 ? `${message.text.slice(0, 77)}…` : message.text,
        conv.bookingId
      );
    }
    return delay(message, 200);
  },

  unreadCount: (userId: string): Promise<number> =>
    delay(
      conversations.reduce(
        (sum, c) => (c.memberIds.includes(userId) ? sum + (c.unreadBy[userId] ?? 0) : sum),
        0
      )
    ),

  // ---- notifications (PROJECT_PLAN §11.8) ----------------------------------

  listNotifications: (userId: string = activeUser.id): Promise<AppNotification[]> =>
    delay(
      notifications
        .filter((n) => n.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    ),

  unreadNotificationCount: (userId: string = activeUser.id): Promise<number> =>
    delay(notifications.filter((n) => n.userId === userId && !n.read).length),

  markNotificationRead: (notificationId: string): Promise<void> => {
    notifications = notifications.map((n) =>
      n.id === notificationId ? { ...n, read: true } : n
    );
    return delay(undefined);
  },

  markAllNotificationsRead: (userId: string = activeUser.id): Promise<void> => {
    notifications = notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n));
    return delay(undefined);
  },

  // ---- admin / moderation (client-side demo; no roles/auth yet) -------------

  listUsers: (): Promise<User[]> =>
    delay(
      USERS.map((u) => ({
        ...u,
        verificationStatus: userVerification.get(u.id) ?? u.verificationStatus,
      }))
    ),

  setUserVerification: (userId: string, status: VerificationStatus): Promise<User> => {
    const base = USERS.find((u) => u.id === userId);
    if (!base) return Promise.reject(new ApiError('NOT_FOUND', 'User not found', 404));
    userVerification.set(userId, status);
    return delay({ ...base, verificationStatus: status }, 250);
  },

  getAnalytics: (): Promise<{
    items: { total: number; published: number; draft: number; inactive: number };
    bookings: Record<Booking['status'], number>;
    users: { total: number; pending: number; verified: number };
    revenue: number;
    depositsHeld: number;
    openDisputes: number;
  }> => {
    const bookingCounts = bookings.reduce<Record<Booking['status'], number>>(
      (acc, b) => {
        acc[b.status] = (acc[b.status] ?? 0) + 1;
        return acc;
      },
      {} as Record<Booking['status'], number>
    );
    const statusOf = (u: User): VerificationStatus =>
      userVerification.get(u.id) ?? u.verificationStatus;
    const revenue = payments
      .filter((p) => p.type === 'rental' && p.status === 'succeeded')
      .reduce((sum, p) => sum + p.amount, 0);
    const depositsHeld = bookings
      .filter((b) => ['paid', 'active'].includes(b.status))
      .filter((b) => !payments.some((p) => p.bookingId === b.id && p.type === 'refund'))
      .reduce((sum, b) => sum + b.deposit, 0);
    return delay({
      items: {
        total: items.length,
        published: items.filter((i) => i.status === 'published').length,
        draft: items.filter((i) => i.status === 'draft').length,
        inactive: items.filter((i) => i.status === 'inactive').length,
      },
      bookings: bookingCounts,
      users: {
        total: USERS.length,
        pending: USERS.filter((u) => statusOf(u) === 'pending').length,
        verified: USERS.filter((u) => statusOf(u) === 'verified').length,
      },
      revenue,
      depositsHeld,
      openDisputes: disputes.filter((d) => d.status !== 'resolved').length,
    });
  },
};

export type LocalStore = typeof localStore;

/** Test-only hook to reset mutated state back to the seed. */
export const __resetStore = (): void => {
  items = seedItemsResolved();
  bookings = seedBookings();
  blockedDates.clear();
  idCounter = 2000;
  seedDemoState();
  userVerification.clear();
};
