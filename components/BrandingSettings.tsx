import React, { useRef, useState } from 'react';
import { useSystemSettings } from '@/lib/settings';
import { Upload, ImageIcon, Loader2 } from 'lucide-react';
import Image from 'next/image';

export default function BrandingSettings() {
  const { branding, loading, updateBranding } = useSystemSettings();
  const [isUploadingLogin, setIsUploadingLogin] = useState(false);
  const [isUploadingSystem, setIsUploadingSystem] = useState(false);
  
  const fileLoginRef = useRef<HTMLInputElement>(null);
  const fileSystemRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'login' | 'system') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (type === 'login') setIsUploadingLogin(true);
    else setIsUploadingSystem(true);

    try {
      // Compressing/resizing image to avoid Firestore 1MB limits
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = document.createElement('img');
        img.onload = async () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 400;
          let width = img.width;
          let height = img.height;

          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }

          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);

          // Get compressed dataUrl
          const dataUrl = canvas.toDataURL('image/png', 0.8);

          if (type === 'login') {
            await updateBranding({ loginLogo: dataUrl });
          } else {
            await updateBranding({ systemLogo: dataUrl });
          }
          
          if (type === 'login') setIsUploadingLogin(false);
          else setIsUploadingSystem(false);
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    } catch (error) {
       console.error("Error compressing/uploading image:", error);
       if (type === 'login') setIsUploadingLogin(false);
       else setIsUploadingSystem(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center"><Loader2 className="animate-spin mx-auto text-brand-accent" /></div>;
  }

  return (
    <div className="bg-brand-panel p-8 rounded-2xl border border-brand-border shadow-xl">
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 bg-black border border-brand-border text-brand-accent rounded-xl flex items-center justify-center">
          <ImageIcon size={24} />
        </div>
        <div>
          <h3 className="text-lg font-black uppercase tracking-tighter">Branding (Logos)</h3>
          <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">Personalize os logotipos exibidos no sistema.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Login Logo */}
        <div className="bg-black border border-brand-border p-6 rounded-xl relative group">
           <h4 className="text-xs font-black uppercase tracking-widest mb-4">Logo Tela de Login</h4>
           <div className="flex items-center justify-center h-[120px] bg-white/5 border border-dashed border-brand-border rounded-lg mb-4 p-4 relative">
             {branding?.loginLogo ? (
               <Image src={branding.loginLogo} alt="Login Logo" width={160} height={50} className="object-contain" />
             ) : (
               <Image src="/logo.svg" alt="Login Logo Default" width={160} height={50} className="object-contain opacity-50" />
             )}
           </div>
           
           <input 
             type="file" 
             ref={fileLoginRef} 
             onChange={(e) => handleFileUpload(e, 'login')} 
             className="hidden" 
             accept="image/*"
           />
           <button 
             onClick={() => fileLoginRef.current?.click()}
             disabled={isUploadingLogin}
             className="w-full py-3 bg-brand-border text-brand-accent rounded-lg font-black uppercase tracking-widest text-[11px] hover:bg-brand-accent hover:text-black transition-all flex items-center justify-center gap-2"
           >
             {isUploadingLogin ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
             Alterar Logo Login
           </button>
        </div>

        {/* System Logo */}
        <div className="bg-black border border-brand-border p-6 rounded-xl relative group">
           <h4 className="text-xs font-black uppercase tracking-widest mb-4">Logo Interno (Sidebar)</h4>
           <div className="flex items-center justify-center h-[120px] bg-white/5 border border-dashed border-brand-border rounded-lg mb-4 p-4 relative">
             {branding?.systemLogo ? (
               <Image src={branding.systemLogo} alt="System Logo" width={160} height={50} className="object-contain" />
             ) : (
               <Image src="/logo.svg" alt="System Logo Default" width={160} height={50} className="object-contain opacity-50" />
             )}
           </div>
           
           <input 
             type="file" 
             ref={fileSystemRef} 
             onChange={(e) => handleFileUpload(e, 'system')} 
             className="hidden" 
             accept="image/*"
           />
           <button 
             onClick={() => fileSystemRef.current?.click()}
             disabled={isUploadingSystem}
             className="w-full py-3 bg-brand-border text-brand-accent rounded-lg font-black uppercase tracking-widest text-[11px] hover:bg-brand-accent hover:text-black transition-all flex items-center justify-center gap-2"
           >
             {isUploadingSystem ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
             Alterar Logo Sistema
           </button>
        </div>
      </div>
    </div>
  );
}
