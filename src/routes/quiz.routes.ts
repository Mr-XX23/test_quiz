import { openAiProxy, createQuiz } from '../controllers/openAiProxy.js';
import express from 'express';

const router = express.Router();

// expose A2A action path used in agent-card.json
router.post('/actions/openai', openAiProxy).post('/actions/generate-quiz', createQuiz)


export default router;
