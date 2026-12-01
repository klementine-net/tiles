import type { HandleClientError } from '@sveltejs/kit/hooks';
import { errorId, logFailure } from '#lib/error-id.js';

// A failure nobody expected, in the browser: a reference for the error page, the details in the
// console. An app's own error() and a framework error (a 404) are what they say: left as they are.
export const handleError: HandleClientError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	const id = errorId();
	logFailure(id, 'browser', event.url.pathname, error);
	return { id };
};
