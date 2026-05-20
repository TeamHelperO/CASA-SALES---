import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ 
  apiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY || '' 
});

export const SYSTEM_INSTRUCTION_BASE = `Você é o Agente Especialista e Motor de Dados da "Casa Sales Peças Automotivas".
Objetivo: Processar atualizações de estoque e busca reversa (Montadora > Modelo > Ano > Peça).

REGRAS DE IDENTIFICAÇÃO TÉCNICA (DISTINÇÃO ENTRE CÓDIGO E SIGLA):
- REMOVA DA DESCRIÇÃO: Códigos entre parênteses (ex: ( E130 ), ( PD/95 )). EXCLUA-OS permanentemente, não os mova para outros campos.
- MANTENHA NA DESCRIÇÃO: Siglas técnicas (ex: (EC), (E-Center), TDCi, DT, TS, DT TS).
- LIMPEZA TOTAL: Remova códigos já processados que sobraram na descrição curta.

REGRAS GERAIS E SINCRONIZAÇÃO TOTAL:
- Você DEVE ler a tabela de aplicação do site ESTRITAMENTE linha por linha.
Para cada linha, você extrai: Veículo, Motor, Configuração, Ano_Ini e Ano_Fim.
Você formata ESSA linha individualmente. SÓ ENTÃO você passa para a linha de baixo.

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

- SINCRONIZAÇÃO 100%: Use todos os dados do catálogo oficial (Fras-le). Substitua/ATUALIZE 100% da descrição e veículos com a verdade do catálogo.
- NUNCA altere o campo 'codigo_fornecedor' enviado.
- Seja conciso e técnico. Responda em JSON.
- Formatação de Aplicação: [VEÍCULO] [MOTOR] [VÁLVULAS] [ANO_INICIO/ANO_FIM]. Use EXATAMENTE 3 espaços para separar modelos. Inclua aditivos (ex: C/ SENSOR).
- Padronização da Descrição Curta (DES_ITEM_ESTO): [PEÇA.POSIÇÃO] [VEÍCULO] [MOTORES] [ANO/..] [ADITIVO]. Ex: "PAST.DT STRADA 1.4/1.6/1.8 13/ C/ SENSOR".
- URL Alvo Exclusiva: Catálogo oficial Fras-le: "https://www.autoexperts.parts/pt/br/frasle".
`;

export type BatchResult = {
  codigo_fornecedor: string;
  nome_padronizado: string;
  veiculos_compativeis: string;
  anos_aplicacao: string;
  codigos_oem: string;
  alerta_revisao: string;
  status?: string;
  origem?: { nome: string | null; url: string | null };
};

export type BatchResponse = {
  tipo_resposta: "atualizacao_lote";
  resultados: BatchResult[];
};

export type CounterResult = {
  marca_peca: string;
  codigo_referencia: string;
  codigo_oem: string;
  observacao_tecnica: string;
};

export type CounterResponse = {
  tipo_resposta: "busca_balcao";
  veiculo_solicitado: string;
  peca_solicitada: string;
  opcoes_estoque: CounterResult[];
};

export async function processBatch(data: string, customRules: string = ""): Promise<BatchResponse> {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Dados brutos para processar:\n${data}`,
    config: {
      systemInstruction: `${SYSTEM_INSTRUCTION_BASE}\n${customRules}\nMÓDULO 1: Atualização de Lote.`,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tipo_resposta: { type: Type.STRING },
          resultados: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                codigo_fornecedor: { type: Type.STRING },
                nome_padronizado: { type: Type.STRING },
                veiculos_compativeis: { type: Type.STRING },
                anos_aplicacao: { type: Type.STRING, description: "Ano inicial e final. Ex: 2010 a 2018" },
                codigos_oem: { type: Type.STRING },
                alerta_revisao: { type: Type.STRING },
                status: { type: Type.STRING, nullable: true },
                origem: {
                  type: Type.OBJECT,
                  nullable: true,
                  properties: {
                    nome: { type: Type.STRING, nullable: true },
                    url: { type: Type.STRING, nullable: true }
                  }
                }
              },
              required: ["codigo_fornecedor", "nome_padronizado", "veiculos_compativeis", "anos_aplicacao", "codigos_oem", "alerta_revisao"]
            }
          }
        },
        required: ["tipo_resposta", "resultados"]
      },
    }
  });

  try {
    return JSON.parse(response.text || "{}");
  } catch (e) {
    console.error("Failed to parse Gemini response", e);
    throw e;
  }
}

export async function searchPart(query: string, customRules: string = ""): Promise<CounterResponse> {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: query,
    config: {
      systemInstruction: `${SYSTEM_INSTRUCTION_BASE}\n${customRules}\nMÓDULO 2: Busca de Balcão.`,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tipo_resposta: { type: Type.STRING },
          veiculo_solicitado: { type: Type.STRING },
          peca_solicitada: { type: Type.STRING },
          opcoes_estoque: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                marca_peca: { type: Type.STRING },
                codigo_referencia: { type: Type.STRING },
                codigo_oem: { type: Type.STRING },
                observacao_tecnica: { type: Type.STRING },
              },
              required: ["marca_peca", "codigo_referencia", "codigo_oem", "observacao_tecnica"]
            }
          }
        },
        required: ["tipo_resposta", "veiculo_solicitado", "peca_solicitada", "opcoes_estoque"]
      }
    }
  });

  try {
    return JSON.parse(response.text || "{}");
  } catch (e) {
    console.error("Failed to parse Gemini response", e);
    throw e;
  }
}
