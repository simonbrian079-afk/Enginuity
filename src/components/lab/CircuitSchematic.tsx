import React from 'react';

type Props = { kind: 'sallen-key' | 'filters' | 'rc' | 'rl' | 'rlc' | 'rectifier'; dark: boolean; resistance: number; capacitance: number; inductance: number; gain: number; frequency: number };

const Resistor = ({ x, y, width = 74, color }: { x: number; y: number; width?: number; color: string }) => {
  const points = Array.from({ length: 8 }, (_, i) => `${x + 10 + i * (width - 20) / 7},${y + (i % 2 ? 9 : -9)}`).join(' ');
  return <><path d={`M${x} ${y} H${x + 10} M${x + width - 10} ${y} H${x + width}`} stroke={color} strokeWidth="2" fill="none"/><polyline points={points} stroke={color} strokeWidth="2.5" fill="none" strokeLinejoin="round"/></>;
};
const Capacitor = ({ x, y, color, vertical = true }: { x: number; y: number; color: string; vertical?: boolean }) => vertical
  ? <g stroke={color} strokeWidth="2.5" fill="none"><path d={`M${x} ${y - 24} V${y - 6} M${x - 13} ${y - 6} H${x + 13} M${x - 13} ${y + 6} H${x + 13} M${x} ${y + 6} V${y + 24}`}/></g>
  : <g stroke={color} strokeWidth="2.5" fill="none"><path d={`M${x - 24} ${y} H${x - 6} M${x - 6} ${y - 13} V${y + 13} M${x + 6} ${y - 13} V${y + 13} M${x + 6} ${y} H${x + 24}`}/></g>;
const Inductor = ({ x, y, color, width = 100 }: { x: number; y: number; color: string; width?: number }) => <path d={`M${x} ${y} ${Array.from({length:4},(_,i)=>`c 0 -22 ${width/8} -22 ${width/8} 0 s ${width/8} 22 ${width/8} 0`).join(' ')}`} stroke={color} strokeWidth="2.5" fill="none"/>;
const Ground = ({ x, y, color }: { x: number; y: number; color: string }) => <g stroke={color} strokeWidth="1.7"><path d={`M${x} ${y} v8 m-12 0 h24 m-8 5 h-8 m-5 5 h18`}/></g>;
const Diode = ({ x, y, color, rotate = 0 }: { x: number; y: number; color: string; rotate?: number }) => <g transform={`translate(${x} ${y}) rotate(${rotate})`} stroke={color} strokeWidth="2.2" fill="none"><path d="M-22 0 H-12 M12 0 H22"/><path d="M-12 -13 L10 0 L-12 13 Z" fill={color} fillOpacity=".16"/><path d="M12 -14 V14"/></g>;

export const CircuitSchematic: React.FC<Props> = ({ kind, dark, resistance, capacitance, inductance, gain, frequency }) => {
  const wire = dark ? '#aeb8c2' : '#687585';
  const gold = '#d8ad58';
  const text = dark ? '#e9e3d8' : '#292d33';
  const faint = dark ? '#7e8994' : '#77808a';
  const isSallen = kind === 'sallen-key';
  const isRLC = kind === 'rlc';
  const isRL = kind === 'rl';
  const isRectifier = kind === 'rectifier';
  const isRC = kind === 'rc' || kind === 'filters';
  const title = isSallen ? 'Sallen–Key active low-pass' : isRectifier ? 'Bridge rectifier' : isRLC ? 'Series RLC network' : isRL ? 'Series RL network' : 'RC network';
  return <section className={`rounded-2xl border p-4 sm:p-5 ${dark?'border-white/10 bg-[#0e0e10]':'border-slate-200 bg-white'}`}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[11px] uppercase tracking-[.16em] text-amber-400">Circuit topology</p><h3 className="mt-1 text-sm font-semibold">{title}</h3></div><span className={`text-[11px] ${dark?'text-slate-500':'text-slate-400'}`}>IEC-style teaching symbols</span></div>
    <div className="overflow-x-auto"><svg viewBox="0 0 760 260" role="img" aria-label={`${title} circuit schematic with resistor, capacitor and semiconductor symbols`} className="w-full min-w-[580px]" style={{maxHeight:270}}>
      <defs><marker id="schematic-arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill={gold}/></marker></defs>
      {isSallen ? <>
        <path d="M38 112 H82 M156 112 H205 M279 112 H330 M404 112 H440" stroke={wire} strokeWidth="2" fill="none"/>
        <Resistor x={82} y={112} color={gold}/><Resistor x={205} y={112} color={gold}/>
        <path d="M205 112 V158 M330 112 V158 M205 206 V222 M330 206 V222" stroke={wire} strokeWidth="2" fill="none"/>
        <Capacitor x={205} y={182} color={gold}/><Capacitor x={330} y={182} color={gold}/>
        <Ground x={205} y={222} color={wire}/><Ground x={330} y={222} color={wire}/>
        <path d="M440 112 H510 V55 H620 V112 M440 112 V132" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M440 132 L500 162 L440 192 Z" fill={dark?'#17171a':'#f3f4f6'} stroke={gold} strokeWidth="2"/>
        <path d="M500 162 H620 V112 M440 150 H425 M440 176 H425 M425 150 H385 V222 M425 176 H395 V55 H510" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M385 222 h20 m-16 5 h12 m-8 5 h4" stroke={wire} strokeWidth="1.5"/>
        <path d="M620 112 H700" stroke={gold} strokeWidth="2.5" markerEnd="url(#schematic-arrow)"/>
        <text x="38" y="94" fill={text} fontSize="12">Vin</text><text x="119" y="82" fill={gold} fontSize="12" textAnchor="middle">R₁ · {resistance} Ω</text><text x="242" y="82" fill={gold} fontSize="12" textAnchor="middle">R₂ · {resistance} Ω</text><text x="222" y="194" fill={gold} fontSize="11">C₁</text><text x="347" y="194" fill={gold} fontSize="11">C₂</text><text x="466" y="151" fill={text} fontSize="10">−</text><text x="466" y="183" fill={text} fontSize="10">+</text><text x="530" y="42" fill={gold} fontSize="12">Feedback</text><text x="700" y="94" fill={text} fontSize="12">Vout</text><text x="520" y="207" fill={faint} fontSize="11">K = {gain.toFixed(2)}</text>
      </> : isRectifier ? <>
        <path d="M42 130 H118 M118 130 L205 54 L292 130 L205 206 Z" stroke={wire} strokeWidth="2" fill="none"/>
        <Diode x={160} y={92} color={gold} rotate={-41}/><Diode x={250} y={92} color={gold} rotate={41}/><Diode x={160} y={168} color={gold} rotate={41}/><Diode x={250} y={168} color={gold} rotate={-41}/>
        <path d="M205 54 V32 H510 V130 M205 206 V228 H510 V130 M292 130 H510 M510 130 H690" stroke={wire} strokeWidth="2" fill="none"/>
        <Capacitor x={570} y={130} color={gold} vertical={false}/>
        <Resistor x={620} y={130} width={65} color={gold}/>
        <text x="42" y="112" fill={text} fontSize="12">AC input</text><text x="205" y="24" fill={gold} fontSize="12" textAnchor="middle">Bridge · D1–D4</text><text x="555" y="100" fill={gold} fontSize="11">C</text><text x="645" y="100" fill={gold} fontSize="11" textAnchor="middle">Rload</text><text x="690" y="112" fill={text} fontSize="12">VDC</text>
      </> : <>
        <path d="M42 130 H82 M156 130 H245 M345 130 H435 M435 130 V188 M435 236 V246 H42 V130" stroke={wire} strokeWidth="2" fill="none"/>
        <Resistor x={82} y={130} color={gold}/>
        {isRL || isRLC ? <><path d="M245 130 H255" stroke={wire} strokeWidth="2"/><Inductor x={255} y={130} color={gold} width={96}/></> : <path d="M245 130 H345" stroke={wire} strokeWidth="2"/>}
        {isRC || isRLC ? <><path d="M435 130 V164" stroke={wire} strokeWidth="2"/><Capacitor x={435} y={188} color={gold}/></> : <path d="M435 130 V236" stroke={wire} strokeWidth="2"/>}
        {isRL ? <path d="M435 130 V236" stroke={wire} strokeWidth="2"/> : null}
        <Ground x={435} y={236} color={wire}/>
        <text x="42" y="110" fill={text} fontSize="12">Vin</text><text x="119" y="94" fill={gold} fontSize="12" textAnchor="middle">R = {resistance} Ω</text>
        {isRL || isRLC ? <text x="302" y="92" fill={gold} fontSize="12" textAnchor="middle">L = {(inductance*1000).toFixed(1)} mH</text> : null}
        {isRC || isRLC ? <text x="455" y="194" fill={gold} fontSize="12">C = {(capacitance*1e6).toFixed(1)} µF</text> : null}
        <text x="42" y="250" fill={faint} fontSize="11">{isRC?'First-order RC network':isRLC?'Series RLC network':'Series RL network'} · source frequency {frequency} Hz</text>
      </>}
      <g transform="translate(560 248)" opacity=".85"><path d="M0 0 h22 l4 -7 l8 14 l8 -14 l8 14 l4 -7 h22" stroke={gold} strokeWidth="2" fill="none"/><text x="82" y="4" fill={faint} fontSize="9">Resistor symbol</text></g>
    </svg></div>
    <div className={`mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[11px] ${faint}`}><span className="inline-flex items-center gap-1.5"><svg width="34" height="14" viewBox="0 0 34 14"><path d="M0 7 H4 L8 1 L13 13 L18 1 L23 13 L28 7 H34" stroke={gold} strokeWidth="1.8" fill="none"/></svg>Resistor</span><span className="inline-flex items-center gap-1.5"><svg width="28" height="14" viewBox="0 0 28 14"><path d="M14 0 V4 M5 4 H23 M5 9 H23 M14 9 V14" stroke={gold} strokeWidth="1.8"/></svg>Capacitor</span><span className="inline-flex items-center gap-1.5"><svg width="34" height="14" viewBox="0 0 34 14"><path d="M0 7 H2 C2 -2 10 -2 10 7 S18 16 18 7 S26 -2 26 7 H34" stroke={gold} strokeWidth="1.8" fill="none"/></svg>Inductor</span></div>
    <p className={`mt-2 text-[11px] leading-relaxed ${faint}`}>{isSallen?'Equal-component Sallen–Key low-pass topology. The diagram uses standard resistor and capacitor marks with an idealised op-amp feedback path.':isRectifier?'Bridge rectifier teaching topology with four diode symbols, reservoir capacitor and load. The response uses an idealised diode-drop approximation.':'The schematic now uses recognizable electrical symbols; values are shown as annotations. It is an idealised teaching model, not a SPICE netlist.'}</p>
  </section>;
};
