'use client';

import React, { useEffect, useState, createContext, useContext } from 'react';
import { signInWithEmailAndPassword, onAuthStateChanged, User, signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { Loader2, User as UserIcon, Lock } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Image from 'next/image';
import { useSystemSettings } from '@/lib/settings';

interface AuthContextType {
  user: User | null;
  role: string | null;
  setor: string | null;
}

const AuthContext = createContext<AuthContextType>({ user: null, role: null, setor: null });

export const useAuth = () => useContext(AuthContext);

export default function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  
  const { branding } = useSystemSettings();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        // Fetch role
        try {
          // first check if admin email
          if (currentUser.email === 'marcoscartao22@gmail.com') {
            setDbUser({ nivel_acesso: 'admin', setor: 'admin' });
          } else {
             const userDoc = await getDoc(doc(db, 'tb_usuarios', currentUser.uid));
             if (userDoc.exists()) {
               setDbUser(userDoc.data());
             }
          }
        } catch(e) {
             console.error(e);
        }
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);


  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error: any) {
      console.error('Error signing in', error);
      if (error.code === 'auth/operation-not-allowed') {
        setErrorMsg('Email/Senha não está habilitado no Firebase.');
      } else {
        setErrorMsg('Email ou senha inválidos.');
      }
      setLoading(false);
    }
  };

  const handleAdminGoogleConfigLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Error', error);
      setErrorMsg('Erro no login do Google.');
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a]"><Loader2 className="animate-spin text-orange-500" size={48} /></div>;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex flex-col items-center justify-center p-4 font-sans relative overflow-hidden">
        {/* Background elements */}
        <div className="absolute inset-0 opacity-5 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at center, #ff6b00 1px, transparent 1px)', backgroundSize: '32px 32px' }}></div>
        
        <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mb-8 text-center relative z-10 w-full max-w-md flex flex-col items-center justify-center gap-3">
          <Image 
            src={branding?.loginLogo || "/logo.svg"} 
            alt="Casa Sales Logo" 
            width={300} 
            height={100} 
            className="object-contain" 
            priority 
          />
        </motion.div>

        <AnimatePresence mode="wait">
          <motion.form 
            key="form"
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            onSubmit={handleLogin}
            className="w-full max-w-[420px] bg-[#121212] p-8 border border-[#2a2a2a] rounded-3xl relative z-10 shadow-2xl"
          >
            <div className="text-center mb-8">
              <h2 className="text-white text-xl font-bold mb-2 uppercase tracking-wide">Acesso Restrito</h2>
              <p className="text-text-dim text-sm font-bold uppercase tracking-widest">Inteligência de Dados & Agilidade de Balcão</p>
            </div>
            
            {errorMsg && (
              <div className="mb-6 text-[10px] text-white bg-red-900/50 border border-red-500/50 p-3 rounded font-mono uppercase tracking-tight">
                <span className="font-bold">ERRO:</span> {errorMsg}
              </div>
            )}

            <div className="space-y-5">
              <div>
                <label className="block text-[11px] font-black text-gray-500 uppercase tracking-widest mb-2">E-mail Corporativo</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <UserIcon className="h-5 w-5 text-gray-500" />
                  </div>
                  <input 
                    type="email" 
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="exemplo@casasales.com.br"
                    className="w-full pl-12 pr-4 py-4 bg-black border border-brand-border text-white font-mono text-sm rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none" 
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-black text-gray-500 uppercase tracking-widest mb-2">Senha de Acesso</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Lock className="h-5 w-5 text-gray-500" />
                  </div>
                  <input 
                    type="password" 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-12 pr-4 py-4 bg-black border border-brand-border text-white font-mono text-sm rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none" 
                    required
                  />
                </div>
              </div>
            </div>
            
            <button 
              type="submit" 
              disabled={loading}
              className="w-full mt-8 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black text-xs uppercase tracking-widest py-4 rounded-xl transition-all shadow-[0_4px_14px_0_rgba(234,88,12,0.39)] hover:shadow-[0_6px_20px_rgba(234,88,12,0.23)]"
            >
              {loading ? 'Autenticando...' : 'Autenticar no Sistema'}
            </button>
          </motion.form>
        </AnimatePresence>

        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="mt-8 text-center text-[10px] text-gray-500 space-y-2 relative z-10 font-mono tracking-tight uppercase font-bold"
        >
          <div className="mt-6 pt-6 border-t border-gray-800">
             <button onClick={handleAdminGoogleConfigLogin} className="text-gray-600 hover:text-white underline decoration-gray-600 underline-offset-4 transition-colors">Acesso de Configuração (Google)</button>
          </div>
        </motion.div>

      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, role: dbUser?.nivel_acesso || null, setor: dbUser?.setor || null }}>
      {children}
    </AuthContext.Provider>
  );
}
