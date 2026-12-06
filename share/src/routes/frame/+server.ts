import type { RequestHandler } from './$types';
import { strangerFrame } from '#lib/kinds/page/stranger-frame.js';

/** `GET /frame`: the empty frame a shared page runs in, the same for all of them. */
export const GET: RequestHandler = ({ request, url }) => strangerFrame(request, url.origin);
