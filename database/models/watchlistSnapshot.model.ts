import { Schema, model, models, type Document, type Model } from 'mongoose';

/**
 * A record of what the user last ACTUALLY SAW for a symbol.
 *
 * Deliberately NOT written on page render. If rendering marked things as seen,
 * the "since last check" delta would erase itself the moment it appeared, and a
 * background page load on a second device would silently wipe the diff waiting
 * on the first. Seeing is an explicit act -> markWatchlistAsSeen().
 */
export interface WatchlistSnapshotDoc extends Document {
    userId: string;
    symbol: string;
    lastSeenPrice: number;
    lastSeenChangePercent: number;
    lastSeenAt: Date;
    lastSeen52WHigh: number | null;
    lastSeen52WLow: number | null;
    lastSeenSigmaPct: number | null;
    /** The snapshot this one replaced. Enables a single-step undo. */
    previousSeenPrice?: number | null;
    previousSeen52WHigh?: number | null;
    previousSeen52WLow?: number | null;
    previousSeenSigmaPct?: number | null;
    previousSeenAt?: Date | null;
}

const WatchlistSnapshotSchema = new Schema<WatchlistSnapshotDoc>(
    {
        userId: { type: String, required: true, index: true },
        symbol: { type: String, required: true, uppercase: true, trim: true },
        lastSeenPrice: { type: Number, required: true },
        lastSeenChangePercent: { type: Number, default: 0 },
        lastSeenAt: { type: Date, default: Date.now },
        lastSeen52WHigh: { type: Number, default: null },
        lastSeen52WLow: { type: Number, default: null },
        lastSeenSigmaPct: { type: Number, default: null },
        previousSeenPrice: { type: Number, default: null },
        previousSeen52WHigh: { type: Number, default: null },
        previousSeen52WLow: { type: Number, default: null },
        previousSeenSigmaPct: { type: Number, default: null },
        previousSeenAt: { type: Date, default: null },
    },
    { timestamps: false }
);

// One snapshot per user per symbol. Makes the upsert in markWatchlistAsSeen
// idempotent and safe against double-clicks / concurrent devices.
WatchlistSnapshotSchema.index({ userId: 1, symbol: 1 }, { unique: true });

export const WatchlistSnapshot: Model<WatchlistSnapshotDoc> =
    (models?.WatchlistSnapshot as Model<WatchlistSnapshotDoc>) ||
    model<WatchlistSnapshotDoc>('WatchlistSnapshot', WatchlistSnapshotSchema);