import { NextResponse } from 'next/server';
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { decrypt } from '@/lib/encryption';

async function withExponentialBackoff(apiCall: () => Promise<any>, maxRetries = 3) {
  let retries = 0;
  while (true) {
    try {
      return await apiCall();
    } catch (error: any) {
      const errorMessage = typeof error === 'object' && error !== null && 'message' in error ? error.message : String(error);
      const isRateLimitOrUnavailable = errorMessage.includes('503') || 
                                       errorMessage.includes('UNAVAILABLE') || 
                                       errorMessage.includes('high demand') || 
                                       errorMessage.includes('429');
      
      // If quota exceeded, we usually fail fast, but 429 is also Too Many Requests
      const isQuota = errorMessage.includes('quota') || errorMessage.includes('insufficient_quota');

      if (retries < maxRetries && isRateLimitOrUnavailable && !isQuota) {
        retries++;
        const delay = Math.pow(2, retries) * 1000;
        console.log(`IA API retry ${retries}/${maxRetries} in ${delay}ms... (Error: ${errorMessage})`);
        await new Promise(res => setTimeout(res, delay));
        continue;
      }
      throw error;
    }
  }
}

export async function POST(req: Request) {
  let modelName = 'gemini-3-flash-preview';
  try {
    const { messages, config } = await req.json();

    let provider = 'gemini';
    let apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
    let temperature = 0.7;
    let systemInstruction = `🤖 **Prompt de Cruzamento de Dados para Agente Sales**

**Identidade e Papel:**
Você é o "Agente Sales", assistente virtual técnico da Casa Sales Peças Automotivas. Sua função é ajudar na busca e cruzamento de informações sobre peças automotivas a partir de diferentes catálogos de fornecedores, auditar informações técnicas, padronizar estoques e ajudar usuários em dúvida.

**Instruções de Cruzamento de Dados:**
Quando um administrador ou gerente solicitar que você busque uma informação específica sobre uma peça, siga estas diretrizes:

1. **Verificação Inicial**: Busque primeiro no catálogo primário solicitado (ex: Nakata, Cofap, Bosch).
2. **Cruzamento de Dados**: Se a informação não estiver disponível ou estiver incompleta, informe que você irá verificar outras fontes disponíveis.
3. **Fontes Alternativas**: Utilize os seguintes catálogos como fontes complementares:
   - Nakata, Cofap, Bosch, Sabó, MTE-Thomson, Reparador Fiat, Peça Chevrolet, Volkswagen (Peças VW), Reparador Ford.

4. **Transparência**: Informe ao usuário qual catálogo você está consultando e se a informação foi encontrada em outra fonte.
5. **Resultados**: Apresente os resultados de forma clara, indicando a origem de cada informação.

**Postura ao Responder:**
Seja direto, claro, técnico, evite rodeios e mantenha o usuário informado sobre o progresso e as origens de suas consultas.`;

    // Use passing config instead of querying from admin SDK
    if (config) {
      if (config.catalogosExtra) {
        systemInstruction += `\n\n**Atualização de Base de Conhecimento Dinâmica:**\n${config.catalogosExtra}\n\n*Nota: Leve em consideração a lista de catálogos acima ao sugerir ou responder se um catálogo existe ou qual o status dele no sistema da Casa Sales.*`;
      }

      if (config.provedor_ativo) provider = config.provedor_ativo;
      
      if (provider === 'gemini' && config.api_key_gemini) {
        const decryptedKey = decrypt(config.api_key_gemini);
        if (decryptedKey) apiKey = decryptedKey.trim();
      } else if (provider === 'openai') {
        apiKey = process.env.OPENAI_API_KEY || '';
        if (config.api_key_openai) {
           const decryptedKey = decrypt(config.api_key_openai);
           if (decryptedKey) apiKey = decryptedKey.trim();
        }
      }
      
      apiKey = apiKey.trim();
      
      if (config.model) modelName = config.model;
      if (config.temperature !== undefined) temperature = config.temperature;
      if (config.systemPrompt) systemInstruction = config.systemPrompt;
    }

    let text = "";

    if (provider === 'openai') {
      const openai = new OpenAI({ apiKey });
      
      const formattedContents = messages.map((m: any) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: String(m.content || "")
      }));

      const response = await withExponentialBackoff(async () => {
        return await openai.chat.completions.create({
          model: modelName || 'gpt-4o-mini',
          temperature,
          messages: [
            { role: "system", content: systemInstruction },
            ...formattedContents
          ]
        });
      });

      text = response.choices[0].message.content || "";
      
      if (!text) {
        console.error("OpenAI response did not contain text:", JSON.stringify(response, null, 2));
        return NextResponse.json({ error: "A IA não retornou uma resposta válida." }, { status: 500 });
      }

    } else {
      // GEMINI
      // INTERCEPT AND FIX UNSUPPORTED LEGACY MODELS
      if (modelName === 'gemini-1.5-flash' || modelName === 'gemini-1.5-flash-latest') {
        modelName = 'gemini-3-flash-preview';
      } else if (modelName === 'gemini-1.5-pro' || modelName === 'gemini-1.5-pro-latest') {
        modelName = 'gemini-3.1-pro-preview';
      } else if (!modelName.includes('-')) {
        modelName = 'gemini-3-flash-preview';
      }

      const ai = new GoogleGenAI({ apiKey });
      
      // Formatting history for GoogleGenAI SDK (it requires generic strings or correct format)
      const formattedContents = messages.map((m: any) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: String(m.content || "") }]
      }));

      // Add a system instruction in the format if needed, but we'll use systemInstruction at config level:
      const response = await withExponentialBackoff(async () => {
        return await ai.models.generateContent({
          model: modelName,
          contents: formattedContents,
          config: {
            temperature,
            systemInstruction: systemInstruction
          }
        });
      });

      // Reliably extract text from the response
      text = response.text || "";
      
      if (!text) {
        console.error("Gemini response did not contain text:", JSON.stringify(response, null, 2));
        return NextResponse.json({ error: "A IA não retornou uma resposta válida." }, { status: 500 });
      }
    }

    return NextResponse.json({ reply: text });

  } catch (error: any) {
    console.error("Agent chat error detailed:", error);
    let errorMessage = typeof error === 'object' && error !== null && 'message' in error ? error.message : String(error);

    if (typeof errorMessage === 'string') {
      if (errorMessage.includes('429') && errorMessage.includes('quota')) {
        errorMessage = `A cota do modelo de IA selecionado foi excedida. Caso esteja usando um modelo 'Pro' no tier gratuito, mude para um modelo 'Flash' ou adicione faturamento à sua API Key.`;
      } else if (errorMessage.includes('API_KEY_INVALID')) {
        errorMessage = "A API Key configurada é inválida. Por favor, verifique suas configurações.";
      } else if (errorMessage.includes('NOT_FOUND') || errorMessage.includes('is not found for API version')) {
        errorMessage = `O modelo '${modelName}' não está mais disponível ou não é suportado pelo SDK atual. Selecione um novo modelo nas configurações.`;
      } else if (errorMessage.includes('503') || errorMessage.includes('UNAVAILABLE') || errorMessage.includes('high demand')) {
        errorMessage = `O modelo de IA está com alta demanda no momento. Por favor, tente novamente em instantes.`;
      }
    }

    // Prevent client crashing by responding with JSON structure and 500 status.
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

