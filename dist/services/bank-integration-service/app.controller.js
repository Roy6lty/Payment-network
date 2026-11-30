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
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, } from '@nestjs/common';
import { AuthorizationSessionService } from './authorization-session.service.js';
let AppController = class AppController {
    authorizationSessionService;
    constructor(authorizationSessionService) {
        this.authorizationSessionService = authorizationSessionService;
    }
    getHealth() {
        return { service: 'bank-integration-service', status: 'ok' };
    }
    createAuthorizationSession(body) {
        return this.authorizationSessionService.create(body);
    }
    getAuthorizationSession(sessionId) {
        return this.authorizationSessionService.get(sessionId);
    }
    approveAuthorizationSession(sessionId) {
        return this.authorizationSessionService.approve(sessionId);
    }
    declineAuthorizationSession(sessionId) {
        return this.authorizationSessionService.decline(sessionId);
    }
    authorizePayment(body) {
        return this.authorizationSessionService.authorizePayment(body);
    }
};
__decorate([
    Get('health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "getHealth", null);
__decorate([
    Post('authorization-sessions'),
    HttpCode(HttpStatus.CREATED),
    __param(0, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "createAuthorizationSession", null);
__decorate([
    Get('sandbox/authorization-sessions/:sessionId'),
    __param(0, Param('sessionId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "getAuthorizationSession", null);
__decorate([
    Post('sandbox/authorization-sessions/:sessionId/approve'),
    HttpCode(HttpStatus.OK),
    __param(0, Param('sessionId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "approveAuthorizationSession", null);
__decorate([
    Post('sandbox/authorization-sessions/:sessionId/decline'),
    HttpCode(HttpStatus.OK),
    __param(0, Param('sessionId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "declineAuthorizationSession", null);
__decorate([
    Post('authorize-payment'),
    HttpCode(HttpStatus.OK),
    __param(0, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AppController.prototype, "authorizePayment", null);
AppController = __decorate([
    Controller(),
    __metadata("design:paramtypes", [AuthorizationSessionService])
], AppController);
export { AppController };
//# sourceMappingURL=app.controller.js.map