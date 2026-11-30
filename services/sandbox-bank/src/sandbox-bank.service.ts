import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type {
  AuthorizationSession,
  AuthorizePaymentRequest,
  CreateAuthorizationSessionRequest,
  RawAuthorizationResult,
} from './sandbox-bank.types.js';

interface OtpChallenge {
  codeHash: string;
  expiresAt: number;
  attemptsRemaining: number;
  consumed: boolean;
}

const DEFAULT_OTP_TTL_MS = 300_000;
const DEFAULT_OTP_MAX_ATTEMPTS = 3;

@Injectable()
export class SandboxBankService {
  private readonly logger = new Logger(SandboxBankService.name);
  private readonly sessions = new Map<string, AuthorizationSession>();
  private readonly sessionsById = new Map<string, AuthorizationSession>();
  private readonly sessionsByAuthorizationReference = new Map<
    string,
    AuthorizationSession
  >();
  private readonly paymentResults = new Map<string, RawAuthorizationResult>();
  private readonly otpChallenges = new Map<string, OtpChallenge>();

  createAuthorizationSession(
    input: CreateAuthorizationSessionRequest,
  ): AuthorizationSession {
    this.assertPaymentId(input.paymentId);
    this.assertAmount(input.amount);
    this.assertCurrency(input.currency);
    this.assertMerchantOrderId(input.merchantOrderId);
    const expiresAt = this.parseFutureTimestamp(input.expiresAt);

    const existing = this.sessions.get(input.paymentId);
    if (existing) {
      if (
        existing.amount !== input.amount ||
        existing.currency !== input.currency ||
        existing.merchantOrderId !== input.merchantOrderId ||
        existing.expiresAt !== expiresAt.toISOString()
      ) {
        throw new ConflictException(
          'The authorization session was already created with different payment details',
        );
      }

      return existing;
    }

    const sessionId = `auth_${randomUUID()}`;
    const session: AuthorizationSession = {
      sessionId,
      paymentId: input.paymentId,
      status: 'PENDING',
      amount: input.amount,
      currency: input.currency,
      merchantOrderId: input.merchantOrderId,
      authorizationUrl: `${process.env.PUBLIC_URL ?? 'http://localhost:3005'}/authorize/${sessionId}`,
      expiresAt: expiresAt.toISOString(),
    };

    this.sessions.set(session.paymentId, session);
    this.sessionsById.set(session.sessionId, session);
    this.issueOtpIfRequired(session);
    return session;
  }

  getAuthorizationSession(sessionId: string): AuthorizationSession {
    const session = this.sessionsById.get(sessionId);

    if (!session) {
      throw new NotFoundException(
        `Authorization session ${sessionId} was not found`,
      );
    }

    return session;
  }

  requiresOtp(): boolean {
    return process.env.SANDBOX_REQUIRE_OTP === 'true';
  }

  ensureOtpChallenge(sessionId: string): AuthorizationSession {
    const session = this.getAuthorizationSession(sessionId);

    if (session.status === 'PENDING') {
      this.issueOtpIfRequired(session);
    }

    return session;
  }

  resendOtp(sessionId: string): AuthorizationSession {
    const session = this.getAuthorizationSession(sessionId);

    if (session.status !== 'PENDING') {
      throw new ConflictException(
        'The authorization session is no longer pending',
      );
    }

    if (this.requiresOtp()) {
      this.issueOtp(session);
    }

    return session;
  }

  async approveAuthorizationSession(
    sessionId: string,
    otp?: string,
  ): Promise<AuthorizationSession> {
    const session = this.getAuthorizationSession(sessionId);
    this.verifyOtp(sessionId, otp);

    if (session.status === 'DECLINED') {
      throw new ConflictException('The authorization session was declined');
    }

    if (session.status !== 'AUTHORIZED') {
      this.assertNotExpired(session);
      session.status = 'AUTHORIZED';
      this.setAuthorizationReference(session);
    }

    await this.notifyNetwork(session);
    return session;
  }

  async declineAuthorizationSession(
    sessionId: string,
    otp?: string,
  ): Promise<AuthorizationSession> {
    const session = this.getAuthorizationSession(sessionId);
    this.verifyOtp(sessionId, otp);

    if (session.status === 'AUTHORIZED') {
      throw new ConflictException('The authorization session was approved');
    }

    if (session.status !== 'DECLINED') {
      this.assertNotExpired(session);
      session.status = 'DECLINED';
      session.declineCode = 'CUSTOMER_DECLINED';
      this.setAuthorizationReference(session);
    }

    await this.notifyNetwork(session);
    return session;
  }

  authorizePayment(input: AuthorizePaymentRequest): RawAuthorizationResult {
    const existing = this.paymentResults.get(input.paymentId);
    if (existing) {
      return existing;
    }

    const session = this.sessionsByAuthorizationReference.get(
      input.authorizationReference,
    );

    if (!session || session.paymentId !== input.paymentId) {
      return this.decline(input, 'CUSTOMER_NOT_AUTHORIZED');
    }

    if (session.status !== 'AUTHORIZED') {
      return this.decline(
        input,
        session.declineCode ?? 'CUSTOMER_NOT_AUTHORIZED',
      );
    }

    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      return this.decline(input, 'PAYMENT_EXPIRED');
    }

    if (
      session.amount !== input.amount ||
      session.currency !== input.currency ||
      session.merchantOrderId !== input.merchantOrderId
    ) {
      return this.decline(input, 'PAYMENT_DETAILS_MISMATCH');
    }

    const result: RawAuthorizationResult = {
      status: 'APPROVED',
      transaction_id: `txn_${randomUUID()}`,
      bank_reference: `sbk_${randomUUID()}`,
      amount: input.amount,
      currency: input.currency,
      bank_timestamp: new Date().toISOString(),
    };
    this.paymentResults.set(input.paymentId, result);
    return result;
  }

  private decline(
    input: AuthorizePaymentRequest,
    reasonCode: string,
  ): RawAuthorizationResult {
    const result: RawAuthorizationResult = {
      status: 'DECLINED',
      reason_code: reasonCode,
      amount: input.amount,
      currency: input.currency,
      bank_timestamp: new Date().toISOString(),
    };
    this.paymentResults.set(input.paymentId, result);
    return result;
  }

  private async notifyNetwork(session: AuthorizationSession): Promise<void> {
    const callbackUrl = process.env.NETWORK_CALLBACK_URL;

    if (!callbackUrl || !session.authorizationReference) {
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Number(process.env.NETWORK_CALLBACK_TIMEOUT_MS ?? 2000),
    );

    try {
      const response = await fetch(callbackUrl, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          paymentId: session.paymentId,
          sessionId: session.sessionId,
          status: session.status,
          authorizationReference: session.authorizationReference,
          declineCode: session.declineCode,
          bankTimestamp: new Date().toISOString(),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(
          `The network rejected the callback with status ${response.status}`,
        );
      }
    } catch {
      throw new ServiceUnavailableException(
        'The authorization was recorded but the network callback could not be delivered',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private setAuthorizationReference(session: AuthorizationSession): void {
    if (!session.authorizationReference) {
      session.authorizationReference = `authref_${randomUUID()}`;
    }

    this.sessionsByAuthorizationReference.set(
      session.authorizationReference,
      session,
    );
  }

  private issueOtpIfRequired(session: AuthorizationSession): void {
    if (
      this.requiresOtp() &&
      session.status === 'PENDING' &&
      !this.otpChallenges.has(session.sessionId)
    ) {
      this.issueOtp(session);
    }
  }

  private issueOtp(session: AuthorizationSession): void {
    const code = process.env.SANDBOX_OTP ?? this.randomOtp();
    const ttl = this.numberFromEnv(
      'SANDBOX_OTP_TTL_MS',
      DEFAULT_OTP_TTL_MS,
    );
    const maxAttempts = this.numberFromEnv(
      'SANDBOX_OTP_MAX_ATTEMPTS',
      DEFAULT_OTP_MAX_ATTEMPTS,
    );
    const expiresAt = Math.min(
      Date.now() + ttl,
      new Date(session.expiresAt).getTime(),
    );

    this.otpChallenges.set(session.sessionId, {
      codeHash: this.hashOtp(code),
      expiresAt,
      attemptsRemaining: Math.max(maxAttempts, 1),
      consumed: false,
    });

    this.logger.log(
      `OTP for session ${session.sessionId} (payment ${session.paymentId}): ${code} — expires ${new Date(expiresAt).toISOString()}`,
    );
  }

  private verifyOtp(sessionId: string, otp: string | undefined): void {
    if (!this.requiresOtp()) {
      return;
    }

    const challenge = this.otpChallenges.get(sessionId);

    if (!challenge) {
      throw new UnauthorizedException(
        'No OTP challenge has been issued for this session',
      );
    }

    if (challenge.consumed) {
      throw new UnauthorizedException('The OTP has already been used');
    }

    if (Date.now() >= challenge.expiresAt) {
      throw new UnauthorizedException(
        'The OTP has expired; request a new code',
      );
    }

    if (challenge.attemptsRemaining <= 0) {
      throw new UnauthorizedException(
        'Too many incorrect OTP attempts; request a new code',
      );
    }

    if (
      typeof otp !== 'string' ||
      !this.safeEqual(this.hashOtp(otp.trim()), challenge.codeHash)
    ) {
      challenge.attemptsRemaining -= 1;

      if (challenge.attemptsRemaining <= 0) {
        throw new UnauthorizedException(
          'Too many incorrect OTP attempts; request a new code',
        );
      }

      throw new UnauthorizedException(
        `Invalid OTP. ${challenge.attemptsRemaining} attempt(s) remaining`,
      );
    }

    challenge.consumed = true;
  }

  private randomOtp(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  private hashOtp(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }

  private safeEqual(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left, 'hex');
    const rightBuffer = Buffer.from(right, 'hex');

    if (leftBuffer.length !== rightBuffer.length) {
      return false;
    }

    return timingSafeEqual(leftBuffer, rightBuffer);
  }

  private numberFromEnv(name: string, fallback: number): number {
    const parsed = Number(process.env[name]);

    return Number.isFinite(parsed) ? parsed : fallback;
  }

  private assertNotExpired(session: AuthorizationSession): void {
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestException('The authorization session has expired');
    }
  }

  private parseFutureTimestamp(value: string): Date {
    const timestamp = new Date(value);
    if (Number.isNaN(timestamp.getTime()) || timestamp.getTime() <= Date.now()) {
      throw new BadRequestException('expiresAt must be a future ISO timestamp');
    }

    return timestamp;
  }

  private assertPaymentId(value: string): void {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new BadRequestException('paymentId is required');
    }
  }

  private assertAmount(value: number): void {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new BadRequestException('amount must be a positive integer');
    }
  }

  private assertCurrency(value: string): void {
    if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) {
      throw new BadRequestException('currency must be a three-letter code');
    }
  }

  private assertMerchantOrderId(value: string): void {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new BadRequestException('merchantOrderId is required');
    }
  }
}
