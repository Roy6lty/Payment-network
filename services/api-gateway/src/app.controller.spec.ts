import { AppController } from './app.controller.js';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { PaymentServiceClient } from './payment-service.client.js';

describe('AppController', () => {
  it('reports the api gateway as healthy', () => {
    const paymentService = new PaymentServiceClient(
      new CircuitBreakerRegistry(),
    );

    expect(new AppController(paymentService).getHealth()).toEqual({
      service: 'api-gateway',
      status: 'ok',
    });
  });
});
