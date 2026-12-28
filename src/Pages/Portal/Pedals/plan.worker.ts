/* eslint-disable no-restricted-globals */
// Works out the assistant's steps off the main thread, as laying a board out takes seconds and the sound must carry on.

import type { Circuit } from "./parts";
import { Plan, Step, planSteps } from "./edits";

const scope = self as unknown as { onmessage: (e: MessageEvent<{ circuit: Circuit; steps: Step[] }>) => void; postMessage: (plan: Plan) => void };
scope.onmessage = ({ data: { circuit, steps } }) => scope.postMessage(planSteps(circuit, steps));
