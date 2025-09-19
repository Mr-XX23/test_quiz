import type { RequestHandler } from 'express';
import OpenAI from 'openai';
import config from '../config/index.js';

/**
 * Middleware that attaches an OpenAI client instance to each request.
 * This keeps initialization centralized and testable.
 */
export const openAiMiddleware: RequestHandler = (req: any, _res, next) => {

    const apiKey = process.env.GPT_API_KEY || config.gpt.key;

    try {

        // Create an OpenAI client instance. Creating per-request is simple and
        // safe for development; in production you may prefer a singleton.
        req.openAIClient = new OpenAI({ apiKey });

    } catch (err: unknown) {
        // Be defensive: log the error but allow request to continue so handlers
        // can return a meaningful error response.
        // eslint-disable-next-line no-console
        console.error('Failed to initialize OpenAI client in middleware:', err);
        req.openAIClient = undefined;
    }
    next();
};

export default openAiMiddleware;
