import React, { useMemo, useState } from 'react';

type Gate = 'AND' | 'OR' | 'NAND' | 'NOR' | 'XOR' | 'XNOR';
type Source = 'A' | 'B' | 'C' | 'G1' | 'G2';
type Stage = { id: number; gate: Gate; left: Source; right: Source };
const gateValue = (gate: Gate, a: number, b: number) => {
  const value = gate === 'AND' ? a & b : gate === 'OR' ? a | b : gate === 'NAND' ? Number(!(a & b)) : gate === 'NOR' ? Number(!(a | b)) : gate === 'XOR' ? a ^ b : Number(a === b);
  return value;
};

const GateSymbol: React.FC<{ gate: Gate; dark: boolean }> = ({ gate, dark }) => {
  const stroke = '#d8ad58';
  const fill = dark ? '#201d16' : '#fffaf0';
  const inverted = gate === 'NAND' || gate === 'NOR' || gate === 'XNOR';
  const shape = gate === 'AND' || gate === 'NAND'
    ? 'M8 7 H30 A19 17 0 0 1 30 41 H8 Z'
    : gate === 'OR' || gate === 'NOR'
      ? 'M8 7 Q24 24 8 41 Q30 41 49 24 Q30 7 8 7 Z'
      : 'M8 7 Q24 24 8 41 Q30 41 49 24 Q30 7 8 7 Z';
  return <svg viewBox="0 0 66 48" width="66" height="48" aria-label={`${gate} logic gate symbol`} role="img">
    {gate === 'XOR' || gate === 'XNOR' ? <path d="M2 7 Q18 24 2 41" stroke={stroke} strokeWidth="2" fill="none"/> : null}
    <path d={shape} stroke={stroke} strokeWidth="2.2" fill={fill} strokeLinejoin="round"/>
    {inverted ? <circle cx="54" cy="24" r="4.5" stroke={stroke} strokeWidth="2" fill={fill}/> : null}
    <path d={`M0 15 H8 M0 33 H8 M${inverted ? 59 : 49} 24 H66`} stroke={stroke} strokeWidth="2" fill="none"/>
    <text x="29" y="27" fontSize="8" fill={stroke} textAnchor="middle" fontWeight="700">{gate}</text>
  </svg>;
};

export const LogicCircuitBuilder: React.FC<{ dark: boolean }> = ({ dark }) => {
  const [stages, setStages] = useState<Stage[]>([{ id: 1, gate: 'AND', left: 'A', right: 'B' }]);
  const [output, setOutput] = useState('G1');
  const [inputCount, setInputCount] = useState<2 | 3>(2);
  const panel = dark ? 'bg-[#0e0e10] border-white/10' : 'bg-white border-slate-200';
  const muted = dark ? 'text-slate-400' : 'text-slate-600';
  const sources: Source[] = inputCount === 3 ? ['A', 'B', 'C'] : ['A', 'B'];
  const sourceOptionsFor = (stageId: number) => [
    ...sources,
    ...stages.filter(stage => stage.id < stageId).map(stage => `G${stage.id}` as Source),
  ];
  const rows = useMemo(() => {
    const combos = inputCount === 2 ? [[0,0,0],[0,1,0],[1,0,0],[1,1,0]] : [[0,0,0],[0,0,1],[0,1,0],[0,1,1],[1,0,0],[1,0,1],[1,1,0],[1,1,1]];
    return combos.map(([A,B,C]) => {
      const values: Record<string, number> = { A, B, C };
      stages.forEach(stage => {
        values[`G${stage.id}`] = gateValue(stage.gate, values[stage.left] ?? 0, values[stage.right] ?? 0);
      });
      return { A, B, C, Y: values[output] ?? 0 };
    });
  }, [inputCount, stages, output]);
  const kmap = inputCount === 3 ? [[0,1,3,2],[4,5,7,6]].map(indexes => indexes.map(index => rows[index]?.Y ?? 0)) : [[0,1],[2,3]].map(indexes => indexes.map(index => rows[index]?.Y ?? 0));
  const addStage = () => {
    if (stages.length >= 3) return;
    const id = stages.length + 1;
    setStages(current => [...current, { id, gate: 'OR', left: current[current.length - 1] ? `G${current[current.length - 1].id}` as Source : 'A', right: inputCount === 3 ? 'C' : 'B' }]);
    setOutput(`G${id}`);
  };
  const updateStage = (id: number, key: keyof Stage, value: string) => setStages(current => current.map(stage => stage.id === id ? { ...stage, [key]: value } as Stage : stage));
  const select = (value: string, onChange: (value: string) => void, options: string[]) => <select value={value} onChange={event => onChange(event.target.value)} className={`rounded-md border px-2 py-1.5 text-xs ${dark ? 'bg-[#09090a] border-white/15 text-slate-100' : 'bg-white border-slate-300 text-slate-900'}`}>{options.map(option => <option key={option}>{option}</option>)}</select>;
  return <section className={`rounded-2xl border p-5 space-y-5 ${panel}`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[11px] uppercase tracking-[.16em] text-amber-400">Digital design bench</p><h3 className="mt-1 text-base font-semibold">Build a combinational logic circuit</h3><p className={`mt-1 text-xs ${muted}`}>Connect gate stages, choose the inputs and inspect the resulting Boolean behaviour.</p></div><div className="flex gap-2">{([2,3] as const).map(count => <button key={count} onClick={() => {setInputCount(count); setStages([{id:1,gate:'AND',left:'A',right:'B'}]);setOutput('G1');}} className={`rounded-lg border px-3 py-2 text-xs ${inputCount===count?'border-amber-400/50 bg-amber-400/10 text-amber-300':muted}`}>{count} inputs</button>)}</div></div>
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4">
      <div className={`rounded-xl border p-4 ${dark?'border-white/10 bg-black/15':'border-slate-200 bg-slate-50'}`}>
        <div className="mb-4 flex items-center justify-between"><span className="text-[11px] font-semibold tracking-widest text-amber-400">CIRCUIT CANVAS</span><span className={`text-[11px] ${muted}`}>{stages.length} gate stage(s)</span></div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid gap-3">{sources.map(source=><div key={source} className="flex h-12 w-16 items-center justify-center rounded-lg border border-amber-400/35 bg-amber-400/10 font-mono text-sm text-amber-300">{source}</div>)}</div>
          <div className="text-amber-500/60">⟶</div>
          <div className="flex flex-wrap items-center gap-2">{stages.map((stage,index)=><React.Fragment key={stage.id}><div className={`min-w-[150px] rounded-xl border p-3 ${dark?'border-amber-400/30 bg-[#121214]':'border-amber-500/30 bg-white'}`}><div className="mb-2 text-[11px] uppercase tracking-wider text-amber-400">Gate G{stage.id}</div><div className="my-2 flex justify-center"><GateSymbol gate={stage.gate} dark={dark} /></div><div className={`mt-1 text-center text-[11px] ${muted}`}>{stage.left} · {stage.right}</div></div>{index<stages.length-1&&<span className="text-amber-500/60">⟶</span>}</React.Fragment>)}</div>
          <div className="rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-4 py-3 font-mono text-sm text-emerald-300">Y = {output}</div>
        </div>
        <p className={`mt-4 text-[11px] ${muted}`}>Logical connection view · ideal Boolean gates · propagation delay is not modelled.</p>
      </div>
      <div className="space-y-3"><div className="text-xs font-semibold">Gate connections</div>{stages.map((stage,index)=><div key={stage.id} className={`rounded-lg border p-3 space-y-2 ${dark?'border-white/10':'border-slate-200'}`}><div className="flex items-center justify-between"><div className="text-[11px] uppercase tracking-wider text-amber-400">Stage {stage.id}</div>{index===stages.length-1&&stages.length>1&&<button type="button" onClick={()=>{setStages(current=>current.slice(0,-1));setOutput(`G${stages.length-1}`);}} className="text-[11px] text-slate-500 hover:text-rose-400">Remove</button>}</div>{select(stage.gate,value=>updateStage(stage.id,'gate',value),['AND','OR','NAND','NOR','XOR','XNOR'])}<div className="grid grid-cols-2 gap-2"><label className={`space-y-1 text-[11px] ${muted}`}>Input 1{select(stage.left,value=>updateStage(stage.id,'left',value),sourceOptionsFor(stage.id))}</label><label className={`space-y-1 text-[11px] ${muted}`}>Input 2{select(stage.right,value=>updateStage(stage.id,'right',value),sourceOptionsFor(stage.id))}</label></div></div>)}<button onClick={addStage} disabled={stages.length>=3} className="w-full rounded-lg border border-amber-400/35 px-3 py-2 text-xs font-semibold text-amber-300 disabled:opacity-40">+ Add gate stage</button><label className={`block space-y-1 text-xs ${muted}`}>Circuit output{select(output,setOutput,stages.map(stage=>`G${stage.id}`))}</label></div>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4">
      <div className={`overflow-auto rounded-xl border ${dark?'border-white/10':'border-slate-200'}`}><div className="px-4 py-3 text-xs font-semibold">Generated truth table</div><table className="w-full text-xs"><thead><tr className={dark?'bg-white/5 text-slate-400':'bg-slate-100 text-slate-600'}>{sources.map(source=><th key={source} className="px-4 py-2 text-center">{source}</th>)}<th className="px-4 py-2 text-center text-amber-400">Y</th></tr></thead><tbody>{rows.map((row,index)=><tr key={index} className={`border-t ${dark?'border-white/5':'border-slate-100'}`}>{sources.map(source=><td key={source} className="px-4 py-2 text-center font-mono">{row[source as 'A' | 'B' | 'C']}</td>)}<td className="px-4 py-2 text-center font-mono font-bold text-amber-400">{row.Y}</td></tr>)}</tbody></table></div>
      <div className={`rounded-xl border p-3 ${dark?'border-white/10':'border-slate-200'}`}><div className="text-xs font-semibold">Karnaugh map</div><p className={`mt-1 text-[11px] ${muted}`}>{inputCount===3?'3-variable · rows A, columns BC in Gray order':'2-variable · A by B'}</p><table className="mt-3 w-full text-center text-xs"><tbody>{kmap.map((row,index)=><tr key={index}>{row.map((value,col)=><td key={col} className={`h-10 border font-mono font-bold ${value?'border-amber-400/40 bg-amber-400/15 text-amber-300':dark?'border-white/10 text-slate-500':'border-slate-200 text-slate-500'}`}>{value}</td>)}</tr>)}</tbody></table><p className={`mt-3 text-[11px] ${muted}`}>Map cells follow Gray-code ordering. Use adjacent 1s to identify simplified product terms.</p></div>
    </div>
  </section>;
};
