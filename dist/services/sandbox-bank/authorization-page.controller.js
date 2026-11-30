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
import { Body, Controller, Get, Header, HttpCode, HttpException, HttpStatus, Param, Post, } from '@nestjs/common';
import { SandboxBankService } from './sandbox-bank.service.js';
let AuthorizationPageController = class AuthorizationPageController {
    sandboxBankService;
    constructor(sandboxBankService) {
        this.sandboxBankService = sandboxBankService;
    }
    getAuthorizationPage(sessionId) {
        try {
            return this.render(this.sandboxBankService.ensureOtpChallenge(sessionId));
        }
        catch (error) {
            return this.renderError(this.errorMessage(error));
        }
    }
    async decideAuthorization(sessionId, body) {
        const action = body?.action;
        const otp = typeof body?.otp === 'string' ? body.otp : undefined;
        try {
            if (action === 'resend') {
                return this.render(this.sandboxBankService.resendOtp(sessionId), 'A new one-time password was sent to the customer.');
            }
            const session = action === 'decline'
                ? await this.sandboxBankService.declineAuthorizationSession(sessionId, otp)
                : await this.sandboxBankService.approveAuthorizationSession(sessionId, otp);
            return this.render(session);
        }
        catch (error) {
            const message = this.errorMessage(error);
            try {
                const session = this.sandboxBankService.getAuthorizationSession(sessionId);
                if (session.status === 'PENDING') {
                    return this.render(session, message);
                }
            }
            catch {
            }
            return this.renderError(message);
        }
    }
    render(session, notice) {
        const details = `
      <dl>
        <dt>Payment</dt><dd>${this.escape(session.paymentId)}</dd>
        <dt>Merchant order</dt><dd>${this.escape(session.merchantOrderId)}</dd>
        <dt>Amount</dt><dd>${session.amount} ${this.escape(session.currency)} (minor units)</dd>
        <dt>Expires</dt><dd>${this.escape(session.expiresAt)}</dd>
        <dt>Status</dt><dd><strong>${this.escape(session.status)}</strong></dd>
      </dl>`;
        if (session.status !== 'PENDING') {
            return this.page('Authorization recorded', `${details}
        <p class="result">The customer ${session.status === 'AUTHORIZED' ? 'approved' : 'declined'} this payment.</p>
        <p>Authorization reference: <code>${this.escape(session.authorizationReference ?? '')}</code></p>
        ${session.declineCode ? `<p>Decline code: <code>${this.escape(session.declineCode)}</code></p>` : ''}`);
        }
        const requiresOtp = this.sandboxBankService.requiresOtp();
        const noticeHtml = notice
            ? `<p class="notice">${this.escape(notice)}</p>`
            : '';
        const otpField = requiresOtp
            ? `<p class="hint">A one-time password was sent to the customer. In this sandbox it is printed in the sandbox-bank console.</p>
         <label for="otp">One-time password</label>
         <input id="otp" name="otp" inputmode="numeric" autocomplete="one-time-code" required />`
            : '';
        const resendButton = requiresOtp
            ? `<button type="submit" name="action" value="resend" class="resend" formnovalidate>Resend code</button>`
            : '';
        return this.page('Authorize payment', `${details}
      ${noticeHtml}
      <form method="post" action="/authorize/${encodeURIComponent(session.sessionId)}">
        ${otpField}
        <div class="actions">
          <button type="submit" name="action" value="approve" class="approve">Approve</button>
          <button type="submit" name="action" value="decline" class="decline">Decline</button>
        </div>
        ${resendButton}
      </form>`);
    }
    renderError(message) {
        return this.page('Authorization unavailable', `<p class="result">${this.escape(message)}</p>`);
    }
    page(title, content) {
        return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${this.escape(title)} — Sandbox Bank</title>
    <style>
      :root { color-scheme: light dark; }
      body { font-family: system-ui, sans-serif; margin: 0; padding: 2rem; }
      main { max-width: 32rem; margin: 0 auto; }
      .brand { color: #059669; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
      dl { display: grid; grid-template-columns: 10rem 1fr; gap: .5rem 1rem; }
      dt { color: #6b7280; }
      dd { margin: 0; }
      form { margin-top: 1.5rem; display: grid; gap: 1rem; }
      label { display: block; margin-bottom: .25rem; }
      input { padding: .6rem; font-size: 1rem; width: 100%; box-sizing: border-box; }
      .actions { display: flex; gap: .75rem; }
      button { flex: 1; padding: .75rem 1rem; font-size: 1rem; border: 0; border-radius: .375rem; cursor: pointer; }
      .approve { background: #059669; color: white; }
      .decline { background: #e5e7eb; color: #111827; }
      .resend { background: none; color: #2563eb; padding: .25rem 0; }
      .result { font-weight: 600; }
      .notice { padding: .75rem 1rem; border-radius: .375rem; background: #fef3c7; color: #92400e; }
      .hint { color: #6b7280; font-size: .9rem; }
      code { background: #f3f4f6; padding: .1rem .3rem; border-radius: .25rem; }
    </style>
  </head>
  <body>
    <main>
      <p class="brand">Sandbox Bank</p>
      <h1>${this.escape(title)}</h1>
      ${content}
    </main>
  </body>
</html>`;
    }
    errorMessage(error) {
        if (error instanceof HttpException) {
            return error.message;
        }
        return 'Unexpected error';
    }
    escape(value) {
        return value
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    }
};
__decorate([
    Get(':sessionId'),
    Header('content-type', 'text/html; charset=utf-8'),
    __param(0, Param('sessionId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", String)
], AuthorizationPageController.prototype, "getAuthorizationPage", null);
__decorate([
    Post(':sessionId'),
    HttpCode(HttpStatus.OK),
    Header('content-type', 'text/html; charset=utf-8'),
    __param(0, Param('sessionId')),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AuthorizationPageController.prototype, "decideAuthorization", null);
AuthorizationPageController = __decorate([
    Controller('authorize'),
    __metadata("design:paramtypes", [SandboxBankService])
], AuthorizationPageController);
export { AuthorizationPageController };
//# sourceMappingURL=authorization-page.controller.js.map