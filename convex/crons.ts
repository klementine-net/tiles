import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

/** What has been in the trash for `LIMITS.trashDays` is deleted for good (purge.ts). */
crons.interval('empty the trash of old tiles', { hours: 6 }, internal.purge.expired, {});

/** Versions older than `LIMITS.historyDays` go, except each tile's newest (history.ts). */
crons.interval('drop old versions', { hours: 6 }, internal.history.expired, {});

export default crons;
