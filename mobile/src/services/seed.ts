import { Booking, Item, User } from '../types';
import { addDays, todayISO } from '../utils/date';

/**
 * Seed data for local development. This is the single place fake data lives;
 * once the Firestore-backed API is wired up, only `localStore.ts` changes.
 */

export const CURRENT_USER: User = {
  id: 'u_devan',
  name: 'Devan D',
  campusEmail: 'devan.d@student.university.edu',
  studentId: '22CS1042',
  verificationStatus: 'verified',
  role: 'student',
  rating: 4.9,
  reviewCount: 12,
};

const users: User[] = [
  CURRENT_USER,
  {
    id: 'u_avisar', name: 'Avisar Anand', campusEmail: 'avisar.a@student.university.edu',
    verificationStatus: 'verified', role: 'student', rating: 4.8, reviewCount: 9,
  },
  {
    id: 'u_anmol', name: 'Anmol Kumar', campusEmail: 'anmol.k@student.university.edu',
    verificationStatus: 'verified', role: 'student', rating: 4.7, reviewCount: 6,
  },
  {
    id: 'u_sarah', name: 'Sarah M.', campusEmail: 'sarah.m@student.university.edu',
    verificationStatus: 'verified', role: 'student', rating: 4.9, reviewCount: 21,
  },
  {
    id: 'u_mike', name: 'Mike R.', campusEmail: 'mike.r@student.university.edu',
    verificationStatus: 'verified', role: 'student', rating: 4.6, reviewCount: 14,
  },
  {
    id: 'u_lisa', name: 'Lisa K.', campusEmail: 'lisa.k@student.university.edu',
    verificationStatus: 'verified', role: 'student', rating: 4.5, reviewCount: 8,
  },
  {
    id: 'u_priya', name: 'Priya S.', campusEmail: 'priya.s@student.university.edu',
    verificationStatus: 'verified', role: 'student', rating: 4.8, reviewCount: 11,
  },
  // Pending verifications surface in the admin verification queue (PROJECT_PLAN §12.1).
  {
    id: 'u_nikhil', name: 'Nikhil Verma', campusEmail: 'nikhil.v@student.university.edu',
    studentId: '23EC1187', verificationStatus: 'pending', role: 'student', rating: 0, reviewCount: 0,
  },
  {
    id: 'u_meera', name: 'Meera Iyer', campusEmail: 'meera.i@student.university.edu',
    studentId: '24ME2043', verificationStatus: 'pending', role: 'student', rating: 0, reviewCount: 0,
  },
  // Campus administrator persona (PROJECT_PLAN §5.3).
  {
    id: 'u_admin', name: 'Dr. Chen', campusEmail: 'chen@university.edu',
    verificationStatus: 'verified', role: 'admin', rating: 0, reviewCount: 0,
  },
];

export const USERS: User[] = users;

export const USER_BY_ID: Record<string, User> = Object.fromEntries(
  users.map((u) => [u.id, u])
);

interface SeedItem {
  id: string;
  ownerId: string;
  title: string;
  category: Item['category'];
  description: string;
  pricePerDay: number;
  deposit: number;
  location: string;
  status: Item['status'];
  conditionNote?: string;
}

const seedItems: SeedItem[] = [
  {
    id: 'it_labcoat', ownerId: 'u_sarah', title: 'Chemistry Lab Coat (Size M)',
    category: 'academic', description: 'Standard cotton lab coat in good condition. Washed after every use. Fits size M comfortably.',
    pricePerDay: 30, deposit: 30, location: 'North Campus', status: 'published',
    conditionNote: 'Minor ink mark on left sleeve, otherwise clean.',
  },
  {
    id: 'it_ti84', ownerId: 'u_avisar', title: 'TI-84 Graphing Calculator',
    category: 'electronics', description: 'TI-84 Plus with all functions working. Batteries included. Great for exams and stats labs.',
    pricePerDay: 80, deposit: 120, location: 'Central Library', status: 'published',
    conditionNote: 'Light scuffs on the sliding cover.',
  },
  {
    id: 'it_blazer', ownerId: 'u_mike', title: 'Interview Blazer (Navy, 38R)',
    category: 'clothing', description: 'Formal navy blazer, dry-cleaned. Perfect for interviews, presentations and convocation.',
    pricePerDay: 150, deposit: 150, location: 'South Dorms', status: 'published',
  },
  {
    id: 'it_dumbbells', ownerId: 'u_lisa', title: '20lb Dumbbell Set',
    category: 'fitness', description: 'Pair of 20lb dumbbells. Great for a short strength block. Pickup at the sports complex.',
    pricePerDay: 60, deposit: 60, location: 'Sports Complex', status: 'published',
    conditionNote: 'Some surface wear from normal gym use.',
  },
  {
    id: 'it_drafting', ownerId: 'u_anmol', title: 'Drafting Toolkit (Compass + Scales)',
    category: 'academic', description: 'Full geometry and drafting set: compass, set squares, protractor and scale rulers.',
    pricePerDay: 45, deposit: 40, location: 'Engineering Block', status: 'published',
  },
  {
    id: 'it_calc991', ownerId: 'u_sarah', title: 'Scientific Calculator FX-991',
    category: 'electronics', description: 'Casio FX-991EX. Approved for most engineering exams. Comes with a hard case.',
    pricePerDay: 40, deposit: 80, location: 'Central Library', status: 'published',
  },
  {
    id: 'it_gown', ownerId: 'u_priya', title: 'Graduation Gown (Size L)',
    category: 'clothing', description: 'Full graduation set — gown, cap and hood. Fits size L. Ideal for convocation photos.',
    pricePerDay: 200, deposit: 200, location: 'South Dorms', status: 'published',
  },
  {
    id: 'it_yoga', ownerId: 'u_lisa', title: 'Yoga Mat + Blocks',
    category: 'fitness', description: '6mm anti-slip yoga mat with two foam blocks and a carry strap.',
    pricePerDay: 35, deposit: 35, location: 'Sports Complex', status: 'published',
  },
  {
    id: 'it_lamp', ownerId: 'u_anmol', title: 'LED Clamp Study Lamp',
    category: 'electronics', description: 'Adjustable LED desk lamp with clamp mount and USB power. Three brightness levels.',
    pricePerDay: 30, deposit: 30, location: 'North Campus', status: 'published',
  },
  {
    id: 'it_shoes', ownerId: 'u_mike', title: 'Formal Shoes (UK 9)',
    category: 'clothing', description: 'Black leather formal shoes, UK size 9. Polished and ready for interviews.',
    pricePerDay: 120, deposit: 120, location: 'West Campus', status: 'published',
  },
  // Owned by the current user, so "My Listings" has content.
  {
    id: 'it_casio', ownerId: 'u_devan', title: 'Casio FX-991EX Calculator',
    category: 'electronics', description: 'My spare scientific calculator. Kept in a case, works perfectly.',
    pricePerDay: 40, deposit: 80, location: 'Engineering Block', status: 'published',
  },
  {
    id: 'it_fieldkit', ownerId: 'u_devan', title: 'Survey Field Kit',
    category: 'other', description: 'Measuring tape, levelling staff and pegs for surveying labs.',
    pricePerDay: 250, deposit: 250, location: 'Engineering Block', status: 'draft',
  },
];

export const seedItemsResolved = (): Item[] => {
  const now = new Date().toISOString();
  return seedItems.map((s) => {
    const owner = USER_BY_ID[s.ownerId];
    return {
      ...s,
      ownerName: owner?.name ?? 'Unknown',
      ownerVerified: owner?.verificationStatus === 'verified',
      ownerRating: owner?.rating ?? 0,
      photos: [],
      createdAt: now,
      updatedAt: now,
    };
  });
};

interface SeedBookingDef {
  id: string;
  itemId: string;
  borrowerId: string;
  status: Booking['status'];
  /** Days relative to app launch, so demo dates never go stale. */
  startOffset: number;
  endOffset: number;
}

/** Mirrors the API seed bookings so local features (payments, chat, reviews) line up. */
const SEED_BOOKINGS: SeedBookingDef[] = [
  { id: 'bk_1001', itemId: 'it_labcoat', borrowerId: 'u_devan', status: 'requested', startOffset: 3, endOffset: 5 },
  { id: 'bk_1002', itemId: 'it_ti84', borrowerId: 'u_devan', status: 'active', startOffset: -1, endOffset: 1 },
  { id: 'bk_1090', itemId: 'it_drafting', borrowerId: 'u_devan', status: 'returned', startOffset: -10, endOffset: -8 },
  { id: 'bk_1003', itemId: 'it_casio', borrowerId: 'u_sarah', status: 'requested', startOffset: 3, endOffset: 5 },
  { id: 'bk_1004', itemId: 'it_casio', borrowerId: 'u_mike', status: 'returned', startOffset: -12, endOffset: -10 },
  { id: 'bk_1005', itemId: 'it_labcoat', borrowerId: 'u_priya', status: 'active', startOffset: -1, endOffset: 1 },
  { id: 'bk_1006', itemId: 'it_calc991', borrowerId: 'u_lisa', status: 'paid', startOffset: 1, endOffset: 3 },
  { id: 'bk_1007', itemId: 'it_calc991', borrowerId: 'u_mike', status: 'accepted', startOffset: 5, endOffset: 7 },
  { id: 'bk_1008', itemId: 'it_blazer', borrowerId: 'u_devan', status: 'accepted', startOffset: 5, endOffset: 7 },
  { id: 'bk_1009', itemId: 'it_gown', borrowerId: 'u_lisa', status: 'returned', startOffset: -14, endOffset: -12 },
  { id: 'bk_1010', itemId: 'it_dumbbells', borrowerId: 'u_anmol', status: 'requested', startOffset: 2, endOffset: 4 },
  { id: 'bk_1011', itemId: 'it_yoga', borrowerId: 'u_priya', status: 'active', startOffset: -1, endOffset: 1 },
  { id: 'bk_1012', itemId: 'it_ti84', borrowerId: 'u_anmol', status: 'returned', startOffset: -16, endOffset: -14 },
  { id: 'bk_1013', itemId: 'it_lamp', borrowerId: 'u_devan', status: 'paid', startOffset: 1, endOffset: 3 },
  { id: 'bk_1014', itemId: 'it_shoes', borrowerId: 'u_anmol', status: 'returned', startOffset: -20, endOffset: -18 },
  { id: 'bk_1015', itemId: 'it_dumbbells', borrowerId: 'u_sarah', status: 'returned', startOffset: -22, endOffset: -20 },
  { id: 'bk_1016', itemId: 'it_shoes', borrowerId: 'u_avisar', status: 'returned', startOffset: -24, endOffset: -22 },
];

/** Demo bookings covering every seeded account, on both the borrowing and lending sides. */
export const seedBookings = (): Booking[] => {
  const today = todayISO();
  const items = seedItemsResolved();
  const now = new Date().toISOString();

  return SEED_BOOKINGS.map((def) => {
    const item = items.find((i) => i.id === def.itemId)!;
    const borrower = USER_BY_ID[def.borrowerId] ?? CURRENT_USER;
    const startDate = addDays(today, def.startOffset);
    const endDate = addDays(today, def.endOffset);
    const days = Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1;
    const rentalFee = item.pricePerDay * days;
    const booking: Booking = {
      id: def.id,
      itemId: item.id,
      itemTitle: item.title,
      itemPhoto: item.photos[0],
      lenderId: item.ownerId,
      lenderName: item.ownerName,
      borrowerId: borrower.id,
      borrowerName: borrower.name,
      startDate,
      endDate,
      rentalFee,
      deposit: item.deposit,
      total: rentalFee + item.deposit,
      status: def.status,
      createdAt: now,
    };
    if (['active', 'returned', 'disputed'].includes(def.status)) booking.pickupConfirmedAt = now;
    if (['returned', 'disputed'].includes(def.status)) booking.returnConfirmedAt = now;
    return booking;
  });
};
