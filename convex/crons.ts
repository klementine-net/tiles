import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

/** What has been in the trash for `LIMITS.trashDays` is deleted for good (purge.ts). */
crons.interval('empty the trash of old tiles', { hours: 6 }, internal.purge.expired, {});

/** Pictures no tile names, and addresses for one that nobody used (pictures.ts). */
crons.interval('delete unused pictures', { hours: 6 }, internal.pictures.sweep, {});

export default crons;
