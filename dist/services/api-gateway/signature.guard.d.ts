import { type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { NonceStore } from './nonce.store.js';
import { SigningKeyResolver } from './signing-key.types.js';
export declare class SignatureGuard implements CanActivate {
    private readonly reflector;
    private readonly signingKeyResolver;
    private readonly nonceStore;
    constructor(reflector: Reflector, signingKeyResolver: SigningKeyResolver, nonceStore: NonceStore);
    canActivate(context: ExecutionContext): Promise<boolean>;
    private header;
    private maxSkewMs;
}
