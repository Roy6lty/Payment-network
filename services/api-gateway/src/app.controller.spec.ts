import { AppController } from './app.controller.js';
import { PaymentServiceClient } from './payment-service.client.js';

describe('AppController', () => {
  it('reports the api gateway as healthy', () => {
    expect(new AppController(new PaymentServiceClient()).getHealth()).toEqual({
      service: 'api-gateway',
      status: 'ok',
    });
  });
});
