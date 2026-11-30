import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AuthorizationPageController } from './authorization-page.controller.js';
import { SandboxBankService } from './sandbox-bank.service.js';

@Module({
  controllers: [AppController, AuthorizationPageController],
  providers: [SandboxBankService],
})
export class AppModule {}
