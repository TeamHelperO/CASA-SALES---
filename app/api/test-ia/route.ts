import { NextResponse } from 'next/server';
import { GoogleGenAI } from "@google/genai";
import { decrypt } from '@/lib/encryption';

export async function POST(req: Request) {
  try {
    const { provider, model, geminiKey, openaiKey, encryptedGemini, encryptedOpenai } = await req.json();

    let keyToUse = '';
    const cleanGeminiKey = geminiKey ? geminiKey.trim() : '';
    const cleanOpenaiKey = openaiKey ? openaiKey.trim() : '';
    
    if (provider === 'gemini') {
       keyToUse = cleanGeminiKey;
       
       if (!keyToUse && encryptedGemini) {
         keyToUse = decrypt(encryptedGemini) || '';
       }

       if (!keyToUse) {
         keyToUse = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
       }

       if (!keyToUse) {
         return NextResponse.json({ error: 'Nenhuma API Key do Gemini encontrada ou fornecida.' }, { status: 400 });
       }

       try {
         let modelName = model || 'gemini-3-flash-preview';
         if (modelName === 'gemini-1.5-flash' || modelName === 'gemini-1.5-flash-latest') {
           modelName = 'gemini-3-flash-preview';
         } else if (modelName === 'gemini-1.5-pro' || modelName === 'gemini-1.5-pro-latest') {
           modelName = 'gemini-3.1-pro-preview';
         } else if (!modelName.includes('-')) {
           modelName = 'gemini-3-flash-preview';
         }

         const ai = new GoogleGenAI({ apiKey: keyToUse });
         const response = await ai.models.generateContent({
             model: modelName,
             contents: "Test connection. Reply 'OK'."
         });
         
         if (response && response.text) {
             return NextResponse.json({ message: 'Conexão com Gemini bem-sucedida! OK' });
         } else {
             throw new Error('Sem resposta do modelo.');
         }
       } catch (err: any) {
         return NextResponse.json({ error: `Falha na conexão Gemini: ${err.message}` }, { status: 400 });
       }
    } else if (provider === 'openai') {
       keyToUse = cleanOpenaiKey;
       
       if (!keyToUse && encryptedOpenai) {
         keyToUse = decrypt(encryptedOpenai) || '';
       }

       if (!keyToUse) {
         keyToUse = process.env.OPENAI_API_KEY || '';
       }

       if (!keyToUse) {
         return NextResponse.json({ error: 'Nenhuma API Key da OpenAI encontrada ou fornecida.' }, { status: 400 });
       }

       try {
         const { default: OpenAI } = await import('openai');
         const openai = new OpenAI({ apiKey: keyToUse });
         
         const response = await openai.chat.completions.create({
            model: model || 'gpt-4o-mini',
            messages: [{ role: 'user', content: "Test connection. Reply 'OK'." }]
         });

         if (response.choices && response.choices.length > 0) {
             return NextResponse.json({ message: 'Conexão com OpenAI bem-sucedida! OK' });
         } else {
             throw new Error('Sem resposta do modelo.');
         }
       } catch (err: any) {
         return NextResponse.json({ error: `Falha na conexão OpenAI: ${err.message}` }, { status: 400 });
       }
    } else {
       return NextResponse.json({ error: 'Provedor não reconhecido.' }, { status: 400 });
    }

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

