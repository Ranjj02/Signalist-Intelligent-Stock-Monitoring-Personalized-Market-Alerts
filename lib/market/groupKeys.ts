/**
 * The five fixed comparison slots.
 *
 * Lives outside the 'use server' module because that file may only export async
 * functions — every export there becomes a callable server endpoint.
 */
export const GROUP_KEYS = [
    'wl1', 'wl2', 'wl3', 'wl4',
    'wl5', 'wl6', 'wl7', 'wl8',
] as const;

export type GroupKey = (typeof GROUP_KEYS)[number];