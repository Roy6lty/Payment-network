import { AppController } from './app.controller.js';

describe('AppController', () => {
  it('reports the MiniBank adapter as healthy', () => {
    expect(new AppController().getHealth()).toEqual({
      service: 'sandbox-bank',
      status: 'ok',
    });
  });
});
