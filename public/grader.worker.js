// Grader: runs AI-written code against test cases and counts how many pass.
// Loaded in the browser as a Web Worker, and required from Node for testing.

// Compare two plain-data values: primitives, arrays, plain objects, null. NaN equals NaN.
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") {
    return Number.isNaN(a) && Number.isNaN(b);
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }
  return true;
}

// Turn anything that was thrown into a readable message.
function errorMessage(err) {
  if (err instanceof Error) return err.message;
  return String(err);
}

// Run `code`, find the function named `entry`, and check it against every test.
function grade({ code, entry, tests }) {
  const testsTotal = tests.length;

  let fn;
  try {
    fn = new Function(
      code + "\nreturn typeof " + entry + " === 'function' ? " + entry + " : undefined;"
    )();
  } catch (err) {
    return { testsPassed: 0, testsTotal, error: errorMessage(err) };
  }

  if (typeof fn !== "function") {
    return { testsPassed: 0, testsTotal, error: "Entry function not found: " + entry };
  }

  let testsPassed = 0;
  let firstError;
  for (const test of tests) {
    try {
      // One copy goes to the function, the other stays untouched as a snapshot.
      const args = JSON.parse(JSON.stringify(test.input));
      const snapshot = JSON.parse(JSON.stringify(test.input));
      const actual = fn(...args);
      if (!deepEqual(args, snapshot)) {
        // Right answer or not, changing the input breaks the task's rules.
        if (firstError === undefined) firstError = "Modified its input";
      } else if (deepEqual(actual, test.expected)) {
        testsPassed++;
      }
    } catch (err) {
      if (firstError === undefined) firstError = errorMessage(err);
    }
  }

  const result = { testsPassed, testsTotal };
  if (firstError !== undefined) result.error = firstError;
  return result;
}

// Worker wiring: only when running inside a Web Worker.
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = (e) => self.postMessage(grade(e.data));
  // Tell the page this file has loaded and is listening. The page starts its code timer only
  // after this, so a slow load can never be mistaken for slow code.
  self.postMessage({ type: "ready" });
}

// Node wiring: only when CommonJS `module` exists (terminal tests).
if (typeof module !== "undefined") module.exports = { grade, deepEqual };
