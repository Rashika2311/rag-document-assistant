// All limits and tunables live here so they are easy to change and explain.
export const LIMITS = {
  maxFileBytes: 10 * 1024 * 1024, // 10 MB
  maxPages: 100,
  maxQuestionChars: 500,
  questionsPerDay: 0,        // per user
  uploadsPerDay: 0,           // per user
  globalDailyQuestions: 200,  // protects the shared free API key; keep below your provider's daily limit
  minSimilarity: 0.3,         // below this we skip the LLM and say "not found". Tune with the eval script.
  topK: 4,                    // chunks sent to the LLM
  historyMessages: 4,         // previous messages sent for follow-up questions
};

// Hypothetical USD per 1M tokens. You pay $0 on free tiers, but logging
// "what this would cost" shows you could run it paid. Copy real numbers
// from your provider's pricing page.
export const PRICES = {
  answer: { input: 0.3, output: 2.5 },
  cheap: { input: 0.1, output: 0.4 },
};

export const costUsd = (p, inTok, outTok = 0) => (inTok * p.input + outTok * (p.output ?? 0)) / 1_000_000;

export const NOT_FOUND = "I couldn't find this in the document.";
