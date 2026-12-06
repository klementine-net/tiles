/*
 * The link's secret. 24 characters of 58 (no 0, O, I, l) are 140 random bits: knowing a thousand
 * links says nothing about the next one, and trying addresses finds none.
 */
const LETTERS = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const LENGTH = 24;
const SHAPE = new RegExp(`^[${LETTERS}]{${LENGTH}}$`);

export function newToken(length = LENGTH): string {
	let token = '';
	while (token.length < length) {
		// A byte of 232 and more is thrown away: with it, the first letters would come more often.
		for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
			if (byte < LETTERS.length * 4 && token.length < length)
				token += LETTERS[byte % LETTERS.length];
		}
	}
	return token;
}

/** Whether this can be a link's secret at all: asked before the database is. */
export const isToken = (text: string): boolean => SHAPE.test(text);

export async function sha256(text: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
