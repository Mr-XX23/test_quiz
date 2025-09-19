
import OpenAI from "openai";
import config from "../config/index.js";

/**
 * Reusable service that calls OpenAI and returns parsed JSON quiz output.
 * Accepts an optional OpenAI client so callers (controllers / executor) can
 * supply a request-scoped or custom client.
 */
const getInput = (input: string) => [
  {
    role: "system",
    content: `
Your job is to create quiz questions for me. We need 20 quiz questions. Create 20 powerful and compelling quiz questions by extracting the content from the transcript and creating 20 quiz questions for me. From a content perspective, there could be a number of discussions and parts to the transcript that are not appropriate for focusing on them for the exam questions. Make sure you only focus on compelling and core teaching content related to the material and not superfluous stories or interactions between the training content.
Here are the steps for you to follow STRICTLY:
1) First, check the integrity of the file I uploaded with this prompt and confirm that you succeed in retrieving the information it contains. Stop there if there is an issue with the file and tell me what the issue is.
2) Create the question as a multiple choice question, then create 1 correct answer. Do NOT generate incorrect answers yet but first MANUALLY assign the correct answers to positions A, B, C, D, and E before generating any answer choices to ensure the correct answer is distributed randomly and evenly across the positions (A, B, C, D, E). Do NOT rely on auto-generation but strictly manually place each correct answer, ensuring each position is used evenly. Ensure that the positions for correct answers do NOT follow a predictable pattern (like ABCDE or any repetitive cycle) by performing manual randomization rather than simply rotating through positions.
3) After manually placing the correct answer, do NOT generate incorrect answers yet, but first review  the length (word count) and complexity of the correct answer. I repeat: Do NOT generate incorrect answers yet but first review the length (word count) and complexity of the correct answer. Then create 4 incorrect answers - it is CRITICAL that these incorrect answers are roughly the same length and complexity as the correct answer. Correct answers should NOT stand out due to being longer or more detailed. If the correct answer is too long, rephrase it to be more concise, and if necessary, lengthen the incorrect answers to match.
4) List the output as each question, followed by the 5 possible answers - and give me the letter of the correct answer. Give the result in a table: place one question and its answer choices in a single cell in column A, with the correct answer provided in column B (only the letter). Do not number the questions in the table. The letters of the options and answers should be uppercase.
5) VERY IMPORTANT: Perform a THOROUGH MANUAL CHECK after generating the table:
 Count how many times each position (A, B, C, D, E) is used as the correct answer.
 Ensure that no position is used more than 5 times (out of 20 questions).
 Ensure all answers are within 10-15% of each other in length (e.g., no single answer should be longer than others).
If needed, regenerate the table to ensure compliance.
Provide result in json format like {"quiz_questions":[{"question":"What is the weather described in the transcript?","correct_answer":"A. Something", "answers":[{"answer":"A. Something..."},{"answer":"B. Something..."}]}]}`.trim()
  },
  { role: "user", content: input },
];

const functionDefinition = {
  name: "generate_quiz_json",
  description: "Generates 20 structured multiple-choice quiz questions",
  parameters: {
    type: "object",
    properties: {
      quiz_questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            correct_answer: { type: "string" },
            answers: {
              type: "array",
              items: {
                type: "object",
                properties: { answer: { type: "string" } },
                required: ["answer"],
              },
              minItems: 5,
              maxItems: 5,
            },
          },
          required: ["question", "correct_answer", "answers"],
        },
        minItems: 20,
        maxItems: 20,
      },
    },
    required: ["quiz_questions"],
  },
};

export async function generateQuizFromPrompt(
  input: string,
  client?: OpenAI
): Promise<any> {
  if (!input || typeof input !== "string") {
    throw new Error("Missing input");
  }

  const MAX_WORDS = config.maxWords;
  const wordCount = input.split(/\s+/).filter(Boolean).length;
  if (wordCount > MAX_WORDS) {
    const e: any = new Error("Word count exceeded");
    e.code = "TOO_LARGE";
    e.details = { wordCount, maxWords: MAX_WORDS };
    throw e;
  }

  const openai = client ?? new OpenAI({ apiKey: config.gpt.key });

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: getInput(input) as any,
    tools: [{ type: "function", function: functionDefinition }],
    tool_choice: { type: "function", function: { name: "generate_quiz_json" } },
  });

  const anyMessage = (response as any).choices?.[0]?.message as any;
  let argsString: string | undefined;
  if (anyMessage) {
    if (Array.isArray(anyMessage.tool_calls) && anyMessage.tool_calls.length > 0) {
      const first = anyMessage.tool_calls[0] as any;
      argsString = first?.function?.arguments ?? first?.arguments;
    }
    argsString = argsString ?? anyMessage?.function_call?.arguments ?? anyMessage?.arguments;
  }

  if (!argsString) {
    const e: any = new Error("Missing tool output");
    e.code = "NO_TOOL_OUTPUT";
    throw e;
  }

  try {
    return JSON.parse(argsString);
  } catch (parseErr) {
    const start = typeof argsString === "string" ? argsString.indexOf("{") : -1;
    const maybeJson = start >= 0 ? argsString.substring(start) : argsString;
    return JSON.parse(maybeJson as string);
  }
}