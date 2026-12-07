import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { SigningKeyStore } from './signing-key.store.js';

@Module({
  controllers: [AppController],
  providers: [SigningKeyStore],
})
export class AppModule {}
