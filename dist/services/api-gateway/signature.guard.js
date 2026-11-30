var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable, UnauthorizedException, } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash, verify } from 'node:crypto';
import { NonceStore } from './nonce.store.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { SigningKeyResolver } from './signing-key.types.js';
const DEFAULT_MAX_SKEW_MS = 300_000;
const MAX_NONCE_LENGTH = 128;
let SignatureGuard = class SignatureGuard {
    reflector;
    signingKeyResolver;
    nonceStore;
    constructor(reflector, signingKeyResolver, nonceStore) {
        this.reflector = reflector;
        this.signingKeyResolver = signingKeyResolver;
        this.nonceStore = nonceStore;
    }
    async canActivate(context) {
        const isPublic = this.reflector.getAllAndOverride(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic) {
            return true;
        }
        const request = context
            .switchToHttp()
            .getRequest();
        const clientId = this.header(request, 'x-client-id');
        const keyId = this.header(request, 'x-key-id');
        const timestamp = this.header(request, 'x-timestamp');
        const nonce = this.header(request, 'x-nonce');
        const signature = this.header(request, 'x-signature');
        if (!clientId || !keyId || !timestamp || !nonce || !signature) {
            throw new UnauthorizedException('Missing request signature headers');
        }
        const maxSkewMs = this.maxSkewMs();
        const timestampMs = Date.parse(timestamp);
        if (Number.isNaN(timestampMs) ||
            Math.abs(Date.now() - timestampMs) > maxSkewMs) {
            throw new UnauthorizedException('Stale or invalid request timestamp');
        }
        if (nonce.length > MAX_NONCE_LENGTH) {
            throw new UnauthorizedException('Invalid request nonce');
        }
        const signingKey = await this.signingKeyResolver.resolve(clientId, keyId);
        const now = Date.now();
        if (!signingKey || signingKey.status === 'REVOKED') {
            throw new UnauthorizedException('Unknown or revoked signing key');
        }
        if ((signingKey.validFrom !== undefined && now < signingKey.validFrom) ||
            (signingKey.validTo !== undefined && now > signingKey.validTo)) {
            throw new UnauthorizedException('Signing key is not valid at this time');
        }
        const rawBody = request.rawBody ?? Buffer.alloc(0);
        const bodyHash = createHash('sha256').update(rawBody).digest('hex');
        const canonical = [
            request.method.toUpperCase(),
            request.originalUrl,
            timestamp,
            nonce,
            bodyHash,
        ].join('\n');
        let signatureValid = false;
        try {
            signatureValid = verify(null, Buffer.from(canonical), signingKey.keyObject, Buffer.from(signature, 'base64url'));
        }
        catch {
            signatureValid = false;
        }
        if (!signatureValid) {
            throw new UnauthorizedException('Invalid request signature');
        }
        const fresh = await this.nonceStore.consume(clientId, nonce, Math.max(maxSkewMs * 2, 60_000));
        if (!fresh) {
            throw new UnauthorizedException('Replayed request nonce');
        }
        const participant = { clientId, keyId };
        request.participant = participant;
        if (request.requestContext) {
            request.requestContext.participant = participant;
        }
        return true;
    }
    header(request, name) {
        const value = request.header(name);
        return value && value.trim().length > 0 ? value.trim() : undefined;
    }
    maxSkewMs() {
        const parsed = Number(process.env.SIGNATURE_MAX_SKEW_MS ?? DEFAULT_MAX_SKEW_MS);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_SKEW_MS;
    }
};
SignatureGuard = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [Reflector,
        SigningKeyResolver,
        NonceStore])
], SignatureGuard);
export { SignatureGuard };
//# sourceMappingURL=signature.guard.js.map