import { AppController } from './app.controller.js';
import { SigningKeyStore } from './signing-key.store.js';

describe('AppController', () => {
  it('reports the identity service as healthy', () => {
    expect(new AppController(new SigningKeyStore()).getHealth()).toEqual({
      service: 'identity-service',
      status: 'ok',
    });
  });
});
