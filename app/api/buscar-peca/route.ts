import { NextResponse } from 'next/server';
import { GoogleGenAI, Type } from "@google/genai";
import { decrypt } from '@/lib/encryption';

export async function POST(req: Request) {
  let modelName = 'gemini-3-flash-preview';
  try {
    const { marca, modelo, ano, nome_peca, config } = await req.json();
    
    if (!marca || !modelo || !ano || !nome_peca) {
      return NextResponse.json({ error: 'Parâmetros ausentes' }, { status: 400 });
    }

    let apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
    let temperature = 0.7;
    let topK = 40;

    if (config) {
      if (config.api_key_gemini) {
        const decryptedKey = decrypt(config.api_key_gemini);
        if (decryptedKey) apiKey = decryptedKey;
      }
      if (config.model) modelName = config.model;
      if (config.temperature !== undefined) temperature = config.temperature;
      if (config.topK !== undefined) topK = config.topK;
    }

    // INTERCEPT AND FIX UNSUPPORTED LEGACY MODELS
    if (modelName === 'gemini-1.5-flash' || modelName === 'gemini-1.5-flash-latest') {
      modelName = 'gemini-3-flash-preview';
    } else if (modelName === 'gemini-1.5-pro' || modelName === 'gemini-1.5-pro-latest') {
      modelName = 'gemini-3.1-pro-preview';
    } else if (!modelName.includes('-')) {
      modelName = 'gemini-3-flash-preview';
    }

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: modelName,
      contents: `Preciso da peça: ${nome_peca} para ${marca} ${modelo} ${ano}.`,
      config: {
        temperature,
        topK,
        systemInstruction: `Você é o Agente Assistente de Balcão da Casa Sales.
Ação: Identifique qual é o código do fabricante (Nakata, Cofap, Bosch, etc.) e o código OEM exato.`,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            marca_peca: { type: Type.STRING },
            codigo_referencia: { type: Type.STRING },
            codigo_oem: { type: Type.STRING },
            observacao_tecnica: { type: Type.STRING }
          },
          required: ["marca_peca", "codigo_referencia", "codigo_oem", "observacao_tecnica"]
        }
      }
    });

    let rawText = response.text || "{}";
    rawText = rawText.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim();

    let aiData: any = {};
    try {
      aiData = JSON.parse(rawText);
    } catch (parseError) {
      console.error("JSON Parse Error:", parseError, "Raw Text:", rawText);
      return NextResponse.json({ error: "Falha na formatação da IA, tente novamente." }, { status: 500 });
    }

    return NextResponse.json({
      tipo_resposta: "busca_balcao",
      ai_insight: aiData,
      usage: response.usageMetadata
    });

  } catch (error: any) {
    console.error("Search error:", error);
    let errorMessage = error?.message || String(error) || "Erro desconhecido";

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

    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

