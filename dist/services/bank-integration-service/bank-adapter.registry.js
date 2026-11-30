var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { BadRequestException, Injectable } from '@nestjs/common';
import { DEFAULT_BANK_CATEGORY, } from './bank-adapter.types.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';
let BankAdapterRegistry = class BankAdapterRegistry {
    adapters = new Map();
    constructor(sandboxBankAdapter) {
        this.adapters.set(sandboxBankAdapter.category, sandboxBankAdapter);
    }
    get(category) {
        const normalizedCategory = category?.trim().toUpperCase() || DEFAULT_BANK_CATEGORY;
        const adapter = this.adapters.get(normalizedCategory);
        if (!adapter) {
            throw new BadRequestException(`Unsupported bank category: ${normalizedCategory}`);
        }
        return adapter;
    }
};
BankAdapterRegistry = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [SandboxBankAdapter])
], BankAdapterRegistry);
export { BankAdapterRegistry };
//# sourceMappingURL=bank-adapter.registry.js.map