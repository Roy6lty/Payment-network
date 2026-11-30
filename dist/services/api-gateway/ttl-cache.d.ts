export declare class TtlCache<Value> {
    private readonly maxEntries;
    private readonly ttlMs;
    private readonly entries;
    constructor(maxEntries: number, ttlMs: number);
    get(key: string): Value | undefined;
    set(key: string, value: Value, ttlMs?: number): void;
}
