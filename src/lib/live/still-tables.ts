import { getContext, setContext } from 'svelte';

/*
 * A shared copy (src/lib/kinds/shared.ts) has no data layer behind it: the rows its charts show
 * are in it. The page that shows one says so here, and no chart on it asks for another tile.
 */
const KEY = Symbol('still-tables');

/** Every table under this component is the rows it was given. Call it while setting up. */
export const provideStillTables = () => setContext(KEY, true);
export const tablesAreStill = () => getContext<boolean | undefined>(KEY) === true;
