'use client';

import React, { useEffect, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';
import { collection, getDocs, query, onSnapshot, writeBatch, doc } from 'firebase/firestore';
import { Download, Loader2, Table2, Search, ExternalLink, CheckCircle2, MinusCircle, Edit2, Trash2, X, Save, SaveAll } from 'lucide-react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export default function StockTable() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Edit & Save States
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [isAutoSave, setIsAutoSave] = useState(true);
  const [pendingChanges, setPendingChanges] = useState<Record<string, any>>({});
  const [pendingDeletes, setPendingDeletes] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  
  const [isReprocessing, setIsReprocessing] = useState(false);
  const [reprocessProgress, setReprocessProgress] = useState(0);
  
  const [confirmPrompt, setConfirmPrompt] = useState<{message: string, onConfirm: () => void, isDanger?: boolean} | null>(null);
  const [alertPrompt, setAlertPrompt] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'estoque_teste_frasle'));
    const unsubscribe = onSnapshot(q, (snap) => {
      const fetched = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setData(fetched);
      setLoading(false);
    }, (error) => {
      console.error(error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleReprocess = async () => {
    setConfirmPrompt({
      message: 'Deseja iniciar a raspagem na internet (via IA) para todos os itens do estoque atual no banco de dados e atualizar as aplicações? Isso consumirá tokens da IA.',
      onConfirm: async () => {
        setConfirmPrompt(null);
        startReprocess();
      }
    });
  };

  const startReprocess = async () => {
    setIsReprocessing(true);
    setReprocessProgress(0);

    try {
      const { doc, getDoc, writeBatch, addDoc, collection } = await import('firebase/firestore');
      const configSnap = await getDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'));
      const config = configSnap.exists() ? configSnap.data() : null;

      const total = data.length;
      let processados = 0;
      const chunkSize = 15;

      for (let i = 0; i < total; i += chunkSize) {
        const chunk = data.slice(i, i + chunkSize);
        
        const formattedChunk = chunk.map(item => ({
           codigo_fornecedor: item.codigo_fornecedor || item.ITEM_ESTO,
           marca_fabricante: item.marca_fabricante || item.marca_peca || item.origem?.nome || 'Desconhecida',
           valor_peca: item.valor_peca || item.PRECO || 'R$ 0,00',
           quantidade_estoque: item.quantidade_estoque || item.DISPONIVEL || '1',
           titulo_antigo: item.DES_ITEM_ESTO || item.titulo_antigo || item.nome_padronizado, // Prioriza a descrição original para siglas
           nome_padronizado: item.nome_padronizado,
           veiculos_compativeis: item.veiculos_compativeis || item.UTILIZACAO_ITEM,
           codigos_oem: item.codigos_oem || item.SUBSTITUTO || '',
        }));

        // ===== PIPELINE INTEGRADO: SCRAPER -> IA =====
        for (let j = 0; j < formattedChunk.length; j++) {
            const item = formattedChunk[j];
            const codigo = item.codigo_fornecedor;
            if (codigo) {
               try {
                  const resScraper = await fetch('/api/scraper', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ codigo_peca: String(codigo).trim() })
                  });
                  if (resScraper.ok) {
                     const scraperData = await resScraper.json();
                     if (scraperData.status === 'SUCESSO_RASPAGEM' && scraperData.resultado) {
                        (item as any).dados_raspados_catalogo = scraperData.resultado.itens_aplicacao || scraperData.resultado;
                     } else if (scraperData.alerta) {
                        (item as any).audit_scraper = scraperData.alerta;
                     }
                  }
               } catch (e) {
                 console.warn("Retrying later via AI fallback", e);
               }
            }
        }
        // =============================================

        const rulesWithAcronyms = `1. Coluna UTILIZACAO_ITEM: [VEÍCULO] [MOTOR] [CONFIG] [ANO_INI]/[ANO_FIM]\n- REGRA DE ASSOCIAÇÃO INDIVIDUAL ESTRITA: CADA veículo DEVE vir OBRIGATORIAMENTE acompanhado de seu próprio bloco de data. É PROIBIDO agrupar datas no final (Errado: VERANEIO 93 F1000 93/98. Certo: VERANEIO 93/98   F1000 93/98). Leia o Ano Fim p/ CADA um.\n- PROIBIDO RESUMIR: Mantenha datas isoladas por carro/motor. NUNCA misture.\n- Obrigatoriedade da Barra (/): Todo ano DEVE levar barra (Ex fechado: 85/90, Ex atual: 85/). Nunca deixe número de ano isolado nesta coluna.\n- BANIMENTO ABSOLUTO DE N/A, NULL, TODOS: É ESTRITAMENTE PROIBIDO usar "N/A". Se vazio, deixe em branco ou só o carro.\n- Separação Linx: GARANTA A STRING LITERAL "   " (TRÊS ESPAÇOS EM BRANCO) p/ separar CADA BLOCO ÚNICO.\n2. Coluna DES_ITEM_ESTO: [PEÇA ABREVIADA].[POSIÇÃO] [VEÍCULO PRINCIPAL] [ANO_INI]\n- Correção Visual: Na descrição, nunca deixe barra pendurada (Errado: FIAT 147 77/ Certo: FIAT 147 77).\n- PROIBIDO incluir a marca. TUDO em CAIXA ALTA.`;

        const res = await fetch('/api/upload-chunk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              chunk: formattedChunk, 
              customRules: rulesWithAcronyms, 
              config 
            })
        });
        
        if (!res.ok) {
           console.error("Falha ao reprocessar Lote", res.status);
           continue; 
        }
        
        let responseData: any;
        try {
           responseData = await res.json();
        } catch (e) {
           console.error("Format error", e, res.status);
           continue;
        }
        
        const batch = writeBatch(db);
        responseData.processed.forEach((item: any, index: number) => {
            // SEGURANÇA: Usa a referência do índice para garantir o vínculo com o item original do chunk
            const originalItem = chunk[index];
            const originalId = (originalItem.codigo_fornecedor || originalItem.ITEM_ESTO).toString();
            const docId = originalId.replace(/\//g, '-');
            
            const docRef = doc(db, 'estoque_teste_frasle', docId);
            batch.set(docRef, { 
              ...item, 
              codigo_fornecedor: docId, 
              updatedAt: new Date() 
            }, { merge: true });
        });
        await batch.commit();

        if (responseData.usage) {
           await addDoc(collection(db, 'tb_logs_consumo_ia'), {
               data: new Date().toISOString(),
               operacao: 'reprocessamento_retroativo',
               promptTokenCount: responseData.usage.promptTokenCount || 0,
               candidatesTokenCount: responseData.usage.candidatesTokenCount || 0,
               totalTokenCount: responseData.usage.totalTokenCount || 0
           });
        }

        processados += chunk.length;
        setReprocessProgress(Math.floor((processados / total) * 100));
      }
      
      setAlertPrompt('Reprocessamento concluído com sucesso!');
    } catch (err) {
      console.error(err);
      setAlertPrompt('Erro ao reprocessar produtos da tabela.');
    } finally {
      setIsReprocessing(false);
      setReprocessProgress(0);
    }
  };

  const handleDownloadExcel = () => {
    const headers = [
      'ITEM_ESTO', 'DES_ITEM_ESTO', 'UTILIZACAO_ITEM', 
      'DISPONIVEL', 'VALOR', 'SUBSTITUTO', 'STATUS_IA', 'ORIGEM_NOME', 'ORIGEM_URL'
    ];

    const rows = data.map(item => {
      const cleanStr = (val: any) => {
        if (val === undefined || val === null || val === '') return '';
        return String(val).replace(/[\r\n]+/g, ' ').trim();
      };

      let utilizacaoItem = '';
      if (item.veiculos_compativeis && item.veiculos_compativeis !== '-') {
        utilizacaoItem = String(item.veiculos_compativeis).replace(/,\s*/g, '   ').replace(/\s+-\s+/g, '   ');
      }
      if (item.anos_aplicacao && item.anos_aplicacao !== '-') {
        utilizacaoItem += utilizacaoItem ? ` ${item.anos_aplicacao}` : item.anos_aplicacao;
      }

      return [
        cleanStr(item.codigo_fornecedor || item.ITEM_ESTO),
        cleanStr(item.nome_padronizado || item.DES_ITEM_ESTO),
        cleanStr(utilizacaoItem || item.UTILIZACAO_ITEM),
        cleanStr(item.DISPONIVEL !== undefined ? item.DISPONIVEL : (item.quantidade_estoque || '')),
        cleanStr(item.PRECO !== undefined ? item.PRECO : (item.valor_peca || '')),
        cleanStr(item.SUBSTITUTO || item.codigos_oem || ''),
        cleanStr(item.status || 'pendente'),
        cleanStr(item.origem?.nome || ''),
        cleanStr(item.origem?.url || '')
      ];
    });

    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);

    const colWidths = headers.map((header, index) => {
      let maxLength = header.length;
      rows.forEach(row => {
        const cellValue = row[index] ? String(row[index]) : '';
        if (cellValue.length > maxLength) {
          maxLength = cellValue.length;
        }
      });
      // Set a max capped width so it doesn't get ridiculously huge, but enough to hold the cars
      return { wch: Math.min(maxLength + 2, 200) };
    });
    
    worksheet['!cols'] = colWidths;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Estoque");

    XLSX.writeFile(workbook, `estoque_enriquecido_${new Date().getTime()}.xlsx`);
  };

  const filteredData = data.filter(item => 
    (item.codigo_fornecedor?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
    (item.nome_padronizado?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
    (item.codigos_oem?.toLowerCase() || '').includes(searchTerm.toLowerCase())
  );

  const stats = {
    total: data.length,
    enriquecidos: data.filter(d => d.status === 'enriquecido' || d.status === '✅ ATUALIZADO').length,
    intactos: data.filter(d => d.status === 'intacto').length,
  };

  const startEditing = (item: any) => {
    setEditingId(item.codigo_fornecedor || item.ITEM_ESTO);
    setEditForm({ ...item, 
      nomeEdit: item.nome_padronizado || item.DES_ITEM_ESTO || '', 
      utilizacaoEdit: item.veiculos_compativeis && item.veiculos_compativeis !== '-' 
        ? item.veiculos_compativeis 
        : (item.UTILIZACAO_ITEM || '')
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditForm({});
  };

  const saveRowLocal = async (id: string, formVals: any) => {
    const updatedData = data.map(item => {
      const itemId = item.codigo_fornecedor || item.ITEM_ESTO;
      if (itemId === id) {
        return {
          ...item,
          nome_padronizado: formVals.nomeEdit,
          DES_ITEM_ESTO: formVals.nomeEdit,
          veiculos_compativeis: formVals.utilizacaoEdit,
          UTILIZACAO_ITEM: formVals.utilizacaoEdit
        };
      }
      return item;
    });

    setData(updatedData);
    setEditingId(null);
    setEditForm({});

    const modifiedItem = updatedData.find(i => (i.codigo_fornecedor || i.ITEM_ESTO) === id);

    if (isAutoSave) {
      // Auto save to DB directly
      try {
        const { doc, setDoc } = await import('firebase/firestore');
        await setDoc(doc(db, 'estoque_teste_frasle', id), modifiedItem, { merge: true });
        setAlertPrompt('Salvo no banco de dados automaticamente!');
      } catch (err) {
        console.error(err);
        setAlertPrompt('Erro ao salvar no banco!');
      }
    } else {
      // Manual save: push to pending
      setPendingChanges(prev => ({ ...prev, [id]: modifiedItem }));
    }
  };

  const deleteRow = async (id: string) => {
    setConfirmPrompt({
      message: 'Deseja excluir este produto?',
      isDanger: true,
      onConfirm: async () => {
        setConfirmPrompt(null);
        performDelete(id);
      }
    });
  };

  const performDelete = async (id: string) => {
    
    setData(prev => prev.filter(item => (item.codigo_fornecedor || item.ITEM_ESTO) !== id));

    if (isAutoSave) {
      try {
        const { doc, deleteDoc } = await import('firebase/firestore');
        await deleteDoc(doc(db, 'estoque_teste_frasle', id));
      } catch(err) {
         console.error(err);
      }
    } else {
      setPendingDeletes(prev => [...prev, id]);
    }
  };

  const saveAllPending = async () => {
    setIsSaving(true);
    try {
      const { writeBatch, doc } = await import('firebase/firestore');
      const batch = writeBatch(db);

      // Save edits
      for (const [id, item] of Object.entries(pendingChanges)) {
        batch.set(doc(db, 'estoque_teste_frasle', id), item as any, { merge: true });
      }

      // Save deletes
      for (const id of pendingDeletes) {
        batch.delete(doc(db, 'estoque_teste_frasle', id));
      }

      await batch.commit();
      setPendingChanges({});
      setPendingDeletes([]);
      setAlertPrompt('Todas as modificações pendentes foram salvas!');
    } catch (err) {
      console.error(err);
      setAlertPrompt('Erro ao salvar no banco.');
    } finally {
      setIsSaving(false);
    }
  };

  const clearAllStock = async () => {
    setConfirmPrompt({
      message: 'ATENÇÃO CRÍTICA: Isso apagará DEFINITIVAMENTE todos os itens do estoque no banco de dados. Esta ação é irreversível. Deseja iniciar do zero?',
      isDanger: true,
      onConfirm: async () => {
        setConfirmPrompt(null);
        performClearAllStock();
      }
    });
  };

  const performClearAllStock = async () => {
    setIsSaving(true);
    const path = 'estoque_teste_frasle';
    try {
      const q = query(collection(db, path));
      const snap = await getDocs(q);
      
      if (snap.empty) {
        setAlertPrompt('O estoque já está vazio.');
        setIsSaving(false);
        return;
      }

      const totalItems = snap.docs.length;
      let deletedCount = 0;
      const CHUNK_SIZE = 400; // Safer chunk size

      for (let i = 0; i < totalItems; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = snap.docs.slice(i, i + CHUNK_SIZE);
        chunk.forEach((d) => {
          batch.delete(d.ref);
        });
        await batch.commit();
        deletedCount += chunk.length;
      }
      
      setData([]);
      setAlertPrompt(`Estoque zerado com sucesso! ${deletedCount} itens foram removidos.`);
    } catch (err) {
      console.error(err);
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-brand-panel p-8 rounded-2xl border border-brand-border shadow-xl space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-brand-border pb-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-black border border-brand-border text-brand-accent rounded-xl flex items-center justify-center">
            <Table2 size={24} />
          </div>
          <div>
            <h3 className="text-lg font-black uppercase tracking-tighter">Estoque Atualizado</h3>
            <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">Produtos enriquecidos pela IA</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input 
                type="checkbox" 
                checked={isAutoSave}
                onChange={e => setIsAutoSave(e.target.checked)}
                className="accent-brand-accent bg-black border-brand-border"
              />
              <span className="text-[11px] font-bold uppercase tracking-widest text-text-primary">Salvar Automático</span>
            </label>
            
            {!isAutoSave && (Object.keys(pendingChanges).length > 0 || pendingDeletes.length > 0) && (
              <button 
                onClick={saveAllPending}
                disabled={isSaving}
                className="px-4 py-1.5 bg-yellow-500/20 text-yellow-500 hover:bg-yellow-500/40 text-[10px] font-black uppercase tracking-widest rounded border border-yellow-500/50 flex flex-row items-center justify-center gap-2 transition-all"
              >
                {isSaving ? <Loader2 size={12} className="animate-spin" /> : <SaveAll size={12} />}
                Salvar Pendentes ({Object.keys(pendingChanges).length + pendingDeletes.length})
              </button>
            )}
            
            <button 
                onClick={clearAllStock}
                disabled={data.length === 0 || isSaving}
                className="px-4 py-1.5 bg-red-900/20 text-red-500 hover:bg-red-500 hover:text-white text-[10px] font-black uppercase tracking-widest rounded border border-red-500/30 flex flex-row items-center justify-center gap-2 transition-all disabled:opacity-30 disabled:hover:bg-red-900/20 disabled:hover:text-red-500"
              >
                {isSaving ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                Zerar Banco de Dados
              </button>
          </div>

          <div className="flex flex-col gap-1 items-end">
             <button 
               onClick={handleReprocess}
               disabled={data.length === 0 || isReprocessing}
               className="px-6 py-2 bg-brand-accent/20 border border-brand-accent text-brand-accent font-black uppercase tracking-widest text-[11px] rounded flex items-center gap-2 hover:bg-brand-accent hover:text-black transition-all shadow-[0_0_15px_rgba(var(--brand-accent-rgb),0.2)]"
             >
               {isReprocessing ? <Loader2 size={14} className="animate-spin" /> : <SaveAll size={14} />}
               {isReprocessing ? `Lendo Catálogos... ${reprocessProgress}%` : '🔥 Atualizar Tudo c/ IA'}
             </button>
             <p className="text-[9px] font-bold text-text-dim uppercase tracking-tighter">Use para revisar siglas (TDCi, EC, etc) e buscar atualizações nos itens salvos</p>
          </div>

          <button 
            onClick={handleDownloadExcel}
            disabled={data.length === 0}
            className="px-6 py-2 bg-brand-accent text-black font-black uppercase tracking-widest text-[11px] rounded flex items-center gap-2 hover:bg-white transition-colors disabled:opacity-50"
          >
            <Download size={14} />
            Baixar Planilha (Excel)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-black/30 border border-brand-border p-4 rounded-xl flex items-center justify-between">
           <div>
             <p className="text-[10px] text-text-dim font-bold uppercase tracking-widest mb-1">Total Processado</p>
             <p className="text-2xl font-black text-white">{stats.total}</p>
           </div>
        </div>
        <div className="bg-green-900/10 border border-green-500/30 p-4 rounded-xl flex items-center justify-between">
           <div>
             <p className="text-[10px] text-green-500 font-bold uppercase tracking-widest mb-1 flex items-center gap-1">
               <CheckCircle2 size={12} className="text-green-500" /> Atualizados c/ Aditivos
             </p>
             <p className="text-2xl font-black text-green-400">{stats.enriquecidos}</p>
           </div>
        </div>
        <div className="bg-gray-900/40 border border-gray-700/50 p-4 rounded-xl flex items-center justify-between">
           <div>
             <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-1 flex items-center gap-1">
               <MinusCircle size={12} className="text-gray-500" /> Mantidos Intactos
             </p>
             <p className="text-2xl font-black text-gray-400">{stats.intactos}</p>
           </div>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-dim" size={16} />
        <input 
          type="text" 
          placeholder="Filtrar por código, nome ou OEM..."
          value={searchTerm}
          onChange={e => {
            let val = e.target.value;
            // Se o usuário digitar letras seguidas de números, adiciona a barra no meio automaticamente
            val = val.replace(/^([a-zA-Z]+)(\d+.*)/, '$1/$2');
            setSearchTerm(val);
          }}
          className="w-full bg-black border border-brand-border rounded-lg pl-10 pt-3 pb-3 pr-3 text-sm text-white focus:border-brand-accent outline-none font-bold uppercase"
        />
      </div>

      <div className="overflow-x-auto border border-brand-border rounded-xl">
        {loading ? (
          <div className="flex justify-center p-8"><Loader2 className="animate-spin text-brand-accent" size={32} /></div>
        ) : (
          <table className="w-full text-left border-collapse table-fixed min-w-[1200px]">
            <thead className="bg-black border-b border-brand-border">
              <tr>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest w-[120px]">ITEM_ESTO</th>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest w-[250px]">DES_ITEM_ESTO</th>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest min-w-[400px] w-auto">UTILIZACAO_ITEM</th>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest w-[100px]">Qtd</th>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest w-[120px]">Valor</th>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest w-[130px]">Status IA</th>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest text-right w-[150px]">Origem / Fonte</th>
                <th className="px-6 py-5 text-[11px] font-black text-text-dim uppercase tracking-widest text-center w-[100px]">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {filteredData.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-text-dim text-xs uppercase tracking-widest font-bold">Nenhum produto encontrado.</td>
                </tr>
              ) : (
                filteredData.slice(0, 50).map((item, i) => {
                  const itemId = item.codigo_fornecedor || item.ITEM_ESTO;
                  let utilizacaoItem = '';
                  if (item.veiculos_compativeis && item.veiculos_compativeis !== '-') {
                    utilizacaoItem = String(item.veiculos_compativeis).replace(/,\s*/g, '   ').replace(/\s+-\s+/g, '   ');
                  }
                  if (item.anos_aplicacao && item.anos_aplicacao !== '-') {
                    utilizacaoItem += utilizacaoItem ? ` ${item.anos_aplicacao}` : item.anos_aplicacao;
                  }
                  const isEditing = editingId === itemId;

                  return (
                  <tr key={i} className={`transition-colors ${isEditing ? 'bg-brand-accent/5' : item.auditoria?.alerta_critico ? 'bg-red-500/10 border-l border-red-500 hover:bg-red-500/20' : 'hover:bg-white/5 bg-black/10'}`}>
                    <td className="px-6 py-5 font-mono text-[13px] font-bold text-brand-accent flex items-center gap-2">
                       {item.codigo_fornecedor || item.ITEM_ESTO}
                       {item.auditoria?.alerta_critico && (
                         <span className="bg-red-500 text-white text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded shadow-sm">
                           Em Auditoria
                         </span>
                       )}
                    </td>
                    <td className="px-6 py-5 text-[13px] font-black text-text-primary uppercase tracking-tight">
                      {isEditing ? (
                        <textarea 
                           className="w-full bg-black border border-brand-border rounded p-2 text-white outline-none min-h-[60px]"
                           value={editForm.nomeEdit}
                           onChange={e => setEditForm({...editForm, nomeEdit: e.target.value})}
                        />
                      ) : (item.nome_padronizado || item.DES_ITEM_ESTO)}
                    </td>
                    <td className="px-6 py-5 text-[11px] text-text-dim font-bold uppercase tracking-wide leading-relaxed whitespace-pre-wrap">
                      {isEditing ? (
                        <textarea 
                           className="w-full bg-black border border-brand-border rounded p-2 text-white outline-none min-h-[60px]"
                           value={editForm.utilizacaoEdit}
                           onChange={e => setEditForm({...editForm, utilizacaoEdit: e.target.value})}
                        />
                      ) : (utilizacaoItem || item.UTILIZACAO_ITEM)}
                    </td>
                    <td className="px-6 py-5 font-mono text-[13px] text-yellow-400 font-bold whitespace-nowrap">{item.DISPONIVEL !== undefined ? item.DISPONIVEL : (item.quantidade_estoque || '-')}</td>
                    <td className="px-6 py-5 font-mono text-[13px] text-green-400 font-bold whitespace-nowrap">{item.PRECO !== undefined ? item.PRECO : (item.valor_peca || '-')}</td>
                    <td className="px-6 py-5">
                      {item.status === 'enriquecido' || item.status === '✅ ATUALIZADO' ? (
                        <span className="inline-flex items-center gap-1.5 bg-green-500/20 border border-green-500/50 text-green-400 text-[11px] uppercase tracking-widest font-black px-3 py-2 rounded shadow-sm">
                          {item.status === '✅ ATUALIZADO' ? item.status : <><CheckCircle2 size={12} /> Enriquecido</>}
                        </span>
                      ) : item.status === 'intacto' ? (
                         <span className="inline-flex items-center gap-1.5 bg-gray-500/10 border border-gray-500/30 text-gray-400 text-[10px] uppercase tracking-widest font-bold px-2.5 py-1.5 rounded">
                           <MinusCircle size={12} /> Intacto
                         </span>
                      ) : (
                         <span className="inline-flex items-center gap-1.5 bg-yellow-500/10 border border-yellow-500/30 text-yellow-500 text-[10px] uppercase tracking-widest font-bold px-2.5 py-1.5 rounded">
                           <Loader2 size={12} className="animate-spin" /> Pendente
                         </span>
                      )}
                    </td>
                    <td className="px-6 py-5 text-right">
                      {item.origem && item.origem.url ? (
                        <a 
                          href={item.origem.url.includes('fras-le') || item.origem.nome?.toLowerCase().includes('fras-le') || item.origem.url.includes('frasle') ? 'https://www.autoexperts.parts/pt/br/frasle' : item.origem.url} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="inline-flex items-center justify-end gap-1.5 text-[11px] text-brand-accent hover:text-white font-black uppercase tracking-widest hover:underline bg-brand-accent/5 px-2 py-1 rounded border border-brand-accent/20"
                        >
                          {item.origem.nome && item.origem.nome !== 'N/A' ? item.origem.nome : 'Ver Fonte'} <ExternalLink size={12} />
                        </a>
                      ) : item.fonte_url ? (
                        <a 
                          href={item.fonte_url} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="inline-flex items-center justify-end gap-1.5 text-[11px] text-blue-400 hover:text-blue-300 font-bold uppercase tracking-widest hover:underline"
                        >
                          Acessar <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span className="text-text-dim font-bold">-</span>
                      )}
                    </td>
                    <td className="px-6 py-5 text-center">
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-2">
                           <button onClick={() => saveRowLocal(itemId, editForm)} title="Salvar" className="p-1.5 text-green-500 hover:bg-green-500/20 rounded">
                             <Save size={14} />
                           </button>
                           <button onClick={cancelEditing} title="Cancelar" className="p-1.5 text-red-500 hover:bg-red-500/20 rounded">
                             <X size={14} />
                           </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-2 opacity-50 hover:opacity-100 transition-opacity">
                           <button onClick={() => startEditing(item)} title="Editar" className="p-1.5 text-text-primary hover:bg-white/10 rounded">
                             <Edit2 size={14} />
                           </button>
                           <button onClick={() => deleteRow(itemId)} title="Excluir" className="p-1.5 text-red-500 hover:bg-red-500/20 rounded">
                             <Trash2 size={14} />
                           </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Confirm Modal */}
      {confirmPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-brand-panel border border-brand-border p-6 rounded-xl shadow-2xl max-w-sm w-full space-y-6 animate-in fade-in zoom-in duration-200">
            <h4 className={`text-lg font-black uppercase tracking-tight ${confirmPrompt.isDanger ? 'text-red-500' : 'text-brand-accent'}`}>Confirmar Ação</h4>
            <p className="text-sm font-bold text-text-primary leading-relaxed">{confirmPrompt.message}</p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button 
                onClick={() => setConfirmPrompt(null)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-white text-xs font-black uppercase tracking-widest rounded transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={confirmPrompt.onConfirm}
                className={`px-4 py-2 text-xs font-black uppercase tracking-widest rounded shadow-md transition-colors ${
                  confirmPrompt.isDanger 
                  ? 'bg-red-500 hover:bg-red-600 text-white' 
                  : 'bg-brand-accent hover:bg-yellow-400 text-black'
                }`}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Alert Modal */}
      {alertPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-brand-panel border border-brand-border p-6 rounded-xl shadow-2xl max-w-sm w-full space-y-6 animate-in fade-in zoom-in duration-200">
            <h4 className="text-lg font-black uppercase tracking-tight text-white">Aviso</h4>
            <p className="text-sm font-bold text-text-primary leading-relaxed">{alertPrompt}</p>
            <div className="flex items-center justify-end pt-2">
              <button 
                onClick={() => setAlertPrompt(null)}
                className="px-6 py-2 bg-brand-accent hover:bg-yellow-400 text-black text-xs font-black uppercase tracking-widest rounded shadow-md transition-colors"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
