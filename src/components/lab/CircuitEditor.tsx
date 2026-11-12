import React, { useMemo, useState } from 'react';
import { Activity, Cable, Plus, Trash2, Zap, Boxes, SlidersHorizontal } from 'lucide-react';

type Kind = 'source' | 'resistor' | 'capacitor' | 'inductor' | 'diode' | 'led' | 'ground';
type Part = { id: number; kind: Kind; name: string; value: string };
type Wire = { id: number; from: string; to: string };
const catalog: { kind: Kind; label: string; value: string; unit: string }[] = [
  { kind: 'source', label: 'DC source', value: '12', unit: 'V' },
  { kind: 'resistor', label: 'Resistor', value: '1k', unit: 'Ω' },
  { kind: 'capacitor', label: 'Capacitor', value: '100', unit: 'µF' },
  { kind: 'inductor', label: 'Inductor', value: '10', unit: 'mH' },
  { kind: 'diode', label: 'Diode', value: '1N4007', unit: '' },
  { kind: 'led', label: 'LED', value: 'Red', unit: '' },
  { kind: 'ground', label: 'Ground', value: '0', unit: 'V' },
];
const Symbol: React.FC<{ kind: Kind; compact?: boolean }> = ({ kind, compact = false }) => {
  const stroke = '#d8ad58';
  const symbolSize = compact ? 'h-7 w-14' : 'h-10 w-20';
  if (kind === 'resistor') return <svg viewBox="0 0 100 44" className={`${symbolSize} shrink-0`}><path d="M2 22 H18 L25 8 L36 36 L47 8 L58 36 L69 8 L76 22 H98" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinejoin="round"/></svg>;
  if (kind === 'capacitor') return <svg viewBox="0 0 100 44" className={`${symbolSize} shrink-0`}><path d="M2 22 H43 M43 5 V39 M57 5 V39 M57 22 H98" fill="none" stroke={stroke} strokeWidth="2.8"/></svg>;
  if (kind === 'inductor') return <svg viewBox="0 0 100 44" className={`${symbolSize} shrink-0`}><path d="M2 22 H12 C12 2 32 2 32 22 S52 42 52 22 S72 2 72 22 S92 42 92 22 H98" fill="none" stroke={stroke} strokeWidth="2.8"/></svg>;
  if (kind === 'diode' || kind === 'led') return <svg viewBox="0 0 100 44" className={`${symbolSize} shrink-0`}><path d="M2 22 H35 M65 22 H98 M35 7 L65 22 L35 37 Z M65 7 V37" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round"/>{kind === 'led' && <path d="M47 5 L58 -5 M54 12 L66 2" stroke={stroke} strokeWidth="2" />}</svg>;
  if (kind === 'source') return <svg viewBox="0 0 100 44" className={`${symbolSize} shrink-0`}><path d="M2 22 H35 M65 22 H98 M50 5 A17 17 0 1 0 50 39 A17 17 0 1 0 50 5 M50 11 V20 M45 15.5 H55 M44 29 H56" fill="none" stroke={stroke} strokeWidth="2.4"/></svg>;
  return <svg viewBox="0 0 100 44" className={`${symbolSize} shrink-0`}><path d="M50 3 V20 M30 20 H70 M36 27 H64 M43 34 H57" fill="none" stroke={stroke} strokeWidth="2.4"/></svg>;
};

export const CircuitEditor: React.FC<{ dark: boolean; initialKind: string }> = ({ dark, initialKind }) => {
  const [parts, setParts] = useState<Part[]>([
    { id: 1, kind: 'source', name: 'V1', value: '12' },
    { id: 2, kind: 'resistor', name: 'R1', value: '1k' },
    { id: 3, kind: 'capacitor', name: 'C1', value: '100' },
    { id: 4, kind: 'ground', name: 'GND1', value: '0' },
  ]);
  const [selected, setSelected] = useState(2);
  const [wires, setWires] = useState<Wire[]>([]);
  const [from, setFrom] = useState('V1+');
  const [to, setTo] = useState('R1.1');
  const [notice, setNotice] = useState('');
  const selectedPart = parts.find(part => part.id === selected) ?? parts[0];
  const panel = dark ? 'border-white/10 bg-[#111a23]' : 'border-slate-200 bg-white';
  const muted = dark ? 'text-slate-400' : 'text-slate-500';
  const field = dark ? 'border-white/10 bg-[#0b1219] text-slate-100' : 'border-slate-200 bg-slate-50 text-slate-900';

  const addPart = (kind: Kind) => {
    const def = catalog.find(item => item.kind === kind)!;
    const prefix: Record<Kind,string> = { source:'V', resistor:'R', capacitor:'C', inductor:'L', diode:'D', led:'LED', ground:'GND' };
    const used = new Set(parts.map(part => part.name));
    let count = 1;
    while (used.has(kind === 'ground' ? `GND${count}` : `${prefix[kind]}${count}`)) count += 1;
    const part = { id: Math.max(0,...parts.map(item=>item.id))+1, kind, name: kind==='ground'?`GND${count}`:`${prefix[kind]}${count}`, value:def.value };
    setParts(current => [...current, part]);
    setSelected(part.id);
    setNotice(`${def.label} added to the design canvas`);
  };

  const update = (key: 'name'|'value', value: string) => {
    const oldName = selectedPart?.name;
    setParts(current => current.map(part => part.id===selected ? {...part,[key]:value} : part));
    if (key === 'name' && oldName) {
      const rename = (terminal: string) => terminal.startsWith(oldName) ? value + terminal.slice(oldName.length) : terminal;
      setWires(current => current.map(wire => ({ ...wire, from: rename(wire.from), to: rename(wire.to) })));
      if (from.startsWith(oldName)) setFrom(rename(from));
      if (to.startsWith(oldName)) setTo(rename(to));
    }
  };

  const endpoints = useMemo(() => parts.flatMap(part => part.kind==='ground' ? [`${part.name}.GND`] : part.kind==='source' ? [`${part.name}+`,`${part.name}-`] : [`${part.name}.1`,`${part.name}.2`]),[parts]);
  const fromValue = endpoints.includes(from) ? from : (endpoints[0] ?? '');
  const toValue = endpoints.includes(to) ? to : (endpoints.find(endpoint => endpoint !== fromValue) ?? fromValue);
  const addWire = () => {
    if (!fromValue || !toValue || fromValue===toValue || wires.some(wire => (wire.from===fromValue&&wire.to===toValue)||(wire.from===toValue&&wire.to===fromValue))) {
      setNotice('Choose two different terminals that are not already connected.');
      return;
    }
    setWires(current=>[...current,{id:Date.now(),from:fromValue,to:toValue}]);
    setNotice('Connection added to the register.');
  };
  const removePart = (id:number) => {
    const part=parts.find(item=>item.id===id);
    if(!part)return;
    setParts(current=>current.filter(item=>item.id!==id));
    setWires(current=>current.filter(wire=>!wire.from.startsWith(part.name)&&!wire.to.startsWith(part.name)));
    if(selected===id)setSelected(parts.find(item=>item.id!==id)?.id??0);
  };

  return <section className={`rounded-2xl border p-3 sm:p-4 space-y-3 ${panel}`}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
      <div><p className="text-[10px] uppercase tracking-[.16em] text-amber-400">Circuit design environment</p><h3 className="mt-1 text-sm font-semibold">Schematic workbench</h3><p className={`mt-1 text-[11px] ${muted}`}>Add parts from the library, select them on the canvas, then edit their values and terminals.</p></div>
      <div className="flex items-center gap-3 text-[10px]"><span className="text-slate-400">{parts.length} parts</span><span className="text-amber-400">{wires.length} links</span></div>
    </div>

    <div className="grid grid-cols-1 gap-3 xl:grid-cols-[150px_minmax(0,1fr)_230px]">
      <aside className={`rounded-xl border p-2.5 ${dark?'border-white/10 bg-[#0b1219]':'border-slate-200 bg-slate-50'}`}>
        <div className="mb-2 flex items-center gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-amber-400"><Boxes size={13}/> Parts library</div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-1">
          {catalog.map(item=><button key={item.kind} type="button" onClick={()=>addPart(item.kind)} className={`flex min-w-0 items-center gap-1.5 rounded-lg border px-1.5 py-2 text-left transition hover:border-amber-400/60 ${dark?'border-white/10 bg-white/[.025] hover:bg-amber-400/[.06]':'border-slate-200 bg-white hover:bg-amber-50'}`}><Symbol kind={item.kind} compact/><span className="min-w-0 flex-1 text-[10px] font-medium leading-tight">{item.label}</span><Plus size={12} className="shrink-0 text-amber-400"/></button>)}
        </div>
        <p className={`mt-2 px-1 text-[9px] leading-relaxed ${muted}`}>Select a part to add it to the canvas.</p>
      </aside>

      <div className={`min-w-0 rounded-xl border p-3 sm:p-4 ${dark?'border-white/10 bg-[#080f16]':'border-slate-200 bg-slate-50'}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] font-semibold tracking-[.14em] text-amber-400">DESIGN CANVAS</span><span className={`text-[10px] ${muted}`}>Select a symbol to edit · {initialKind} model</span></div>
        {parts.length===0 ? <div className={`grid min-h-[480px] place-items-center text-xs ${muted}`}>Choose a component from the parts library to begin.</div> : <div className="grid min-h-[480px] grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {parts.map(part=><button key={part.id} type="button" onClick={()=>setSelected(part.id)} className={`relative flex min-h-40 flex-col items-center justify-center rounded-xl border p-4 text-left transition ${selected===part.id?'border-amber-400 bg-amber-400/[.08] shadow-[0_0_0_1px_rgba(216,173,88,.18)]':dark?'border-white/10 bg-white/[.025] hover:border-white/25':'border-slate-200 bg-white hover:border-amber-300'}`}>
            <span className="absolute right-3 top-3 text-[9px] tracking-wider text-slate-500">{selected===part.id?'ACTIVE':'COMPONENT'}</span>
            <div className="flex flex-1 items-center justify-center py-3"><Symbol kind={part.kind}/></div>
            <div className="text-center text-sm font-semibold">{part.name}</div>
            <div className={`mt-1 text-[11px] ${muted}`}>{part.value} {catalog.find(item=>item.kind===part.kind)?.unit}</div>
            <div className="mt-3 flex items-center gap-3 text-[9px] text-amber-400/80"><span>● terminal 1</span><span>● terminal 2</span></div>
          </button>)}
        </div>}
        <div className={`mt-3 rounded-lg border p-3 ${dark?'border-white/10 bg-white/[.02]':'border-slate-200 bg-white'}`}>
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold"><Cable size={13} className="text-amber-400"/> Connection register <span className="ml-auto text-[9px] font-normal text-slate-500">{wires.length} defined</span></div>
          {wires.length===0?<p className={`text-[10px] ${muted}`}>No terminal links yet. Use the connection panel to define them.</p>:<div className="space-y-1.5">{wires.map(wire=><div key={wire.id} className="flex items-center justify-between gap-2 text-[10px]"><span className="font-mono">{wire.from} <span className="text-amber-400">↔</span> {wire.to}</span><button type="button" onClick={()=>setWires(current=>current.filter(item=>item.id!==wire.id))} className="text-slate-500 hover:text-rose-400">Remove</button></div>)}</div>}
        </div>
      </div>

      <aside className="space-y-3">
        <div className={`rounded-xl border p-3 space-y-3 ${dark?'border-white/10 bg-[#0b1219]':'border-slate-200 bg-slate-50'}`}>
          <div className="flex items-center gap-2 text-[11px] font-semibold"><SlidersHorizontal size={13} className="text-amber-400"/> Properties</div>
          {selectedPart?<><div className="flex justify-center rounded-lg border border-amber-400/20 bg-amber-400/[.04] py-2"><Symbol kind={selectedPart.kind}/></div>
            <label className={`block space-y-1 text-[10px] ${muted}`}>Reference<input value={selectedPart.name} onChange={event=>update('name',event.target.value)} className={`mt-1 w-full rounded-lg border px-2.5 py-2 text-xs outline-none focus:border-amber-400 ${field}`}/></label>
            <label className={`block space-y-1 text-[10px] ${muted}`}>Value / model<input value={selectedPart.value} onChange={event=>update('value',event.target.value)} className={`mt-1 w-full rounded-lg border px-2.5 py-2 text-xs outline-none focus:border-amber-400 ${field}`}/></label>
            <button type="button" onClick={()=>removePart(selectedPart.id)} className="flex w-full items-center justify-center gap-2 rounded-lg border border-rose-400/20 px-3 py-2 text-[10px] text-rose-400 hover:bg-rose-400/5"><Trash2 size={12}/> Remove part</button>
          </>:<p className={`text-xs ${muted}`}>Select a component on the canvas.</p>}
        </div>
        <div className={`rounded-xl border p-3 space-y-3 ${dark?'border-white/10 bg-[#0b1219]':'border-slate-200 bg-slate-50'}`}>
          <div className="flex items-center gap-2 text-[11px] font-semibold"><Cable size={13} className="text-amber-400"/> Terminal links</div>
          <label className={`block space-y-1 text-[10px] ${muted}`}>From<select value={fromValue} onChange={event=>setFrom(event.target.value)} className={`w-full rounded-lg border px-2 py-2 text-xs ${field}`}>{endpoints.map(endpoint=><option key={endpoint} value={endpoint}>{endpoint}</option>)}</select></label>
          <label className={`block space-y-1 text-[10px] ${muted}`}>To<select value={toValue} onChange={event=>setTo(event.target.value)} className={`w-full rounded-lg border px-2 py-2 text-xs ${field}`}>{endpoints.map(endpoint=><option key={endpoint} value={endpoint}>{endpoint}</option>)}</select></label>
          <button type="button" onClick={addWire} disabled={endpoints.length<2} className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-[10px] font-bold text-[#17130c] disabled:opacity-40"><Zap size={12}/> Add connection</button>
        </div>
      </aside>
    </div>
    {notice&&<p aria-live="polite" className={`text-[10px] ${muted}`}>{notice}</p>}
    <p className={`text-[9px] leading-relaxed ${muted}`}>This editor supports component placement, properties and terminal-link records. Its connections are not yet rendered as schematic wires or passed into the numerical solver.</p>
  </section>;
};
