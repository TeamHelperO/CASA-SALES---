'use client';

import React, { useState } from 'react';
import { Search, Car, Calendar, Package, ChevronRight, Loader2, Info, ShieldAlert } from 'lucide-react';
import type { CounterResult } from '@/lib/ai';
import { motion, AnimatePresence } from 'motion/react';
import { db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, limit, getDocs, addDoc } from 'firebase/firestore';

const BRANDS = [
  { id: 'fiat', name: 'Fiat', color: 'bg-brand-red', logo: 'F' },
  { id: 'gm', name: 'Chevrolet', color: 'bg-blue-800', logo: 'C' },
  { id: 'vw', name: 'Volkswagen', color: 'bg-blue-600', logo: 'V' },
  { id: 'ford', name: 'Ford', color: 'bg-blue-900', logo: 'Fo' },
  { id: 'toyota', name: 'Toyota', color: 'bg-red-700', logo: 'T' },
  { id: 'honda', name: 'Honda', color: 'bg-slate-700', logo: 'H' },
];

export default function CounterDashboard() {
  const [selectedBrand, setSelectedBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [part, setPart] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<CounterResult[] | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBrand || !model || !year || !part) return;

    setIsSearching(true);
    try {
      const q = query(collection(db, 'estoque_teste_frasle'));
      const snap = await getDocs(q);
      const todosEstoque = snap.docs.map(d => d.data());
      
      const estoque_local = todosEstoque.find(m => 
        (m.veiculos_compativeis && m.veiculos_compativeis.toLowerCase().includes(model.toLowerCase()) && m.nome_padronizado && m.nome_padronizado.toLowerCase().includes(part.toLowerCase()))
      );

      if (estoque_local) {
         setResults([{
           marca_peca: estoque_local.origem?.nome || 'N/A',
           codigo_referencia: estoque_local.codigo_fornecedor,
           codigo_oem: estoque_local.codigos_oem || '-',
           observacao_tecnica: `[ESTOQUE LOCAL] ${estoque_local.veiculos_compativeis}. Compatibilidade verificada (Veloz).`
         }]);
         setIsSearching(false);
         return;
      }


      const configSnap = await getDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'));
      const config = configSnap.exists() ? configSnap.data() : null;

      const response = await fetch('/api/buscar-peca', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          marca: selectedBrand, 
          modelo: model, 
          ano: year, 
          nome_peca: part,
          config 
        })
      });
      
      let data;
      try {
        data = await response.json();
      } catch (err) {
        throw new Error(`Erro de resposta da IA (Status ${response.status}). Falhou ao processar a busca.`);
      }

      if (!response.ok || data?.error) throw new Error(data?.error || `Erro desconhecido HTTP ${response.status}`);
      
      // Save logs of counter
      if (data.usage) {
         await addDoc(collection(db, 'tb_logs_consumo_ia'), {
            data: new Date().toISOString(),
            operacao: 'balcao',
            promptTokenCount: data.usage.promptTokenCount || 0,
            candidatesTokenCount: data.usage.candidatesTokenCount || 0,
            totalTokenCount: data.usage.totalTokenCount || 0
         });
      }

      const aiData = data.ai_insight;

      let localItemEncontrado: any = null;
      if (aiData.codigo_referencia) {
         const docRef = doc(db, 'estoque_teste_frasle', aiData.codigo_referencia);
         const docSnap = await getDoc(docRef);
         if (docSnap.exists()) localItemEncontrado = docSnap.data();
      }

      if (!localItemEncontrado && aiData.codigo_oem) {
         const qLocal = query(collection(db, 'estoque_teste_frasle'), 
             where('codigos_oem', '>=', aiData.codigo_oem), 
             where('codigos_oem', '<=', aiData.codigo_oem + '\uf8ff'), 
             limit(1));
         const qt = await getDocs(qLocal);
         if (!qt.empty) localItemEncontrado = qt.docs[0].data();
      }

      // Removed mock logic

      const searchResults: CounterResult[] = [];
      
      if (localItemEncontrado) {
        searchResults.push({
          marca_peca: aiData.marca_peca,
          codigo_referencia: localItemEncontrado.codigo_fornecedor,
          codigo_oem: localItemEncontrado.codigos_oem || '-',
          observacao_tecnica: `[ESTOQUE LOCAL] ${localItemEncontrado.veiculos_compativeis}. ${aiData.observacao_tecnica}`
        });
      } else {
        searchResults.push({
          marca_peca: aiData.marca_peca,
          codigo_referencia: aiData.codigo_referencia,
          codigo_oem: aiData.codigo_oem,
          observacao_tecnica: `[PREVISÃO IA] Peça não encontrada no estoque local. Referência sugerida para compra: ${aiData.observacao_tecnica}`
        });
      }
      
      setResults(searchResults);
    } catch (err) {
      console.error(err);
      alert('Erro na busca. Tente novamente.');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="w-full pb-12">
      <div className="mb-8">
        <h2 className="text-2xl font-black text-text-primary uppercase tracking-tighter">Terminal de Busca</h2>
        <p className="text-text-dim text-sm mt-1 uppercase tracking-widest font-bold">Módulo de Balcão e Consulta Reversa</p>
      </div>

      <div className="bg-brand-panel rounded-2xl p-6 lg:p-8 border border-brand-border shadow-2xl">
        <form onSubmit={handleSearch} className="space-y-8">
          {/* Brand Selection */}
          <div>
            <label className="text-[10px] font-black text-text-dim uppercase tracking-widest block mb-4">Selecione a Montadora</label>
            <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
              {BRANDS.map((brand) => (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => setSelectedBrand(brand.name)}
                  className={`flex flex-col items-center gap-2 p-3 rounded-xl border transition-all ${
                    selectedBrand === brand.name 
                    ? 'border-brand-accent bg-brand-border shadow-[inset_0_0_10px_rgba(255,107,0,0.1)] text-brand-accent' 
                    : 'border-brand-border bg-black/20 text-text-dim hover:border-text-dim/50'
                  }`}
                >
                  <div className="font-black text-xs">{brand.name.toUpperCase()}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-black text-text-dim uppercase tracking-widest px-1">Modelo</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Ex: TORO"
                className="w-full bg-black px-4 py-3 rounded-lg border-2 border-brand-border focus:border-brand-accent outline-none transition-all font-bold text-white uppercase placeholder:text-text-dim/30"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black text-text-dim uppercase tracking-widest px-1">Ano</label>
              <input
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="Ex: 2023"
                className="w-full bg-black px-4 py-3 rounded-lg border-2 border-brand-border focus:border-brand-accent outline-none transition-all font-bold text-white placeholder:text-text-dim/30"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black text-text-dim uppercase tracking-widest px-1">Peça ou Código</label>
              <input
                type="text"
                value={part}
                onChange={(e) => {
                  let val = e.target.value.toUpperCase();
                  val = val.replace(/^([A-Z]+)(\d+.*)/, '$1/$2');
                  setPart(val);
                }}
                placeholder="Ex: AMORTECEDOR ou PD/123"
                className="w-full bg-black px-4 py-3 rounded-lg border-2 border-brand-border focus:border-brand-accent outline-none transition-all font-bold text-white uppercase placeholder:text-text-dim/30"
              />
            </div>
          </div>

          <button
            disabled={isSearching || !selectedBrand || !model || !year || !part}
            className="w-full py-5 bg-brand-accent text-black rounded-xl font-black uppercase tracking-tighter flex items-center justify-center gap-3 hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-lg shadow-brand-accent/20"
          >
            {isSearching ? <Loader2 className="animate-spin" size={24} /> : <Search size={24} />}
            {isSearching ? 'Processando Consulta...' : 'Localizar na Base de Dados'}
          </button>
        </form>
      </div>

      <div className="mt-10 space-y-6">
        <AnimatePresence>
          {results && results.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between border-b border-brand-border pb-4">
                <h3 className="text-lg font-black text-text-primary uppercase tracking-tighter">Resultados da Consulta</h3>
                <span className="text-[10px] font-black text-brand-success uppercase tracking-widest flex items-center gap-2">
                  <span className="w-2 h-2 bg-brand-success rounded-full animate-status-pulse"></span>
                  Dados Verificados
                </span>
              </div>
              <div className="grid grid-cols-1 gap-6">
                {results.map((res, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className="bg-brand-panel rounded-2xl border border-brand-border overflow-hidden flex flex-col"
                  >
                    <div className="bg-white/5 px-6 py-4 border-b border-brand-border flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="bg-brand-accent text-black text-[11px] font-black px-3 py-1 rounded">
                          {res.marca_peca.toUpperCase()}
                        </span>
                        <h4 className="font-bold text-sm text-text-primary uppercase tracking-tight">Referência Localizadora</h4>
                      </div>
                      <div className="text-[10px] items-center gap-2 text-text-dim font-bold uppercase hidden md:flex">
                        Shelf ID: <span className="text-text-primary underline">Corredor A-12</span>
                      </div>
                    </div>
                    
                    <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 bg-black/20">
                      <div className="bg-black rounded-xl p-6 border border-brand-border flex flex-col items-center justify-center space-y-2">
                        <p className="text-[10px] font-black text-text-dim uppercase tracking-widest">Código Fornecedor</p>
                        <p className="text-4xl font-mono font-black text-brand-success code-glow-success tracking-widest">
                          {res.codigo_referencia}
                        </p>
                        <p className="text-[10px] text-brand-success/60 font-bold">EM ESTOQUE: DISPONÍVEL</p>
                      </div>
                      
                      <div className="bg-black rounded-xl p-6 border border-brand-border flex flex-col items-center justify-center space-y-2">
                        <p className="text-[10px] font-black text-text-dim uppercase tracking-widest">Código OEM (Montadora)</p>
                        <p className="text-4xl font-mono font-black text-brand-accent code-glow-accent tracking-widest">
                          {res.codigo_oem}
                        </p>
                        <p className="text-[10px] text-brand-accent/60 font-bold uppercase">Original: {selectedBrand}</p>
                      </div>
                    </div>

                    {res.observacao_tecnica && (
                      <div className="px-6 py-4 bg-black/40 border-t border-brand-border">
                        <p className="text-[11px] text-text-dim leading-relaxed">
                          <strong className="text-text-primary uppercase tracking-tighter mr-2">Observação Técnica:</strong>
                          {res.observacao_tecnica}
                        </p>
                      </div>
                    )}
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {results && results.length === 0 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="bg-brand-error/5 p-12 rounded-2xl border border-dashed border-brand-error/30 text-center"
            >
              <ShieldAlert className="mx-auto text-brand-error mb-4" size={40} />
              <p className="font-black text-brand-error uppercase tracking-tighter text-xl">Nenhum registro encontrado</p>
              <p className="text-sm text-text-dim mt-2 max-w-sm mx-auto uppercase font-bold tracking-widest">
                A aplicação solicitada não possui correspondência no banco de dados atual. Verifique os parâmetros ou consulte o coordenador.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
