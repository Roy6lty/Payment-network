import {
  createHash,
  generateKeyPairSync,
  randomUUID,
  sign,
  type KeyObject,
} from 'node:crypto';

export interface TestKeyPair {
  privateKey: KeyObject;
  publicKey: KeyObject;
  publicKeyDerBase64: string;
}

export function createTestKeyPair(): TestKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');

  return {
    privateKey,
    publicKey,
    publicKeyDerBase64: publicKey
      .export({ type: 'spki', format: 'der' })
      .toString('base64'),
  };
}

export interface SignatureInput {
  clientId: string;
  keyId: string;
  method: string;
  path: string;
  body?: unknown;
  timestamp?: string;
  nonce?: string;
}

export function signatureHeaders(
  privateKey: KeyObject,
  input: SignatureInput,
): Record<string, string> {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const nonce = input.nonce ?? randomUUID();
  const rawBody = input.body === undefined ? '' : JSON.stringify(input.body);
  const bodyHash = createHash('sha256').update(rawBody).digest('hex');
  const canonical = [
    input.method.toUpperCase(),
    input.path,
    timestamp,
    nonce,
    bodyHash,
  ].join('\n');
  const signature = sign(null, Buffer.from(canonical), privateKey).toString(
    'base64url',
  );

  return {
    'x-client-id': input.clientId,
    'x-key-id': input.keyId,
    'x-timestamp': timestamp,
    'x-nonce': nonce,
    'x-signature': signature,
  };
}
