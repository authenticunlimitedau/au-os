/**
 * AU-OS v3.0 — Layer 1: Chromebook Hardware Security & Dormant Vault (auth_passkey.js)
 * - W3C WebAuthn / FIDO2 Passkeys (Titan C on Chromebook, Titan M2 on Pixel 10) with PRF extension
 * - PBKDF2-SHA256 (600,000 iterations) fallback wrapping a random AES-256-GCM vault DEK
 * - Ed25519 preferred signing keys with automatic ECDSA P-256 fallback for EIN multi-seat RBAC tokens
 * - Android-only WebNFC (NDEFReader) feature detection (gracefully hidden on ChromeOS)
 * - SecretSanitizer scrubbing secrets, tokens, VPN keys, EINs, and local paths
 * - Dormant empty-shell connectors requiring explicit human approval opt-in
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const PBKDF2_ITERATIONS = 600_000;

export function toBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(arr).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin);
}

export function fromBase64(b64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * SecretSanitizer — scrubs API keys, bearer tokens, VPN keys, passphrases, EINs, and local paths
 * before ANY log, Drive export, snapshot, or external API call.
 */
const SECRET_PATTERNS = [
  { name: 'google_api_key', regex: /\bAIza[0-9A-Za-z_-]{30,45}\b/g, replacement: '[REDACTED_GOOGLE_KEY]' },
  { name: 'openai_or_openrouter_key', regex: /\bsk-(?:or-v1-)?[0-9A-Za-z_-]{20,}\b/g, replacement: '[REDACTED_API_KEY]' },
  { name: 'groq_key', regex: /\bgsk_[0-9A-Za-z]{20,}\b/g, replacement: '[REDACTED_GROQ_KEY]' },
  { name: 'github_token', regex: /\bgh[pousr]_[0-9A-Za-z]{20,}\b/g, replacement: '[REDACTED_GH_TOKEN]' },
  { name: 'bearer_token', regex: /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi, replacement: 'Bearer [REDACTED_TOKEN]' },
  { name: 'wireguard_private_key', regex: /(PrivateKey\s*=\s*)[A-Za-z0-9+/=]{32,64}/gi, replacement: '$1[REDACTED_WG_KEY]' },
  { name: 'preshared_key', regex: /(PresharedKey\s*=\s*)[A-Za-z0-9+/=]{32,64}/gi, replacement: '$1[REDACTED_PSK]' },
  { name: 'passphrase_kv', regex: /\b((?:passphrase|password|secret|api[_-]?key|token)\s*[:=]\s*["'])(?![A-Z_]+\b)(?!\[REDACTED)([^\s"',}\]]{8,})(["'])/gi, replacement: '$1[REDACTED_SECRET]$3' },
  { name: 'ein_number', regex: /\b\d{2}-\d{7}\b/g, replacement: '[REDACTED_EIN]' },
  { name: 'unix_home_path', regex: /(?:\/home\/|\/Users\/)[A-Za-z0-9._-]+(?:\/[^\s"'`<>|]*)?/g, replacement: '[REDACTED_LOCAL_PATH]' },
  { name: 'windows_user_path', regex: /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+(?:\\[^\s"'`<>|]*)?/g, replacement: '[REDACTED_LOCAL_PATH]' }
];

export const SecretSanitizer = {
  scrubText(input) {
    if (typeof input !== 'string') return input;
    let out = input;
    for (const rule of SECRET_PATTERNS) {
      out = out.replace(rule.regex, rule.replacement);
    }
    return out;
  },

  scrubObject(value) {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') return this.scrubText(value);
    if (Array.isArray(value)) return value.map((item) => this.scrubObject(item));
    if (typeof value === 'object') {
      const clean = {};
      for (const [k, v] of Object.entries(value)) {
        if (/^(apiKey|token|secret|password|passphrase|privateKey|ein)$/i.test(k) && typeof v === 'string' && v.length > 0) {
          clean[k] = '[REDACTED_FIELD]';
        } else {
          clean[k] = this.scrubObject(v);
        }
      }
      return clean;
    }
    return value;
  },

  detectLeaks(text) {
    if (typeof text !== 'string') return [];
    const findings = [];
    for (const rule of SECRET_PATTERNS) {
      rule.regex.lastIndex = 0;
      if (rule.regex.test(text)) {
        findings.push(rule.name);
      }
    }
    return findings;
  }
};

/**
 * Hardware & Platform Capability Detection
 * Strictly feature-detects WebNFC (NDEFReader) as Android-only enhancement.
 */
export function detectHardwareSecurityCapabilities() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isChromeOS = /\bCrOS\b/i.test(ua);
  const isAndroid = /\bAndroid\b/i.test(ua);
  const isSecureContext = typeof globalThis.isSecureContext === 'boolean' ? globalThis.isSecureContext : true;
  const hasWebAuthn = typeof navigator !== 'undefined' && Boolean(navigator.credentials && globalThis.PublicKeyCredential);
  const hasWebNFC = typeof window !== 'undefined' && 'NDEFReader' in window && isAndroid && !isChromeOS;

  return {
    platform: isChromeOS ? 'Chromebook (ChromeOS / Titan C)' : isAndroid ? 'Android Chrome (Pixel / Titan M2)' : 'Desktop Chromium / Host',
    isChromeOS,
    isAndroid,
    isSecureContext,
    webAuthn: hasWebAuthn,
    webNFC: {
      supported: hasWebNFC,
      note: isChromeOS
        ? 'Gracefully skipped on ChromeOS (WebNFC NDEFReader is Android Chromium-only).'
        : hasWebNFC
          ? 'Android Chrome WebNFC (NDEFReader) available as enhancement.'
          : 'Not available in this browser; gracefully hidden.'
    }
  };
}

/**
 * Derive a 256-bit AES-GCM Key Encryption Key (KEK) from a user passphrase using PBKDF2-SHA256 (600,000 iterations).
 */
export async function deriveKekFromPassphrase(passphrase, saltBytes, iterations = PBKDF2_ITERATIONS) {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt']
  );
}

/**
 * Derive a 256-bit AES-GCM KEK from WebAuthn PRF output bytes via HKDF-SHA256.
 */
export async function deriveKekFromPrfSecret(prfBytes, saltBytes) {
  const ikm = await globalThis.crypto.subtle.importKey('raw', prfBytes, 'HKDF', false, ['deriveKey']);
  return globalThis.crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: textEncoder.encode('au-os-v3-vault-kek') },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

/**
 * Generate a random extractable AES-256-GCM Data Encryption Key (DEK) and wrap it with the KEK.
 */
export async function createWrappedVaultKey(kek) {
  const dek = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const wrapIv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await globalThis.crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv: wrapIv });
  return {
    dek,
    wrappedKeyB64: toBase64(new Uint8Array(wrapped)),
    wrapIvB64: toBase64(wrapIv)
  };
}

export async function unwrapVaultKey(wrappedKeyB64, wrapIvB64, kek) {
  return globalThis.crypto.subtle.unwrapKey(
    'raw',
    fromBase64(wrappedKeyB64),
    kek,
    { name: 'AES-GCM', iv: fromBase64(wrapIvB64) },
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

// Copy only the public derivation parameters and wrapped key. Never serialize the DEK.
export function validateVaultRecovery(record) {
  const isBase64 = (value, min, max = min) => {
    if (typeof value !== 'string' || value.length > Math.ceil(max / 3) * 4) return false;
    try {
      const bytes = fromBase64(value);
      return bytes.length >= min && bytes.length <= max && toBase64(bytes) === value;
    } catch {
      return false;
    }
  };
  if (record?.version !== 1 || !isBase64(record.wrappedKeyB64, 48) || !isBase64(record.wrapIvB64, 12)) {
    throw new Error('Invalid vault recovery record.');
  }
  const { version, mode, wrappedKeyB64, wrapIvB64 } = record;
  const common = { version, mode, wrappedKeyB64, wrapIvB64 };
  if (mode === 'pbkdf2' && isBase64(record.pbkdf2SaltB64, 16)) {
    // Version 1 fixes PBKDF2-SHA256 at 600,000 iterations.
    return { ...common, pbkdf2SaltB64: record.pbkdf2SaltB64 };
  }
  if (mode === 'webauthn-prf' && isBase64(record.prfSaltB64, 32) && isBase64(record.credentialIdB64, 1, 1023)) {
    return { ...common, prfSaltB64: record.prfSaltB64, credentialIdB64: record.credentialIdB64 };
  }
  throw new Error('Invalid vault unlock parameters.');
}

export async function unlockVaultRecovery(record, passphrase) {
  const recovery = validateVaultRecovery(record);
  let kek;
  if (recovery.mode === 'pbkdf2') {
    if (!passphrase) throw new Error('Enter the original vault passphrase.');
    kek = await deriveKekFromPassphrase(passphrase, fromBase64(recovery.pbkdf2SaltB64));
  } else {
    const { prfFirst } = await authenticatePasskeyWithPrf(recovery.credentialIdB64, recovery.prfSaltB64);
    if (!prfFirst) throw new Error('The original passkey did not return PRF output.');
    kek = await deriveKekFromPrfSecret(prfFirst, fromBase64(recovery.prfSaltB64));
  }
  try {
    return await unwrapVaultKey(recovery.wrappedKeyB64, recovery.wrapIvB64, kek);
  } catch {
    throw new Error('Unable to unlock the vault with that credential.');
  }
}

/**
 * Encrypt / decrypt arbitrary JSON payloads with AES-256-GCM.
 */
export async function encryptVaultPayload(payloadObj, dek, meta = {}) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = textEncoder.encode(JSON.stringify(payloadObj));
  const ciphertext = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dek, plaintext);
  return {
    format: 'au-vault.enc.json',
    version: '3.0',
    alg: 'AES-256-GCM',
    createdAt: new Date().toISOString(),
    meta: SecretSanitizer.scrubObject(meta),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext))
  };
}

export async function decryptVaultPayload(envelope, dek) {
  if (!envelope || envelope.format !== 'au-vault.enc.json') {
    throw new Error('Invalid AU-OS vault envelope format.');
  }
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(envelope.iv) },
    dek,
    fromBase64(envelope.ciphertext)
  );
  return JSON.parse(textDecoder.decode(decrypted));
}

/**
 * Register a W3C WebAuthn / FIDO2 Passkey backed by Titan C / Titan M2 with PRF extension request.
 * Never attempts to extract raw FIDO2 private keys.
 */
export async function registerPasskeyWithPrf(userName = 'operator@authenticunlimited.au') {
  if (typeof navigator === 'undefined' || !navigator.credentials || !globalThis.PublicKeyCredential) {
    throw new Error('WebAuthn is unavailable in this environment. Use PBKDF2-SHA256 fallback.');
  }
  const challenge = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const userId = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const prfSalt = globalThis.crypto.getRandomValues(new Uint8Array(32));

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Authentic Unlimited AU-OS v3.0', id: location.hostname || 'localhost' },
      user: { id: userId, name: userName, displayName: 'AU-OS Operator' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -8 },  // Ed25519
        { type: 'public-key', alg: -7 }   // ES256 (ECDSA P-256)
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required'
      },
      timeout: 60_000,
      extensions: {
        prf: { eval: { first: prfSalt } }
      }
    }
  });

  const ext = credential.getClientExtensionResults ? credential.getClientExtensionResults() : {};
  const prfEnabled = Boolean(ext?.prf?.enabled);
  const prfFirst = ext?.prf?.results?.first ? new Uint8Array(ext.prf.results.first) : null;

  return {
    credentialIdB64: toBase64(new Uint8Array(credential.rawId)),
    prfSaltB64: toBase64(prfSalt),
    prfEnabled,
    prfFirst
  };
}

/**
 * Unlock via existing WebAuthn passkey (PRF output if supported, otherwise indicates fallback).
 */
export async function authenticatePasskeyWithPrf(credentialIdB64, prfSaltB64) {
  if (typeof navigator === 'undefined' || !navigator.credentials) {
    throw new Error('WebAuthn is unavailable in this environment.');
  }
  const challenge = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ type: 'public-key', id: fromBase64(credentialIdB64) }],
      userVerification: 'required',
      timeout: 60_000,
      extensions: {
        prf: { eval: { first: fromBase64(prfSaltB64) } }
      }
    }
  });
  const ext = assertion.getClientExtensionResults ? assertion.getClientExtensionResults() : {};
  const prfFirst = ext?.prf?.results?.first ? new Uint8Array(ext.prf.results.first) : null;
  return { authenticated: true, prfFirst };
}

/**
 * Signing Keys: Ed25519 preferred with automatic ECDSA P-256 fallback for EIN-signed multi-seat RBAC tokens.
 */
export async function generateSigningKeyPair() {
  try {
    const keyPair = await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    return { algorithm: 'Ed25519', keyPair };
  } catch {
    const keyPair = await globalThis.crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    return { algorithm: 'ECDSA-P256', keyPair };
  }
}

export async function issueRbacToken(signingBundle, claims) {
  const header = { alg: signingBundle.algorithm, typ: 'AU-RBAC-v3' };
  const payload = {
    iss: 'authentic-unlimited-au-os',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    seat: claims.seat || 'operator-1',
    role: claims.role || 'owner',
    einHash: claims.einHash || 'sha256:dormant-unconfigured',
    scopes: Array.isArray(claims.scopes) ? claims.scopes : ['read:vault', 'stage:slot_b']
  };
  const encodedHeader = toBase64(textEncoder.encode(JSON.stringify(header)));
  const encodedPayload = toBase64(textEncoder.encode(JSON.stringify(payload)));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signParams = signingBundle.algorithm === 'Ed25519'
    ? { name: 'Ed25519' }
    : { name: 'ECDSA', hash: 'SHA-256' };

  const sigBuf = await globalThis.crypto.subtle.sign(
    signParams,
    signingBundle.keyPair.privateKey,
    textEncoder.encode(signingInput)
  );
  return `${signingInput}.${toBase64(new Uint8Array(sigBuf))}`;
}

export async function verifyRbacToken(signingBundle, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return { valid: false, reason: 'Malformed token' };
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const header = JSON.parse(textDecoder.decode(fromBase64(encodedHeader)));
  const payload = JSON.parse(textDecoder.decode(fromBase64(encodedPayload)));

  const verifyParams = header.alg === 'Ed25519'
    ? { name: 'Ed25519' }
    : { name: 'ECDSA', hash: 'SHA-256' };

  const ok = await globalThis.crypto.subtle.verify(
    verifyParams,
    signingBundle.keyPair.publicKey,
    fromBase64(encodedSig),
    textEncoder.encode(`${encodedHeader}.${encodedPayload}`)
  );
  const expired = typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000);
  return { valid: ok && !expired, expired, header, payload };
}

/**
 * Dormant Empty-Shell Connector Adapters
 * Zero sensitive data stored until explicitly opted in with human approval hard-stop.
 */
export function createDormantConnectors() {
  return [
    {
      id: 'education_coursera',
      label: 'Education / Coursera Exports',
      status: 'DORMANT',
      accessMode: 'Read-only static notebook/JSON import',
      optedIn: false,
      endpoint: null,
      notes: 'Ingests user-exported Coursera & Google Cloud notebooks into learning_ingestion/.'
    },
    {
      id: 'banking_readonly',
      label: 'Banking (SimpleFIN / Plaid Read-Only)',
      status: 'DORMANT',
      accessMode: 'Read-only balance/transaction sync (opt-in)',
      optedIn: false,
      endpoint: null,
      notes: 'Empty shell. SimpleFIN ($15/yr) or Plaid sandbox requires explicit user opt-in and BYO token.'
    },
    {
      id: 'loans_monitor',
      label: 'Loans & Amortization Tracker',
      status: 'DORMANT',
      accessMode: 'Local encrypted ledger only',
      optedIn: false,
      endpoint: null,
      notes: 'No external transmission. Stores encrypted schedule snapshots locally in OPFS.'
    },
    {
      id: 'credit_monitoring',
      label: 'Credit Monitoring Shell',
      status: 'DORMANT',
      accessMode: 'Manual PDF/JSON report ingestion',
      optedIn: false,
      endpoint: null,
      notes: 'Zero credentials stored. Scrubs PII via SecretSanitizer before any report export.'
    },
    {
      id: 'ein_grants_subsidies',
      label: 'EIN Grants & Subsidies (SBA / Grants.gov Search2)',
      status: 'DORMANT',
      accessMode: 'Keyless public search (Grants.gov Search2)',
      optedIn: false,
      endpoint: 'https://api.grants.gov/v1/api/search2',
      notes: 'Read-only federal grant discovery. Human approval required before external draft submission.'
    }
  ];
}
