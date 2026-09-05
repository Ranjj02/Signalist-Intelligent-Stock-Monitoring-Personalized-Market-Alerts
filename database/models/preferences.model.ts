import { Schema, model, models, type Document, type Model } from 'mongoose';

export type Sensitivity = 'conservative' | 'normal' | 'aggressive';

/**
 * Per-user tuning. Deliberately NOT raw thresholds — the user expresses a
 * disposition ("show me less noise") and the engine converts that into
 * per-symbol sigma multipliers. Asking a user for a percentage threshold would
 * push the judgement call back onto them, which is what this product exists to
 * avoid.
 */
export interface PreferencesDoc extends Document {
    userId: string;
    sensitivity: Sensitivity;
    updatedAt: Date;
    listName: string;
}

const PreferencesSchema = new Schema<PreferencesDoc>({
    userId: {
        type: String,
        required: true,
        unique: true,
        index: true,
    },

    sensitivity: {
        type: String,
        enum: ['conservative', 'normal', 'aggressive'],
        default: 'normal',
    },

    listName: {
        type: String,
        default: 'My Watchlist',
        trim: true,
    },

    updatedAt: {
        type: Date,
        default: Date.now,
    },
});

export const Preferences: Model<PreferencesDoc> =
    (models?.Preferences as Model<PreferencesDoc>) ||
    model<PreferencesDoc>('Preferences', PreferencesSchema);