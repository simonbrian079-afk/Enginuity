import { buildCircuitModel, buildMockImageModel, type CircuitModel } from './circuitModel';
import { solveFromModel } from './solver';
import type { SolveResult } from './supabase';

export interface PipelineResult {
  model: CircuitModel;
  solution: SolveResult;
}

export type ReasoningStep =
  | 'analyzing_input'
  | 'building_model'
  | 'identifying_type'
  | 'applying_principles'
  | 'solving'
  | 'finalizing';

export const REASONING_STEPS: { id: ReasoningStep; label: string; duration: number }[] = [
  { id: 'analyzing_input',      label: 'Analyzing Input',              duration: 480 },
  { id: 'building_model',       label: 'Building Circuit Model',       duration: 520 },
  { id: 'identifying_type',     label: 'Identifying Circuit Type',     duration: 420 },
  { id: 'applying_principles',  label: 'Applying Engineering Principles', duration: 500 },
  { id: 'solving',              label: 'Solving',                      duration: 440 },
  { id: 'finalizing',           label: 'Finalizing Solution',          duration: 360 },
];

export async function runTextPipeline(query: string): Promise<PipelineResult> {
  const model = buildCircuitModel(query, 'text');
  const solution = solveFromModel(model);
  return { model, solution };
}

export async function runImagePipeline(): Promise<PipelineResult> {
  const model = buildMockImageModel();
  const solution = solveFromModel(model);
  return { model, solution };
}
