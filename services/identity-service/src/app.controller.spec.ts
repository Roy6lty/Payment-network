import { AppController } from './app.controller.js';

describe('AppController', () => {
  it('reports the identity service as healthy', () => {
    expect(new AppController().getHealth()).toEqual({
      service: 'identity-service',
      status: 'ok',
    });
  });
});
