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
import { PaymentServiceClient } from './payment-service.client.js';
let AuthorizationCallbackService = class AuthorizationCallbackService {
    paymentServiceClient;
    constructor(paymentServiceClient) {
        this.paymentServiceClient = paymentServiceClient;
    }
    async handle(input) {
        this.validate(input);
        await this.paymentServiceClient.recordAuthorization(input);
        return { accepted: true };
    }
    validate(input) {
        if (!input || typeof input !== 'object') {
            throw new BadRequestException('Authorization callback body is required');
        }
        if (!this.isRequiredString(input.paymentId)) {
            throw new BadRequestException('paymentId is required');
        }
        if (!this.isRequiredString(input.sessionId)) {
            throw new BadRequestException('sessionId is required');
        }
        if (input.status !== 'AUTHORIZED' && input.status !== 'DECLINED') {
            throw new BadRequestException('status must be AUTHORIZED or DECLINED');
        }
        if (!this.isRequiredString(input.authorizationReference)) {
            throw new BadRequestException('authorizationReference is required');
        }
        if (input.declineCode !== undefined &&
            typeof input.declineCode !== 'string') {
            throw new BadRequestException('declineCode must be a string');
        }
        if (typeof input.bankTimestamp !== 'string' ||
            Number.isNaN(new Date(input.bankTimestamp).getTime())) {
            throw new BadRequestException('bankTimestamp must be an ISO timestamp');
        }
    }
    isRequiredString(value) {
        return typeof value === 'string' && value.trim().length > 0;
    }
};
AuthorizationCallbackService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [PaymentServiceClient])
], AuthorizationCallbackService);
export { AuthorizationCallbackService };
//# sourceMappingURL=authorization-callback.service.js.map