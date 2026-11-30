import { BadRequestException, Injectable } from '@nestjs/common';
import {
  DEFAULT_BANK_CATEGORY,
  type BankAdapter,
  type BankCategory,
} from './bank-adapter.types.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';

@Injectable()
export class BankAdapterRegistry {
  private readonly adapters = new Map<BankCategory, BankAdapter>();

  constructor(sandboxBankAdapter: SandboxBankAdapter) {
    this.adapters.set(sandboxBankAdapter.category, sandboxBankAdapter);
  }

  get(category?: BankCategory): BankAdapter {
    const normalizedCategory =
      category?.trim().toUpperCase() || DEFAULT_BANK_CATEGORY;
    const adapter = this.adapters.get(normalizedCategory);

    if (!adapter) {
      throw new BadRequestException(
        `Unsupported bank category: ${normalizedCategory}`,
      );
    }

    return adapter;
  }
}
