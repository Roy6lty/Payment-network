var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, } from '@nestjs/common';
import { PaymentIntentService } from './payment-intent.service.js';
let AppController = class AppController {
    paymentIntentService;
    constructor(paymentIntentService) {
        this.paymentIntentService = paymentIntentService;
    }
    getHealth() {
        return { service: 'payment-service', status: 'ok' };
    }
    createPaymentIntent(body) {
        return this.paymentIntentService.create(body);
    }
    confirmPaymentIntent(paymentId, body, requestId, correlationId) {
        const context = { requestId, correlationId };
        return this.paymentIntentService.confirm(paymentId, body, context);
    }
    createAuthorizationSession(paymentId, requestId, correlationId) {
        const context = { requestId, correlationId };
        return this.paymentIntentService.createAuthorizationSession(paymentId, context);
    }
    recordAuthorizationCallback(paymentId, body) {
        return this.paymentIntentService.recordAuthorizationCallback(paymentId, body);
    }
};
__decorate([
    Get('health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "getHealth", null);
__decorate([
    Post('payment-intents'),
    HttpCode(HttpStatus.CREATED),
    __param(0, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Object)
], AppController.prototype, "createPaymentIntent", null);
__decorate([
    Post('payment-intents/:paymentId/confirm'),
    HttpCode(HttpStatus.OK),
    __param(0, Param('paymentId')),
    __param(1, Body()),
    __param(2, Headers('x-request-id')),
    __param(3, Headers('x-correlation-id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, String, String]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "confirmPaymentIntent", null);
__decorate([
    Post('payment-intents/:paymentId/authorization-session'),
    HttpCode(HttpStatus.CREATED),
    __param(0, Param('paymentId')),
    __param(1, Headers('x-request-id')),
    __param(2, Headers('x-correlation-id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "createAuthorizationSession", null);
__decorate([
    Post('payment-intents/:paymentId/authorization-callback'),
    HttpCode(HttpStatus.OK),
    __param(0, Param('paymentId')),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Object)
], AppController.prototype, "recordAuthorizationCallback", null);
AppController = __decorate([
    Controller(),
    __metadata("design:paramtypes", [PaymentIntentService])
], AppController);
export { AppController };
//# sourceMappingURL=app.controller.js.map