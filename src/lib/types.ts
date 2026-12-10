// The kind of coding problem a task represents.
export type TaskType = "utility" | "logic" | "handler" | "sql";

// How hard a task is expected to be for the model.
export type Difficulty = "easy" | "tricky";

// One check for a task: `input` is the list of arguments passed to the function, `expected` is the deep-equal result.
export type TestCase = { input: unknown[]; expected: unknown };

// A fixed coding task (stored in code) that the model is asked to solve.
export type Task = {
  id: string;
  type: TaskType;
  difficulty: Difficulty;
  title: string;
  prompt: string;
  entry: string;
  tests: TestCase[];
};

// Identifier for one of the two prompt styles being compared.
export type VariantId = "A" | "B";

// A prompt style: the system prompt used when asking the model to solve tasks.
export type Variant = { id: VariantId; name: string; systemPrompt: string };

// The outcome of asking the model to solve one task with one variant; `error` is set if the call failed.
export type GenerationResult = {
  taskId: string;
  variantId: VariantId;
  output: string;
  inputTokens: number;
  outputTokens: number;
  // Tokens spent on hidden reasoning, tracked separately from visible output.
  thoughtTokens?: number;
  latencyMs: number;
  error?: string;
};

// The outcome of grading one generated answer against its task's tests; `error` is set if grading crashed.
export type GradeResult = {
  taskId: string;
  variantId: VariantId;
  passed: boolean;
  testsPassed: number;
  testsTotal: number;
  error?: string;
};
