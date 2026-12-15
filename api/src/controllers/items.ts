import { Request, Response } from 'express';
import { z } from 'zod';
import { store } from '../data/store';
import { CATEGORIES, paramId } from '../validation';
import { AuthedRequest, isAdmin } from '../middleware/auth';

/**
 * Photos can be API-relative paths (`/images/labcoat.png`), remote URLs, or
 * local device URIs (`file://`, `content://`, `data:`, `ph:`) picked in the app.
 */
const photoRef = z.string().refine(
  (value) => value.startsWith('/') || /^(https?:|file:|content:|data:|ph:)/i.test(value),
  'Invalid photo URL'
);

export const createItemSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
    category: z.enum(CATEGORIES),
    description: z.string().trim().min(1, 'Description is required').max(2000),
    pricePerDay: z.number().positive('Price must be greater than 0').max(10000),
    deposit: z.number().min(0, 'Deposit cannot be negative').max(50000),
    location: z.string().trim().min(1, 'Location is required').max(120),
    conditionNote: z.string().trim().max(500).optional(),
    photos: z.array(photoRef).max(12).optional(),
  })
  .strict();

// Strict allowlist — ownerId and timestamps are NEVER client-settable. Status
// changes are limited to the owner-controllable states (draft/published/inactive);
// 'booked' is derived by the server from active rentals.
export const updateItemSchema = z
  .object({
    title: z.string().trim().min(3).max(120).optional(),
    category: z.enum(CATEGORIES).optional(),
    description: z.string().trim().min(1).max(2000).optional(),
    pricePerDay: z.number().positive().max(10000).optional(),
    deposit: z.number().min(0).max(50000).optional(),
    location: z.string().trim().min(1).max(120).optional(),
    conditionNote: z.string().trim().max(500).optional(),
    photos: z.array(photoRef).max(12).optional(),
    status: z.enum(['draft', 'published', 'inactive']).optional(),
  })
  .strict();

const validators = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};

export class ItemController {
  async getItems(req: Request, res: Response) {
    try {
      const page = validators.page.parse(req.query.page ?? 1);
      const limit = validators.limit.parse(req.query.limit ?? 20);
      const ownerId = typeof req.query.ownerId === 'string' ? req.query.ownerId : undefined;
      const wantsDrafts =
        typeof req.query.includeDrafts === 'string' ? req.query.includeDrafts === 'true' : false;
      // Drafts are private: only the owner (or an admin) may include them.
      const user = (req as AuthedRequest).user;
      const canSeeDrafts = Boolean(user && (isAdmin(user) || user.id === ownerId));
      const { items, pagination } = store.listItems({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        location: typeof req.query.location === 'string' ? req.query.location : undefined,
        ownerId,
        includeDrafts: wantsDrafts && canSeeDrafts,
        page,
        limit,
      });
      res.json({ items, pagination });
    } catch (error) {
      res.status(400).json({ error: 'Invalid query parameters' });
    }
  }

  async getItemById(req: Request, res: Response) {
    const item = store.findItem(paramId(req.params.id));
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.json({ item });
  }

  async createItem(req: Request, res: Response) {
    try {
      const body = createItemSchema.parse(req.body);
      // ownerId comes from the verified JWT, never the body.
      const user = (req as AuthedRequest).user!;
      const item = store.createItem(body, user.id);
      res.status(201).json({ message: 'Item created as draft', item });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation error', details: error.issues });
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async updateItem(req: Request, res: Response) {
    try {
      const id = paramId(req.params.id);
      const existing = store.findItem(id);
      if (!existing) {
        return res.status(404).json({ error: 'Item not found' });
      }
      const user = (req as AuthedRequest).user!;
      if (existing.ownerId !== user.id && !isAdmin(user)) {
        return res
          .status(403)
          .json({ error: { code: 'FORBIDDEN', message: 'You can only edit your own listings.' } });
      }
      const body = updateItemSchema.parse(req.body);
      const item = store.updateItem(id, body);
      res.json({ message: 'Item updated successfully', item });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation error', details: error.issues });
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  async deleteItem(req: Request, res: Response) {
    const id = paramId(req.params.id);
    const existing = store.findItem(id);
    if (!existing) {
      return res.status(404).json({ error: 'Item not found' });
    }
    const user = (req as AuthedRequest).user!;
    if (existing.ownerId !== user.id && !isAdmin(user)) {
      return res
        .status(403)
        .json({ error: { code: 'FORBIDDEN', message: 'You can only delete your own listings.' } });
    }
    store.deleteItem(id);
    res.json({ message: 'Item deleted successfully' });
  }

  async getAvailability(req: Request, res: Response) {
    const item = store.findItem(paramId(req.params.id));
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    const now = new Date();
    const year = Number(req.query.year ?? now.getFullYear());
    const month = Number(req.query.month ?? now.getMonth());
    const availability = store.getAvailability(item.id, Number.isFinite(year) && year >= 1970 ? year : now.getFullYear(), month);
    res.json({ availability });
  }
}