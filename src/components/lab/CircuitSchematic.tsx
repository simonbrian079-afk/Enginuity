import React from 'react';

type Props = { kind: 'sallen-key' | 'filters' | 'rc' | 'rl' | 'rlc' | 'rectifier'; dark: boolean; resistance: number; capacitance: number; inductance: number; gain: number; frequency: number };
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
  return <section className={`rounded-2xl border p-4 sm:p-5 ${dark?'border-white/10 bg-[#10161d]':'border-slate-200 bg-white'}`}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] uppercase tracking-[.16em] text-amber-400">Circuit topology</p><h3 className="mt-1 text-sm font-semibold">Component-level schematic</h3></div><span className={`text-[10px] ${dark?'text-slate-500':'text-slate-400'}`}>Idealised teaching diagram</span></div>
    <div className="overflow-x-auto"><svg viewBox="0 0 760 250" role="img" aria-label={isSallen?'Sallen-Key active low-pass filter schematic':isRectifier?'Full-wave bridge rectifier schematic':isRLC?'Series RLC circuit schematic':isRL?'Series RL circuit schematic':'RC filter schematic'} className="w-full min-w-[580px]" style={{maxHeight:250}}>
      <defs><marker id="schematic-arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill={gold}/></marker></defs>
      {isSallen ? <>
        <path d="M38 105 H88 M128 105 H208 M248 105 H328 M368 105 H420" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M88 105 l8 -14 h24 l8 28 h24 l8 -28 h24 l8 14" stroke={gold} strokeWidth="2" fill="none"/>
        <path d="M208 105 l8 -14 h24 l8 28 h24 l8 -28 h24 l8 14" stroke={gold} strokeWidth="2" fill="none"/>
        <circle cx="208" cy="105" r="4" fill={gold}/><circle cx="328" cy="105" r="4" fill={gold}/>
        <path d="M208 105 V165 M198 165 H218 M198 174 H218 M208 174 V202" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M328 105 V165 M318 165 H338 M318 174 H338 M328 174 V202" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M420 105 H500 V55 H610 V105" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M420 105 V125" stroke={wire} strokeWidth="2"/>
        <path d="M420 125 L478 155 L420 185 Z" fill={dark?'#202a34':'#f3f4f6'} stroke={gold} strokeWidth="2"/>
        <path d="M478 155 H610 V105" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M420 143 H407 M420 169 H407" stroke={wire} strokeWidth="2"/>
        <path d="M407 143 H380 V202 M407 169 H390 V55 H500" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M380 202 H390 M375 207 H395 M380 212 H390" stroke={wire} strokeWidth="1.5"/>
        <path d="M610 105 H700" stroke={gold} strokeWidth="2.5" markerEnd="url(#schematic-arrow)"/>
        <text x="35" y="88" fill={text} fontSize="12">Vin</text><text x="111" y="75" fill={gold} fontSize="12" textAnchor="middle">R₁</text><text x="288" y="75" fill={gold} fontSize="12" textAnchor="middle">R₂</text><text x="226" y="190" fill={gold} fontSize="12">C₁</text><text x="346" y="190" fill={gold} fontSize="12">C₂</text><text x="448" y="144" fill={text} fontSize="10">−</text><text x="448" y="174" fill={text} fontSize="10">+</text><text x="525" y="42" fill={gold} fontSize="12">Non-inverting feedback</text><text x="700" y="88" fill={text} fontSize="12">Vout</text><text x="515" y="190" fill={faint} fontSize="11">Op-amp gain K = {gain.toFixed(2)}</text>
      </> : isRectifier ? <>
        <path d="M45 125 H135 M135 125 L190 65 L245 125 L190 185 Z" fill="none" stroke={wire} strokeWidth="2"/>
        <path d="M190 65 L250 125 L190 185 L130 125 Z" fill="none" stroke={gold} strokeWidth="2"/>
        <path d="M135 125 L190 65 M190 65 L245 125 M245 125 L190 185 M190 185 L135 125" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M245 125 H360 M360 125 V165 M350 165 H370 M350 174 H370 M360 174 V205" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M360 125 H470 M470 125 V160 M458 160 H482 M458 170 H482 M470 170 V205" stroke={wire} strokeWidth="2" fill="none"/>
        <path d="M470 125 H680" stroke={gold} strokeWidth="2.5" markerEnd="url(#schematic-arrow)"/>
        <text x="45" y="108" fill={text} fontSize="12">AC input</text><text x="190" y="42" fill={gold} fontSize="12" textAnchor="middle">Bridge diodes</text><text x="350" y="112" fill={text} fontSize="12">+VDC</text><text x="680" y="108" fill={text} fontSize="12">Load</text><text x="365" y="228" fill={faint} fontSize="11">Reservoir C / load return</text>
      </> : <>
        <path d="M45 125 H90 M90 125 l8 -14 h24 l8 28 h24 l8 -28 h24 l8 14 H260" stroke={gold} strokeWidth="2" fill="none"/>
        <path d={isRLC?'M260 125 l8 -14 h24 l8 28 h24 l8 -28 h24 l8 14 H430':'M260 125 H430'} stroke={gold} strokeWidth="2" fill="none"/>
        <path d="M430 125 V165 M418 165 H442 M418 174 H442 M430 174 V205" stroke={wire} strokeWidth="2" fill="none"/>
        {isRL||isRLC ? <path d="M260 125 c0 -22 20 -22 20 0 s20 22 20 0 s20 -22 20 0 s20 22 20 0" stroke={gold} strokeWidth="2" fill="none"/>:null}
        <path d="M45 125 V205 H430" stroke={wire} strokeWidth="2" fill="none"/>
        <text x="45" y="108" fill={text} fontSize="12">Vin</text><text x="145" y="92" fill={gold} fontSize="12" textAnchor="middle">R = {resistance} Ω</text>{isRL||isRLC?<text x="300" y="88" fill={gold} fontSize="12" textAnchor="middle">L = {(inductance*1000).toFixed(1)} mH</text>:null}<text x="448" y="190" fill={gold} fontSize="12">C = {(capacitance*1e6).toFixed(1)} µF</text><text x="45" y="228" fill={faint} fontSize="11">{isRC?'First-order RC network':isRLC?'Series RLC network':'Series RL network'} · source frequency {frequency} Hz</text>
      </>}
    </svg></div>
    <p className={`mt-2 text-[10px] leading-relaxed ${faint}`}>{isSallen?'Equal-component Sallen–Key low-pass topology. The schematic is a teaching representation; component values and ideal op-amp assumptions are shown alongside the response.':isRectifier?'Simplified bridge-rectifier topology. The simulation uses an idealised diode-drop approximation; consult the model notes for its assumptions.':'Simplified topology diagram showing the components represented by the selected transient or filter model.'}</p>
  </section>;
};
