import { IsString, Length, Matches } from 'class-validator';
import { REQUEST_LIMITS } from './request-limits.js';

export class ConfirmPaymentIntentDto {
  @IsString()
  @Length(1, REQUEST_LIMITS.authorizationReference)
  @Matches(/\S/)
  authorizationReference!: string;
}
