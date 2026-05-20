'use client';

import React, { useState, useEffect } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Activity, Loader2 } from 'lucide-react';
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export default function DashboardTokens() {
  const [period, setPeriod] = useState<'hoje' | 'mes' | 'ano'>('mes');
  const [realData, setRealData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const fetchTokens = async () => {
      try {
        const q = query(collection(db, 'tb_logs_consumo_ia'), orderBy('data', 'asc'), limit(500));
        const snap = await getDocs(q);
        if (!snap.empty && mounted) {
          const grouped: Record<string, any> = {};
          snap.docs.forEach(doc => {
             const d = doc.data();
             const dateStr = new Date(d.data).toLocaleDateString('pt-BR', { weekday: 'short' });
             if (!grouped[dateStr]) grouped[dateStr] = { data: dateStr, promptTokens: 0, completionTokens: 0 };
             grouped[dateStr].promptTokens += (d.promptTokenCount || 0);
             grouped[dateStr].completionTokens += (d.candidatesTokenCount || 0);
          });
          setRealData(Object.values(grouped));
        }
      } catch (err) {
        console.error("Erro ao buscar tokens do Firebase", err);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    fetchTokens();
    return () => { mounted = false; };
  }, []);

  const currentData = realData;

  if (loading) {
     return (
       <div className="bg-brand-panel p-8 rounded-2xl border border-brand-border shadow-xl flex justify-center items-center h-[500px]">
         <Loader2 className="animate-spin text-brand-accent w-8 h-8" />
       </div>
     );
  }

  return (
    <div className="bg-brand-panel p-8 rounded-2xl border border-brand-border shadow-xl">
      <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-black border border-brand-border text-brand-accent rounded-xl flex items-center justify-center">
            <Activity size={24} />
          </div>
          <div>
            <h3 className="text-lg font-black uppercase tracking-tighter">Consumo de Tokens</h3>
            <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">Gráfico de uso das últimas requisições</p>
          </div>
        </div>
        
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full xl:w-auto">
          {/* Filtros de Período */}
          <div className="flex bg-black border border-brand-border rounded-lg overflow-hidden p-1 w-full sm:w-auto">
            <button 
              onClick={() => setPeriod('hoje')}
              className={`flex-1 sm:flex-none px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-colors ${
                period === 'hoje' ? 'bg-gray-800 text-white' : 'text-text-dim hover:text-white'
              }`}
            >
              Hoje
            </button>
            <button 
              onClick={() => setPeriod('mes')}
              className={`flex-1 sm:flex-none px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-colors ${
                period === 'mes' ? 'bg-gray-800 text-white' : 'text-text-dim hover:text-white'
              }`}
            >
              Este Mês
            </button>
            <button 
              onClick={() => setPeriod('ano')}
              className={`flex-1 sm:flex-none px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded transition-colors ${
                period === 'ano' ? 'bg-gray-800 text-white' : 'text-text-dim hover:text-white'
              }`}
            >
              Este Ano
            </button>
          </div>

          <div className="w-px h-6 bg-brand-border hidden sm:block"></div>
        </div>
      </div>

      <div className="h-72 mt-4 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={currentData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="colorPrompt" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#ff6b00" stopOpacity={0.8}/>
                <stop offset="95%" stopColor="#ff6b00" stopOpacity={0}/>
              </linearGradient>
              <linearGradient id="colorCompletion" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00e5ff" stopOpacity={0.8}/>
                <stop offset="95%" stopColor="#00e5ff" stopOpacity={0}/>
              </linearGradient>
            </defs>
            <XAxis 
              dataKey="data" 
              stroke="#333" 
              tick={{fontSize: 10, fill: '#666'}} 
              axisLine={{stroke: '#333'}}
              tickLine={false}
            />
            <YAxis 
              stroke="#333" 
              tick={{fontSize: 10, fill: '#666'}} 
              axisLine={{stroke: '#333'}}
              tickLine={false}
            />
            <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#222" />
            <Tooltip 
              contentStyle={{ backgroundColor: '#0a0a0a', borderColor: '#333', borderRadius: '8px' }}
              itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
              labelStyle={{ color: '#aaa', fontSize: '10px', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}
            />
            <Legend 
              verticalAlign="top" 
              height={36} 
              iconType="circle"
              wrapperStyle={{ fontSize: '12px', fontWeight: 'bold', color: '#ccc' }}
            />
            <Area 
              type="monotone" 
              dataKey="promptTokens" 
              name="Tokens de Entrada" 
              stroke="#ff6b00" 
              strokeWidth={2}
              fillOpacity={1} 
              fill="url(#colorPrompt)" 
            />
            <Area 
              type="monotone" 
              dataKey="completionTokens" 
              name="Tokens de Saída" 
              stroke="#00e5ff" 
              strokeWidth={2}
              fillOpacity={1} 
              fill="url(#colorCompletion)" 
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Tabela de Referência de Custos */}
      <div className="mt-8 pt-6 border-t border-brand-border">
        <h4 className="text-[11px] font-black text-text-dim uppercase tracking-widest mb-4">
          Capacidade de Processamento por <span className="text-white">$10.00</span> (Dólares)
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          
          <div className="bg-black/50 border border-gray-800 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-1">OpenAI</p>
              <h5 className="text-sm font-bold text-white">GPT-4o mini</h5>
            </div>
            <div className="mt-4">
              <p className="text-xl font-black text-brand-accent">~66 Milhões</p>
              <p className="text-[9px] text-gray-500 font-bold uppercase mt-1">Ideal para automação em massa</p>
            </div>
          </div>
          
          <div className="bg-black/50 border border-gray-800 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-1">OpenAI</p>
              <h5 className="text-sm font-bold text-white">GPT-4o</h5>
            </div>
            <div className="mt-4">
              <p className="text-xl font-black text-brand-accent">~2 Milhões</p>
              <p className="text-[9px] text-gray-500 font-bold uppercase mt-1">Raciocínio extremo e auditoria</p>
            </div>
          </div>
          
          <div className="bg-black/50 border border-gray-800 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-1">Google</p>
              <h5 className="text-sm font-bold text-white">Gemini 1.5 Flash</h5>
            </div>
            <div className="mt-4">
              <p className="text-xl font-black text-[#00e5ff]">~132 Milhões</p>
              <p className="text-[9px] text-gray-500 font-bold uppercase mt-1">Bom custo-benefício p/ alto volume</p>
            </div>
          </div>
          
          <div className="bg-black/50 border border-gray-800 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-1">Google</p>
              <h5 className="text-sm font-bold text-white">Gemini 1.5 Pro</h5>
            </div>
            <div className="mt-4">
              <p className="text-xl font-black text-[#00e5ff]">~2.8 Milhões</p>
              <p className="text-[9px] text-gray-500 font-bold uppercase mt-1">Análise de catálogos técnicos</p>
            </div>
          </div>

        </div>

        <div className="mt-6 bg-black/30 border border-gray-800 rounded-lg p-4">
          <h5 className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-2">Entendendo os Tokens</h5>
          <p className="text-xs text-gray-500 leading-relaxed font-medium">
            <strong className="text-gray-300">Tokens de Entrada (Prompt):</strong> Representam o custo para o sistema &quot;ler&quot; as informações fornecidas, como descrições de peças, manuais em PDF, catálogos técnicos inteiros ou o histórico da conversa. Em modelos de IA, ler é sempre significativamente mais barato do que gerar conteúdo.
          </p>
          <p className="text-xs text-gray-500 leading-relaxed font-medium mt-2">
            <strong className="text-gray-300">Tokens de Saída (Completion):</strong> Representam o custo para a IA &quot;escrever&quot;, &quot;gerar&quot; ou estruturar a resposta final (como os dados formatados em JSON da peça a ser atualizada, resumos ou decisões de auditoria). Gerar texto consome mais capacidade computacional e costuma ter um custo maior.
          </p>
        </div>
      </div>

    </div>
  );
}
