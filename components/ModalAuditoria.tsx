import React, { useState, useEffect } from 'react';
import { ExternalLink, ArrowLeft } from 'lucide-react';
import { db } from '@/lib/firebase';
import { doc, setDoc } from 'firebase/firestore';

export default function ModalAuditoria({ isOpen, fecharModal, dadosProduto }: any) {
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (dadosProduto) {
      setEditForm({ ...dadosProduto });
    }
  }, [dadosProduto]);

  // Se o modal não estiver aberto ou não tiver dados, não renderiza nada
  if (!isOpen || !dadosProduto || !dadosProduto.auditoria) return null;

  const { codigo_fornecedor, nome_padronizado, auditoria } = dadosProduto;

  const handleSaveEdit = async () => {
    setIsSaving(true);
    try {
        const id = editForm.codigo_fornecedor || editForm.ITEM_ESTO;
        if (!id) throw new Error('ID do produto não encontrado.');

        const payload = {
            ...editForm,
            auditoria: {
                ...editForm.auditoria,
                alerta_critico: false, // Limpa o alerta para sair da auditoria
            },
            status: '✅ ATUALIZADO (REVISADO)'
        };
        await setDoc(doc(db, 'estoque_teste_frasle', id), payload, { merge: true });
        alert('Peça salva com sucesso e marcada como revisada!');
        setIsEditing(false);
        fecharModal();
    } catch (err: any) {
        alert('Erro ao salvar: ' + err.message);
    } finally {
        setIsSaving(false);
    }
  };

  const handleMarkAsRevised = async () => {
    setIsSaving(true);
    try {
        const id = dadosProduto.codigo_fornecedor || dadosProduto.ITEM_ESTO;
        if (!id) throw new Error('ID do produto não encontrado.');
        await setDoc(doc(db, 'estoque_teste_frasle', id), {
            auditoria: {
                ...dadosProduto.auditoria,
                alerta_critico: false
            },
            status: '✅ ATUALIZADO (REVISADO)'
        }, { merge: true });
        alert('Marcado como revisado!');
        fecharModal();
    } catch (err: any) {
        alert('Erro ao salvar: ' + err.message);
    } finally {
        setIsSaving(false);
    }
  };

  return (
    // Fundo escuro com desfoque (Overlay)
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
      
      {/* Caixa do Modal principal */}
      <div className="bg-[#121212] border border-red-600 rounded-xl w-full max-w-2xl p-6 shadow-2xl relative">
        
        {/* Cabeçalho do Modal */}
        <div className="flex justify-between items-start mb-6 border-b border-gray-800 pb-4">
          <div>
            <h2 className="text-xl font-bold text-red-500 uppercase tracking-wider flex items-center gap-2">
              {isEditing ? '✏️ Editar Peça (Auditoria)' : '⚠️ Alerta de Auditoria'}
            </h2>
            <p className="text-gray-400 mt-1 font-mono text-sm flex gap-4 items-center">
              <span>Código Original: <span className="text-white font-bold">{codigo_fornecedor}</span></span>
              {dadosProduto.origem && dadosProduto.origem.nome && (
                <>
                  <span className="text-gray-600">|</span>
                  <span>
                    Catálogo:{' '}
                    <a 
                      href={dadosProduto.origem.url || '#'} 
                      target="_blank" 
                      rel="noreferrer" 
                      className="text-blue-400 font-bold underline hover:text-blue-300 transition-colors"
                    >
                      {dadosProduto.origem.nome}
                    </a>
                  </span>
                </>
              )}
            </p>
          </div>
          <button 
            onClick={() => {
              setIsEditing(false);
              fecharModal();
            }} 
            className="text-gray-500 hover:text-white transition-colors p-1"
            title="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Corpo do Modal - Alterna entre alerta e edição */}
        {isEditing ? (
          <div className="space-y-4">
            <div>
              <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1">Nome Padronizado</label>
              <input 
                type="text" 
                value={editForm.nome_padronizado || ''}
                onChange={e => setEditForm({ ...editForm, nome_padronizado: e.target.value })}
                className="w-full bg-[#1e1e1e] border border-gray-700 rounded-lg p-3 text-sm text-white focus:border-brand-accent outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1">Veículos Compatíveis</label>
              <input 
                type="text" 
                value={editForm.veiculos_compativeis || ''}
                onChange={e => setEditForm({ ...editForm, veiculos_compativeis: e.target.value })}
                className="w-full bg-[#1e1e1e] border border-gray-700 rounded-lg p-3 text-sm text-white focus:border-brand-accent outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1">Ano/Modelo</label>
              <input 
                type="text" 
                value={editForm.anos_aplicacao || ''}
                onChange={e => setEditForm({ ...editForm, anos_aplicacao: e.target.value })}
                className="w-full bg-[#1e1e1e] border border-gray-700 rounded-lg p-3 text-sm text-white focus:border-brand-accent outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1">OEM / Observações</label>
              <input 
                type="text" 
                value={editForm.codigos_oem || ''}
                onChange={e => setEditForm({ ...editForm, codigos_oem: e.target.value })}
                className="w-full bg-[#1e1e1e] border border-gray-700 rounded-lg p-3 text-sm text-white focus:border-brand-accent outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Box do Problema (Motivo da Inconsistência) */}
            <div className="bg-[#1e1e1e] p-4 rounded-lg border-l-4 border-red-500 shadow-inner">
              <h3 className="text-xs font-bold text-gray-400 mb-2 uppercase tracking-wide">
                🛑 O Problema Detectado:
              </h3>
              <p className="text-gray-200 text-sm leading-relaxed">
                {auditoria.motivo_inconsistencia}
              </p>
            </div>

            {/* Box da Solução (Orientação de Análise) */}
            <div className="bg-[#1e1e1e] p-4 rounded-lg border-l-4 border-orange-500 shadow-inner">
              <h3 className="text-xs font-bold text-gray-400 mb-2 uppercase tracking-wide">
                🛠️ Orientação para Análise Manual:
              </h3>
              <p className="text-orange-100/90 text-sm leading-relaxed whitespace-pre-line">
                {auditoria.orientacao_analise}
              </p>
            </div>
          </div>
        )}

        {/* Rodapé - Botões de Ação */}
        <div className="mt-8 flex justify-end gap-3 pt-4 border-t border-gray-800">
          <button 
            onClick={() => {
              if (isEditing) {
                setIsEditing(false);
              } else {
                fecharModal();
              }
            }} 
            className="px-5 py-2.5 bg-transparent border border-gray-600 text-gray-300 rounded-lg hover:bg-gray-800 hover:text-white transition-all text-sm font-bold flex items-center gap-2"
          >
            {isEditing ? <><ArrowLeft size={16} /> VOLTAR</> : 'FECHAR'}
          </button>
          
          {!isEditing ? (
            <>
              {dadosProduto.origem?.url && (
                <a 
                  href={dadosProduto.origem.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-5 py-2.5 bg-blue-600/20 border border-blue-500/50 text-blue-400 rounded-lg hover:bg-blue-600/40 hover:text-white transition-all text-sm font-bold flex items-center gap-2"
                >
                  <ExternalLink size={16} /> CONFERIR CATÁLOGO
                </a>
              )}
              <button 
                onClick={() => setIsEditing(true)}
                className="px-5 py-2.5 bg-transparent border-2 border-gray-500 text-gray-300 rounded-lg hover:border-gray-300 hover:text-white transition-all text-sm font-bold"
              >
                EDITAR PEÇA
              </button>
            </>
          ) : null}

          {isEditing ? (
            <button 
              onClick={handleSaveEdit}
              disabled={isSaving}
              className="px-5 py-2.5 bg-brand-accent text-black rounded-lg hover:bg-orange-500 transition-all text-sm font-black shadow-[0_0_15px_rgba(255,107,0,0.3)] disabled:opacity-50"
            >
              SALVAR E MARCAR REVISADO
            </button>
          ) : (
            <button 
              onClick={handleMarkAsRevised}
              disabled={isSaving}
              className="px-5 py-2.5 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-all text-sm font-bold shadow-[0_0_15px_rgba(234,88,12,0.3)] disabled:opacity-50"
            >
              MARCAR COMO REVISADO
            </button>
          )}
        </div>
        
      </div>
    </div>
  );
}
