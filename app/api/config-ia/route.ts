import { NextResponse } from 'next/server';
import { encrypt, decrypt } from '@/lib/encryption';

export async function POST(req: Request) {
  try {
    const body = await req.json();

    if (body.action === 'encrypt') {
      const encryptedGemini = body.api_key_gemini ? encrypt(body.api_key_gemini) : null;
      const encryptedOpenai = body.api_key_openai ? encrypt(body.api_key_openai) : null;
      return NextResponse.json({
        api_key_gemini: encryptedGemini,
        api_key_openai: encryptedOpenai
      });
    }

    if (body.action === 'decrypt_mask') {
      const decryptedGemini = body.api_key_gemini ? decrypt(body.api_key_gemini) : '';
      const decryptedOpenai = body.api_key_openai ? decrypt(body.api_key_openai) : '';
      return NextResponse.json({
        gemini_mask: decryptedGemini ? `***${decryptedGemini.slice(-4)}` : '',
        openai_mask: decryptedOpenai ? `***${decryptedOpenai.slice(-4)}` : ''
      });
    }

    return NextResponse.json({ error: 'invalid action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
