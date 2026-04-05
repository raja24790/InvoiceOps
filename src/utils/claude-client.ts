import Anthropic from "@anthropic-ai/sdk";
import { claudeConfig } from "../config/claude.config";
import { logger } from "./logger";

let clientInstance: Anthropic | null = null;

function getClient(): Anthropic {
  if (!clientInstance) {
    clientInstance = new Anthropic();
  }
  return clientInstance;
}

interface CallOptions {
  system: string;
  userMessage: string;
  maxTokens: number;
  temperature: number;
  stepName: string;
}

interface VisionCallOptions {
  system: string;
  textPrompt: string;
  imageBase64: string;
  mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  maxTokens: number;
  temperature: number;
  stepName: string;
}

interface CallResult {
  content: string;
  inputTokens: number;
  outputTokens: number;
}

function extractText(response: Anthropic.Message, stepName: string): string {
  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error(`No text content in response for ${stepName}`);
  }
  return textBlock.text;
}

async function callAnthropicText(options: CallOptions): Promise<CallResult> {
  const { system, userMessage, maxTokens, temperature, stepName } = options;
  const client = getClient();

  const response = await client.messages.create({
    model: claudeConfig.model,
    max_tokens: maxTokens,
    temperature,
    system,
    messages: [{ role: "user", content: userMessage }],
  });

  return {
    content: extractText(response, stepName),
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}

async function callAnthropicVision(options: VisionCallOptions): Promise<CallResult> {
  const { system, textPrompt, imageBase64, mediaType, maxTokens, temperature, stepName } = options;
  const client = getClient();

  const response = await client.messages.create({
    model: claudeConfig.model,
    max_tokens: maxTokens,
    temperature,
    system,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: mediaType, data: imageBase64 },
          },
          { type: "text", text: textPrompt },
        ],
      },
    ],
  });

  return {
    content: extractText(response, stepName),
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}

function withRetry<T extends { stepName: string }>(
  fn: (opts: T) => Promise<CallResult>
): (opts: T) => Promise<CallResult> {
  return async (options: T) => {
    const config = claudeConfig.retry;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
      try {
        return await fn(options);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (attempt < config.maxAttempts) {
          const delay = Math.min(config.baseDelayMs * Math.pow(2, attempt - 1), config.maxDelayMs);
          logger.warn(`${options.stepName}: Attempt ${attempt} failed, retrying in ${delay}ms`, {
            error: lastError.message,
          });
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }
    throw lastError ?? new Error(`${options.stepName}: All retry attempts exhausted`);
  };
}

export const callClaude = withRetry(callAnthropicText);
export const callClaudeVision = withRetry(callAnthropicVision);

export function parseJsonResponse<T>(raw: string, stepName: string): T {
  const jsonMatch = raw.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : raw.trim();

  try {
    return JSON.parse(jsonStr) as T;
  } catch {
    logger.error(`${stepName}: Failed to parse JSON response`, {
      rawLength: raw.length,
      first200: raw.slice(0, 200),
    });
    throw new Error(`${stepName}: Invalid JSON in Claude response`);
  }
}
