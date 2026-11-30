import type { NextFunction, Request, Response } from 'express';
import type { RequestContext } from './request-context.types.js';
declare module 'express-serve-static-core' {
    interface Request {
        requestContext?: RequestContext;
    }
}
export declare class RequestContextMiddleware {
    use(request: Request, response: Response, next: NextFunction): void;
    private validId;
}
