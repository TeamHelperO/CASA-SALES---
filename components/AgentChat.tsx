'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, Loader2, AlertTriangle, CheckCircle2, Trash2, X, Calendar, CalendarRange, Trash } from 'lucide-react';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc, collection, query, orderBy, getDocs, deleteDoc, where, writeBatch } from 'firebase/firestore';
import { useAuth } from './FirebaseProvider';

interface Message {
  id: string;
  role: 'system' | 'user' | 'model';
  content: string;
  isAlert?: boolean;
  timestamp?: number;
}

interface AgentChatProps {
  systemMessages: Message[];
}

const WELCOME_MESSAGE: Message = { id: '1', role: 'model', content: 'Olá! Sou o Agente Sales, assistente de Inteligência de Dados da Casa Sales. Estou pronto para ajudar na análise, importação e padronização do seu estoque. Como posso ajudar?' };

export default function AgentChat({ systemMessages }: AgentChatProps) {
  const { user, role } = useAuth();
  const [messages, setMessages] = useState<Message[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [showDeleteMenu, setShowDeleteMenu] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load chat history on mount
  useEffect(() => {
    const loadChatHistory = async () => {
      if (!user) return;
      try {
        const q = query(
          collection(db, 'admin_chats', user.uid, 'messages'),
          orderBy('timestamp', 'asc')
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const loaded = snap.docs.map(d => d.data() as Message);
          setMessages(loaded);
        } else {
          setMessages([WELCOME_MESSAGE]); // ensure welcome if empty
        }
      } catch (err) {
        console.error("Erro ao carregar histórico:", err);
      } finally {
        setIsInitializing(false);
      }
    };
    if (user) {
      loadChatHistory();
    }
  }, [user]);

  // Sync a single message to Firestore
  const saveSingleMessage = async (msg: Message) => {
    if (!user) return;
    try {
      const msgData = { ...msg, timestamp: msg.timestamp || Date.now() };
      await setDoc(doc(db, 'admin_chats', user.uid, 'messages', msg.id), msgData);
    } catch (err) {
      console.error("Erro ao salvar mensagem:", err);
    }
  };

  // Append new system messages (from upload progress)
  useEffect(() => {
    if (isInitializing) return;
    if (systemMessages.length > 0) {
      setMessages(prev => {
        const newMsgs = systemMessages.filter(sm => !prev.some(pm => pm.id === sm.id));
        if (newMsgs.length > 0) {
          const updated = [...prev, ...newMsgs];
          newMsgs.forEach(msg => saveSingleMessage(msg));
          return updated;
        }
        return prev;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [systemMessages, isInitializing]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || !user) return;
    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: input, timestamp: Date.now() };
    
    // Optimistic UI update and save
    const updatedWithUser = [...messages, userMsg];
    setMessages(updatedWithUser);
    saveSingleMessage(userMsg);
    
    setInput('');
    setIsTyping(true);

    try {
      // Send chat history (excluding local system upload alerts for simpler context, or include them)
      const chatHistory = messages.filter(m => m.role === 'user' || m.role === 'model').concat(userMsg);
      
      const configSnap = await getDoc(doc(db, 'tb_configuracoes_ia', 'config_ativo'));
      const config = configSnap.exists() ? configSnap.data() : {};

      // Load catalogs dynamically to provide context to the agent
      let catInfoStr = "";
      try {
        const catSnap = await getDocs(collection(db, 'tb_catalogos'));
        if (!catSnap.empty) {
          catInfoStr = "Os seguintes catálogos estão cadastrados no sistema atualmente:\n" + catSnap.docs.map(d => {
             const c = d.data();
             return `- ${c.nome} (Status: ${c.status.toUpperCase()}) - ${c.url_base}`;
          }).join("\n");
        }
      } catch (err) {
        console.error("Erro ao buscar catalogos pro agente", err);
      }
      
      const payloadConfig = { ...config, catalogosExtra: catInfoStr };

      const res = await fetch('/api/agent-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: chatHistory, config: payloadConfig })
      });
      
      let data;
      try {
        data = await res.json();
      } catch (err) {
        throw new Error(`Erro do servidor (Status ${res.status}): A resposta não pôde ser lida.`);
      }

      if (!res.ok) throw new Error(data?.error || `Erro desconhecido ${res.status}`);

      const botMsg: Message = { id: Date.now().toString(), role: 'model', content: data.reply, timestamp: Date.now() };
      const updatedWithBot = [...updatedWithUser, botMsg];
      setMessages(updatedWithBot);
      saveSingleMessage(botMsg);
      
    } catch (e: any) {
      const errorMsg: Message = { id: Date.now().toString(), role: 'system', content: `Erro ao contatar o agente: ${e.message}`, isAlert: true, timestamp: Date.now() };
      const updatedWithError = [...updatedWithUser, errorMsg];
      setMessages(updatedWithError);
      saveSingleMessage(errorMsg);
    } finally {
      setIsTyping(false);
    }
  };

  const handleDeleteSingle = async (msgId: string) => {
    if (!user || role !== 'admin') return;
    try {
      await deleteDoc(doc(db, 'admin_chats', user.uid, 'messages', msgId));
      setMessages(prev => prev.filter(m => m.id !== msgId));
    } catch (err) {
      console.error("Erro ao deletar mensagem individual", err);
    }
  };

  const executeDelete = async () => {
    if (!user || role !== 'admin') return;
    try {
      const msgsRef = collection(db, 'admin_chats', user.uid, 'messages');
      let q;

      if (startDate && endDate) {
        const start = new Date(startDate).setHours(0, 0, 0, 0);
        const end = new Date(endDate).setHours(23, 59, 59, 999);
        q = query(msgsRef, where('timestamp', '>=', start), where('timestamp', '<=', end));
      } else {
        return;
      }

      const snap = await getDocs(q);
      const batch = writeBatch(db);
      snap.docs.forEach(docSnap => batch.delete(docSnap.ref));
      await batch.commit();

      setShowDeleteMenu(false);
      
      // refresh messages locally
      const toDeleteIds = new Set(snap.docs.map(d => d.id));
      setMessages(prev => {
        const newLocal = prev.filter(m => !toDeleteIds.has(m.id));
        if (newLocal.length === 0) return [WELCOME_MESSAGE];
        return newLocal;
      });

    } catch (err) {
      console.error("Erro na exclusão em lote:", err);
      alert("Erro ao excluir. Tente novamente.");
    }
  };

  return (
    <div className="flex flex-col h-full bg-white border border-gray-200 rounded-xl overflow-hidden shadow-2xl">
      <div className="p-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-orange-600 rounded-xl flex items-center justify-center text-white shadow-[0_0_15px_rgba(234,88,12,0.4)]">
            <Bot size={20} />
          </div>
          <div>
            <h3 className="text-sm font-black text-black uppercase tracking-widest">Agente Sales</h3>
            <p className="text-[10px] text-orange-500 font-bold uppercase tracking-widest flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span> Online
            </p>
          </div>
        </div>
        {role === 'admin' && (
          <div className="relative">
            <button 
              onClick={() => setShowDeleteMenu(!showDeleteMenu)}
              title="Excluir Histórico"
              className="text-gray-500 hover:text-red-500 transition-colors p-2"
            >
              <Trash2 size={18} />
            </button>
            {showDeleteMenu && (
              <div className="absolute right-0 top-10 w-64 bg-white border border-gray-200 rounded-lg shadow-xl p-3 z-50">
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-black text-xs font-bold uppercase tracking-widest">Limpeza de Chat</h4>
                  <button onClick={() => setShowDeleteMenu(false)} className="text-gray-500 hover:text-black"><X size={14}/></button>
                </div>
                
                <div className="mb-3 space-y-2 mt-2">
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">Data Início</label>
                    <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full bg-white border border-gray-300 text-black rounded p-2 text-xs outline-none focus:border-orange-500" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">Data Fim</label>
                    <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full bg-white border border-gray-300 text-black rounded p-2 text-xs outline-none focus:border-orange-500" />
                  </div>
                </div>

                <button 
                  onClick={executeDelete} 
                  disabled={!startDate || !endDate}
                  className="w-full bg-red-600 hover:bg-red-500 text-white disabled:opacity-50 text-xs font-bold uppercase tracking-widest py-2 rounded transition-colors"
                >
                  Confirmar Exclusão
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex group ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl p-4 text-sm relative ${
              msg.role === 'user' 
                ? 'bg-blue-100 border border-blue-200 text-blue-900 rounded-br-none' 
                : msg.role === 'system'
                  ? msg.isAlert 
                    ? 'bg-red-100 border border-red-200 text-red-900 rounded-bl-none text-xs w-full'
                    : 'bg-green-100 border border-green-200 text-green-900 rounded-bl-none text-xs w-full'
                  : 'bg-white border border-gray-200 text-gray-800 rounded-bl-none shadow-sm'
            }`}>
              {role === 'admin' && msg.id !== '1' && (
                <button 
                  onClick={() => handleDeleteSingle(msg.id)}
                  className={`absolute -top-2 ${msg.role === 'user' ? '-left-2' : '-right-2'} bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity shadow-lg`}
                  title="Excluir mensagem"
                >
                  <X size={12} />
                </button>
              )}
              {msg.role === 'system' && (
                 <div className="flex gap-2 items-center mb-1 font-black uppercase text-[10px] tracking-widest opacity-80">
                   {msg.isAlert ? <AlertTriangle size={12}/> : <CheckCircle2 size={12}/>} 
                   SISTEMA
                 </div>
              )}
              {msg.role === 'model' && (
                 <div className="flex gap-2 items-center mb-1 font-black uppercase text-[10px] tracking-widest text-orange-500">
                   <Bot size={12}/> Agente Sales
                 </div>
              )}
              <div className="whitespace-pre-wrap leading-relaxed">
                {msg.content}
              </div>
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-white border border-gray-200 text-gray-600 shadow-sm rounded-2xl rounded-bl-none p-4 flex gap-1 items-center">
              <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></span>
              <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></span>
              <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-3 bg-gray-50 border-t border-gray-200">
        <div className="relative">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Pergunte ao Agente Sales..."
            className="w-full bg-white border border-gray-300 text-black text-sm p-4 pr-14 rounded-xl focus:border-orange-500 outline-none transition-all"
          />
          <button 
            onClick={handleSend}
            disabled={!input.trim() || isTyping}
            className="absolute right-2 top-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white p-2 flex items-center justify-center rounded-lg transition-all"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
