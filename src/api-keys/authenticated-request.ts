import { Request } from 'express';
import { ApiKey } from '../generated/prisma/client';

export interface AuthenticatedRequest extends Request {
  apiKey: ApiKey;
}
