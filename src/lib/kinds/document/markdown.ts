import { marked, type Token, type Tokens } from 'marked';
import {
	compactBlock,
	mergeRuns,
	runsText,
	type Block,
	type BlockType,
	type Run
} from './blocks.ts';

/**
 * Markdown → blocks. Uses marked's lexer only (no HTML rendering): every block-level token becomes
 * one anchorable block, inline tokens become runs with marks. Lists flatten to `list-item` blocks
 * with a nesting `level`; blockquote paragraphs become `quote` blocks; tables become one
 * `table-row` block per row.
 */
export function markdownToBlocks(md: string): Block[] {
	const out: Block[] = [];
	let n = 0;
	const push = (type: BlockType, runs: Run[], extra: Partial<Block> = {}) => {
		const merged = mergeRuns(runs);
		out.push(compactBlock({ id: `b${++n}`, type, runs: merged, text: runsText(merged), ...extra }));
	};

	const walk = (tokens: Token[], ctx: { quote: boolean; listLevel: number }) => {
		for (const t of tokens) {
			switch (t.type) {
				case 'heading':
					push('heading', inline((t as Tokens.Heading).tokens), {
						level: (t as Tokens.Heading).depth
					});
					break;
				case 'paragraph':
					push(ctx.quote ? 'quote' : 'paragraph', inline((t as Tokens.Paragraph).tokens));
					break;
				case 'text': {
					const tt = t as Tokens.Text;
					push(
						ctx.quote ? 'quote' : 'paragraph',
						tt.tokens ? inline(tt.tokens) : [{ text: tt.text }]
					);
					break;
				}
				case 'blockquote':
					walk((t as Tokens.Blockquote).tokens, { ...ctx, quote: true });
					break;
				case 'list': {
					const list = t as Tokens.List;
					for (const item of list.items) {
						// A task item's box is its own token; the box is shown as ☐ or ☑ instead.
						const [first, ...rest] = item.tokens.filter((t) => t.type !== 'checkbox');
						const leads = first && (first.type === 'text' || first.type === 'paragraph');
						const firstRuns = leads ? inline((first as Tokens.Text).tokens ?? [first]) : [];
						const prefix = item.task ? [{ text: item.checked ? '☑ ' : '☐ ' }] : [];
						push('list-item', [...prefix, ...firstRuns], {
							level: ctx.listLevel,
							ordered: !!list.ordered
						});
						walk(leads ? rest : item.tokens, { ...ctx, listLevel: ctx.listLevel + 1 });
					}
					break;
				}
				case 'code':
					push('code', [{ text: (t as Tokens.Code).text }], {
						lang: (t as Tokens.Code).lang || undefined
					});
					break;
				case 'hr':
					push('hr', []);
					break;
				case 'table': {
					const tb = t as Tokens.Table;
					const row = (cells: Tokens.TableCell[]) =>
						cells.flatMap((c, i) => [...(i ? [{ text: '  ·  ' }] : []), ...inline(c.tokens)]);
					push('table-row', row(tb.header), { level: 0 });
					for (const r of tb.rows) push('table-row', row(r), { level: 1 });
					break;
				}
				case 'html':
					push('paragraph', [{ text: (t as Tokens.HTML).text.trim() }]);
					break;
				case 'space':
					break;
				default: {
					const any = t as Tokens.Generic;
					if (any.tokens) walk(any.tokens, ctx);
					else if (typeof any.raw === 'string' && any.raw.trim())
						push('paragraph', [{ text: any.raw.trim() }]);
				}
			}
		}
	};

	walk(marked.lexer(md), { quote: false, listLevel: 0 });
	return out;
}

function inline(tokens: Token[] | undefined, marks: string[] = [], href?: string): Run[] {
	const runs: Run[] = [];
	const run = (text: string) => ({ text, marks: marks.length ? marks : undefined, href });
	for (const t of tokens ?? []) {
		switch (t.type) {
			case 'text': {
				const tt = t as Tokens.Text;
				if (tt.tokens) runs.push(...inline(tt.tokens, marks, href));
				else runs.push(run(tt.text));
				break;
			}
			case 'escape':
				runs.push(run((t as Tokens.Escape).text));
				break;
			case 'strong':
				runs.push(...inline((t as Tokens.Strong).tokens, [...marks, 'strong'], href));
				break;
			case 'em':
				runs.push(...inline((t as Tokens.Em).tokens, [...marks, 'em'], href));
				break;
			case 'del':
				runs.push(...inline((t as Tokens.Del).tokens, [...marks, 'del'], href));
				break;
			case 'codespan':
				runs.push({ text: (t as Tokens.Codespan).text, marks: [...marks, 'code'], href });
				break;
			case 'link': {
				const l = t as Tokens.Link;
				runs.push(...inline(l.tokens, marks, l.href));
				break;
			}
			case 'image': {
				const im = t as Tokens.Image;
				runs.push({ text: im.text || im.href, marks, href: im.href });
				break;
			}
			case 'br':
				runs.push(run('\n'));
				break;
			case 'html':
				runs.push(run((t as Tokens.HTML).text));
				break;
			default: {
				const any = t as Tokens.Generic;
				if (any.tokens) runs.push(...inline(any.tokens, marks, href));
				else if (typeof any.raw === 'string') runs.push(run(any.raw));
			}
		}
	}
	return runs;
}
