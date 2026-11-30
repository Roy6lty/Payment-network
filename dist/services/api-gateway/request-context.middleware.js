import { randomUUID } from 'node:crypto';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class RequestContextMiddleware {
    use(request, response, next) {
        const requestId = this.validId(request.header('x-request-id')) ?? randomUUID();
        const correlationId = this.validId(request.header('x-correlation-id')) ?? requestId;
        const context = { requestId, correlationId };
        request.requestContext = context;
        response.setHeader('x-request-id', requestId);
        response.setHeader('x-correlation-id', correlationId);
        next();
    }
    validId(value) {
        return value && UUID_V4.test(value) ? value : undefined;
    }
}
//# sourceMappingURL=request-context.middleware.js.map