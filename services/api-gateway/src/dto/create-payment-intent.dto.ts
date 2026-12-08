import {
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Min,
} from 'class-validator';
import { IsFutureDate } from './is-future-date.validator.js';
import { REQUEST_LIMITS } from './request-limits.js';

export class CreatePaymentIntentDto {
  @IsInt()
  @Min(1)
  amount!: number;

  @IsString()
  @Matches(/^[A-Za-z]{3}$/)
  currency!: string;

  @IsString()
  @Length(1, REQUEST_LIMITS.merchantOrderId)
  @Matches(/\S/)
  merchantOrderId!: string;

  @IsISO8601()
  @IsFutureDate()
  expiresAt!: string;

  @IsString()
  @Length(1, REQUEST_LIMITS.idempotencyKey)
  @Matches(/\S/)
  idempotencyKey!: string;

  @IsOptional()
  @IsString()
  @Length(1, REQUEST_LIMITS.bankCategory)
  @Matches(/^[A-Za-z0-9_-]+$/)
  bankCategory?: string;
}
