import type { KeyObject } from 'node:crypto';

export type SigningKeyStatus = 'ACTIVE' | 'RETIRING' | 'REVOKED';

export interface SigningKeyRecord {
  clientId: string;
  keyId: string;
  algorithm: 'Ed25519';
  publicKey: string;
  status: SigningKeyStatus;
  validFrom?: string;
  validTo?: string;
}

export interface ResolvedSigningKey {
  clientId: string;
  keyId: string;
  keyObject: KeyObject;
  status: SigningKeyStatus;
  validFrom?: number;
  validTo?: number;
}

export abstract class SigningKeyResolver {
  abstract resolve(
    clientId: string,
    keyId: string,
  ): Promise<ResolvedSigningKey | null>;

  abstract invalidate(clientId: string, keyId: string): void;

  abstract clear(): void;
}
