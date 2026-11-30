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
import { Body, Controller, Get, HttpCode, HttpStatus, InternalServerErrorException, Param, Post, Req, } from '@nestjs/common';
import { PaymentServiceClient, } from './payment-service.client.js';
import { Public } from './public.decorator.js';
let AppController = class AppController {
    paymentService;
    constructor(paymentService) {
        this.paymentService = paymentService;
    }
    getHealth() {
        return { service: 'api-gateway', status: 'ok' };
    }
    createPaymentIntent(request, body) {
        const context = request.requestContext;
        if (!context) {
            throw new InternalServerErrorException('Request context is unavailable');
        }
        return this.paymentService.createPaymentIntent(body, context);
    }
    confirmPaymentIntent(request, paymentId, body) {
        const context = request.requestContext;
        if (!context) {
            throw new InternalServerErrorException('Request context is unavailable');
        }
        return this.paymentService.confirmPaymentIntent(paymentId, body, context);
    }
    createAuthorizationSession(request, paymentId) {
        const context = request.requestContext;
        if (!context) {
            throw new InternalServerErrorException('Request context is unavailable');
        }
        return this.paymentService.createAuthorizationSession(paymentId, context);
    }
};
__decorate([
    Public(),
    Get('health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "getHealth", null);
__decorate([
    Post('v1/payment-intents'),
    HttpCode(HttpStatus.CREATED),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "createPaymentIntent", null);
__decorate([
    Post('v1/payment-intents/:paymentId/confirm'),
    HttpCode(HttpStatus.OK),
    __param(0, Req()),
    __param(1, Param('paymentId')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "confirmPaymentIntent", null);
__decorate([
    Post('v1/payment-intents/:paymentId/authorization-session'),
    HttpCode(HttpStatus.CREATED),
    __param(0, Req()),
    __param(1, Param('paymentId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "createAuthorizationSession", null);
AppController = __decorate([
    Controller(),
    __metadata("design:paramtypes", [PaymentServiceClient])
], AppController);
export { AppController };
//# sourceMappingURL=app.controller.js.map