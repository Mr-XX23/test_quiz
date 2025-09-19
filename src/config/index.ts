import dotenv from "dotenv";

// Load environment variables from .env into process.env
dotenv.config();

// Minimal config object with sane defaults.
// Keep values simple and serializable so they are safe for logging.
const config = {
  // Allowed origins for CORS; can be a comma-separated list in env
  appOrigin: (process.env.APP_ORIGIN)?.split(",") || ["http://localhost:3031"],

  // The base URL where this service is reachable (used in callbacks or links)
  baseUrl: process.env.BASE_URL || "http://localhost:4001",

  // GPT / OpenAI configuration
  gpt: {
    // API key read from the environment. Use a secret store in production.
    key: process.env.GPT_API_KEY || "",
  },

  // Default listening port
  port: process.env.PORT || "4001",

  // Max words allowed in input to avoid overloading the model or running out of tokens
  maxWords: parseInt(process.env.MAX_WORDS || "7000", 10),
};

export default config;
