import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { SandboxBankService } from './sandbox-bank.service.js';
import type { AuthorizationSession } from './sandbox-bank.types.js';

interface AuthorizationDecision {
  action?: string;
  otp?: string;
}

@Controller('authorize')
export class AuthorizationPageController {
  constructor(private readonly sandboxBankService: SandboxBankService) {}

  @Get(':sessionId')
  @Header('content-type', 'text/html; charset=utf-8')
  getAuthorizationPage(@Param('sessionId') sessionId: string): string {
    try {
      return this.render(
        this.sandboxBankService.ensureOtpChallenge(sessionId),
      );
    } catch (error) {
      return this.renderError(this.errorMessage(error));
    }
  }

  @Post(':sessionId')
  @HttpCode(HttpStatus.OK)
  @Header('content-type', 'text/html; charset=utf-8')
  async decideAuthorization(
    @Param('sessionId') sessionId: string,
    @Body() body: AuthorizationDecision,
  ): Promise<string> {
    const action = body?.action;
    const otp = typeof body?.otp === 'string' ? body.otp : undefined;

    try {
      if (action === 'resend') {
        return this.render(
          this.sandboxBankService.resendOtp(sessionId),
          'A new one-time password was sent to the customer.',
        );
      }

      const session =
        action === 'decline'
          ? await this.sandboxBankService.declineAuthorizationSession(
              sessionId,
              otp,
            )
          : await this.sandboxBankService.approveAuthorizationSession(
              sessionId,
              otp,
            );

      return this.render(session);
    } catch (error) {
      const message = this.errorMessage(error);

      try {
        const session =
          this.sandboxBankService.getAuthorizationSession(sessionId);

        if (session.status === 'PENDING') {
          return this.render(session, message);
        }
      } catch {
        // Fall through to the error page below.
      }

      return this.renderError(message);
    }
  }

  private render(session: AuthorizationSession, notice?: string): string {
    const details = `
      <dl>
        <dt>Payment</dt><dd>${this.escape(session.paymentId)}</dd>
        <dt>Merchant order</dt><dd>${this.escape(session.merchantOrderId)}</dd>
        <dt>Amount</dt><dd>${session.amount} ${this.escape(session.currency)} (minor units)</dd>
        <dt>Expires</dt><dd>${this.escape(session.expiresAt)}</dd>
        <dt>Status</dt><dd><strong>${this.escape(session.status)}</strong></dd>
      </dl>`;

    if (session.status !== 'PENDING') {
      return this.page(
        'Authorization recorded',
        `${details}
        <p class="result">The customer ${session.status === 'AUTHORIZED' ? 'approved' : 'declined'} this payment.</p>
        <p>Authorization reference: <code>${this.escape(session.authorizationReference ?? '')}</code></p>
        ${session.declineCode ? `<p>Decline code: <code>${this.escape(session.declineCode)}</code></p>` : ''}`,
      );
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

    return this.page(
      'Authorize payment',
      `${details}
      ${noticeHtml}
      <form method="post" action="/authorize/${encodeURIComponent(session.sessionId)}">
        ${otpField}
        <div class="actions">
          <button type="submit" name="action" value="approve" class="approve">Approve</button>
          <button type="submit" name="action" value="decline" class="decline">Decline</button>
        </div>
        ${resendButton}
      </form>`,
    );
  }

  private renderError(message: string): string {
    return this.page(
      'Authorization unavailable',
      `<p class="result">${this.escape(message)}</p>`,
    );
  }

  private page(title: string, content: string): string {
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

  private errorMessage(error: unknown): string {
    if (error instanceof HttpException) {
      return error.message;
    }

    return 'Unexpected error';
  }

  private escape(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
