import { Schema, model, models, type Document, type Model } from 'mongoose';

/**
 * A user-defined peer group (WL1-WL5).
 *
 * Deliberately a SEPARATE collection from Watchlist rather than a listName
 * field on it. Two reasons:
 *  1. No index migration on live data — Watchlist keeps its (userId, symbol)
 *     unique constraint untouched.
 *  2. These are semantically different. The watchlist is "what I track".
 *     A group is "these belong together" — the same symbol can sit in several,
 *     and a symbol can be compared without being tracked.
 */
export interface ComparisonGroupDoc extends Document {
    userId: string;
    groupKey: string;   // 'wl1'...'wl5'
    name: string;
    symbols: { symbol: string; company: string }[];
    updatedAt: Date;
}

const ComparisonGroupSchema = new Schema<ComparisonGroupDoc>({
    userId: { type: String, required: true, index: true },
    groupKey: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    symbols: [
        {
            _id: false,
            symbol: { type: String, required: true, uppercase: true, trim: true },
            company: { type: String, required: true, trim: true },
        },
    ],
    updatedAt: { type: Date, default: Date.now },
});

// One doc per user per slot. Makes every write an idempotent upsert.
ComparisonGroupSchema.index({ userId: 1, groupKey: 1 }, { unique: true });

export const ComparisonGroup: Model<ComparisonGroupDoc> =
    (models?.ComparisonGroup as Model<ComparisonGroupDoc>) ||
    model<ComparisonGroupDoc>('ComparisonGroup', ComparisonGroupSchema);