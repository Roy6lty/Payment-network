import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  getHealth() {
    return { service: 'reconciliation-service', status: 'ok' };
  }
}
