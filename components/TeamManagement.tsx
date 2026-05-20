'use client';

import React, { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, setDoc } from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import firebaseConfig from '@/firebase-applet-config.json';
import { Loader2, Plus, User as UserIcon, X } from 'lucide-react';

export default function TeamManagement() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  // Form state
  const [novoUsuario, setNovoUsuario] = useState({
    nome: '',
    email: '',
    senha: '',
    setor: 'vendas',
    nivel_acesso: 'vendedor',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchUsers = async () => {
    try {
      const qs = await getDocs(collection(db, 'tb_usuarios'));
      const regs: any[] = [];
      qs.forEach(d => regs.push(d.data()));
      setUsers(regs);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      // 1. Initializing secondary app to avoid logging out the current admin user
      const appName = "SecondaryAuthApp_" + Date.now();
      const secondaryApp = initializeApp(firebaseConfig, appName);
      const secondaryAuth = getAuth(secondaryApp);
      
      let uid;
      try {
        const userCredential = await createUserWithEmailAndPassword(secondaryAuth, novoUsuario.email, novoUsuario.senha);
        uid = userCredential.user.uid;
        await signOut(secondaryAuth);
      } finally {
        await deleteApp(secondaryApp);
      }
      
      // 2. Add profile in firestore
      await setDoc(doc(db, 'tb_usuarios', uid), {
        uid: uid,
        nome: novoUsuario.nome,
        email: novoUsuario.email,
        setor: novoUsuario.setor,
        nivel_acesso: novoUsuario.nivel_acesso,
        status: 'ativo',
        criadoEm: new Date().toISOString()
      });
      
      alert('Usuário cadastrado com sucesso!');
      setIsModalOpen(false);
      setNovoUsuario({ nome: '', email: '', senha: '', setor: 'vendas', nivel_acesso: 'vendedor' });
      fetchUsers();
    } catch (e: any) {
      console.error("User creation error:", e);
      let errMsg = "Erro ao salvar o colaborador.";
      if (e.code === 'auth/email-already-in-use') errMsg = "O e-mail já está em uso.";
      if (e.code === 'auth/weak-password') errMsg = "A senha é muito fraca (mínimo 6 caracteres).";
      if (e.code === 'auth/operation-not-allowed') errMsg = "Ative 'E-mail/senha' no Console Firebase (Authentication -> Sign-in method).";
      alert(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-brand-panel p-6 rounded-2xl border border-brand-border">
        <div>
          <h2 className="text-xl font-black uppercase tracking-tighter flex items-center gap-2">
            <UserIcon className="text-brand-accent" /> Gestão de Equipe
          </h2>
          <p className="text-[10px] text-text-dim uppercase tracking-widest font-bold mt-1">Colaboradores do Sistema</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-orange-600 hover:bg-orange-500 text-white px-5 py-3 rounded-lg text-[11px] font-black uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(234,88,12,0.3)]"
        >
          <Plus size={16} /> Novo Colaborador
        </button>
      </div>

      <div className="bg-brand-panel rounded-2xl overflow-hidden border border-brand-border shadow-2xl">
        {loading ? (
           <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-orange-500" /></div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#121212] border-b border-brand-border text-[10px] font-black text-text-dim uppercase tracking-widest">
              <tr>
                <th className="px-6 py-4">Nome / E-mail</th>
                <th className="px-6 py-4">Setor</th>
                <th className="px-6 py-4">Nível de Acesso</th>
                <th className="px-6 py-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {users.map(u => (
                <tr key={u.uid} className="hover:bg-white/5 transition-colors">
                   <td className="px-6 py-4">
                     <p className="font-bold text-sm text-white">{u.nome}</p>
                     <p className="text-[10px] text-gray-500 font-mono">{u.email}</p>
                   </td>
                   <td className="px-6 py-4 text-xs font-black text-orange-500 uppercase tracking-widest">{u.setor}</td>
                   <td className="px-6 py-4 text-xs font-black text-text-dim uppercase tracking-widest">{u.nivel_acesso}</td>
                   <td className="px-6 py-4">
                     <span className={`px-2 py-1 text-[10px] font-black uppercase tracking-widest rounded ${u.status === 'ativo' ? 'bg-green-900/30 text-green-500 border border-green-500/30' : 'bg-red-900/30 text-red-500 border border-red-500/30'}`}>
                       {u.status}
                     </span>
                   </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr><td colSpan={4} className="p-8 text-center text-gray-600 text-xs font-bold uppercase tracking-widest">Nenhum usuário cadastrado.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121212] border border-brand-border rounded-2xl w-full max-w-lg p-8 relative shadow-2xl">
            <button onClick={() => setIsModalOpen(false)} className="absolute top-4 right-4 text-gray-500 hover:text-white"><X /></button>
            <h3 className="text-lg font-black text-white uppercase tracking-tighter mb-6">Cadastrar Colaborador</h3>
            
            <form onSubmit={handleSave} className="space-y-4">
               <div>
                  <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Nome Completo</label>
                  <input required value={novoUsuario.nome} onChange={e => setNovoUsuario({...novoUsuario, nome: e.target.value})} className="w-full bg-black border border-gray-800 text-white p-3 rounded-lg text-sm outline-none focus:border-orange-500" />
               </div>
               <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">E-mail Corporativo</label>
                    <input type="email" required value={novoUsuario.email} onChange={e => setNovoUsuario({...novoUsuario, email: e.target.value})} className="w-full bg-black border border-gray-800 text-white p-3 rounded-lg text-sm outline-none focus:border-orange-500 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Senha (Temporária)</label>
                    <input type="password" required minLength={6} value={novoUsuario.senha} onChange={e => setNovoUsuario({...novoUsuario, senha: e.target.value})} className="w-full bg-black border border-gray-800 text-white p-3 rounded-lg text-sm outline-none focus:border-orange-500 font-mono" />
                  </div>
               </div>
               <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Setor</label>
                    <select value={novoUsuario.setor} onChange={e => setNovoUsuario({...novoUsuario, setor: e.target.value})} className="w-full bg-black border border-gray-800 text-white p-3 rounded-lg text-sm outline-none focus:border-orange-500 uppercase font-bold text-[11px] tracking-widest appearance-none">
                      <option value="vendas">Vendas</option>
                      <option value="admin">Administrativo</option>
                      <option value="financeiro">Financeiro</option>
                      <option value="logistica">Logística</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Nível de Permissão</label>
                    <select value={novoUsuario.nivel_acesso} onChange={e => setNovoUsuario({...novoUsuario, nivel_acesso: e.target.value})} className="w-full bg-black border border-gray-800 text-white p-3 rounded-lg text-sm outline-none focus:border-orange-500 uppercase font-bold text-[11px] tracking-widest appearance-none">
                      <option value="vendedor">Vendedor</option>
                      <option value="gerente">Gerente</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
               </div>
               
               <button disabled={isSubmitting} type="submit" className="w-full mt-6 flex justify-center bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black uppercase tracking-widest text-[11px] py-4 rounded-xl transition-all shadow-[0_0_15px_rgba(234,88,12,0.3)]">
                 {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : 'Salvar Colaborador'}
               </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
