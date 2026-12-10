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
