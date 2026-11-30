import { AppController } from './app.controller.js';

describe('AppController', () => {
  it('reports the audit service as healthy', () => {
    expect(new AppController().getHealth()).toEqual({
      service: 'audit-service',
      status: 'ok',
    });
  });
});
