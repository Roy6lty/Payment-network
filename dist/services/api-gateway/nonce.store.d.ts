import { type OnModuleDestroy } from '@nestjs/common';
export declare abstract class NonceStore {
    abstract consume(clientId: string, nonce: string, ttlMs: number): Promise<boolean>;
}
export declare class InMemoryNonceStore extends NonceStore implements OnModuleDestroy {
    private readonly entries;
    private readonly sweeper;
    constructor();
    consume(clientId: string, nonce: string, ttlMs: number): Promise<boolean>;
    onModuleDestroy(): void;
    private sweep;
}
