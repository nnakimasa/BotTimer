import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

// SwitchBot API v1.1 の署名：token + t + nonce を secret で HMAC-SHA256 し、Base64 にする
export function signRequest(token: string, secret: string, t: string, nonce: string): string {
  const bytes = (s: string) => new TextEncoder().encode(s);
  return btoa(String.fromCharCode(...hmac(sha256, bytes(secret), bytes(token + t + nonce))));
}
