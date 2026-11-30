import { SigningKeyResolver, type ResolvedSigningKey } from './signing-key.types.js';
export declare class IdentitySigningKeyResolver extends SigningKeyResolver {
    private readonly cacheTtlMs;
    private readonly negativeTtlMs;
    private readonly timeoutMs;
    private readonly cache;
    private readonly inFlight;
    resolve(clientId: string, keyId: string): Promise<ResolvedSigningKey | null>;
    private load;
    private isValidRecord;
    private numberFromEnv;
}
