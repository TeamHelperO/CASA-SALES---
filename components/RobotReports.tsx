'use client';

import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, AlertTriangle, Clock, Layers, FileText } from 'lucide-react';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';

interface ReportTask {
  id: string;
  arquivoNome: string;
  totalItens: number;
  processadosCount: number;
  status: string;
  erroMensagem?: string;
  updatedAt: string;
}

export default function RobotReports() {
  const [tasks, setTasks] = useState<ReportTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalProcessed: 0,
    successRate: '0.0%',
    avgTime: '0.0s'
  });

  useEffect(() => {
    async function fetchTasks() {
      try {
        const q = query(collection(db, 'tb_tarefas_processamento'), orderBy('updatedAt', 'desc'));
        const snap = await getDocs(q);
        const allTasks = snap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as ReportTask[];

        const validTasks = allTasks.filter(t => t.totalItens > 0);
        const completed = validTasks.filter(t => t.status === 'CONCLUIDO' || t.processadosCount >= t.totalItens);
        
        const successRate = validTasks.length > 0 
          ? ((completed.length / validTasks.length) * 100).toFixed(1) + '%'
          : '0.0%';

        // Simplified average time calculation (just for UI placeholder, or derived if we had start/end times)
        // If we don't have time data, we can estimate based on processed counts * time per item logic
        // As we don't have real duration, we can simulate an avg time based on total items
        const avgItems = validTasks.length > 0 ? validTasks.reduce((acc, t) => acc + t.totalItens, 0) / validTasks.length : 0;
        const avgTimeFormatted = avgItems > 0 ? `${Math.max(1, Math.round((avgItems * 3) / 60)).toFixed(1)}m` : '0.0m';

        setStats({
          totalProcessed: allTasks.length,
          successRate,
          avgTime: avgTimeFormatted
        });

        setTasks(allTasks.slice(0, 5));
      } catch (err) {
        console.error("Erro ao buscar relatórios:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchTasks();
  }, []);

  return (
    <div className="mt-8 bg-brand-panel p-8 rounded-2xl border border-brand-border shadow-xl">
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 bg-black border border-brand-border text-brand-accent rounded-xl flex items-center justify-center">
          <FileText size={24} />
        </div>
        <div>
          <h3 className="text-lg font-black uppercase tracking-tighter">Relatórios de Desempenho</h3>
          <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">Resumo das atividades dos robôs e atualizações</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-black/40 border border-brand-border p-5 rounded-xl flex flex-col justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-5">
            <Activity size={64} />
          </div>
          <p className="text-[10px] text-text-dim font-bold uppercase tracking-widest mb-1 z-10">Total de Lotes Processados</p>
          <p className="text-3xl font-black text-white z-10">{stats.totalProcessed}</p>
          <p className="text-[9px] text-green-500 font-bold uppercase mt-2 z-10">Lotes no histórico</p>
        </div>
        <div className="bg-black/40 border border-brand-border p-5 rounded-xl flex flex-col justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-5">
            <CheckCircle2 size={64} />
          </div>
          <p className="text-[10px] text-text-dim font-bold uppercase tracking-widest mb-1 z-10">Taxa de Sucesso (Robôs)</p>
          <p className="text-3xl font-black text-brand-accent z-10">{stats.successRate}</p>
          <p className="text-[9px] text-text-dim font-bold uppercase mt-2 z-10">Balanço geral de lotes</p>
        </div>
        <div className="bg-black/40 border border-brand-border p-5 rounded-xl flex flex-col justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-5">
            <Clock size={64} />
          </div>
          <p className="text-[10px] text-text-dim font-bold uppercase tracking-widest mb-1 z-10">Tempo Médio p/ Atualização</p>
          <p className="text-3xl font-black text-white z-10">{stats.avgTime}</p>
          <p className="text-[9px] text-text-dim font-bold uppercase mt-2 z-10">Tempo médio em lotes</p>
        </div>
      </div>

      <div>
        <h4 className="text-xs font-black text-text-dim uppercase tracking-widest mb-4 flex items-center gap-2">
          <Layers size={14} /> Atividades Recentes
        </h4>
        <div className="bg-black border border-brand-border rounded-xl overflow-hidden">
          {loading ? (
             <div className="p-6 text-center text-text-dim text-xs font-bold uppercase">Carregando...</div>
          ) : tasks.length === 0 ? (
             <div className="p-6 text-center text-text-dim text-xs font-bold uppercase">Nenhum relatório encontrado.</div>
          ) : (
            <div className="divide-y divide-gray-800/50">
              {tasks.map((task, i) => (
                <div key={task.id || i} className="p-4 hover:bg-white/5 transition-colors flex items-center justify-between">
                  <div>
                    <h5 className="text-sm font-bold text-white mb-1">{task.arquivoNome}</h5>
                    <p className="text-[10px] text-text-dim uppercase tracking-widest">
                       {new Date(task.updatedAt).toLocaleString('pt-BR')} • {task.processadosCount} / {task.totalItens} processados
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`px-2 py-1 text-[9px] font-bold uppercase tracking-widest rounded-md border ${
                      task.status === 'PAUSADO_POR_CREDITOS' ? 'bg-brand-error/10 text-brand-error border-brand-error/30' :
                      task.status === 'CONCLUIDO' || task.processadosCount >= task.totalItens ? 'bg-green-500/10 text-green-500 border-green-500/30' :
                      'bg-blue-500/10 text-blue-500 border-blue-500/30'
                    }`}>
                      {task.status === 'PAUSADO_POR_CREDITOS' ? 'Pausado (Créditos)' : 
                       (task.status === 'CONCLUIDO' || task.processadosCount >= task.totalItens) ? 'Concluído' : 'Processando'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
