export const claudeConfig = {
  model: "claude-sonnet-4-20250514" as const,

  extraction: {
    maxTokens: 4096,
    temperature: 0,
  },

  validation: {
    maxTokens: 4096,
    temperature: 0,
  },

  classification: {
    maxTokens: 2048,
    temperature: 0,
  },

  decision: {
    maxTokens: 2048,
    temperature: 0.2,
  },

  retry: {
    maxAttempts: 3,
    baseDelayMs: 1000,
    maxDelayMs: 10000,
  },
};
