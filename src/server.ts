import express from "express";
import bodyParser from "body-parser";
import agentCard from "../agent-card.json" with { type: "json" };
import dotenv from "dotenv";
import config from "./config/index.js";
import openAiRouter from "./routes/quiz.routes.js";
import { openAiMiddleware } from "./middleware/openaiMiddlware.js";
import { DefaultRequestHandler, InMemoryTaskStore } from "@a2a-js/sdk/server";
import { A2AExpressApp } from "@a2a-js/sdk/server/express";
import { QuizExecutor } from "./a2a/quizExecutor.js";

// Load environment variables from .env
dotenv.config();

const app = express();

// parse json bodies
app.use(bodyParser.json());

// Attach OpenAI client middleware (see src/middleware/openaiMiddlware.ts)
app.use(openAiMiddleware);

// health and status endpoints
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// Mount API routes
app.use("/api", openAiRouter);

// Setup A2A server routes using the SDK (this mounts /.well-known/agent-card.json and A2A endpoints)
const taskStore = new InMemoryTaskStore();
const executor = new QuizExecutor();
const requestHandler = new DefaultRequestHandler(agentCard as any, taskStore, executor);
const a2aBuilder = new A2AExpressApp(requestHandler);
const expressApp = a2aBuilder.setupRoutes(app);

const PORT = config.port || "4001";

expressApp.listen(PORT, () => console.log(`quiz-agent (A2A) listening on ${PORT}`));