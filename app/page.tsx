'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { LayoutDashboard, ShoppingCart, BookOpen, Menu, LogOut, ChevronLeft } from 'lucide-react';
import AdminDashboard from '@/components/AdminDashboard';
import CounterDashboard from '@/components/CounterDashboard';
import ModalAuditoria from '@/components/ModalAuditoria';
import { useAuth } from '@/components/FirebaseProvider';
import { auth, db } from '@/lib/firebase';
import { useSystemSettings } from '@/lib/settings';
import { collection, query, where, onSnapshot, limit } from 'firebase/firestore';

import Image from 'next/image';

export default function HomePage() {
  const { user, role, setor } = useAuth();
  const { branding } = useSystemSettings();
  const [activeTab, setActiveTab] = useState<'counter' | 'admin'>('counter');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  
  const [produtoComErro, setProdutoComErro] = useState<any>(null);

  // Update tab once when role loads initially
  const [hasInitializedRole, setHasInitializedRole] = useState(false);
  useEffect(() => {
    if (role && !hasInitializedRole) {
      if (role === 'admin' || role === 'gerente') {
        setActiveTab('admin');
      } else {
        setActiveTab('counter');
      }
      setHasInitializedRole(true);
    }
  }, [role, hasInitializedRole]);

  // Load sidebar state
  useEffect(() => {
    const saved = localStorage.getItem('sidebarCollapsed');
    if (saved === 'true') {
      setIsSidebarCollapsed(true);
    }
  }, []);

  // Listen for critical alerts
  useEffect(() => {
    const q = query(
      collection(db, 'estoque_teste_frasle'),
      where('auditoria.alerta_critico', '==', true),
      limit(1)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        setProdutoComErro({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() });
      } else {
        setProdutoComErro(null);
        setIsAuditModalOpen(false); // Close if open and resolved
      }
    });
    return () => unsubscribe();
  }, []);

  const toggleMobileSidebar = () => setIsMobileSidebarOpen(!isMobileSidebarOpen);
  const toggleDesktopSidebar = () => {
    const newState = !isSidebarCollapsed;
    setIsSidebarCollapsed(newState);
    localStorage.setItem('sidebarCollapsed', String(newState));
  };

  return (
    <div className="flex h-screen overflow-hidden bg-brand-bg text-text-primary font-sans">
      {/* Mobile Sidebar Overlay */}
      <AnimatePresence>
        {isMobileSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={toggleMobileSidebar}
            className="fixed inset-0 bg-black/80 z-40 lg:hidden backdrop-blur-md"
          />
        )}
      </AnimatePresence>

      <ModalAuditoria 
        isOpen={isAuditModalOpen} 
        fecharModal={() => setIsAuditModalOpen(false)} 
        dadosProduto={produtoComErro} 
      />

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-brand-panel border-r border-brand-border transform transition-all duration-300 ease-in-out lg:relative lg:translate-x-0 ${
          isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } ${isSidebarCollapsed ? 'w-20' : 'w-64'}`}
      >
        <div className="flex flex-col h-full overflow-hidden">
          {/* Sidebar Header with Logo */}
          <div className="h-[70px] bg-black border-b border-brand-border flex items-center justify-center px-4 shrink-0 transition-all duration-300">
            {isSidebarCollapsed ? (
              <div className="w-10 h-10 bg-brand-accent text-black font-black text-xl flex items-center justify-center rounded-xl">CS</div>
            ) : (
              <Image 
                src={branding?.systemLogo || "/logo.svg"} 
                alt="Casa Sales Peças Automotivas" 
                width={160} 
                height={50} 
                className="object-contain" 
              />
            )}
          </div>

          <nav className="flex-1 px-3 py-6 space-y-4 overflow-y-auto overflow-x-hidden">
            <div className="space-y-2">
              {!isSidebarCollapsed && <p className="px-3 text-[10px] font-bold text-text-dim uppercase tracking-widest mb-3">Navegação</p>}
              <button
                onClick={() => { setActiveTab('counter'); setIsMobileSidebarOpen(false); }}
                className={`w-full flex items-center px-3 py-3 rounded-lg text-sm font-bold transition-all border group ${
                  activeTab === 'counter' 
                  ? 'bg-brand-border text-brand-accent border-brand-accent/30 shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' 
                  : 'text-text-dim border-transparent hover:bg-white/5 hover:text-text-primary'
                } ${isSidebarCollapsed ? 'justify-center' : 'justify-start'}`}
                title="Busca de Balcão"
              >
                <ShoppingCart size={20} className="shrink-0" />
                {!isSidebarCollapsed && <span className="ml-3 truncate">Busca de Balcão</span>}
              </button>
              {(role === 'admin' || role === 'gerente') && (
                <button
                  onClick={() => { setActiveTab('admin'); setIsMobileSidebarOpen(false); }}
                  className={`w-full flex items-center px-3 py-3 rounded-lg text-sm font-bold transition-all border group ${
                    activeTab === 'admin' 
                    ? 'bg-brand-border text-brand-accent border-brand-accent/30 shadow-[inset_0_0_10px_rgba(255,107,0,0.1)]' 
                    : 'text-text-dim border-transparent hover:bg-white/5 hover:text-text-primary'
                  } ${isSidebarCollapsed ? 'justify-center' : 'justify-start'}`}
                  title="Painel de Gestão"
                >
                  <LayoutDashboard size={20} className="shrink-0" />
                  {!isSidebarCollapsed && <span className="ml-3 truncate">Painel de Gestão</span>}
                </button>
              )}
            </div>

            <div className="pt-4">
              {!isSidebarCollapsed && <p className="px-3 text-[10px] font-bold text-text-dim uppercase tracking-widest mb-3">Recursos</p>}
              <button 
                className={`w-full flex items-center px-3 py-3 rounded-lg text-sm font-bold text-text-dim hover:bg-white/5 hover:text-text-primary transition-all ${isSidebarCollapsed ? 'justify-center' : 'justify-start'}`}
                title="Fontes OEM"
              >
                <BookOpen size={20} className="shrink-0" />
                {!isSidebarCollapsed && <span className="ml-3 truncate">Fontes OEM</span>}
              </button>
            </div>
          </nav>

          <div className="p-3 border-t border-brand-border bg-black/40 shrink-0">
            <div className={`flex items-center gap-3 p-2 rounded-lg bg-white/5 relative group cursor-pointer ${isSidebarCollapsed ? 'justify-center' : ''}`} onClick={() => auth.signOut()} title="Sair do Sistema">
              <div className="w-8 h-8 rounded bg-brand-accent flex shrink-0 items-center justify-center text-black text-xs font-black uppercase">
                {user?.email?.charAt(0) || 'CS'}
              </div>
              {!isSidebarCollapsed && (
                <div className="overflow-hidden flex-1 transition-opacity duration-300">
                  <p className="text-xs font-bold truncate">{user?.displayName || user?.email?.split('@')[0] || 'Usuário'}</p>
                  <p className="text-[10px] text-text-dim truncate uppercase">{setor || 'Visitante'} • {role || 'Vendedor'}</p>
                </div>
              )}
              {!isSidebarCollapsed && <LogOut size={16} className="text-text-dim opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 transition-all duration-300">
        {/* Desktop Header */}
        <header className="h-[60px] bg-black border-b border-brand-border flex items-center justify-between px-6 shrink-0 relative z-10 transition-all duration-300">
          <div className="flex items-center gap-4">
            <button onClick={toggleMobileSidebar} className="lg:hidden text-text-dim hover:text-brand-accent transition-colors">
              <Menu size={24} />
            </button>
            <button onClick={toggleDesktopSidebar} className="hidden lg:flex outline-none text-text-dim hover:text-brand-accent items-center justify-center w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 transition-all duration-300">
              {isSidebarCollapsed ? <Menu size={18} /> : <ChevronLeft size={18} />}
            </button>
            <div className="hidden lg:flex items-center gap-4 text-[11px] font-bold tracking-wider ml-4">
              <span className="text-text-dim uppercase">Status:</span>
              <span className="flex items-center gap-2 text-brand-success">
                <span className="w-2 h-2 bg-brand-success rounded-full animate-status-pulse"></span>
                SISTEMA ATIVO
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-bold text-text-dim">
            <span>TERMINAL V4.2</span>
            <span className="w-px h-3 bg-brand-border"></span>
            <span className="text-text-primary uppercase tracking-tighter">Casa Sales Peças</span>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6 bg-brand-bg relative">
          <AnimatePresence mode="wait">
            {activeTab === 'counter' ? (
              <motion.div
                key="counter"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.02 }}
                transition={{ duration: 0.2 }}
                className="w-full h-full px-4 md:px-8 pb-8"
              >
                <CounterDashboard />
              </motion.div>
            ) : (
              <motion.div
                key="admin"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.02 }}
                transition={{ duration: 0.2 }}
                className="w-full h-full px-4 md:px-8 pb-8"
              >
                <AdminDashboard onRevisarAlert={(data: any) => { setProdutoComErro(data); setIsAuditModalOpen(true); }} />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Footer Audit Alert */}
        {produtoComErro && (
          <footer className="h-10 bg-brand-error flex items-center px-6 gap-3 text-white overflow-hidden shrink-0">
            <div className="w-2 h-2 bg-white rounded-full animate-status-pulse shrink-0"></div>
            <p className="text-[11px] font-black uppercase tracking-tight truncate">
              ALERTA DE AUDITORIA: Inconsistência detectada no Código {produtoComErro?.origem?.url ? <a href={produtoComErro.origem.url} target="_blank" rel="noreferrer" className="underline hover:text-black transition-colors rounded px-1">{produtoComErro.origem.nome || 'Fonte'}</a> : null} [{produtoComErro?.codigo_fornecedor || 'Desconhecido'}] - {produtoComErro?.nome_padronizado}
            </p>
            <button 
              onClick={() => setIsAuditModalOpen(true)}
              className="ml-auto text-[11px] font-black uppercase underline hover:no-underline whitespace-nowrap"
            >
              REVISAR AGORA
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
