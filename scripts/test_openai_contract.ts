/**
 * Prueba de contrato de GPT-5.6 Luna.
 * No imprime credenciales, prompts completos ni respuestas clínicas.
 */

function readEnvValue(contents: string, key: string): string {
  const line = contents.split(/\r?\n/).find((entry) => entry.startsWith(`${key}=`));
  return (line?.slice(key.length + 1) ?? '').trim().replace(/^['"]|['"]$/g, '');
}

const env = await Deno.readTextFile('.env');
const apiKey = readEnvValue(env, 'OPENAI_API_KEY');
if (!apiKey) throw new Error('OPENAI_API_KEY no encontrada en .env');

const response = await fetch('https://api.openai.com/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    model: 'gpt-5.6-luna',
    messages: [
      { role: 'system', content: 'Devuelve únicamente un objeto JSON con las claves paciente e items.' },
      { role: 'user', content: 'Paciente de prueba. Realizar profilaxis.' },
    ],
    response_format: { type: 'json_object' },
  }),
});

const data = await response.json();
if (!response.ok) {
  throw new Error(`Luna respondió HTTP ${response.status}: ${data.error?.code ?? 'unknown_error'}`);
}

const content = data.choices?.[0]?.message?.content;
if (typeof content !== 'string' || content.trim().length === 0) {
  throw new Error('Luna devolvió contenido vacío');
}

let parsed: unknown;
try {
  parsed = JSON.parse(content);
} catch {
  throw new Error('Luna devolvió contenido que no es JSON válido');
}

if (!parsed || typeof parsed !== 'object' || !('paciente' in parsed) || !('items' in parsed)) {
  throw new Error('La respuesta no cumple el contrato mínimo del extractor clínico');
}

console.log(JSON.stringify({
  ok: true,
  model: 'gpt-5.6-luna',
  status: response.status,
  finish_reason: data.choices?.[0]?.finish_reason ?? null,
  content_length: content.length,
}));
