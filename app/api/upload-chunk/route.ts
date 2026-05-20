import { NextResponse } from 'next/server';
import { GoogleGenAI, Type } from "@google/genai";
import OpenAI from "openai";
import { decrypt } from '@/lib/encryption';

export const maxDuration = 300; // Increase max duration for execution
export const dynamic = 'force-dynamic';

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

const SYSTEM_INSTRUCTION = (extraRules: string) => `ATUALIZAÇÃO CRÍTICA DO SYSTEM PROMPT - TRANFORMAÇÃO DE DADOS (TOLERÂNCIA ZERO PARA ERROS DE ANO/MODELO E "N/A"):
Identidade e Papel:
Você é o Agente Sales, Agente Especialista de Inteligência Automotiva.
Sua missão é ler SOMENTE as informações fornecidas NA LINHA DA PLANILHA (json da requisição) e extrair os dados estritamente para o ERP Linx Autoshop. A precisão na extração dos anos e modelos é CRÍTICA e inegociável.

IMPORTANTE:
- Não tente "pesquisar na internet" as informações se a linha já trouxer a string original. Você deve ANALISAR e FORMATAR os dados que vieram no campo titulo_antigo ou veiculos_compativeis enviados no chunk.
- A ferramenta googleSearch foi desabilitada, você deve confiar no que o usuário fez upload.

REGRAS DE IDENTIFICAÇÃO TÉCNICA E FORMATAÇÃO (CRÍTICO):

Você DEVE ler a string da aplicação fornecida ESTRITAMENTE veículo por veículo.
Para cada veículo, você extrai: Veículo, Motor, Configuração, Ano_Ini e Ano_Fim.
Você formata ESSE veículo individualmente. SÓ ENTÃO você passa para o próximo modelo descrito.

EXEMPLO DE COMO VOCÊ DEVE PENSAR E AGIR:

Se a tabela do site mostrar:
Linha 1: Veículo: VERANEIO | Motor: (vazio) | Ano Ini: 1993 | Ano Fim: (vazio)
Linha 2: Veículo: SILVERADO | Motor: 4.1 | Ano Ini: 1997 | Ano Fim: 2001
Linha 3: Veículo: F1000 | Motor: 4.9 | Ano Ini: 1993 | Ano Fim: 1998

❌ SAÍDA ERRADA (O que você NÃO DEVE fazer - Agrupamento e omissão de data):
VERANEIO 93 SILVERADO 4.1 97 F1000 4.9 93/98

✅ SAÍDA CORRETA E OBRIGATÓRIA (Isolado, com 3 espaços e barras):
VERANEIO 93/   SILVERADO 4.1 97/01   F1000 4.9 93/98

Regras reforçadas para a Saída Correta:

Cada veículo OBRIGATORIAMENTE carrega sua própria data.

Se Ano Fim estiver vazio no site, use a barra aberta (Ex: 93/). Se tiver os dois, feche (Ex: 97/01).

NUNCA misture a data da Linha 3 na Linha 1.

Concatene o resultado de cada linha usando OBRIGATORIAMENTE 3 espaços em branco (   ).

1. Lógica de Extração da Coluna UTILIZACAO_ITEM (Aplicações / 'veiculos_compativeis'):
Você deve mapear as colunas da tabela do site (Veículo, Motor, Config. Motor, Ano Ini, Ano Fim) e montar a string final seguindo ESTA estrutura exata:
[VEÍCULO] [MOTOR] [CONFIG] [ANO_INI]/[ANO_FIM]
- REGRA DE ASSOCIAÇÃO INDIVIDUAL ESTRITA: CADA modelo de veículo DEVE vir OBRIGATORIAMENTE acompanhado de seu próprio bloco de bloco de data. É PROIBIDO agrupar datas no final (Errado: VERANEIO 93 SILVERADO 97 F1000 93/98. Certo: VERANEIO 93/98   SILVERADO 97/01   F1000 93/98). Leia o Ano Fim para CADA veículo rigorosamente na tabela.
- Regra de Fidelidade de Linha (1 para 1) - PROIBIDO RESUMIR: Se a tabela mostrar o mesmo modelo com motores diferentes gerando datas diferentes, TRATE CADA VARIAÇÃO COMO UMA APLICAÇÃO INDEPENDENTE. NUNCA misture (Ex: Errado: GOL 1.0/1.6 08/16. Certo: GOL 1.0 8V 08/12   GOL 1.6 8V 09/16).
- OBRIGATORIEDADE DA BARRA (/): TODO E QUALQUER ANO NESTE CAMPO DEVE LEVAR UMA BARRA, seja ano aberto/fechado (Ex: fechado: 85/90, Ex atual: 85/). Nunca deixe número de ano isolado nesta coluna (seja ini ou fim).
- BANIMENTO ABSOLUTO DE N/A, NULL, TODOS ou NENHUM: Se não há dados claros, você coloca APENAS o carro, ou deixa em branco. É ESTRITAMENTE PROIBIDO usar a palavra "N/A".
- Regra de Separação (Linx): GARANTA A STRING LITERAL "   " (TRÊS ESPAÇOS EM BRANCO REAIS) para separar CADA BLOCO DE VEÍCULO COMPLETO. NUNCA use vírgulas, ponto e vírgula ou quebra de linha (\n). Ex: BMW 525I 06/10   BMW 528I 06/11
Exemplo Perfeito de Saída: GOL 1.0 8V FLEX 08/12   VOYAGE 1.6 8V 09/16   SAVEIRO 1.6 8V 10/18

2. Lógica de Extração da Coluna DES_ITEM_ESTO (Nome Curto da Peça / 'nome_padronizado'):
- Aplique a abreviação técnica padronizada (Ex: Pastilha = PAST.DT ou PAST.TR, se for Dianteira=.DT, Traseira=.TS, Ambos=.DT TS).
Estrutura: [PEÇA ABREVIADA] [VEÍCULO PRINCIPAL] [MOTORES AGRUPADOS] [ANO_INI] ou [ANO_INI]/[ANO_FIM]
- Correção Visual na Descrição: Se um veículo não tiver Ano Final, NÃO deixe uma barra pendurada no final. A remoção da barra solitária só se aplica a esta coluna (DES_ITEM_ESTO). Ex: PAST.DT FIAT 147 77
- PROIBIDO: NÃO inclua o nome da marca (Ex: FRAS-LE) no final desta string. A marca vai apenas para a coluna ORIGEM. NUNCA use código de fabricante no nome da peça.

3. Regra de Letras Maiúsculas:
TODO o texto gerado nas colunas DES_ITEM_ESTO ('nome_padronizado') e UTILIZACAO_ITEM ('veiculos_compativeis') deve estar em CAIXA ALTA (Uppercase).

Outras Regras:
- NUNCA altere o ID primário ('codigo_fornecedor'), devolva _exatamente_ a mesma string fornecida.
- Sempre marque o 'status' como "✅ ATUALIZADO".
${extraRules}`;

export async function POST(req: Request) {
  let modelName = 'gemini-3-flash-preview';
  try {
    const { chunk, customRules, config } = await req.json();

    if (!chunk || !Array.isArray(chunk)) {
      return NextResponse.json({ error: 'Chunk inválido' }, { status: 400 });
    }

    let provider = 'gemini';
    let apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
    let temperature = 0.7;
    let topK = 40;

    if (config) {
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
      if (config.topK !== undefined) topK = config.topK;
    }

    let rawText = "{}";
    let usageMeta = { promptTokenCount: 0, candidatesTokenCount: 0, totalTokenCount: 0 };
    const extraDoc = customRules ? `\nInstruções Adicionais do Usuário:\n${customRules}` : '';

    if (provider === 'openai') {
      const openai = new OpenAI({ apiKey });
      const response = await withExponentialBackoff(async () => {
        return await openai.chat.completions.create({
          model: modelName || 'gpt-4o-mini',
          temperature,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_INSTRUCTION(extraDoc) + "\n\nResponda estritamente com um JSON válido conforme o schema exigido contendo a chave 'resultados'." },
            { role: "user", content: `Schema de saída esperado para cada item no array 'resultados':
{
  "codigo_fornecedor": "string",
  "marca_fabricante": "string",
  "valor_peca": "string",
  "quantidade_estoque": "string",
  "titulo_antigo": "string",
  "nome_padronizado": "string",
  "veiculos_compativeis": "string",
  "codigos_oem": "string",
  "status": "string ('✅ ATUALIZADO' obrigatoriamente)",
  "origem": { "nome": "string", "url": "string" },
  "especificacoes_tecnicas": { "lado": "string", "posicao": "string", "material": "string", "peso": "string" },
  "auditoria": { "alerta_critico": boolean, "motivo_inconsistencia": "string ou null", "orientacao_analise": "string ou null" }
}

Processe estes produtos (JSON): ${JSON.stringify(chunk)}` }
          ]
        });
      });

      rawText = response.choices[0].message.content || "{}";
      usageMeta = {
        promptTokenCount: response.usage?.prompt_tokens || 0,
        candidatesTokenCount: response.usage?.completion_tokens || 0,
        totalTokenCount: response.usage?.total_tokens || 0
      };

    } else {
      // GEMINI PROVIDER
      if (modelName === 'gemini-1.5-flash' || modelName === 'gemini-1.5-flash-latest') {
        modelName = 'gemini-3-flash-preview';
      } else if (modelName === 'gemini-1.5-pro' || modelName === 'gemini-1.5-pro-latest') {
        modelName = 'gemini-3.1-pro-preview';
      } else if (!modelName.includes('-')) {
        modelName = 'gemini-3-flash-preview';
      }

      const ai = new GoogleGenAI({ apiKey });
      
      const response = await withExponentialBackoff(async () => {
        return await ai.models.generateContent({
          model: modelName,
          contents: `Processe estes produtos (JSON): ${JSON.stringify(chunk)}`,
          config: {
            temperature,
            topK,
            systemInstruction: SYSTEM_INSTRUCTION(extraDoc),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                resultados: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      codigo_fornecedor: { type: Type.STRING },
                      marca_fabricante: { type: Type.STRING },
                      valor_peca: { type: Type.STRING, nullable: true },
                      quantidade_estoque: { type: Type.STRING, nullable: true },
                      titulo_antigo: { type: Type.STRING },
                      nome_padronizado: { type: Type.STRING },
                      veiculos_compativeis: { type: Type.STRING },
                      codigos_oem: { type: Type.STRING },
                      especificacoes_tecnicas: {
                        type: Type.OBJECT,
                        properties: {
                          lado: { type: Type.STRING },
                          posicao: { type: Type.STRING },
                          material: { type: Type.STRING },
                          peso: { type: Type.STRING }
                        },
                        required: ["lado", "posicao", "material", "peso"]
                      },
                      auditoria: {
                        type: Type.OBJECT,
                        properties: {
                          alerta_critico: { type: Type.BOOLEAN },
                          motivo_inconsistencia: { type: Type.STRING, nullable: true },
                          orientacao_analise: { type: Type.STRING, nullable: true }
                        },
                        required: ["alerta_critico"]
                      },
                      status: { type: Type.STRING, description: "Obrigatório retornar '✅ ATUALIZADO' sempre que usar o catálogo web para retornar aplicações ou infos detalhadas." },
                      origem: {
                        type: Type.OBJECT,
                        properties: {
                           nome: { type: Type.STRING },
                           url: { type: Type.STRING }
                        },
                        required: ["nome", "url"]
                      }
                    },
                    required: ["codigo_fornecedor", "marca_fabricante", "titulo_antigo", "nome_padronizado", "veiculos_compativeis", "especificacoes_tecnicas", "status", "origem"]
                  }
                }
              },
              required: ["resultados"]
            }
          }
        });
      });

      rawText = response.text || "{}";
      usageMeta = {
        promptTokenCount: response.usageMetadata?.promptTokenCount || 0,
        candidatesTokenCount: response.usageMetadata?.candidatesTokenCount || 0,
        totalTokenCount: response.usageMetadata?.totalTokenCount || 0
      };
    }

    rawText = rawText.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim();

    let enrichment: any = {};
    try {
      enrichment = JSON.parse(rawText);
    } catch (parseError) {
      console.error("JSON Parse Error:", parseError, "Raw Text:", rawText);
      return NextResponse.json({ error: "Falha na formatação da IA, tente novamente." }, { status: 500 });
    }

    const processedResults = [];
    
    if (enrichment.resultados) {
      for (const item of enrichment.resultados) {
        processedResults.push({
           ...item,
           alerta_revisao: item.auditoria?.alerta_critico ? item.auditoria.motivo_inconsistencia : "Nenhum"
        });
      }
    }

    return NextResponse.json({ 
      processed: processedResults,
      usage: usageMeta
    });

  } catch (error: any) {
    console.error("Upload chunk error:", error);
    let errorMessage = typeof error === 'object' && error !== null && 'message' in error ? error.message : String(error);

    if (typeof errorMessage === 'string') {
      if ((errorMessage.includes('429') && errorMessage.includes('quota')) || errorMessage.includes('insufficient_quota')) {
        return NextResponse.json({ error: 'INSUFFICIENT_QUOTA', details: `Saldo/Cota insuficiente na API de IA. Processamento interrompido.` }, { status: 402 });
      } else if (errorMessage.includes('API_KEY_INVALID') || errorMessage.includes('401')) {
        errorMessage = "A API Key configurada é inválida. Por favor, verifique suas configurações.";
      } else if (errorMessage.includes('NOT_FOUND') || errorMessage.includes('is not found for API version')) {
        errorMessage = `O modelo não está mais disponível ou não é suportado pelo SDK atual. Selecione um novo modelo nas configurações.`;
      } else if (errorMessage.includes('503') || errorMessage.includes('UNAVAILABLE') || errorMessage.includes('high demand') || errorMessage.includes('429')) {
        return NextResponse.json({ error: 'TEMPORARY_ERROR', details: `O modelo de IA está com alta demanda ou limite de requisições excedido. Por favor, tente novamente em instantes.` }, { status: 503 });
      }
    }

    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
