/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as agent from "../agent.js";
import type * as artifacts from "../artifacts.js";
import type * as connections from "../connections.js";
import type * as crons from "../crons.js";
import type * as history from "../history.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_documents from "../lib/documents.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_hash from "../lib/hash.js";
import type * as lib_history from "../lib/history.js";
import type * as lib_hues from "../lib/hues.js";
import type * as lib_live from "../lib/live.js";
import type * as lib_pictures from "../lib/pictures.js";
import type * as lib_share from "../lib/share.js";
import type * as live from "../live.js";
import type * as members from "../members.js";
import type * as notes from "../notes.js";
import type * as pictures from "../pictures.js";
import type * as pins from "../pins.js";
import type * as presence from "../presence.js";
import type * as projects from "../projects.js";
import type * as purge from "../purge.js";
import type * as queries from "../queries.js";
import type * as search from "../search.js";
import type * as sharing from "../sharing.js";
import type * as tokens from "../tokens.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  agent: typeof agent;
  artifacts: typeof artifacts;
  connections: typeof connections;
  crons: typeof crons;
  history: typeof history;
  "lib/access": typeof lib_access;
  "lib/auth": typeof lib_auth;
  "lib/documents": typeof lib_documents;
  "lib/errors": typeof lib_errors;
  "lib/hash": typeof lib_hash;
  "lib/history": typeof lib_history;
  "lib/hues": typeof lib_hues;
  "lib/live": typeof lib_live;
  "lib/pictures": typeof lib_pictures;
  "lib/share": typeof lib_share;
  live: typeof live;
  members: typeof members;
  notes: typeof notes;
  pictures: typeof pictures;
  pins: typeof pins;
  presence: typeof presence;
  projects: typeof projects;
  purge: typeof purge;
  queries: typeof queries;
  search: typeof search;
  sharing: typeof sharing;
  tokens: typeof tokens;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  presence: import("@convex-dev/presence/_generated/component.js").ComponentApi<"presence">;
};
