import { SetMetadata } from '@nestjs/common';

export const DOWNSTREAM_SERVICE_KEY = 'downstreamService';

export const DownstreamService = (service: string) =>
  SetMetadata(DOWNSTREAM_SERVICE_KEY, service);
