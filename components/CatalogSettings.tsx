'use client';

import React, { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, query, orderBy, serverTimestamp } from 'firebase/firestore';
import { Settings, Globe, Trash2, Plus, CheckCircle2, AlertCircle, Save, RotateCcw } from 'lucide-react';

interface Catalogo {
  id: string;
  nome: string;
  status: 'ativo' | 'inativo';
  url_base: string;
  metodo_busca: 'inserir_codigo_url' | 'preencher_input_texto';
  seletor_html_resultado: string;
}

const DEFAULT_CATALOGOS = {
  "nakata": {
    "nome": "Nakata",
    "status": "ativo",
    "url_base": "https://www.catalogonakata.com.br/busca/",
    "metodo_busca": "inserir_codigo_url",
    "seletor_html_resultado": ".tabela-aplicacoes"
  },
  "cofap": {
    "nome": "Cofap",
    "status": "ativo",
    "url_base": "https://www.catalogocofap.com.br/pesquisa",
    "metodo_busca": "preencher_input_texto",
    "seletor_html_resultado": "#resultadoBusca"
  },
  "volkswagen": {
    "nome": "Volkswagen",
    "status": "ativo",
    "url_base": "https://pecas.vw.com.br/busca?q=",
    "metodo_busca": "inserir_codigo_url",
    "seletor_html_resultado": ".product-application-list"
  },
  "ford": {
    "nome": "Ford",
    "status": "ativo",
    "url_base": "https://www.reparadorford.com.br/catalogo-pecas",
    "metodo_busca": "preencher_input_texto",
    "seletor_html_resultado": ".specs-table"
  },
  "fiat_jeep": {
    "nome": "FIAT / JEEP",
    "status": "ativo",
    "url_base": "https://www.reparadorfiat.com.br/",
    "metodo_busca": "inserir_codigo_url",
    "seletor_html_resultado": ".tabela-aplicacoes-fiat"
  },
  "gm_chevrolet": {
    "nome": "GM / CHEVROLET",
    "status": "ativo",
    "url_base": "https://www.pecachevrolet.com.br/busca?q=",
    "metodo_busca": "inserir_codigo_url",
    "seletor_html_resultado": ".lista-pecas-gm"
  },
  "bosch": {
    "nome": "BOSCH",
    "status": "ativo",
    "url_base": "https://catalogo.boschaftermarket.com.br/",
    "metodo_busca": "preencher_input_texto",
    "seletor_html_resultado": ".product-results"
  },
  "sabo": {
    "nome": "SABÓ",
    "status": "ativo",
    "url_base": "https://catalogo.sabo.com.br/",
    "metodo_busca": "preencher_input_texto",
    "seletor_html_resultado": ".resultado-catalogo"
  },
  "frasle": {
    "nome": "Fras-le",
    "status": "ativo",
    "url_base": "https://www.autoexperts.parts/pt/br/frasle",
    "metodo_busca": "inserir_codigo_url",
    "seletor_html_resultado": ".product-application"
  },
  "mte_thomson": {
    "nome": "MTE-THOMSON",
    "status": "ativo",
    "url_base": "https://cate.mte-thomson.com.br/",
    "metodo_busca": "preencher_input_texto",
    "seletor_html_resultado": ".resultados-busca"
  }
};

export default function CatalogSettings() {
  const [catalogos, setCatalogos] = useState<Catalogo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchCatalogos = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, 'tb_catalogos'), orderBy('nome'));
      const querySnapshot = await getDocs(q);
      const list: Catalogo[] = [];
      querySnapshot.forEach((doc) => {
        list.push({ id: doc.id, ...(doc.data() as any) });
      });
      
      if (list.length === 0) {
        // Initial setup if empty
        const initialList = Object.entries(DEFAULT_CATALOGOS).map(([key, val]) => ({
          id: key,
          ...val
        })) as Catalogo[];
        setCatalogos(initialList);
      } else {
        const existingIds = new Set(list.map(c => c.id));
        const missingCatalogos = Object.entries(DEFAULT_CATALOGOS)
          .filter(([key]) => !existingIds.has(key))
          .map(([key, val]) => ({
            id: key,
            ...val
          })) as Catalogo[];
        
        if (missingCatalogos.length > 0) {
          const mergedList = [...list, ...missingCatalogos];
          setCatalogos(mergedList);
          
          // Auto-save the missing ones to db
          for (const cat of missingCatalogos) {
            const { id, ...data } = cat;
            await setDoc(doc(db, 'tb_catalogos', id), {
              ...data,
              updatedAt: serverTimestamp()
            }, { merge: true });
          }
        } else {
          setCatalogos(list);
        }
      }
    } catch (error) {
      console.error("Error fetching catalogs:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      await fetchCatalogos();
    };
    init();
  }, []);

  const handleSave = async (catalogo: Catalogo) => {
    setSaving(true);
    try {
      const { id, ...data } = catalogo;
      await setDoc(doc(db, 'tb_catalogos', id), {
        ...data,
        updatedAt: serverTimestamp()
      }, { merge: true });
      alert('Catálogo atualizado!');
    } catch (error) {
      console.error("Error saving catalog:", error);
      alert('Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm('Deseja restaurar as configurações padrão? Isso substituirá as atuais.')) return;
    setSaving(true);
    try {
      for (const [key, val] of Object.entries(DEFAULT_CATALOGOS)) {
        await setDoc(doc(db, 'tb_catalogos', key), {
          ...val,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
      await fetchCatalogos();
    } catch (error) {
      console.error("Error resetting catalogs:", error);
    } finally {
      setSaving(false);
    }
  };

  const updateField = async (id: string, field: keyof Catalogo, value: string) => {
    setCatalogos(prev => prev.map(c => c.id === id ? { ...c, [field]: value } : c));
    if (field === 'status') {
      try {
        await setDoc(doc(db, 'tb_catalogos', id), { [field]: value }, { merge: true });
      } catch (err) {
        console.error(err);
      }
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-20">
        <RotateCcw className="animate-spin text-brand-accent" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h3 className="text-lg font-black uppercase tracking-tighter">Catálogos Parametrizados</h3>
          <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">Configuração técnica para auditoria cruzada automatizada.</p>
        </div>
        <button 
          onClick={handleReset}
          className="flex items-center gap-2 px-4 py-2 border border-brand-border rounded text-[10px] font-black uppercase tracking-widest hover:bg-brand-border transition-colors"
        >
          <RotateCcw size={14} /> Reset Padrão
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {catalogos.map((cat) => (
          <div key={cat.id} className="bg-brand-panel p-6 rounded-2xl border border-brand-border shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-black border border-brand-border text-brand-accent rounded-lg flex items-center justify-center">
                  <Globe size={20} />
                </div>
                <div>
                  <h4 className="font-black text-text-primary uppercase tracking-tighter">{cat.nome}</h4>
                  <div className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-tighter ${cat.status === 'ativo' ? 'bg-brand-success/20 text-brand-success' : 'bg-brand-error/20 text-brand-error'}`}>
                    {cat.status === 'ativo' ? <CheckCircle2 size={8} /> : <AlertCircle size={8} />}
                    {cat.status}
                  </div>
                </div>
              </div>
              
              <button 
                onClick={() => handleSave(cat)}
                disabled={saving}
                className="flex items-center gap-2 px-6 py-2 bg-brand-border text-brand-accent border border-brand-accent/30 rounded font-black uppercase tracking-widest text-[10px] hover:bg-brand-accent hover:text-black transition-all"
              >
                <Save size={14} /> Salvar Config
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="text-[9px] font-black uppercase tracking-widest text-text-dim">Status</label>
                <select 
                  value={cat.status}
                  onChange={(e) => updateField(cat.id, 'status', e.target.value as any)}
                  className="w-full bg-black border border-brand-border rounded p-2 text-xs font-bold text-white outline-none focus:border-brand-accent"
                >
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Inativo</option>
                </select>
              </div>

              <div className="space-y-1 col-span-1 md:col-span-2 lg:col-span-1">
                <label className="text-[9px] font-black uppercase tracking-widest text-text-dim">URL Base de Busca</label>
                <input 
                  type="text"
                  value={cat.url_base}
                  onChange={(e) => updateField(cat.id, 'url_base', e.target.value)}
                  className="w-full bg-black border border-brand-border rounded p-2 text-xs font-mono text-white outline-none focus:border-brand-accent"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-black uppercase tracking-widest text-text-dim">Método de Busca</label>
                <select 
                  value={cat.metodo_busca}
                  onChange={(e) => updateField(cat.id, 'metodo_busca', e.target.value as any)}
                  className="w-full bg-black border border-brand-border rounded p-2 text-xs font-bold text-white outline-none focus:border-brand-accent"
                >
                  <option value="inserir_codigo_url">Inserir Código na URL</option>
                  <option value="preencher_input_texto">Preencher Input Texto</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-black uppercase tracking-widest text-text-dim">Seletor HTML Resultado</label>
                <input 
                  type="text"
                  value={cat.seletor_html_resultado}
                  onChange={(e) => updateField(cat.id, 'seletor_html_resultado', e.target.value)}
                  className="w-full bg-black border border-brand-border rounded p-2 text-xs font-mono text-white outline-none focus:border-brand-accent"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
