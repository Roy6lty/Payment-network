import { AppController } from './app.controller.js';
import { BankAdapterClient } from './bank-adapter.client.js';
import { PaymentIntentService } from './payment-intent.service.js';

describe('AppController', () => {
  it('reports the payment service as healthy', () => {
    expect(
      new AppController(
        new PaymentIntentService(new BankAdapterClient()),
      ).getHealth(),
    ).toEqual({
      service: 'payment-service',
      status: 'ok',
    });
  });
});
