import { simulateRC } from './rcSimulation';

type ExperimentParams = {
  type: 'rc';
  vs?: number;
  r?: number;
  c?: number;
  v0?: number;
  mode?: 'charging' | 'discharging';
};

export function runSimulation(params: ExperimentParams): ReturnType<typeof simulateRC> {
  switch (params.type) {
    case 'rc':
    default:
      return simulateRC({
        vs: params.vs ?? 10,
        r: params.r ?? 1000,
        c: params.c ?? 0.000001,
        v0: params.v0 ?? 0,
        mode: params.mode ?? 'charging',
      });
  }
}