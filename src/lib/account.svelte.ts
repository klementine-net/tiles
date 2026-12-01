import { getContext, setContext } from 'svelte';
import type { ConvexClient } from 'convex/browser';
import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { codeOf } from './i18n.js';

/**
 * The signed-in person's place in the app, as every page needs it. Exactly one of:
 * - `signed-out`: nobody to set up (Kinde is on, no session);
 * - `loading`: the account is being set up (first sign-in) or checked (every start);
 * - `error`: that failed; `code` says why;
 * - `ready`: `workspaceId` is the workspace to show.
 */
export type AccountState =
	| { status: 'signed-out' }
	| { status: 'loading' }
	| { status: 'error'; code: string | undefined }
	| { status: 'ready'; workspaceId: Id<'workspaces'> };

/** Where this device keeps the workspace last opened (a person can be in several). */
const LAST_WORKSPACE = 'artifacts.workspace';

function lastWorkspace(): string | null {
	try {
		return localStorage.getItem(LAST_WORKSPACE);
	} catch {
		return null;
	}
}

/** What a workspace that was just made gets before it is first shown (its example tile). */
export type Welcome = (client: ConvexClient, workspaceId: Id<'workspaces'>) => Promise<unknown>;

export class Account {
	state = $state<AccountState>({ status: 'loading' });
	#welcome: Welcome | undefined;

	constructor(signedIn: boolean, welcome?: Welcome) {
		this.state = signedIn ? { status: 'loading' } : { status: 'signed-out' };
		this.#welcome = welcome;
	}

	/**
	 * Creates the person or refreshes them and brings their workspaces in step with their
	 * organisations; safe to call again. A workspace this call made is welcomed before it is
	 * shown (once: the server names it only to the call that made it); if that fails, it starts
	 * empty. Opens the workspace last opened on this device when the person is still in it,
	 * else the one the server names.
	 */
	async ensure(client: ConvexClient) {
		this.state = { status: 'loading' };
		try {
			const { workspaceId, workspaceIds, started } = await client.mutation(api.account.ensure, {});
			await Promise.all(
				started.map((id) =>
					this.#welcome?.(client, id).catch((e) => console.warn('[account] welcome failed', e))
				)
			);
			const last = workspaceIds.find((id) => id === lastWorkspace());
			this.state = { status: 'ready', workspaceId: last ?? workspaceId };
		} catch (e) {
			console.error('[account] ensure failed', e);
			this.state = { status: 'error', code: codeOf(e) };
		}
	}

	/** Opens another of the person's workspaces and remembers it on this device. */
	open(workspaceId: Id<'workspaces'>) {
		if (this.state.status !== 'ready') return;
		this.state = { status: 'ready', workspaceId };
		try {
			localStorage.setItem(LAST_WORKSPACE, workspaceId);
		} catch {
			// No storage (a private window): the choice holds until the page is left.
		}
	}
}

const KEY = Symbol('account');

/** The root layout makes one per page load. */
export const provideAccount = (signedIn: boolean, welcome?: Welcome) =>
	setContext(KEY, new Account(signedIn, welcome));

/** The account the root layout provides. */
export const useAccount = () => getContext<Account>(KEY);
