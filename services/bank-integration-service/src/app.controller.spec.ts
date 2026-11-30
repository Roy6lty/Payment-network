import { AppController } from './app.controller.js';
import { AuthorizationSessionService } from './authorization-session.service.js';

describe('AppController', () => {
  it('reports the bank adapter gateway as healthy', () => {
    expect(
      new AppController(new AuthorizationSessionService()).getHealth(),
    ).toEqual({
      service: 'bank-integration-service',
      status: 'ok',
    });
  });
});
