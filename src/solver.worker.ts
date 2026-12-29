import highsLoader from "highs";
import wasmUrl from "highs/runtime?url";
import type { Problem } from "./problem";
import { solve, type SolveResult } from "./solver";

export type WorkerResponse = { ok: true; result: SolveResult } | { ok: false; message: string };

self.onmessage = async (event: MessageEvent<Problem>) => {
  let response: WorkerResponse;
  try {
    const highs = await highsLoader({ locateFile: () => wasmUrl });
    response = { ok: true, result: solve(highs, event.data) };
  } catch (error) {
    response = { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
