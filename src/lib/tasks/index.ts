import type { Task } from "@/lib/types";

// All benchmark tasks, stored in code.
export const tasks: Task[] = [
  {
    id: "util-slugify",
    type: "utility",
    difficulty: "easy",
    title: "Slugify a string",
    entry: "slugify",
    prompt: [
      "Write a JavaScript function named `slugify(str)` that takes a string and returns a URL-friendly slug.",
      "",
      "Apply these rules:",
      "1. Convert the string to lowercase.",
      '2. Remove accents from letters, so that "é" becomes "e" and "û" becomes "u".',
      "3. Replace every run of one or more characters that are not letters a-z or digits 0-9 with a single hyphen (-).",
      "4. Remove any hyphen at the start or end of the result.",
      '5. An empty string returns an empty string ("").',
      "",
      'Examples: slugify("Hello, World!") returns "hello-world"; slugify("Crème Brûlée") returns "creme-brulee".',
    ].join("\n"),
    tests: [
      { input: ["Hello World"], expected: "hello-world" },
      { input: ["  Hello   World  "], expected: "hello-world" },
      { input: ["Hello, World!"], expected: "hello-world" },
      { input: ["HeLLo WoRLD"], expected: "hello-world" },
      { input: [""], expected: "" },
      { input: ["Crème Brûlée"], expected: "creme-brulee" },
    ],
  },
];

// Find a task by its id, or undefined if no task has that id.
export function getTaskById(id: string): Task | undefined {
  return tasks.find((task) => task.id === id);
}
