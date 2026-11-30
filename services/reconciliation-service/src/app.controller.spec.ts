import { AppController } from './app.controller.js';

describe('AppController', () => {
  it('reports the reconciliation service as healthy', () => {
    expect(new AppController().getHealth()).toEqual({
      service: 'reconciliation-service',
      status: 'ok',
    });
  });
});
