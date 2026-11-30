export interface AuthenticatedParticipant {
    clientId: string;
    keyId: string;
}
export interface RequestContext {
    requestId: string;
    correlationId: string;
    participant?: AuthenticatedParticipant;
}
declare module 'express-serve-static-core' {
    interface Request {
        participant?: AuthenticatedParticipant;
    }
}
