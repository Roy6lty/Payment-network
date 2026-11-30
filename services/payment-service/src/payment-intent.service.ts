import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  BankAdapterClient,
  type BankAuthorizationResult,
  type RequestContextHeaders,
} from './bank-adapter.client.js';
import type {
  AuthorizationSession,
  CreateAuthorizationSessionRequest,
} from './authorization-session.types.js';
import type {
  AuthorizationCallbackRequest,
  ConfirmPaymentIntentRequest,
  CreatePaymentIntentRequest,
  PaymentAttempt,
  PaymentIntent,
} from './payment-intent.types.js';

@Injectable()
export class PaymentIntentService {
  private readonly intents = new Map<string, PaymentIntent>();
  private readonly intentsById = new Map<string, PaymentIntent>();
  private readonly attempts = new Map<string, PaymentAttempt>();
  private readonly authorizationSessions = new Map<
    string,
    AuthorizationSession
  >();

  constructor(private readonly bankAdapterClient: BankAdapterClient) {}

  create(input: CreatePaymentIntentRequest): PaymentIntent {
    const normalized = this.normalize(input);
    const existing = this.intents.get(normalized.idempotencyKey);

    if (existing) {
      if (!this.sameRequest(existing, normalized)) {
        throw new ConflictException(
          'The idempotency key was already used with different payment details',
        );
      }

      return existing;
    }

    const intent: PaymentIntent = {
      paymentId: `pay_${randomUUID()}`,
      status: 'CREATED',
      ...normalized,
    };

    this.intents.set(intent.idempotencyKey, intent);
    this.intentsById.set(intent.paymentId, intent);
    return intent;
  }

  async createAuthorizationSession(
    paymentId: string,
    context: RequestContextHeaders,
  ): Promise<AuthorizationSession> {
    const intent = this.intentsById.get(paymentId);

    if (!intent) {
      throw new NotFoundException(`Payment intent ${paymentId} was not found`);
    }

    const existing = this.authorizationSessions.get(paymentId);
    if (existing) {
      return existing;
    }

    if (intent.status !== 'CREATED') {
      throw new ConflictException(
        'An authorization session cannot be created for this payment intent',
      );
    }

    if (new Date(intent.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestException('The payment intent has expired');
    }

    const request: CreateAuthorizationSessionRequest = {
      paymentId: intent.paymentId,
      amount: intent.amount,
      currency: intent.currency,
      merchantOrderId: intent.merchantOrderId,
      expiresAt: intent.expiresAt,
      bankCategory: intent.bankCategory,
    };
    const session = await this.bankAdapterClient.createAuthorizationSession(
      request,
      context,
    );

    if (session.paymentId !== paymentId) {
      throw new ConflictException(
        'The bank authorization session does not match the payment intent',
      );
    }

    intent.authorizationSessionId = session.sessionId;
    this.authorizationSessions.set(paymentId, session);
    return session;
  }

  recordAuthorizationCallback(
    paymentId: string,
    input: AuthorizationCallbackRequest,
  ): PaymentIntent {
    const intent = this.intentsById.get(paymentId);

    if (!intent) {
      throw new NotFoundException(`Payment intent ${paymentId} was not found`);
    }

    if (
      !input ||
      typeof input.sessionId !== 'string' ||
      input.sessionId.trim().length === 0
    ) {
      throw new BadRequestException('sessionId is required');
    }

    if (input.status !== 'AUTHORIZED' && input.status !== 'DECLINED') {
      throw new BadRequestException('status must be AUTHORIZED or DECLINED');
    }

    if (
      typeof input.authorizationReference !== 'string' ||
      input.authorizationReference.trim().length === 0
    ) {
      throw new BadRequestException('authorizationReference is required');
    }

    if (input.paymentId !== undefined && input.paymentId !== paymentId) {
      throw new BadRequestException(
        'The callback paymentId does not match the payment intent',
      );
    }

    if (
      input.declineCode !== undefined &&
      typeof input.declineCode !== 'string'
    ) {
      throw new BadRequestException('declineCode must be a string');
    }

    const authorizationReference = input.authorizationReference.trim();

    if (!intent.authorizationSessionId) {
      throw new ConflictException(
        'No authorization session is associated with this payment intent',
      );
    }

    if (intent.authorizationSessionId !== input.sessionId) {
      throw new ConflictException(
        'The authorization callback does not match the payment intent session',
      );
    }

    if (intent.authorizationReference) {
      if (intent.authorizationReference !== authorizationReference) {
        throw new ConflictException(
          'The payment intent already has a different authorization reference',
        );
      }

      if (
        intent.authorizationStatus &&
        intent.authorizationStatus !== input.status
      ) {
        throw new ConflictException(
          'The payment intent already has a different authorization status',
        );
      }

      return intent;
    }

    intent.authorizationReference = authorizationReference;
    intent.authorizationStatus = input.status;
    intent.authorizationDeclineCode = input.declineCode;
    return intent;
  }

  async confirm(
    paymentId: string,
    input: ConfirmPaymentIntentRequest,
    context: RequestContextHeaders,
  ): Promise<PaymentIntent> {
    const intent = this.intentsById.get(paymentId);

    if (!intent) {
      throw new NotFoundException(`Payment intent ${paymentId} was not found`);
    }

    if (
      typeof input.authorizationReference !== 'string' ||
      input.authorizationReference.trim().length === 0
    ) {
      throw new BadRequestException('authorizationReference is required');
    }

    if (new Date(intent.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestException('The payment intent has expired');
    }

    const authorizationReference = input.authorizationReference.trim();

    if (
      intent.authorizationReference &&
      intent.authorizationReference !== authorizationReference
    ) {
      throw new ConflictException(
        'The authorization reference does not match the one delivered by the bank',
      );
    }

    if (intent.status !== 'CREATED') {
      if (intent.authorizationReference !== authorizationReference) {
        throw new ConflictException(
          'The payment intent has already been confirmed with a different authorization reference',
        );
      }

      return intent;
    }

    const attempt: PaymentAttempt = {
      attemptId: `attempt_${randomUUID()}`,
      paymentId: intent.paymentId,
      status: 'PENDING_BANK',
      authorizationReference,
      createdAt: new Date().toISOString(),
    };

    intent.status = 'PENDING_BANK';
    intent.attemptId = attempt.attemptId;
    intent.authorizationReference = attempt.authorizationReference;
    this.attempts.set(attempt.attemptId, attempt);

    const result = await this.bankAdapterClient.authorizePayment(
      {
        paymentId: intent.paymentId,
        attemptId: attempt.attemptId,
        amount: intent.amount,
        currency: intent.currency,
        merchantOrderId: intent.merchantOrderId,
        expiresAt: intent.expiresAt,
        authorizationReference: attempt.authorizationReference,
        bankCategory: intent.bankCategory,
      },
      context,
    );

    this.applyBankResult(intent, attempt, result);
    return intent;
  }

  private normalize(input: CreatePaymentIntentRequest): Omit<
    PaymentIntent,
    'paymentId' | 'status'
  > {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw new BadRequestException(
        'amount must be a positive integer in the currency minor unit',
      );
    }

    if (typeof input.currency !== 'string' || !/^[A-Za-z]{3}$/.test(input.currency)) {
      throw new BadRequestException('currency must be a three-letter code');
    }

    if (
      typeof input.merchantOrderId !== 'string' ||
      input.merchantOrderId.trim().length === 0
    ) {
      throw new BadRequestException('merchantOrderId is required');
    }

    if (
      typeof input.idempotencyKey !== 'string' ||
      input.idempotencyKey.trim().length === 0
    ) {
      throw new BadRequestException('idempotencyKey is required');
    }

    if (typeof input.expiresAt !== 'string') {
      throw new BadRequestException('expiresAt must be a future ISO timestamp');
    }

    const expiresAt = new Date(input.expiresAt);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('expiresAt must be a future ISO timestamp');
    }

    return {
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchantOrderId: input.merchantOrderId.trim(),
      expiresAt: expiresAt.toISOString(),
      idempotencyKey: input.idempotencyKey.trim(),
      bankCategory:
        typeof input.bankCategory === 'string' && input.bankCategory.trim().length > 0
          ? input.bankCategory.trim().toUpperCase()
          : 'SANDBOX',
    };
  }

  private sameRequest(
    existing: PaymentIntent,
    input: Omit<PaymentIntent, 'paymentId' | 'status'>,
  ): boolean {
    return (
      existing.amount === input.amount &&
      existing.currency === input.currency &&
      existing.merchantOrderId === input.merchantOrderId &&
      existing.expiresAt === input.expiresAt &&
      existing.bankCategory === input.bankCategory
    );
  }

  private applyBankResult(
    intent: PaymentIntent,
    attempt: PaymentAttempt,
    result: BankAuthorizationResult,
  ): void {
    if (
      result.outcome === 'APPROVED' &&
      (!result.transactionId || !result.bankReference)
    ) {
      intent.status = 'UNKNOWN';
      attempt.status = 'UNKNOWN';
      return;
    }

    intent.status = result.outcome;
    attempt.status = result.outcome;
    intent.transactionId = result.transactionId;
    attempt.transactionId = result.transactionId;
    intent.bankReference = result.bankReference;
    attempt.bankReference = result.bankReference;
    intent.declineCode = result.declineCode;
    attempt.declineCode = result.declineCode;
    intent.bankTimestamp = result.bankTimestamp;
    attempt.bankTimestamp = result.bankTimestamp;
  }
}
