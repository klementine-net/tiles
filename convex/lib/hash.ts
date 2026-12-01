import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/** Pure-JS SHA-256, synchronous, so queries and mutations hash tokens the same way. */
export const sha256hex = (s: string) => bytesToHex(sha256(utf8ToBytes(s)));
