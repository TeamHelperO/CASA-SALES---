'use client';

import React, { useState, useEffect } from 'react';
import { Save, Loader2, Key, Eye, EyeOff, CheckCircle2, XCircle } from 'lucide-react';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export default function AIConfig() {
  const [provider, setProvider] = useState<'gemini' | 'openai'>('gemini');
  const [geminiKey, setGeminiKey] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [model, setModel] = useState('gemini-3-flash-preview');
  const [temperature, setTemperature] = useState(0.7);
  const [topK, setTopK] = useState(40);
  const [systemPrompt, setSystemPrompt] = useState('Você é um assistente especializado em autopeças.');
  
  const [geminiMask, setGeminiMask] = useState('');
  const [openaiMask, setOpenaiMask] = useState('');

  const [encryptedGemini, setEncryptedGemini] = useState('');
  const [encryptedOpenai, setEncryptedOpenai] = useState('');

  const [showGemini, setShowGemini] = useState(false);
  const [showOpenai, setShowOpenai] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [testMsg, setTestMsg] = useState('');

  useEffect(() => {
    const loadConfig = async () => {
      try {
        const docSnap = await getDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'));
        if (docSnap.exists()) {
          const data = docSnap.data();
          setProvider(data.provedor_ativo || 'gemini');
          setModel(data.model || 'gemini-3-flash-preview');
          setTemperature(data.temperature || 0.7);
          setTopK(data.topK || 40);
          if (data.systemPrompt) setSystemPrompt(data.systemPrompt);

          setEncryptedGemini(data.api_key_gemini || '');
          setEncryptedOpenai(data.api_key_openai || '');

          const res = await fetch('/api/config-ia', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'decrypt_mask', api_key_gemini: data.api_key_gemini, api_key_openai: data.api_key_openai })
          });
          
          let masked: any = {};
          if (res.ok) {
            try {
              masked = await res.json();
            } catch (e) {
              console.error("Parse JSON error", e);
            }
          }
          
          setGeminiMask(masked.gemini_mask || '');
          setOpenaiMask(masked.openai_mask || '');
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };
    loadConfig();
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const cleanedGeminiKey = geminiKey.trim();
      const cleanedOpenaiKey = openaiKey.trim();

      // encrypt keys
      const res = await fetch('/api/config-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'encrypt', api_key_gemini: cleanedGeminiKey, api_key_openai: cleanedOpenaiKey })
      });
      let encrypted: any = {};
      if (res.ok) {
        try {
           encrypted = await res.json();
        } catch (err) {
           console.error("Format error", err);
        }
      }
      if (encrypted.error) throw new Error(encrypted.error);

      const dataToSave: any = {
        provedor_ativo: provider,
        model,
        temperature,
        topK,
        systemPrompt,
        updatedAt: new Date().toISOString()
      };
      if (cleanedGeminiKey && encrypted.api_key_gemini) dataToSave.api_key_gemini = encrypted.api_key_gemini;
      if (cleanedOpenaiKey && encrypted.api_key_openai) dataToSave.api_key_openai = encrypted.api_key_openai;

      await setDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'), dataToSave, { merge: true });

      setTestStatus('success');
      setTestMsg('Configurações salvas e atualizadas com sucesso!');
      
      // Reload logic without actual reload so it doesn't blink, we just fetch again
      if (cleanedGeminiKey) {
        setEncryptedGemini(encrypted.api_key_gemini);
        setGeminiKey('');
      }
      if (cleanedOpenaiKey) {
        setEncryptedOpenai(encrypted.api_key_openai);
        setOpenaiKey('');
      }

      // get mask again
      const resMask = await fetch('/api/config-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'decrypt_mask', 
          api_key_gemini: cleanedGeminiKey ? encrypted.api_key_gemini : encryptedGemini, 
          api_key_openai: cleanedOpenaiKey ? encrypted.api_key_openai : encryptedOpenai 
        })
      });
      let masked: any = {};
      if (resMask.ok) {
         try {
           masked = await resMask.json();
         } catch (e) {
           console.error("Format mask error", e);
         }
      }
      if (masked.gemini_mask !== undefined) setGeminiMask(masked.gemini_mask);
      if (masked.openai_mask !== undefined) setOpenaiMask(masked.openai_mask);

    } catch (e: any) {
      setTestStatus('error');
      setTestMsg('Erro ao salvar: ' + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveGeminiKey = async () => {
    // Retirado o confirm e alert por incompatibilidade com iframe
    try {
      setIsSaving(true);
      await setDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'), {
        api_key_gemini: ''
      }, { merge: true });
      setEncryptedGemini('');
      setGeminiMask('');
      setGeminiKey('');
      setTestStatus('success');
      setTestMsg('Chave do Gemini excluída com sucesso.');
    } catch (e: any) {
      setTestStatus('error');
      setTestMsg('Erro: ' + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveOpenaiKey = async () => {
    // Retirado o confirm e alert por incompatibilidade com iframe
    try {
      setIsSaving(true);
      await setDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'), {
        api_key_openai: ''
      }, { merge: true });
      setEncryptedOpenai('');
      setOpenaiMask('');
      setOpenaiKey('');
      setTestStatus('success');
      setTestMsg('Chave da OpenAI excluída com sucesso.');
    } catch (e: any) {
      setTestStatus('error');
      setTestMsg('Erro: ' + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTestStatus('testing');
    setTestMsg('');
    try {
      const res = await fetch('/api/test-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          model,
          geminiKey,
          openaiKey,
          encryptedGemini,
          encryptedOpenai,
          systemPrompt
        })
      });
      let data = {} as any;
      try {
         data = await res.json();
      } catch (err) {
         throw new Error(`Erro na IA HTML (Status ${res.status})`);
      }
      if (!res.ok) throw new Error(data.error || 'Erro desconhecido');
      setTestStatus('success');
      setTestMsg(data.message || 'Conexão bem sucedida!');
    } catch (err: any) {
      setTestStatus('error');
      setTestMsg(err.message);
    }
  };

  if (isLoading) return <div className="flex justify-center p-8"><Loader2 className="animate-spin text-brand-accent" size={32} /></div>;

  return (
    <div className="bg-brand-panel p-8 rounded-2xl border border-brand-border shadow-xl space-y-6">
      <div className="flex items-center justify-between border-b border-brand-border pb-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-black border border-brand-border text-brand-accent rounded-xl flex items-center justify-center">
            <Key size={24} />
          </div>
          <div>
            <h3 className="text-lg font-black uppercase tracking-tighter">BYOK - Integrador LLM</h3>
            <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">Sua chave (criptografada) no Firestore</p>
          </div>
        </div>
        <button 
          onClick={handleTestConnection}
          disabled={testStatus === 'testing'}
          className="px-4 py-2 border border-brand-border text-brand-accent font-black uppercase tracking-widest text-[10px] rounded hover:bg-brand-accent hover:text-black transition-colors disabled:opacity-50 flex items-center gap-2"
        >
          {testStatus === 'testing' && <Loader2 size={14} className="animate-spin" />}
          {testStatus === 'success' && <CheckCircle2 size={14} className="text-green-500" />}
          {testStatus === 'error' && <XCircle size={14} className="text-red-500" />}
          Testar Conexão
        </button>
      </div>

      {testMsg && (
        <div className={`p-4 text-xs font-mono rounded-lg border ${testStatus === 'success' ? 'bg-green-500/10 border-green-500/30 text-green-400' : 'bg-red-500/10 border-red-500/30 text-red-400'}`}>
          {testMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase tracking-widest text-text-dim">Provedor Ativo</label>
          <select 
            value={provider} 
            onChange={e => setProvider(e.target.value as any)}
            className="w-full bg-black border border-brand-border rounded-lg p-3 text-sm font-bold text-white focus:border-brand-accent outline-none"
          >
            <option value="gemini">Google Gemini (Padrão)</option>
            <option value="openai">OpenAI (ChatGPT)</option>
          </select>
        </div>

        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase tracking-widest text-text-dim">Modelo</label>
          <select 
            value={model} 
            onChange={e => setModel(e.target.value)}
            className="w-full bg-black border border-brand-border rounded-lg p-3 text-sm text-white focus:border-brand-accent outline-none appearance-none cursor-pointer"
          >
            <option value="gemini-3-flash-preview">Gemini 3 Flash</option>
            <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro Preview</option>
            <option value="gemini-3.1-flash-preview">Gemini 3.1 Flash Preview</option>
            <option value="gemini-3.1-flash-lite-preview">Gemini 3.1 Flash Lite</option>
            <option value="gpt-4o">GPT-4o (OpenAI)</option>
            <option value="gpt-4o-mini">GPT-4o Mini (OpenAI)</option>
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-[10px] font-black uppercase tracking-widest text-text-dim">Instruções do Sistema (System Prompt) - Opcional</label>
        <textarea 
          value={systemPrompt} 
          onChange={e => setSystemPrompt(e.target.value)}
          placeholder="Ex: Você é um assistente..."
          rows={3}
          className="w-full bg-black border border-brand-border rounded-lg p-3 text-sm text-white focus:border-brand-accent outline-none resize-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase tracking-widest text-text-dim">API Key - Google Gemini</label>
          {encryptedGemini ? (
             <div className="flex items-center gap-2">
                <input 
                  type="text" 
                  disabled
                  value={`Cadastrada: ${geminiMask}`}
                  className="w-full bg-black/50 border border-brand-border/50 text-text-dim rounded-lg p-3 text-sm outline-none font-mono cursor-not-allowed"
                />
                <button 
                  onClick={handleRemoveGeminiKey}
                  title="Excluir chave Gemini"
                  className="px-4 py-3 border border-red-500/30 text-red-500 rounded hover:bg-red-500 hover:text-white transition-colors text-xs font-bold uppercase tracking-widest"
                >
                  Excluir
                </button>
             </div>
          ) : (
            <div className="relative">
              <input 
                type={showGemini ? "text" : "password"} 
                value={geminiKey} 
                onChange={e => setGeminiKey(e.target.value)}
                placeholder="Cole sua API key"
                className="w-full bg-black border border-brand-border rounded-lg p-3 pr-10 text-sm text-white focus:border-brand-accent outline-none font-mono"
              />
              <button 
                onClick={() => setShowGemini(!showGemini)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-dim hover:text-white"
              >
                {showGemini ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase tracking-widest text-text-dim">API Key - OpenAI</label>
          {encryptedOpenai ? (
             <div className="flex items-center gap-2">
                <input 
                  type="text" 
                  disabled
                  value={`Cadastrada: ${openaiMask}`}
                  className="w-full bg-black/50 border border-brand-border/50 text-text-dim rounded-lg p-3 text-sm outline-none font-mono cursor-not-allowed"
                />
                <button 
                  onClick={handleRemoveOpenaiKey}
                  title="Excluir chave OpenAI"
                  className="px-4 py-3 border border-red-500/30 text-red-500 rounded hover:bg-red-500 hover:text-white transition-colors text-xs font-bold uppercase tracking-widest"
                >
                  Excluir
                </button>
             </div>
          ) : (
            <div className="relative">
              <input 
                type={showOpenai ? "text" : "password"} 
                value={openaiKey} 
                onChange={e => setOpenaiKey(e.target.value)}
                placeholder="Cole sua API key"
                className="w-full bg-black border border-brand-border rounded-lg p-3 pr-10 text-sm text-white focus:border-brand-accent outline-none font-mono"
              />
              <button 
                onClick={() => setShowOpenai(!showOpenai)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-dim hover:text-white"
              >
                {showOpenai ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase tracking-widest text-text-dim">Temperature ({temperature})</label>
          <input 
            type="range" min="0" max="2" step="0.1" 
            value={temperature} 
            onChange={e => setTemperature(parseFloat(e.target.value))}
            className="w-full accent-brand-accent"
          />
        </div>

        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase tracking-widest text-text-dim">TopK ({topK})</label>
          <input 
            type="range" min="1" max="100" step="1" 
            value={topK} 
            onChange={e => setTopK(parseInt(e.target.value))}
            className="w-full accent-brand-accent"
          />
        </div>
      </div>

      <div className="flex justify-end pt-4">
        <button 
          onClick={handleSave}
          disabled={isSaving}
          className="px-6 py-3 bg-brand-accent text-black font-black uppercase tracking-widest text-[11px] rounded flex items-center gap-2 hover:bg-white transition-colors disabled:opacity-50"
        >
          {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          Salvar Credenciais
        </button>
      </div>
    </div>
  );
}
