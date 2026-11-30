import { type BankAdapter, type BankCategory } from './bank-adapter.types.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';
export declare class BankAdapterRegistry {
    private readonly adapters;
    constructor(sandboxBankAdapter: SandboxBankAdapter);
    get(category?: BankCategory): BankAdapter;
}
