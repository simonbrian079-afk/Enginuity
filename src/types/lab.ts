
export type AxisScale = 'linear' | 'logarithmic';

export type GraphStyle = 'solid' | 'dashed' | 'dotted' | 'scatter';

export interface SeriesConfig {
  id: string;
  label: string;
  unit: string;
  color: string;
  yAxis: 'left' | 'right';
  style: GraphStyle;
  showTrendline?: boolean;
  formula?: string;
}

export interface DataRow {
  id: string;
  x: number | string;
  [key: string]: string | number;
}

export interface TableGraphConfig {
  title: string;
  xLabel: string;
  xUnit: string;
  xScale: AxisScale;
  yLeftLabel: string;
  yLeftUnit: string;
  yRightLabel?: string;
  yRightUnit?: string;
  series: SeriesConfig[];
  rows: DataRow[];
}
