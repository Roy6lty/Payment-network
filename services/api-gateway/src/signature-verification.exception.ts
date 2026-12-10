import { UnauthorizedException } from '@nestjs/common';

export class SignatureVerificationException extends UnauthorizedException {}
