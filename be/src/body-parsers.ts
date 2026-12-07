import { json, urlencoded } from 'express';

export const jsonBodyParser = () => json({ limit: '10mb' });
export const urlencodedBodyParser = () => urlencoded({ limit: '100kb', extended: true });
