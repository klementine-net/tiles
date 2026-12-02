import type { Aggregate, AggregateFn, TimeGranularity } from '#lib/kinds/aggregate.js';
import { m } from '#lib/paraglide/messages.js';

/* What a sheet's summing up is called on the screen (aggregate.ts): its values, its spans of time, and one line that says it all. */

export const AGGREGATE_WORDS: Record<AggregateFn, () => string> = {
	count: m.agg_count,
	sum: m.agg_sum,
	avg: m.agg_avg,
	min: m.agg_min,
	max: m.agg_max
};

export const SPAN_WORDS: Record<TimeGranularity, () => string> = {
	hour: m.agg_hour,
	day: m.agg_day,
	week: m.agg_week,
	month: m.agg_month,
	quarter: m.agg_quarter,
	year: m.agg_year
};

/** The spans of time the dialog offers, as a choice reads them. */
export const SPAN_OPTIONS: Record<Exclude<TimeGranularity, 'hour'>, () => string> = {
	day: m.agg_opt_day,
	week: m.agg_opt_week,
	month: m.agg_opt_month,
	quarter: m.agg_opt_quarter,
	year: m.agg_opt_year
};

/** „Sum of Amount, by Region, per month“: what a card's numbers are, under it. */
export function aggregateLine(aggregate: Aggregate): string {
	const [only, ...more] = aggregate.aggregations;
	const value =
		more.length > 0
			? m.agg_summed()
			: only.fn === 'count'
				? AGGREGATE_WORDS.count()
				: m.agg_value_of({ value: AGGREGATE_WORDS[only.fn](), column: only.field ?? '' });
	return [
		value,
		...(aggregate.groupBy ?? []).map((group) => m.agg_by({ group })),
		...(aggregate.timeBucket
			? [m.agg_per({ span: SPAN_WORDS[aggregate.timeBucket.granularity]() })]
			: [])
	].join(', ');
}
