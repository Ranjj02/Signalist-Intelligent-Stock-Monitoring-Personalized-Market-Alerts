'use server';

import { auth } from '@/lib/better-auth/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { connectToDatabase } from '@/database/mongoose';
import { Preferences, type Sensitivity } from '@/database/models/preferences.model';

const VALID: Sensitivity[] = ['conservative', 'normal', 'aggressive'];

/** Read path — never throws; a missing prefs doc is normal, not an error. */
export const getSensitivity = async (): Promise<Sensitivity> => {
    try {
        const session = await auth.api.getSession({ headers: await headers() });
        if (!session?.user) return 'normal';

        await connectToDatabase();
        const prefs = await Preferences.findOne({ userId: session.user.id }).lean();
        return (prefs?.sensitivity as Sensitivity) ?? 'normal';
    } catch (err) {
        console.error('getSensitivity failed, defaulting to normal:', err);
        return 'normal';
    }
};

/** Mutation — returns {success, error} per the project error contract. */
export const setSensitivity = async (sensitivity: Sensitivity) => {
    try {
        const session = await auth.api.getSession({ headers: await headers() });
        if (!session?.user) redirect('/sign-in');

        if (!VALID.includes(sensitivity)) {
            return { success: false, error: 'Invalid sensitivity value' };
        }

        await connectToDatabase();
        await Preferences.updateOne(
            { userId: session.user.id },
            { $set: { sensitivity, updatedAt: new Date() } },
            { upsert: true }
        );

        revalidatePath('/watchlist');
        return { success: true, message: `Sensitivity set to ${sensitivity}` };
    } catch (error) {
        console.error('setSensitivity failed:', error);
        return { success: false, error: 'Could not update sensitivity' };
    }
};

export const getListName = async (): Promise<string> => {
    try {
        const session = await auth.api.getSession({
            headers: await headers(),
        });

        if (!session?.user) return 'My Watchlist';

        await connectToDatabase();

        const prefs = await Preferences.findOne({
            userId: session.user.id,
        }).lean();

        return (prefs?.listName as string) || 'My Watchlist';
    } catch {
        return 'My Watchlist';
    }
};

export const setListName = async (listName: string) => {
    try {
        const session = await auth.api.getSession({
            headers: await headers(),
        });

        if (!session?.user) redirect('/sign-in');

        const clean = (listName || '').trim().slice(0, 40);

        if (!clean) {
            return {
                success: false,
                error: 'Name cannot be empty',
            };
        }

        await connectToDatabase();

        await Preferences.updateOne(
            { userId: session.user.id },
            {
                $set: {
                    listName: clean,
                    updatedAt: new Date(),
                },
            },
            { upsert: true }
        );

        revalidatePath('/watchlist');

        return {
            success: true,
            message: 'Renamed',
        };
    } catch (error) {
        console.error('setListName failed:', error);

        return {
            success: false,
            error: 'Could not rename',
        };
    }
};