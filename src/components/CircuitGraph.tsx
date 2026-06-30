import { useEffect, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine,
} from 'recharts';
import { motion } from 'framer-motion';
import type { GraphData } from '../lib/supabase';
import { useTheme } from '../lib/theme';

interface Props {
  graph: GraphData;
}

export default function CircuitGraph({ graph }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [visibleData, setVisibleData] = useState<typeof graph.data>([]);

  useEffect(() => {
    setVisibleData([]);
    const total = graph.data.length;
    let i = 0;
    const interval = setInterval(() => {
      i += 3;
      if (i >= total) {
        setVisibleData(graph.data);
        clearInterval(interval);
      } else {
        setVisibleData(graph.data.slice(0, i));
      }
    }, 24);
    return () => clearInterval(interval);
  }, [graph]);

  const maxVal = Math.max(...graph.data.map(d => d.value));
  const tau = graph.data.find(d => d.value >= maxVal * 0.632);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className={`rounded-2xl p-4 border ${
        isDark
          ? 'bg-dark-700/60 border-primary-500/15 backdrop-blur-sm'
          : 'bg-white/80 border-primary-200 backdrop-blur-sm shadow-sm'
      }`}
    >
      <div className="flex items-center justify-between mb-3">
        <span className={`text-sm font-medium ${isDark ? 'text-primary-300' : 'text-primary-700'}`}>
          {graph.label}
        </span>
        <span className={`text-xs font-mono px-2 py-0.5 rounded ${
          isDark ? 'bg-primary-900/40 text-primary-400' : 'bg-primary-100 text-primary-700'
        }`}>
          Animated
        </span>
      </div>

      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={visibleData} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)'}
          />
          <XAxis
            dataKey="t"
            tick={{ fill: isDark ? '#64748b' : '#94a3b8', fontSize: 10, fontFamily: 'monospace' }}
            tickLine={false}
            axisLine={{ stroke: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.1)' }}
            label={{
              value: graph.xLabel,
              position: 'insideBottomRight',
              offset: -4,
              fill: isDark ? '#64748b' : '#94a3b8',
              fontSize: 10,
            }}
          />
          <YAxis
            tick={{ fill: isDark ? '#64748b' : '#94a3b8', fontSize: 10, fontFamily: 'monospace' }}
            tickLine={false}
            axisLine={false}
            label={{
              value: graph.yLabel,
              angle: -90,
              position: 'insideLeft',
              offset: 4,
              fill: isDark ? '#64748b' : '#94a3b8',
              fontSize: 10,
            }}
          />
          <Tooltip
            contentStyle={{
              background: isDark ? '#0a1525' : '#fff',
              border: isDark ? '1px solid rgba(0,197,194,0.2)' : '1px solid #e2e8f0',
              borderRadius: '8px',
              fontSize: '11px',
              fontFamily: 'monospace',
              color: isDark ? '#e2e8f0' : '#1e293b',
            }}
            formatter={(val: number) => [`${val.toFixed(3)} ${graph.unit}`, graph.yLabel]}
            labelFormatter={(t: number) => `t = ${t.toFixed(4)} s`}
          />
          {tau && (
            <ReferenceLine
              x={tau.t}
              stroke="rgba(0,197,194,0.35)"
              strokeDasharray="4 4"
              label={{
                value: 'τ',
                fill: isDark ? '#00c5c2' : '#0097a7',
                fontSize: 11,
                fontFamily: 'monospace',
              }}
            />
          )}
          <Line
            type="monotone"
            dataKey="value"
            stroke="#00c5c2"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </motion.div>
  );
}
