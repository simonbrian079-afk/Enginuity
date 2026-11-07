import { simulateRC } from './rcSimulation';
import { simulateRL } from './rlSimulation';

type ExperimentParams =
  | { type: 'rc'; vs?: number; r?: number; c?: number; v0?: number; mode?: 'charging' | 'discharging' }
  | { type: 'rl'; vs?: number; r?: number; l?: number; i0?: number; mode?: 'energizing' | 'de-energizing' };

export function runSimulation(params: ExperimentParams) {
  if (params.type === 'rl') {
    return simulateRL({
      vs: params.vs ?? 10,
      r: params.r ?? 1000,
      l: params.l ?? 0.01,
      i0: params.i0,
      mode: params.mode ?? 'energizing',
    });
  }

  return simulateRC({
    vs: params.vs ?? 10,
    r: params.r ?? 1000,
    c: params.c ?? 0.000001,
    v0: params.v0 ?? 0,
    mode: params.mode ?? 'charging',
  });
}
