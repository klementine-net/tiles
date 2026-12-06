/*
 * The page a person can start from: a list everyone ticks off together. It is an ordinary page
 * (what an agent would write), short enough to read, and it shows the one thing a page is for:
 * what someone changes is kept with `tile.data`, so everyone with the page open sees it.
 */

export type ExampleWords = {
	title: string;
	hint: string;
	placeholder: string;
	add: string;
	empty: string;
	remove: string;
};

const html = (text: string) =>
	text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');

/** A word for inside the page's script: a string literal that cannot end the script element. */
const js = (text: string) => JSON.stringify(text).replaceAll('<', '\\u003c');

/** The example's HTML, in the words given (the viewer's language when it is made). */
export function examplePage(words: ExampleWords): string {
	return `<h1>${html(words.title)}</h1>
<p class="muted">${html(words.hint)}</p>

<form id="add" class="row">
	<input id="text" class="grow" maxlength="200" autocomplete="off" placeholder="${html(words.placeholder)}" aria-label="${html(words.placeholder)}">
	<button type="submit">${html(words.add)}</button>
</form>
<ul id="list"></ul>
<p id="empty" class="muted">${html(words.empty)}</p>

<style>
	#list { display: flex; flex-direction: column; gap: 8px; margin: 20px 0 0; padding: 0; list-style: none; }
	#list li { display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 16px; }
	#list span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	#list .done span { color: var(--ink-3); }
	#empty { margin-top: 20px; }
	/* A phone: words first, what can be pressed under them on a row of its own. */
	@media (max-width: 30rem) {
		#add { flex-direction: column; align-items: stretch; }
		#list li { flex-wrap: wrap; padding: 12px 16px; }
		#list span { flex-basis: 60%; }
		#list small { flex: 1 0 100%; }
		#list button { flex: 1 0 100%; }
	}
</style>

<script>
	const list = document.getElementById('list');
	const empty = document.getElementById('empty');
	const field = document.getElementById('text');

	// Called now and after every change, whoever made it: the list is drawn from what is kept.
	tile.data.on('items', (items) => {
		items.sort((a, b) => a.value.at - b.value.at);
		list.replaceChildren(...items.map(({ key, value }) => {
			const row = document.createElement('li');
			row.className = value.done ? 'card done' : 'card';
			const box = document.createElement('input');
			box.type = 'checkbox';
			box.checked = value.done;
			box.setAttribute('aria-label', value.text);
			box.onchange = () => tile.data.set('items', key, { ...value, done: box.checked });
			const text = document.createElement('span');
			text.textContent = value.text;
			const who = document.createElement('small');
			who.textContent = value.by;
			const remove = document.createElement('button');
			remove.className = 'quiet';
			remove.textContent = ${js(words.remove)};
			remove.setAttribute('aria-label', ${js(words.remove)} + ': ' + value.text);
			remove.onclick = () => tile.data.remove('items', key);
			row.append(box, text, who, remove);
			return row;
		}));
		empty.hidden = items.length > 0;
	});

	document.getElementById('add').onsubmit = (event) => {
		event.preventDefault();
		const text = field.value.trim();
		if (!text) return;
		tile.data.set('items', tile.key(), { text, done: false, by: tile.me.name, at: Date.now() });
		field.value = '';
	};
</script>
`;
}
