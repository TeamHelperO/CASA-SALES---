'use client'

import React, { useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import { Activity, ShieldCheck, Clock, TrendingDown, CheckCircle, AlertTriangle } from 'lucide-react';

export default function SimuladorEficienciaRisco() {
  const [volume, setVolume] = useState(6500);
  const [custoDevolucao, setCustoDevolucao] = useState(150);
  const [taxaRisco, setTaxaRisco] = useState(5);

  const automacaoSegura = 100 - taxaRisco;
  const volumeAuditoria = Math.round(volume * (taxaRisco / 100));
  const volumeSeguro = volume - volumeAuditoria;
  
  const data = [
    { name: 'Automação Segura', value: volumeSeguro, color: '#00e676' },
    { name: 'Auditoria Especialista', value: volumeAuditoria, color: '#ff6b00' }
  ];

  const produtividadeHoras = Math.round((volumeSeguro * 4) / 60);
  const escudoFinanceiro = Math.round(volumeAuditoria * custoDevolucao);

  return (
    <div className="bg-black border-4 border-[#ff6b00] shadow-[8px_8px_0px_#ff6b00] p-6 lg:p-10 mb-6 font-mono relative">
      <div className="absolute top-0 right-0 w-32 h-32 border-l-4 border-b-4 border-[#ff6b00] opacity-20 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-32 h-32 border-r-4 border-t-4 border-[#ff6b00] opacity-20 pointer-events-none" />
      
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 relative z-10">
        
        {/* Sliders / Inputs */}
        <div className="lg:col-span-5 space-y-8 flex flex-col justify-center">
          
          <div className="bg-[#0a0a0a] p-5 border-2 border-white/20 hover:border-[#ff6b00] transition-colors">
            <div className="flex justify-between items-end mb-4 border-b-2 border-white/10 pb-2">
              <label className="text-xs sm:text-sm font-black uppercase tracking-widest text-white">Volumes Processados</label>
              <div className="flex items-baseline gap-1">
                <span className="text-[#ff6b00] font-black text-2xl sm:text-3xl">{volume.toLocaleString()}</span>
                <span className="text-xs text-white/50 uppercase font-black tracking-widest">peças</span>
              </div>
            </div>
            <input 
              type="range" min="1000" max="15000" step="100" value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="w-full h-3 bg-white/20 rounded-none appearance-none cursor-pointer accent-[#ff6b00] hover:accent-white transition-all outline-none"
            />
            <div className="flex justify-between mt-3 text-[10px] text-white/40 font-black tracking-widest">
              <span>1k</span>
              <span>15k</span>
            </div>
          </div>

          <div className="bg-[#0a0a0a] p-5 border-2 border-white/20 hover:border-[#ff6b00] transition-colors">
            <div className="flex justify-between items-end mb-4 border-b-2 border-white/10 pb-2">
              <label className="text-xs sm:text-sm font-black uppercase tracking-widest text-white">Custo Erro <span className="text-white/50 text-[10px]">(Devolução)</span></label>
              <div className="flex items-baseline gap-1">
                <span className="text-xs text-[#00e676] uppercase font-black">R$</span>
                <span className="text-white font-black text-2xl sm:text-3xl">{custoDevolucao.toLocaleString()}</span>
              </div>
            </div>
            <input 
              type="range" min="50" max="400" step="10" value={custoDevolucao}
              onChange={(e) => setCustoDevolucao(Number(e.target.value))}
              className="w-full h-3 bg-white/20 rounded-none appearance-none cursor-pointer accent-[#00e676] hover:accent-white transition-all outline-none"
            />
            <div className="flex justify-between mt-3 text-[10px] text-white/40 font-black tracking-widest">
              <span>R$ 50</span>
              <span>R$ 400</span>
            </div>
          </div>

          <div className="bg-[#0a0a0a] p-5 border-2 border-white/20 hover:border-[#ff6b00] transition-colors">
            <div className="flex justify-between items-end mb-4 border-b-2 border-white/10 pb-2">
              <label className="text-xs sm:text-sm font-black uppercase tracking-widest text-[#ff6b00]">Taxa de Risco</label>
              <span className="text-[#ff6b00] font-black text-2xl sm:text-3xl">{taxaRisco}%</span>
            </div>
            <input 
              type="range" min="1" max="10" step="1" value={taxaRisco}
              onChange={(e) => setTaxaRisco(Number(e.target.value))}
              className="w-full h-3 bg-white/20 rounded-none appearance-none cursor-pointer accent-[#ff6b00] hover:accent-white transition-all outline-none"
            />
            <div className="flex justify-between mt-3 text-[10px] text-white/40 font-black tracking-widest">
              <span>1%</span>
              <span>10%</span>
            </div>
          </div>
        </div>

        {/* Informações Visuais (Outputs) */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
          
          <div className="bg-[#000000] border-2 border-white/20 p-6 flex flex-col items-center justify-between relative min-h-[250px]">
            <h4 className="text-sm font-black uppercase tracking-widest text-[#ff6b00] w-full text-left mb-6 border-b-2 border-[#ff6b00]/30 pb-2">Distribuição Lote</h4>
            
            <div className="w-full flex-1 min-h-[160px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data}
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                    stroke="none"
                    cornerRadius={0}
                  >
                    {data.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip 
                    formatter={(value: any) => [`${Number(value).toLocaleString()} peças`, '']}
                    contentStyle={{ backgroundColor: '#000', border: '2px solid #fff', borderRadius: '0', color: '#fff', fontSize: '14px', fontFamily: 'monospace', fontWeight: 'bold' }}
                    itemStyle={{ color: '#fff' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="flex w-full items-center justify-center mt-6 bg-[#111] py-4 px-2 border border-white/20">
              <div className="flex flex-col items-center justify-center w-1/2 border-r-2 border-white/20">
                <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-white mb-2">Automação</span>
                <div className="flex flex-row items-baseline justify-center gap-1 sm:gap-2">
                  <span className="text-[#00e676] font-black text-xl md:text-2xl lg:text-3xl">{automacaoSegura}%</span>
                  <span className="text-[9px] sm:text-[11px] md:text-xs text-white/50 font-black tracking-widest whitespace-nowrap">({volumeSeguro.toLocaleString()})</span>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center w-1/2">
                <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-white mb-2">Auditoria</span>
                <div className="flex flex-row items-baseline justify-center gap-1 sm:gap-2">
                  <span className="text-[#ff6b00] font-black text-xl md:text-2xl lg:text-3xl">{taxaRisco}%</span>
                  <span className="text-[9px] sm:text-[11px] md:text-xs text-white/50 font-black tracking-widest whitespace-nowrap">({volumeAuditoria.toLocaleString()})</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6 flex flex-col h-full min-h-[250px]">
            <div className="bg-[#000] border-2 border-[#00e676] p-6 flex flex-col justify-center flex-1 relative group hover:bg-[#00e676]/5 transition-colors shadow-[4px_4px_0px_#00e676]">
              <div className="absolute top-4 right-4 opacity-20 group-hover:opacity-100 transition-opacity">
                <Clock size={40} className="text-[#00e676]" />
              </div>
              <h4 className="text-xs font-black uppercase tracking-widest text-[#00e676]">Produtividade IA</h4>
              <div className="mt-auto pt-6">
                <p className="text-4xl md:text-5xl font-black text-white flex items-end leading-none tracking-tighter">
                  {produtividadeHoras.toLocaleString()}
                  <span className="text-xl text-[#00e676] ml-2 mb-1">h</span>
                </p>
                <p className="text-[10px] text-white/70 uppercase mt-4 font-black tracking-widest border-t-2 border-[#00e676]/30 pt-3">
                  Economia trabalho manual
                </p>
              </div>
            </div>

            <div className="bg-[#000] border-2 border-[#ff6b00] p-6 flex flex-col justify-center flex-1 relative group hover:bg-[#ff6b00]/5 transition-colors shadow-[4px_4px_0px_#ff6b00]">
              <div className="absolute top-4 right-4 opacity-20 group-hover:opacity-100 transition-opacity">
                <ShieldCheck size={40} className="text-[#ff6b00]" />
              </div>
              <h4 className="text-xs font-black uppercase tracking-widest text-[#ff6b00]">Escudo Financeiro</h4>
              <div className="mt-auto pt-6">
                <p className="text-4xl md:text-5xl font-black text-white flex items-end leading-none tracking-tighter">
                  <span className="text-xl text-[#ff6b00] mr-2 mb-1">R$</span>
                  {escudoFinanceiro.toLocaleString()}
                </p>
                <p className="text-[10px] text-white/70 uppercase mt-4 font-black tracking-widest border-t-2 border-[#ff6b00]/30 pt-3 flex items-center gap-2">
                  <TrendingDown size={14} className="text-[#ff6b00]" /> 
                  <span>Prejuízo prevenido</span>
                </p>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
