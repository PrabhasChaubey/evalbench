# EvalBench

A small tool that answers one question with evidence: **does changing how you prompt an AI make it better, worse, or cheaper?**

EvalBench gives a model a fixed set of small coding tasks, runs them under two prompt styles (A and B), grades every answer automatically, and shows a dashboard comparing pass rate and token use.

**Live demo:** https://evalbench-dun.vercel.app

## Try it in 30 seconds

1. Open the live demo and click the run marked **seeded**. It is a complete run of all 12 tasks with both prompt styles, so you can see a full result immediately.
2. Optional: go back and click **Start quick run** (4 tasks, 8 model calls, about a minute), then **Start run**, and watch results arrive one by one.

## Features

- **Custom prompt:** type your own system prompt (max 600 characters); it replaces Variant B and is compared against the Baseline. The server saves it in the run, and the browser never sends prompt text to the model route.
- **View:** open any result to read the model's full reply, test score and error.
- **Prompts used:** each run page shows the exact prompts compared.

## What the two prompt styles are

| | System prompt |
|---|---|
| **A: Baseline** | A plain assistant instruction: "Solve the task you are given." |
| **B: Compact** | Reply with only one code block. No explanation, no comments, no example usage. |

Both get exactly the same task text. Only the system prompt differs, so any difference in results comes from that one change.

## Result of the seeded run

12 tasks, 24 model calls, model `gemini-3.5-flash-lite`.

| | A: Baseline | B: Compact |
|---|---|---|
| Pass rate | 100% (12/12) | 100% (12/12) |
| Avg generated tokens | 216 | 165 (-24%) |
| Avg input tokens | 272 | 308 (+13%) |

**Reading:** the compact prompt cut generated tokens by about a quarter with no loss in pass rate. It costs a few more input tokens, because its instruction is longer. Both variants passed everything, so this task set cannot separate them on accuracy (see limitations).

## How it works

```
Browser                                   Server (Vercel)              MongoDB
-------                                   ---------------              -------
Run page: queue, one job at a time
  1. POST /api/generate {task, variant} -> looks up the task and variant,
                                           calls Gemini with the secret key
  2. receives code + token counts  <------
  3. extracts the code from the reply
  4. grades it in a Web Worker (sandbox)
  5. POST /api/runs/:id/results  -------> saves the result  ---------------> results
```

A **run** is one experiment: the chosen tasks, each tried with A and with B. Every graded result is saved immediately, so a stopped run can be continued without redoing finished work.

## Design choices and trade-offs

- **The browser drives the run, not the server.** A run takes minutes, and serverless functions have short time limits. Driving from the browser keeps every server call short and lets the page show live progress. The cost: closing the tab pauses the run (it can be continued).
- **Grading happens in the browser, in a Web Worker.** The code is written by an AI, so it is not trusted. A fresh worker is used for every task and is killed after 2 seconds, so an infinite loop cannot hang anything. It also fails a task if the function changes its input. The cost: a worker is not a hardened sandbox.
- **The grader timer starts only when the worker reports ready.** An earlier version started the 2-second timer before the worker file had loaded, so a slow load could fail a correct answer as "Timed out". I found this while checking a live result. Now loading has its own, longer limit, and the timeout measures only the code.
- **The server never accepts prompt text.** The browser sends only a task id and a variant id, and the server builds the prompt. Strangers cannot use the API key as a general chatbot.
- **Fair comparison.** Only tasks that both A and B completed are counted, so a stopped run cannot make one variant look better. Jobs alternate A, B, A, B, for the same reason.
- **Honest verdict.** The one-line summary comes from fixed thresholds (10% token change, 5 points of pass rate), not from judgment. Runs with fewer than 10 tasks are labelled a rough guide.
- **Failures are data.** A rate limit, a timeout or a reply with no code is saved as a failed result with its reason, not as a crash. Temporary errors (429, 503, timeouts) are retried with growing waits. Real errors are not.
- **Thinking tokens are tracked separately.** The model can spend hidden reasoning tokens. We record them separately and compare output plus thinking ("generated tokens"), so a short visible answer cannot hide a large hidden cost. The thinking level is set the same for both variants.
- **Built for a free tier.** One request per job, a pause of about 5 seconds between calls, a model chosen for its free daily quota, and a limit of 10 new runs per day.

## Task set

12 small, pure-function tasks. Each has a precise prompt and between 5 and 12 test cases that I wrote by hand.

- **8 utility:** slugify, chunk an array, flatten, parse a query string, group by key, palindrome, Roman numerals, balanced brackets
- **4 logic:** pagination math, a to-do reducer, filter and sort a list, form validation

Each task's tests were checked against a correct reference solution (must pass everything) and a plausible wrong one (must fail at least one), so a wrong test cannot blame a good answer.

## Known limitations

- **The task set is easy for this model.** Both variants pass everything, so the dashboard shows a token saving but cannot show an accuracy difference. Harder tasks are the most useful next step.
- **Small sample, one try per task.** No repeated trials and no confidence intervals. Model output varies between runs, so treat results as indicative.
- **Results vary between runs.** The same prompt scored 4/4 once and 3/4 another time, so one run is a rough guide, not proof. A custom prompt can make the model skip code, which is graded as a failure.
- **Timing is noisy.** Each task is one call, and a single slow call can swing results. The summary shows the median time, which helps, but tokens are the reliable metric.
- **Thinking tokens often show 0.** The thinking level is set low, and the model may not report them.
- **The worker is not a perfect sandbox.** It can still use the network, and an infinite loop only stops because we terminate the worker.
- **Test inputs are limited to plain data** (strings, finite numbers, booleans, null, arrays, objects), because inputs are copied with JSON to detect mutation.
- **Public demo.** There is no login. A daily cap of 10 new runs limits quota use, and simultaneous requests could slip an extra run past it.

## Tech stack

Next.js (App Router) and TypeScript, Tailwind CSS, MongoDB Atlas (free tier), Google Gemini API, Vercel (free tier).

## Run it locally

```bash
npm install
```

Create `.env.local`:

```
GEMINI_API_KEY=your_key
GEMINI_MODEL=gemini-3.5-flash-lite
MONGODB_URI=your_connection_string
```

```bash
npm run dev
```

Open http://localhost:3000.

## Project layout

```
src/lib/types.ts         shared data shapes
src/lib/tasks/           the 12 tasks and their tests
src/lib/variants.ts      the two prompt styles
src/lib/extract.ts       pulls code out of a model reply
src/lib/gemini.ts        the only file that talks to Gemini
src/lib/runner.ts        retries, one-task runner, queue with pacing and resume
src/lib/stats.ts         pass rate, token averages, groups, verdict
src/lib/runs.ts          saving and reading runs and results
public/grader.worker.js  the sandboxed grader
src/app/                 pages and API routes
```

## What I would do next

- Add harder tasks, plus SQL and request-handler task types, so the two variants can be separated on accuracy.
- Run each task several times and report confidence intervals.
- Add a third variant (for example a few-shot prompt) and a per-task view showing exactly where variants disagree.
- Replace the browser-driven queue with a background worker so runs continue when the tab is closed.
