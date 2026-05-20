'use client';

import { useState, useEffect } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';

export interface BrandingSettings {
  loginLogo?: string;
  systemLogo?: string;
}

export function useSystemSettings() {
  const [branding, setBranding] = useState<BrandingSettings>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db || !auth) {
      setLoading(false);
      return;
    }
    
    // Only subscribe to settings when user is authenticated
    let unsubscribeDB: () => void;
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
        if (user) {
            unsubscribeDB = onSnapshot(doc(db, 'settings', 'branding'), (docSnap) => {
              if (docSnap.exists()) {
                setBranding(docSnap.data() as BrandingSettings);
              }
              setLoading(false);
            }, (error) => {
              console.error("Error fetching settings:", error);
              setLoading(false);
            });
        } else {
            if (unsubscribeDB) unsubscribeDB();
            setBranding({});
            setLoading(false);
        }
    });

    return () => {
        unsubscribeAuth();
        if (unsubscribeDB) unsubscribeDB();
    };
  }, []);

  const updateBranding = async (newBranding: Partial<BrandingSettings>) => {
    try {
      if (!db) throw new Error("Firebase not initialized");
      const updated = { ...branding, ...newBranding };
      await setDoc(doc(db, 'settings', 'branding'), updated, { merge: true });
      return true;
    } catch (error) {
      console.error("Error updating branding:", error);
      throw error;
    }
  };

  return { branding, loading, updateBranding };
}
