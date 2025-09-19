import type { Request, Response } from "express";
import OpenAI from "openai";
import axios from "axios";
import config from "../config/index.js";
import { generateQuizFromPrompt } from "../services/quizService.js";

// Max words allowed in input to avoid overloading the model or running out of tokens
const MAX_WORDS = config.maxWords;

// Extend Express Request to include openAIClient
declare global {
  namespace Express {
    interface Request {
      openAIClient?: OpenAI;
    }
  }
}

// Controller to handle quiz generation requests with OpenAI with usage controller by main server
export const openAiProxy = async (
  req: Request,
  res: Response
): Promise<any> => {
  try {
    const { input } = req.body || {};

    console.log(input);
    console.log(req.openAIClient);

    // Basic validation
    if (!input || typeof input !== "string") {
      return res.status(400).json({
        error: "Missing input text",
        message: "No input text was provided or input is not a string",
      });
    }

    // Ensure OpenAI client is attached by middleware in server.ts
    const client = req.openAIClient;
    if (!client) {
      return res.status(500).json({ error: "OpenAI client not configured" });
    }

    // Optional remote usage check (main server) — only attempt if MAIN_SERVER_URL set
    try {
      if (process.env.MAIN_SERVER_URL) {
        const checkResponse = await axios.post(
          `${process.env.MAIN_SERVER_URL}/usage/check-usage`,
          { platformId: process.env.TOOL_CODE },
          {
            headers: { Cookie: req.headers.cookie || "" },
            withCredentials: true,
          }
        );

        if (
          !checkResponse.data?.success ||
          (checkResponse.data?.usageRemaining ?? 0) <= 0
        ) {
          return res
            .status(403)
            .json({ error: "No remaining usage or subscription expired." });
        }
      }
    } catch (e) {
      // If the check fails, log and proceed — do not block generation unless explicitly required.
      console.warn(
        "Usage check failed, continuing:",
        (e as any)?.message ?? String(e)
      );
    }

    // Word count guardrail
    const wordCount = input
      .split(/\s+/)
      .filter((word: string) => word !== "").length;
    if (wordCount > MAX_WORDS) {
      return res.status(400).json({
        error: "Word count exceeded",
        message: `Input exceeds the maximum word count of ${MAX_WORDS}. Current count: ${wordCount}`,
        wordCount,
        maxWords: MAX_WORDS,
      });
    }

    // Delegate to shared service which performs the OpenAI call and returns parsed JSON.
    let quiz: any;
    try {
      quiz = await generateQuizFromPrompt(input, client);
    } catch (err: any) {
      // Map service errors to HTTP responses
      if (err?.code === "TOO_LARGE") {
        return res.status(400).json({
          error: "Word count exceeded",
          message: `Input exceeds the maximum word count of ${err.details?.maxWords}. Current count: ${err.details?.wordCount}`,
          ...err.details,
        });
      }
      if (err?.code === "NO_TOOL_OUTPUT") {
        return res.status(500).json({ error: "Missing tool output", message: "The AI did not return a structured quiz response." });
      }
      // Unknown service error: fall through to outer catch
      throw err;
    }

    // Consume usage if MAIN_SERVER_URL is configured — best-effort, log on failure.
    if (process.env.MAIN_SERVER_URL) {
      try {
        await axios.post(
          `${process.env.MAIN_SERVER_URL}/usage/consume`,
          { platformId: process.env.TOOL_CODE },
          {
            headers: { Cookie: req.headers.cookie || "" },
            withCredentials: true,
          }
        );

        await axios.post(
          `${process.env.MAIN_SERVER_URL}/usage/log-generation`,
          { status: "success", platformId: process.env.TOOL_CODE },
          {
            headers: { Cookie: req.headers.cookie || "" },
            withCredentials: true,
          }
        );
      } catch (e) {
        console.warn(
          "Failed to report usage/log to main server:",
          (e as any)?.message ?? String(e)
        );
      }
    }

    return res.status(200).json({ data: quiz });
  } catch (error: any) {
    console.error("Unexpected error in OpenAI proxy:", error);

    // Try to log failure to main server, but don't block returning the error.
    try {
      if (process.env.MAIN_SERVER_URL) {
        await axios.post(
          `${process.env.MAIN_SERVER_URL}/usage/log-generation`,
          { status: "failure", platformId: process.env.TOOL_CODE },
          {
            headers: { Cookie: req.headers?.cookie || "" },
            withCredentials: true,
          }
        );
      }
    } catch (logError) {
      console.error("Failed to log generation failure:", logError);
    }

    if (error?.message && error.message.includes("token")) {
      return res.status(413).json({
        error: "Content too large",
        message:
          "The input text is too large for the AI model to process. Please reduce the content.",
      });
    }

    return res.status(500).json({
      error: "Internal Server Error",
      message: "An unexpected error occurred while processing your request.",
    });
  }
};

// Separate controller to handle quiz creation without usage controller by main server
export const createQuiz = async (req: Request, res: Response): Promise<any> => {
  try {
    const { input } = req.body || {};

    // Basic validation
    if (!input || typeof input !== "string") {
      return res.status(400).json({
        error: "Missing input text",
        message: "No input text was provided or input is not a string",
      });
    }

    // Ensure OpenAI client is attached by middleware in server.ts
    const client = req.openAIClient;
    if (!client) {
      return res.status(500).json({ error: "OpenAI client not configured" });
    }

    // Word count guardrail
    const wordCount = input
      .split(/\s+/)
      .filter((word: string) => word !== "").length;
    if (wordCount > MAX_WORDS) {
      return res.status(400).json({
        error: "Word count exceeded",
        message: `Input exceeds the maximum word count of ${MAX_WORDS}. Current count: ${wordCount}`,
        wordCount,
        maxWords: MAX_WORDS,
      });
    }

    // Delegate to the shared service to generate the quiz using the request-scoped OpenAI client
    try {
      const quiz = await generateQuizFromPrompt(input, client);
      return res.status(200).json({ data: quiz });
    } catch (err: any) {
      if (err?.code === "TOO_LARGE") {
        return res.status(400).json({
          error: "Word count exceeded",
          message: `Input exceeds the maximum word count of ${err.details?.maxWords}. Current count: ${err.details?.wordCount}`,
          ...err.details,
        });
      }
      if (err?.code === "NO_TOOL_OUTPUT") {
        return res.status(500).json({ error: "Missing tool output", message: "The AI did not return a structured quiz response." });
      }
      console.error("Error in generateQuizFromPrompt (createQuiz):", err);
      return res.status(500).json({ error: "Internal error generating quiz" });
    }
  } catch (error: any) {
    console.error("Unexpected error in OpenAI proxy:", error);

    if (error?.message && error.message.includes("token")) {
      return res.status(413).json({
        error: "Content too large",
        message:
          "The input text is too large for the AI model to process. Please reduce the content.",
      });
    }

    return res.status(500).json({
      error: "Internal Server Error",
      message: "An unexpected error occurred while processing your request.",
    });
  }
};

