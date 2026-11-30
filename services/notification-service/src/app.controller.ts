import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  getHealth() {
    return { service: 'notification-service', status: 'ok' };
  }
}
