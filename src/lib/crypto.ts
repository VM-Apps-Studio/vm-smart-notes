import { EncryptedPayload, JSONContent } from '../types/models';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBytes(length = 16): Uint8Array {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return arr;
}

async function deriveBits(secret: string, salt: Uint8Array, iterations = 100000): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );
  return crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
}

async function deriveAesKey(passcode: string, salt: Uint8Array, iterations = 100000): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function hashPin(pin: string, existingSaltB64?: string): Promise<{ hash: string; salt: string }> {
  const salt = existingSaltB64 ? fromBase64(existingSaltB64) : randomBytes(16);
  const bits = await deriveBits(pin, salt);
  return {
    hash: toBase64(new Uint8Array(bits)),
    salt: toBase64(salt),
  };
}

export async function verifyPin(pin: string, expectedHash: string, saltB64: string): Promise<boolean> {
  if (!pin || !expectedHash || !saltB64) return false;
  const { hash } = await hashPin(pin, saltB64);
  return hash === expectedHash;
}

export async function encryptNoteContent(
  content: JSONContent,
  plainText: string,
  title: string,
  passcode: string
): Promise<EncryptedPayload> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveAesKey(passcode, salt);
  const payload = JSON.stringify({ title, content, plainText });
  const encoded = new TextEncoder().encode(payload);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded
  );
  return {
    iv: toBase64(iv),
    salt: toBase64(salt),
    ciphertext: toBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptNoteContent(
  encrypted: EncryptedPayload,
  passcode: string
): Promise<{ title: string; content: JSONContent; plainText: string }> {
  const salt = fromBase64(encrypted.salt);
  const iv = fromBase64(encrypted.iv);
  const ciphertext = fromBase64(encrypted.ciphertext);
  const key = await deriveAesKey(passcode, salt);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );
  const decoded = new TextDecoder().decode(plainBuf);
  return JSON.parse(decoded);
}

const RECOVERY_WORDS = [
  'amber', 'banyan', 'cedar', 'dawn', 'emerald', 'falcon', 'ganges', 'harbor',
  'indigo', 'jasmine', 'kaveri', 'lotus', 'mango', 'neem', 'oasis', 'pebble',
  'quartz', 'river', 'saffron', 'tulsi', 'udaipur', 'valley', 'willow', 'zenith',
];

export function generateRecoveryPhrase(): string {
  const bytes = randomBytes(6);
  return Array.from(bytes)
    .map((b) => RECOVERY_WORDS[b % RECOVERY_WORDS.length])
    .join('-');
}
