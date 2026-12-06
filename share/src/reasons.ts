/** Why someone reports a tile. Every report is exactly one of these. */
export const REASONS = ['harmful', 'illegal', 'private', 'rights', 'other'] as const;
export type Reason = (typeof REASONS)[number];

/** A report's words, in characters. */
export const REPORT_LIMITS = { note: 2000, contact: 254 } as const;
