import ChartBar from 'phosphor-svelte/lib/ChartBar';
import ChartLine from 'phosphor-svelte/lib/ChartLine';
import Hash from 'phosphor-svelte/lib/Hash';
import Table from 'phosphor-svelte/lib/Table';
import TextT from 'phosphor-svelte/lib/TextT';
import { m } from '#lib/paraglide/messages.js';
import type { CardKind } from './model.js';

/* What each kind of card is called and its glyph, for the add menu, the dialog and an untitled card. */

export const CARD_LABELS: Record<CardKind, () => string> = {
	stat: m.dash_kind_stat,
	line: m.dash_kind_line,
	bar: m.dash_kind_bar,
	table: m.dash_kind_table,
	text: m.dash_kind_text
};

export const CARD_ICONS = { stat: Hash, line: ChartLine, bar: ChartBar, table: Table, text: TextT };

/** The same in one word each, where five stand in a row (the dialog's choice). */
export const CARD_SHORT: Record<CardKind, () => string> = {
	...CARD_LABELS,
	line: m.dash_kind_line_short,
	bar: m.dash_kind_bar_short
};

export const cardName = (kind: CardKind) => CARD_LABELS[kind]();
