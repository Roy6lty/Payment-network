export class TtlCache {
    maxEntries;
    ttlMs;
    entries = new Map();
    constructor(maxEntries, ttlMs) {
        this.maxEntries = maxEntries;
        this.ttlMs = ttlMs;
    }
    get(key) {
        const entry = this.entries.get(key);
        if (!entry) {
            return undefined;
        }
        if (entry.expiresAt <= Date.now()) {
            this.entries.delete(key);
            return undefined;
        }
        this.entries.delete(key);
        this.entries.set(key, entry);
        return entry.value;
    }
    set(key, value, ttlMs = this.ttlMs) {
        if (this.maxEntries > 0 &&
            this.entries.size >= this.maxEntries &&
            !this.entries.has(key)) {
            const oldestKey = this.entries.keys().next().value;
            if (oldestKey !== undefined) {
                this.entries.delete(oldestKey);
            }
        }
        this.entries.set(key, {
            value,
            expiresAt: Date.now() + ttlMs,
        });
    }
}
//# sourceMappingURL=ttl-cache.js.map