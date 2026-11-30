import { AppController } from './app.controller.js';

describe('AppController', () => {
  it('reports the notification service as healthy', () => {
    expect(new AppController().getHealth()).toEqual({
      service: 'notification-service',
      status: 'ok',
    });
  });
});
