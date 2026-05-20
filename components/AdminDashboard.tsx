'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Upload, FileSpreadsheet, ShieldAlert, Settings, Table, CheckCircle2, History, Loader2, BookOpen, ImageIcon, PlayCircle, AlertOctagon, X } from 'lucide-react';
import type { BatchResult } from '@/lib/ai';
import { motion, AnimatePresence } from 'motion/react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

import AIConfig from './AIConfig';
import DashboardTokens from './DashboardTokens';
import StockTable from './StockTable';
import TeamManagement from './TeamManagement';
import AgentChat from './AgentChat';
import BrandingSettings from './BrandingSettings';
import CatalogSettings from './CatalogSettings';
import RobotReports from './RobotReports';

import { doc, getDoc, setDoc, writeBatch, collection, addDoc, query, orderBy, limit, getDocs, where, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export default function AdminDashboard({ onRevisarAlert }: { onRevisarAlert?: (data: any) => void }) {
  const [activeView, setActiveView] = useState<'upload' | 'alerts' | 'settings' | 'sources' | 'tokens' | 'stock' | 'llmconfig' | 'team' | 'branding'>('upload');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [systemMessages, setSystemMessages] = useState<any[]>([]);
  const [isObsModalOpen, setIsObsModalOpen] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [customRules, setCustomRules] = useState<string>(
    typeof window !== 'undefined' 
          ? localStorage.getItem('casa_sales_rules') || 'ATUALIZAÇÃO CRÍTICA DO SYSTEM PROMPT - RASPAGEM RASPAGEM FRAS-LE:\n1. Coluna UTILIZACAO_ITEM: [VEÍCULO] [MOTOR] [CONFIG] [ANO_INI]/[ANO_FIM]\n- REGRA DE ASSOCIAÇÃO INDIVIDUAL ESTRITA: CADA veículo DEVE vir OBRIGATORIAMENTE acompanhado de seu próprio bloco de data. É PROIBIDO agrupar datas no final (Ex Errado: VERANEIO 93 F1000 93/98. Ex Certo: VERANEIO 93/98   F1000 93/98). Leia o Ano Fim para CADA modelo rigorosamente.\n- PROIBIDO RESUMIR: Mantenha datas isoladas por carro e motor. NUNCA misture (Ex: Errado: GOL 1.0/1.6 08/16. Certo: GOL 1.0 8V 08/12   GOL 1.6 8V 09/16).\n- Obrigatoriedade da Barra (/): TODO E QUALQUER ANO DEVE LEVAR UMA BARRA, seja ano aberto/fechado. Nunca deixe numeral do ano isolado sem barra nesta coluna.\n- BANIMENTO ABSOLUTO DE N/A, NULL, TODOS: É ESTRITAMENTE PROIBIDO usar "N/A". Se vazio, deixe em branco ou só o carro.\n- Separação Linx: EXATOS 3 ESPAÇOS EM BRANCO para separar CADA BLOCO ÚNICO.\n2. Coluna DES_ITEM_ESTO: [PEÇA ABREVIADA].[POSIÇÃO] [VEÍCULO PRINCIPAL] [ANO_INI]\n- Correção Visual: Se Ano Fim vazio, NUNCA deixe barra pendurada (Errado: FIAT 147 77/ Certo: FIAT 147 77). A remoção da barra livre só serve aqui.\n- PROIBIDO incluir o nome da marca na descrição.\n3. Tudo DEVE estar em CAIXA ALTA.\n4. OBRIGATÓRIO (Mapeamento de Raspagem): Você receberá os dados extraidos com as chaves: Montadora, Veículo, Modelo, Motor, Config.Motor, Somente, Início, Fim. Atualize todas as linhas da planilha aplicando a tabela atual processada para a estrutura final.'
      : ''
  );
  const [pausedTask, setPausedTask] = useState<any>(null);
  const [processingStats, setProcessingStats] = useState({
    totalItems: 0,
    processedItems: 0,
    alerts: 0,
    startTime: 0,
    etaSeconds: 0,
    batchesProcessed: 0,
    errors: 0
  });

  const [dbAlerts, setDbAlerts] = useState<any[]>([]);

  const [isAgentActive, setIsAgentActive] = useState(true);
  const [isSyncMode, setIsSyncMode] = useState(false);
  const isAgentActiveRef = useRef(isAgentActive);

  // Load backend alerts
  useEffect(() => {
    let mounted = true;
    const q = query(collection(db, 'estoque_teste_frasle'), where('auditoria.alerta_critico', '==', true));
    const unsubscribe = onSnapshot(q, (snap) => {
      if (mounted) {
        setDbAlerts(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Load initial agent state
  useEffect(() => {
    let mounted = true;
    const loadAgentConfig = async () => {
      const configSnap = await getDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'));
      if (configSnap.exists() && mounted) {
        const data = configSnap.data();
        if (typeof data.agent_active === 'boolean') {
           setIsAgentActive(data.agent_active);
        }
      }
    };
    loadAgentConfig();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    isAgentActiveRef.current = isAgentActive;
    // Save state when it changes
    setDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'), { agent_active: isAgentActive }, { merge: true }).catch(console.error);
  }, [isAgentActive]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);

  const addSystemMsg = (msg: string, isAlert = false) => {
    setSystemMessages(p => [...p, { id: Date.now().toString() + Math.random(), role: 'system', content: msg, isAlert }]);
  };

  useEffect(() => {
    let mounted = true;
    const fetchPausedTask = async () => {
      try {
        const q = query(collection(db, 'tb_tarefas_processamento'), orderBy('updatedAt', 'desc'), limit(1));
        const snap = await getDocs(q);
        if (!snap.empty && mounted) {
          const task = { id: snap.docs[0].id, ...snap.docs[0].data() } as any;
          if (task.status === 'PAUSADO_POR_CREDITOS') {
             setPausedTask(task);
             setIsPaused(true);
             addSystemMsg(`ATENÇÃO: Existe uma tarefa pausada por falta de créditos no arquivo "${task.arquivoNome}". Parou na linha ${task.lastProcessedIndex}.`, true);
          }
        }
      } catch (err: any) {
         console.error("Error checking tasks:", err?.message || err);
      }
    };
    fetchPausedTask();
    
    return () => {
      mounted = false;
    };
  }, []);

  const syncRowsLoop = async (rows: any[], _startIndex: number, _total: number, _fileName: string) => {
    addSystemMsg(`Iniciando Reposicionamento de Dados (Correção de Código vs Conteúdo). Lendo banco...`);
    setIsProcessing(true);
    let correctedCount = 0;
    try {
      const snapshot = await getDocs(collection(db, 'estoque_teste_frasle'));
      const allDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() as any }));
      
      addSystemMsg(`Encontrados ${allDocs.length} itens no banco para cruzar com a planilha de ${rows.length} linhas...`);

      const pairsToUpdate: any[] = [];
      const dbIds = new Set(allDocs.map(d => d.id));

      for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const originalKeys = Object.keys(row);
          if (originalKeys.length === 0) continue;

          // 1. Extrai ID da planilha que deveria ser o certo
          let originalIdVal = null;
          const possibleKeys = ['ITEM_ESTO', 'ITEM', 'CODIGO_FORNECEDOR', 'CÓDIGO_FORNECEDOR', 'CODIGO', 'CÓDIGO', 'LOC', 'REFERENCIA', 'REF', 'PRODUTO', 'ID', 'SKU'];
          for (const pk of possibleKeys) {
             const found = originalKeys.find(k => k.trim().toUpperCase() === pk);
             if (found && row[found] && row[found].toString().trim() !== '') {
                 originalIdVal = row[found].toString();
                 break;
             }
          }

          if (!originalIdVal && originalKeys.length > 0) {
              originalIdVal = row[originalKeys[0]];
          }

          if (!originalIdVal) continue;
          
          const safeId = originalIdVal.toString().replace(/\//g, '-');
          
          // 2. Acha o doc que "deveria" ser esta linha usando o "titulo_antigo" gravado pelo processamento 
          // que idealmente não foi sobreposto, pois ele carrega a descrição original.
          // Vamos varrer os properties da linha até encontrar uma string parecida.
          const rowValues = Object.values(row).map(v => String(v).trim().toLowerCase());
          
          let matchedDocIndex = -1;
          for (let j = 0; j < allDocs.length; j++) {
              if (allDocs[j].titulo_antigo) {
                  const tAntigo = String(allDocs[j].titulo_antigo).trim().toLowerCase();
                  if (rowValues.some(rv => rv === tAntigo || rv.includes(tAntigo) || tAntigo.includes(rv))) {
                      matchedDocIndex = j;
                      break;
                  }
              }
          }

          if (matchedDocIndex === -1) {
              // Se não encontrou por título, talvez a inteligência truncou demais ou era vazio.
              // Como último recurso, tenta emparelhar por ID (se ele existir com esse ID no allDocs).
              const byIdIdx = allDocs.findIndex(d => d.id === safeId);
              if (byIdIdx !== -1) {
                  matchedDocIndex = byIdIdx;
              }
          }

          if (matchedDocIndex !== -1) {
             const docAssociado = allDocs[matchedDocIndex];
             // Tira para não ser mapeado de novo
             allDocs.splice(matchedDocIndex, 1);
             
             // Só re-escreve se o ID antigo não for igual ao novo já
             // Ou se for igual, regrava mesmo assim pra garantir.
             pairsToUpdate.push({
                 newId: safeId,
                 oldId: docAssociado.id,
                 docData: docAssociado
             });
          }
      }

      addSystemMsg(`Mapeadas e cruzadas ${pairsToUpdate.length} linhas entre planilha e banco. Reposicionando dados...`);

      const batchSize = 100;
      for (let i = 0; i < pairsToUpdate.length; i += batchSize) {
         const chunk = pairsToUpdate.slice(i, i + batchSize);
         const batch = writeBatch(db);
         
         for (const pair of chunk) {
            const { newId, oldId, docData } = pair;
            const newDocRef = doc(db, 'estoque_teste_frasle', newId);
            const { id, ...dataWithoutId } = docData;
            
            // Grava os dados processados na âncora certa
            batch.set(newDocRef, {
               ...dataWithoutId,
               codigo_fornecedor: newId,
               updatedAt: new Date().toISOString()
            });

            // Deleta o ID anterior SOMENTE se for diferente do novo
            if (oldId !== newId) {
                batch.delete(doc(db, 'estoque_teste_frasle', oldId));
            }
            
            correctedCount++;
         }
         await batch.commit();
         addSystemMsg(`Reposicionados ${Math.min(i + batchSize, pairsToUpdate.length)} de ${pairsToUpdate.length}...`);
         setProgress(Math.floor(((i + batchSize) / pairsToUpdate.length) * 100));
      }

      addSystemMsg(`Sucesso vital! ${correctedCount} códigos foram centralizados à respectiva informação usando o titulo_antigo.`);
    } catch (e: any) {
      addSystemMsg(`Erro na sincronização: ${e.message}`, true);
    }
    setIsProcessing(false);
  };

  const processRowsLoop = async (rows: any[], startIndex: number, total: number, fileName: string, initialAlerts: number = 0) => {
    const chunkSize = 1;
    let processedCount = startIndex;
    let localAlerts = initialAlerts;
    let newResults: BatchResult[] = [...results];
    let hasError = false;
    let errorCount = processingStats.errors;
    let batchCount = processingStats.batchesProcessed;

    // Create or update task checkpoint
    const taskId = fileName.replace(/[^a-zA-Z0-9]/g, '_') + '_' + total;

    for (let i = startIndex; i < total; i += chunkSize) {
      if (!isAgentActiveRef.current) {
        setIsPaused(true);
        setIsProcessing(false);
        setPausedTask({ status: 'PAUSADO_MANUALMENTE', lastProcessedIndex: i, arquivoNome: fileName });
        
        await setDoc(doc(db, 'tb_tarefas_processamento', taskId), {
          status: 'PAUSADO_MANUALMENTE',
          arquivoNome: fileName,
          totalItens: total,
          processadosCount: processedCount,
          lastProcessedIndex: i,
          updatedAt: new Date().toISOString()
        }, { merge: true });
        
        addSystemMsg(`Processamento pausado (Agentes em modo OFF) no item ${i}.`);
        return;
      }

      const chunk = rows.slice(i, i + chunkSize);

      // ===== PIPELINE INTEGRADO: SCRAPER -> IA =====
      const chunkWithScraping = await Promise.all(chunk.map(async (item: any) => {
          let codigo = item.codigo_fornecedor || item.ITEM_ESTO || item.CODIGO_FORNECEDOR || item.CODIGO || item.ID || '';
          if (!codigo) {
             const keys = Object.keys(item);
             if (keys.length > 0) codigo = item[keys[0]];
          }
          if (codigo) {
            try {
              console.log(`[Dashboard] Chamando Scraper para o código: ${codigo}`);
              const resScraper = await fetch('/api/scraper', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ codigo_peca: String(codigo).trim() })
              });
              if (resScraper.ok) {
                 const scraperData = await resScraper.json();
                 if (scraperData.status === 'SUCESSO_RASPAGEM' && scraperData.resultado) {
                    // Anexa os dados limpos raspados (grid da tabela) na requisição que irá para o agente
                    item.dados_raspados_catalogo = scraperData.resultado.itens_aplicacao || scraperData.resultado;
                 } else if (scraperData.alerta) {
                    item.audit_scraper = scraperData.alerta;
                 }
              }
            } catch (e) {
              console.warn("[Dashboard] Erro interno no fetch do scraper (Ignorando para IA tentar sozinha):", e);
            }
          }
          return item;
      }));
      // =============================================

      let success = false;
      let retries = 0;
      const MAX_RETRIES = 3;
      
      while (!success && retries <= MAX_RETRIES) {
        try {
          const configSnap = await getDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'));
          const config = configSnap.exists() ? configSnap.data() : null;

          const res = await fetch('/api/upload-chunk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chunk: chunkWithScraping, customRules, config })
          });
          
          let data;
          let textRes = '';
          try {
            textRes = await res.text();
            data = JSON.parse(textRes);
          } catch (err) {
            throw new Error(`O servidor falhou inesperadamente no chunk (Status ${res.status}). O modelo pode ter estourado o tempo. TEXT: ${textRes.substring(0,100)}`);
          }
          
          if (!res.ok) {
            if (data?.error === 'TEMPORARY_ERROR' && retries < MAX_RETRIES) {
               retries++;
               const delay = Math.pow(2, retries) * 1000;
               addSystemMsg(`Servidor ocupado (Rate Limit/503). Retentativa ${retries}/${MAX_RETRIES} em ${delay/1000}s...`, true);
               await new Promise(r => setTimeout(r, delay));
               continue;
            }

            if (data?.error === 'INSUFFICIENT_QUOTA') {
                // Handle Continuity Checkpoint
                await setDoc(doc(db, 'tb_tarefas_processamento', taskId), {
                  status: 'PAUSADO_POR_CREDITOS',
                  arquivoNome: fileName,
                  totalItens: total,
                  processadosCount: processedCount,
                  lastProcessedIndex: i,
                  erroMensagem: data.details || 'Quota Insufficient',
                  updatedAt: new Date().toISOString()
                });
                setPausedTask({ status: 'PAUSADO_POR_CREDITOS', lastProcessedIndex: i, arquivoNome: fileName });
                setIsPaused(true);
                setIsProcessing(false);
                addSystemMsg(`ALERTA CRÍTICO: Saldo aberto da IA insuficiente. Processamento interrompido no item ${i}. Recarregue para continuar.`, true);
                hasError = true;
                break;
            }
            throw new Error(data?.error || data?.details || `Erro desconhecido ${res.status}`);
          }

          success = true;

          // Save chunk via Client SDK
          const batch = writeBatch(db);
          data.processed.forEach((item: any, index: number) => {
            const originalItem = chunk[index] || {};
            
            // Pega o ID garantido mapeado antes de ir pra IA
            let originalIdVal = originalItem._id_interno_app || item.codigo_fornecedor;
            if (!originalIdVal || String(originalIdVal).trim() === '') {
                originalIdVal = `temp_${Math.random()}`;
            }

            const originalId = originalIdVal.toString();
            
            // O safeId deve ser prioritariamente o original para não perder o vínculo
            const safeId = originalId.replace(/\//g, '-');
            
            const docRef = doc(db, 'estoque_teste_frasle', safeId);
            
            // Corrige também os resultados que vão para a tela
            item.codigo_fornecedor = safeId;

            batch.set(docRef, { 
              ...item, 
              codigo_fornecedor: safeId, // Força o código original
              updatedAt: new Date().toISOString() 
            }, { merge: true });
          });
          await batch.commit();

          // Save usage log via Client SDK
          if (data.usage) {
            await addDoc(collection(db, 'tb_logs_consumo_ia'), {
                data: new Date().toISOString(),
                operacao: 'chunk_upload',
                promptTokenCount: data.usage.promptTokenCount || 0,
                candidatesTokenCount: data.usage.candidatesTokenCount || 0,
                totalTokenCount: data.usage.totalTokenCount || 0
            });
          }
          
          newResults = [...newResults, ...data.processed];
          setResults(newResults);
          
          processedCount += chunk.length;
          const pct = Math.floor((processedCount / total) * 100);
          setProgress(pct);
          batchCount++;

          setProcessingStats(prev => {
            const now = Date.now();
            const elapsedSecs = (now - prev.startTime) / 1000;
            const itemsSinceStart = processedCount - prev.processedItems;
            const ips = elapsedSecs > 0 ? itemsSinceStart / elapsedSecs : 0;
            const remaining = total - processedCount;
            const eta = ips > 0 ? remaining / ips : 0;
            
            return {
              ...prev,
              processedItems: processedCount,
              alerts: localAlerts,
              etaSeconds: eta,
              batchesProcessed: batchCount
            };
          });
          
          // Update checkpoint success
          await setDoc(doc(db, 'tb_tarefas_processamento', taskId), {
            status: 'EM_ANDAMENTO',
            arquivoNome: fileName,
            totalItens: total,
            processadosCount: processedCount,
            lastProcessedIndex: i + chunkSize,
            updatedAt: new Date().toISOString()
          }, { merge: true });

          const chunkAlerts = data.processed.filter((p: any) => p.alerta_revisao !== 'Nenhum');
          if (chunkAlerts.length > 0) {
            localAlerts += chunkAlerts.length;
            addSystemMsg(`Atenção: ${chunkAlerts.length} anomalia(s) técnica(s) detectada(s) no lote ${Math.ceil(i/chunkSize) + 1}.`, true);
          }
        } catch (err: any) {
          console.error("Chunk err", err);
          const errMsg = err?.message || String(err);
          
          if (retries < MAX_RETRIES && (errMsg.includes('503') || errMsg.includes('500') || errMsg.toLowerCase().includes('fetch') || errMsg.includes('timeout') || errMsg.includes('inesperadamente') || errMsg.includes('JSON'))) {
            retries++;
            const delay = Math.pow(2, retries) * 1000;
            addSystemMsg(`Falha de conexão ou timeout. Retentativa ${retries}/${MAX_RETRIES} em ${delay/1000}s...`, true);
            await new Promise(r => setTimeout(r, delay));
            continue;
          }

          addSystemMsg(`Erro ao processar lote: ${errMsg}`, true);
          setIsProcessing(false);
          hasError = true;
          errorCount++;
          setProcessingStats(prev => ({ ...prev, errors: errorCount }));
          break;
        }
      }
      if (hasError) break;
    }
    
    if (!hasError) {
      setIsProcessing(false);
      setIsPaused(false);
      setPausedTask(null);
      // Mark as CONCLUIDO
      await setDoc(doc(db, 'tb_tarefas_processamento', taskId), { status: 'CONCLUIDO', updatedAt: new Date().toISOString() }, { merge: true });

      addSystemMsg(`Atualização de Estoque Concluída! 100% Processado.`);
      if (localAlerts > 0) {
        addSystemMsg(`Foram detectadas ${localAlerts} peças com inconsistências. Verifique a aba de Auditoria.`, true);
      } else {
         addSystemMsg(`Tudo perfeito! Nenhum conflito identificado nas fontes pesquisadas.`);
      }
      
      // Notify the agent to speak
      setTimeout(() => {
        setSystemMessages(p => [...p, { id: Date.now().toString(), role: 'model', content: `Base de dados atualizada com sucesso! Se quiser verificar algum detalhe sobre o lote que acabamos de processar, estou à disposição.` }]);
      }, 1000);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (isPaused) {
       if (file.name !== pausedTask?.arquivoNome) {
          alert('ATENÇÃO: Você selecionou um arquivo diferente do que estava pausado. Por favor, cancele a tarefa pausada primeiro ou envie o mesmo arquivo: ' + pausedTask?.arquivoNome);
          return;
       }
       setIsPaused(false);
       setIsProcessing(true);
       addSystemMsg(`Retomando análise do arquivo: ${file.name} a partir da linha ${pausedTask.lastProcessedIndex}`);
    } else {
       setIsProcessing(true);
       setProgress(0);
       setResults([]);
       setProcessingStats({
         totalItems: 0,
         processedItems: 0,
         alerts: 0,
         startTime: Date.now(),
         etaSeconds: 0,
         batchesProcessed: 0,
         errors: 0
       });
       addSystemMsg(`Iniciando análise do arquivo: ${file.name}`);
    }
    
    const fileExt = file.name.split('.').pop()?.toLowerCase();

    const handleRows = async (rows: any[]) => {
      const total = rows.length;
      let startIndex = 0;
      if (isPaused && pausedTask) {
         startIndex = pausedTask.lastProcessedIndex;
         setProcessingStats(prev => ({ ...prev, totalItems: total, startTime: Date.now(), processedItems: startIndex, batchesProcessed: Math.floor(startIndex / 20) }));
      } else {
         setProcessingStats(prev => ({ ...prev, totalItems: total, startTime: Date.now(), processedItems: 0 }));
         addSystemMsg(`Arquivo lido. Encontrado ${total} produtos. Iniciando cruzamento de dados...`);
      }

      if (isSyncMode) {
         await syncRowsLoop(rows, 0, total, file.name);
      } else {
         await processRowsLoop(rows, startIndex, total, file.name, 0);
      }
    };

    if (fileExt === 'csv' || fileExt === 'txt') {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: async (resultsContent) => {
          await handleRows(resultsContent.data);
        },
        error: (error) => {
          setIsProcessing(false);
          setIsPaused(false);
          addSystemMsg(`Erro na leitura do CSV: ${error.message}`, true);
        }
      });
    } else if (fileExt === 'xlsx' || fileExt === 'xls') {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const data = e.target?.result;
        try {
          const workbook = XLSX.read(data, { type: 'binary' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const rows = XLSX.utils.sheet_to_json(worksheet, { defval: "" });
          await handleRows(rows);
        } catch (error: any) {
          setIsProcessing(false);
          setIsPaused(false);
          addSystemMsg(`Erro na leitura do Excel: ${error.message}`, true);
        }
      };
      reader.onerror = () => {
         setIsProcessing(false);
         setIsPaused(false);
         addSystemMsg(`Erro ao ler arquivo Excel.`, true);
      };
      reader.readAsBinaryString(file);
    } else {
      setIsProcessing(false);
      setIsPaused(false);
      addSystemMsg(`Formato de arquivo não suportado, use CSV, TXT ou Excel.`, true);
    }
  };

  const saveRules = () => {
    localStorage.setItem('casa_sales_rules', customRules);
    alert('Regras do Agente atualizadas com sucesso!');
  };

  const alerts = dbAlerts; // Using actual DB alerts instead of session results

  return (
    <div className="w-full pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8 border-b border-brand-border pb-6">
        <div>
          <h2 className="text-2xl font-black text-text-primary uppercase tracking-tighter">Painel de Gestão</h2>
          <p className="text-text-dim text-xs mt-1 uppercase tracking-widest font-bold">Módulo de Retaguarda e Auditoria IA</p>
        </div>
        
        <div className="flex p-1 bg-black rounded-lg border border-brand-border gap-1 overflow-x-auto">
          <button
            onClick={() => setActiveView('upload')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'upload' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <Upload size={14} /> Importação
          </button>
          <button
            onClick={() => setActiveView('stock')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'stock' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <Table size={14} /> Estoque Atualizado
          </button>
          <button
            onClick={() => setActiveView('team')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'team' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <Settings size={14} /> Equipe
          </button>
          <button
            onClick={() => setActiveView('alerts')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'alerts' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <ShieldAlert size={14} /> Auditoria {alerts.length > 0 && <span className="bg-brand-error text-white px-1.5 rounded-sm line-height-none">{alerts.length}</span>}
          </button>
          <button
            onClick={() => setActiveView('sources')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'sources' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <BookOpen size={14} /> Catálogos
          </button>
          <button
            onClick={() => setActiveView('tokens')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'tokens' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <History size={14} /> Tokens
          </button>
          <button
            onClick={() => setActiveView('llmconfig')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'llmconfig' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <Settings size={14} /> BYOK Config
          </button>
          <button
            onClick={() => setActiveView('branding')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'branding' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <ImageIcon size={14} /> Marca
          </button>
          <button
            onClick={() => setActiveView('settings')}
            className={`px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-widest flex items-center gap-2 transition-all shrink-0 ${
              activeView === 'settings' ? 'bg-brand-border text-brand-accent shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' : 'text-text-dim hover:text-text-primary'
            }`}
          >
            <Settings size={14} /> Regras
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {activeView === 'upload' && (
          <motion.div
            key="upload"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
              <div className="space-y-6">
                
                <div className="bg-brand-panel border border-brand-border rounded-2xl p-6 shadow-xl">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-tighter text-white mb-2">
                        Ativar Agentes de Cruzamento
                      </h3>
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 rounded-full ${isAgentActive ? 'bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.6)]' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]'}`}></div>
                        <span className={`text-[10px] font-bold uppercase tracking-widest ${isAgentActive ? 'text-green-500' : 'text-red-500'}`}>
                          {isAgentActive ? 'AGENTES EM OPERAÇÃO' : 'AGENTES PAUSADOS'}
                        </span>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer"
                        checked={isAgentActive}
                        onChange={(e) => setIsAgentActive(e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
                    </label>
                  </div>
                  
                  <div className="flex items-center justify-between mt-6 border-t border-brand-border/50 pt-4">
                     <div>
                      <h3 className="text-xs font-black uppercase tracking-tighter text-brand-accent mb-1">
                        Sincronizar (Apenas Corrigir Cód.)
                      </h3>
                      <p className="text-[9px] text-text-dim uppercase tracking-widest max-w-[200px] leading-tight">
                        Não gasta IA. Apenas ajusta os códigos "temp_" do banco aplicando os códigos da planilha.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer"
                        checked={isSyncMode}
                        onChange={(e) => setIsSyncMode(e.target.checked)}
                      />
                      <div className="w-9 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-accent"></div>
                    </label>
                  </div>
                </div>

                {isPaused && (
                  <div className="bg-brand-error/20 border-2 border-brand-error p-6 rounded-2xl flex flex-col items-center text-center">
                    <AlertOctagon size={48} className="text-brand-error mb-4" />
                    <h3 className="text-xl font-black uppercase tracking-tighter text-brand-error mb-2">Processamento Pausado</h3>
                    <p className="text-[11px] font-bold text-text-primary mb-6 uppercase tracking-widest">
                      {pausedTask?.status === 'PAUSADO_MANUALMENTE' || !isAgentActive
                        ? `Agentes desativados. Parou na linha ${pausedTask?.lastProcessedIndex}. Ative os agentes para retomar.`
                        : `Falta de cota na OpenAI/Gemini. Parou na linha ${pausedTask?.lastProcessedIndex}. Recarregue seus créditos e retome.`
                      }
                    </p>
                    <input 
                      type="file" 
                      ref={resumeInputRef} 
                      onChange={handleFileUpload} 
                      className="hidden" 
                      accept=".csv,.txt,.xlsx,.xls"
                    />
                    <button 
                      onClick={() => resumeInputRef.current?.click()}
                      className="px-6 py-3 bg-brand-error text-white rounded shadow-lg font-black uppercase tracking-widest text-xs hover:bg-red-600 transition-all flex items-center gap-2"
                    >
                      <PlayCircle size={16} /> Retomar Atualização ({pausedTask?.arquivoNome})
                    </button>
                  </div>
                )}

                {!isPaused && !isProcessing && (
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    className="group border-2 border-dashed rounded-2xl p-12 text-center transition-all border-brand-border bg-brand-panel cursor-pointer hover:border-brand-accent hover:bg-brand-accent/5"
                  >
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleFileUpload} 
                      className="hidden" 
                      accept=".csv,.txt,.xlsx,.xls"
                    />
                    <div className="w-16 h-16 border rounded-xl flex items-center justify-center mx-auto mb-4 transition-all bg-black border-brand-border text-brand-accent group-hover:scale-110 group-hover:border-brand-accent">
                      <FileSpreadsheet size={32} />
                    </div>
                    <h3 className="text-lg font-black uppercase tracking-tighter mb-2">
                      Importar Fluxo de Estoque
                    </h3>
                    <p className="text-text-dim max-w-sm mx-auto text-xs font-bold uppercase tracking-widest">
                      Clique ou arraste arquivos CSV/TXT/EXCEL para análise de conformidade técnica.
                    </p>
                  </div>
                )}

                {isProcessing && (
                  <div className="bg-brand-panel border border-brand-border rounded-2xl p-6 shadow-xl">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                         <div className="w-10 h-10 bg-brand-accent rounded-xl flex items-center justify-center text-black shadow-[0_0_15px_rgba(255,107,0,0.4)]">
                           <Loader2 className="animate-spin" size={20} />
                         </div>
                         <div>
                            <h3 className="text-sm font-black uppercase tracking-widest text-text-primary">Processando Lotes</h3>
                            <p className="text-[10px] font-bold uppercase tracking-widest text-brand-accent">Progresso Atual: {progress}%</p>
                         </div>
                      </div>
                      <div className="text-right">
                         <p className="text-text-dim text-[10px] font-bold uppercase tracking-widest">Tempo Estimado</p>
                         <p className="text-lg font-black font-mono text-text-primary">
                           {processingStats.etaSeconds > 0 
                             ? `${Math.floor(processingStats.etaSeconds / 60)}m ${Math.floor(processingStats.etaSeconds % 60)}s`
                             : 'Calculando...'}
                         </p>
                      </div>
                    </div>

                    <div className="w-full bg-black rounded-full h-2.5 mb-6 border border-brand-border overflow-hidden">
                      <div className="bg-brand-accent h-2.5 rounded-full transition-all duration-300" style={{ width: `${progress}%` }}></div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-black/40 border border-brand-border p-4 rounded-xl flex flex-col justify-center">
                        <p className="text-[9px] text-text-dim font-bold uppercase tracking-widest mb-1">Lotes Processados</p>
                        <p className="text-xl font-black text-white">{processingStats.batchesProcessed}</p>
                      </div>
                      <div className="bg-black/40 border border-brand-border p-4 rounded-xl flex flex-col justify-center">
                        <p className="text-[9px] text-text-dim font-bold uppercase tracking-widest mb-1">Itens Analisados</p>
                        <p className="text-xl font-black text-white">{processingStats.processedItems} / {processingStats.totalItems}</p>
                      </div>
                      <div className={`bg-black/40 border ${processingStats.alerts > 0 ? 'border-brand-accent text-brand-accent' : 'border-brand-border text-white'} p-4 rounded-xl flex flex-col justify-center`}>
                        <p className="text-[9px] text-text-dim font-bold uppercase tracking-widest mb-1 text-text-dim">Anomalias Detectadas</p>
                        <p className="text-xl font-black">{processingStats.alerts}</p>
                      </div>
                      <div className={`bg-black/40 border ${processingStats.errors > 0 ? 'border-brand-error text-brand-error' : 'border-brand-border text-white'} p-4 rounded-xl flex flex-col justify-center`}>
                        <p className="text-[9px] text-text-dim font-bold uppercase tracking-widest mb-1 text-text-dim">Falhas nas Raspagens</p>
                        <p className="text-xl font-black">{processingStats.errors}</p>
                      </div>
                    </div>
                  </div>
                )}
                
                {results.length > 0 && (
                  <div className="bg-brand-panel rounded-2xl overflow-hidden border border-brand-border shadow-2xl">
                    <div className="p-6 bg-black/40 border-b border-brand-border flex items-center justify-between">
                      <h3 className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                        <History size={16} className="text-brand-accent" /> 
                        Parciais ({results.length})
                      </h3>
                    </div>
                    <div className="overflow-x-auto max-h-[400px]">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-black border-b border-brand-border sticky top-0">
                          <tr>
                            <th className="px-6 py-4 text-[10px] font-black text-text-dim uppercase tracking-widest">Loc</th>
                            <th className="px-6 py-4 text-[10px] font-black text-text-dim uppercase tracking-widest">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-border">
                          {results.map((res, i) => (
                            <tr key={i} className="hover:bg-white/5 transition-colors bg-black/10">
                              <td className="px-6 py-4 font-mono text-[10px] font-bold text-brand-accent">{res.codigo_fornecedor}</td>
                              <td className="px-6 py-4">
                                {res.alerta_revisao === "Nenhum" ? (
                                  <div className="flex items-center gap-1.5 text-brand-success font-black text-[9px] uppercase tracking-widest">
                                    <CheckCircle2 size={10} /> OK
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1.5 text-brand-error font-black text-[9px] uppercase tracking-widest">
                                    <ShieldAlert size={10} /> Pendente
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
              
              <div className="h-[600px] lg:h-[600px] bg-black rounded-xl overflow-hidden flex flex-col">
                 <div className="flex-1 overflow-hidden h-full">
                    <AgentChat systemMessages={systemMessages} />
                 </div>
              </div>
            </div>
            
            <RobotReports />
          </motion.div>
        )}

        {activeView === 'alerts' && (
          <motion.div
            key="alerts"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="space-y-6"
          >
            <div className="flex justify-end mb-4">
              <button 
                onClick={() => setIsObsModalOpen(true)}
                className="bg-brand-accent hover:bg-brand-accent/80 text-white font-black text-[10px] uppercase tracking-widest px-4 py-2 rounded transition-colors shadow-[0_0_15px_rgba(255,107,0,0.3)]"
              >
                OBS
              </button>
            </div>
            {alerts.length === 0 ? (
              <div className="bg-brand-panel p-16 rounded-2xl border border-brand-border text-center shadow-xl">
                <CheckCircle2 size={48} className="mx-auto text-brand-success mb-6" />
                <h3 className="text-xl font-black uppercase tracking-tighter">Conformidade Total</h3>
                <p className="text-text-dim max-w-xs mx-auto mt-2 text-[10px] font-bold uppercase tracking-widest">Nenhuma discrepância técnica detectada nas fontes oficiais.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {alerts.map((res, i) => (
                  <div key={i} className="bg-brand-panel p-6 rounded-xl border border-brand-border border-l-4 border-l-brand-error shadow-xl">
                    <div className="flex items-start justify-between mb-4">
                       <h4 className="font-black text-brand-accent font-mono">{res.codigo_fornecedor}</h4>
                       <span className="px-2 py-1 bg-brand-error text-white text-[10px] font-black rounded uppercase tracking-tighter">Fault Detected</span>
                    </div>
                    <p className="text-sm font-bold text-text-primary mb-4 uppercase tracking-tight">{res.nome_padronizado}</p>
                    <div className="bg-black p-4 rounded-lg border border-brand-border">
                      <p className="text-[10px] font-black text-brand-error uppercase tracking-widest mb-2 flex items-center gap-2">
                        Diagnostics AI 4.0
                      </p>
                      <p className="text-[11px] text-text-dim leading-relaxed uppercase font-bold mb-4">{res.alerta_revisao}</p>
                      {onRevisarAlert && res.auditoria && (
                        <button 
                          onClick={() => onRevisarAlert(res)}
                          className="w-full py-2 bg-brand-error/10 hover:bg-brand-error border border-brand-error/30 hover:border-brand-error text-brand-error hover:text-white rounded transition-colors text-[10px] font-black uppercase tracking-widest"
                        >
                          Revisar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {activeView === 'settings' && (
          <motion.div
            key="settings"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="bg-brand-panel p-8 rounded-2xl border border-brand-border shadow-xl"
          >
            <div className="flex items-center gap-4 mb-8">
              <div className="w-12 h-12 bg-black border border-brand-border text-brand-accent rounded-xl flex items-center justify-center">
                <Settings size={24} />
              </div>
              <div>
                <h3 className="text-lg font-black uppercase tracking-tighter">Agente Sales</h3>
                <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">Instruções personalizadas para o processamento de dados.</p>
              </div>
            </div>

            <textarea
              value={customRules}
              onChange={(e) => setCustomRules(e.target.value)}
              placeholder="Instrua o motor de busca sobre prioridades de marcas, regras regionais ou exceções técnicas..."
              className="w-full h-80 p-6 rounded-xl bg-black border-2 border-brand-border focus:border-brand-accent text-white outline-none transition-all font-bold text-xs leading-relaxed uppercase placeholder:text-text-dim/20"
            />

            <div className="mt-8 flex justify-end">
              <button
                onClick={saveRules}
                className="px-10 py-4 bg-brand-border text-brand-accent border border-brand-accent/30 rounded-lg font-black uppercase tracking-widest text-[11px] hover:bg-brand-accent hover:text-black transition-all shadow-lg"
              >
                Atualizar Instruções
              </button>
            </div>
          </motion.div>
        )}

        {activeView === 'sources' && (
          <motion.div
            key="sources"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
          >
            <CatalogSettings />
          </motion.div>
        )}

        {activeView === 'tokens' && (
          <motion.div
            key="tokens"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
          >
            <DashboardTokens />
          </motion.div>
        )}

        {activeView === 'stock' && (
          <motion.div
            key="stock"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
          >
            <StockTable />
          </motion.div>
        )}

        {activeView === 'team' && (
          <motion.div
            key="team"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
          >
            <TeamManagement />
          </motion.div>
        )}

        {activeView === 'llmconfig' && (
          <motion.div
            key="llmconfig"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
          >
            <AIConfig />
          </motion.div>
        )}

        {activeView === 'branding' && (
          <motion.div
            key="branding"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
          >
            <BrandingSettings />
          </motion.div>
        )}
      </AnimatePresence>

      {/* OBS Modal (Inteligência de Auditoria) */}
      <AnimatePresence>
        {isObsModalOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-start justify-center bg-[#000000] overflow-y-auto"
          >
            <button 
              onClick={() => setIsObsModalOpen(false)} 
              className="fixed top-4 right-4 md:top-8 md:right-8 text-[#ff6b00] hover:bg-[#ff6b00] hover:text-black transition-colors bg-transparent p-3 border-2 border-[#ff6b00] z-50 rounded-none shadow-[4px_4px_0px_#ff6b00] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none"
            >
              <X size={28} strokeWidth={3} />
            </button>

            <motion.div 
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="w-full max-w-6xl min-h-screen px-4 md:px-8 flex flex-col pt-16 md:pt-24 pb-24"
            >
              {/* Header */}
              <div className="flex flex-col items-center justify-center mb-10 text-center shrink-0 mt-8">
                <h2 className="text-2xl md:text-4xl font-black uppercase tracking-tighter text-[#ff6b00]">
                  Inteligência de Auditoria
                </h2>
                <div className="bg-[#ff6b00] text-black px-4 py-1 mt-2 transform -skew-x-12">
                  <h3 className="text-[10px] md:text-xs font-black uppercase tracking-[0.2em] transform skew-x-12 m-0">Casa Sales Peças Automotivas</h3>
                </div>
              </div>

              {/* Status Box */}
              <div className="w-full shrink-0 mb-10 flex justify-center">
                <div className="bg-[#111] py-8 px-12 border border-white/20 inline-flex flex-col md:flex-row items-center gap-8 md:gap-16">
                  <div className="flex flex-col items-center text-center">
                    <span className="text-sm md:text-base font-black uppercase tracking-widest text-[#f8f8f8] mb-4">Automação</span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-[#00e676] font-mono font-black text-xl md:text-3xl tracking-tighter">95%</span>
                    </div>
                  </div>
                  <div className="hidden md:block w-px h-24 bg-white/30"></div>
                  <div className="md:hidden w-16 h-px bg-white/30"></div>
                  <div className="flex flex-col items-center text-center">
                    <span className="text-sm md:text-base font-black uppercase tracking-widest text-[#f8f8f8] mb-4">Auditoria</span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-[#ff6b00] font-mono font-black text-xl md:text-3xl tracking-tighter">5%</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Guia Informativo */}
              <div className="w-full border-t border-white/10 pt-10 pb-4 shrink-0 flex flex-col items-center text-center gap-6 lg:gap-10">
                <div className="w-full text-center flex flex-col items-center justify-center">
                  <h3 className="text-xl md:text-2xl font-black uppercase tracking-widest text-[#ff6b00] leading-none m-0">
                    Guia Informativo
                  </h3>
                  <p className="text-sm font-bold uppercase tracking-widest text-white/50 mt-3">O Coração da Segurança</p>
                </div>
                <div className="w-full max-w-4xl space-y-6 text-left">
                  <p className="text-base md:text-lg font-mono text-[#e0e0e0] leading-relaxed uppercase">
                    O módulo de Auditoria é o <strong className="text-[#ff6b00] border-b border-[#ff6b00]">Filtro de Qualidade</strong> da Casa Sales Peças Automotivas. A Inteligência Artificial resolve <strong className="text-[#00e676] border-b border-[#00e676]">95% do volume</strong> do nosso estoque de forma autônoma, padronizando nomes e cruzando códigos.
                  </p>
                  <p className="text-base md:text-lg font-mono text-[#a1a1aa] leading-relaxed uppercase mt-2">
                    Os <strong className="text-[#ff6b00] border-b border-[#ff6b00]">5% restantes</strong> são retidos nesta tela por envolverem riscos técnicos severos. Estes casos exigem a <strong className="text-white border-b border-white">Mente Especialista humana</strong> para evitar devoluções. No SuperAtend, a máquina acelera a operação, mas o <strong className="text-[#ff6b00]">Especialista</strong> garante a segurança no balcão.
                  </p>
                </div>
              </div>

              <div className="mt-12 flex justify-center pb-8 shrink-0">
                <button 
                  onClick={() => setIsObsModalOpen(false)}
                  className="bg-[#ff6b00] text-black font-black text-lg md:text-xl uppercase tracking-widest px-10 md:px-16 py-4 md:py-5 border-2 border-[#ff6b00] shadow-[6px_6px_0px_#ffffff] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all"
                >
                  FECHAR
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
