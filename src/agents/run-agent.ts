import { z } from "zod";
import { StepResult } from "../types";
import { callClaude, parseJsonResponse } from "../utils/claude-client";
import { logger } from "../utils/logger";

interface AgentConfig<T> {
  stepName: string;
  systemPrompt: string;
  userMessage: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  temperature: number;
  logResult: (data: T) => string;
}

export async function runAgent<T>(config: AgentConfig<T>): Promise<StepResult<T>> {
  const { stepName, systemPrompt, userMessage, schema, maxTokens, temperature, logResult } = config;
  const start = Date.now();

  logger.step(stepName, "start");

  try {
    const result = await callClaude({
      system: systemPrompt,
      userMessage,
      maxTokens,
      temperature,
      stepName,
    });

    const parsed = parseJsonResponse<T>(result.content, stepName);
    const validated = schema.parse(parsed);
    const latencyMs = Date.now() - start;

    logger.step(stepName, "done", latencyMs);
    logger.info(`  ${logResult(validated)}`);

    return {
      stepName,
      success: true,
      data: validated,
      error: null,
      latencyMs,
      tokenUsage: {
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      },
    };
  } catch (error) {
    const latencyMs = Date.now() - start;
    const message = error instanceof Error ? error.message : String(error);

    logger.step(stepName, "error", latencyMs);
    logger.error(`  ${message}`);

    return {
      stepName,
      success: false,
      data: null,
      error: message,
      latencyMs,
      tokenUsage: { inputTokens: 0, outputTokens: 0 },
    };
  }
}
