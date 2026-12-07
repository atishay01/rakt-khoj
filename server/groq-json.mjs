function validPatch(value, properties) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).length !== Object.keys(properties).length) return false;
  return Object.entries(properties).every(([key, rule]) => {
    if (!Object.hasOwn(value, key)) return false;
    const item = value[key];
    const type = item === null ? 'null' : Number.isInteger(item) ? 'integer' : typeof item;
    return [].concat(rule.type).includes(type) && (!rule.enum || rule.enum.includes(item));
  });
}

export async function groqPatch({ model, messages, properties, key, request = fetch, retryDelay = 500 }) {
  const signal = AbortSignal.timeout(25000);
  // One more try for a dropped connection or a Groq server error. Rate limits and timeouts are not retried.
  async function send(options) {
    try {
      const response = await request('https://api.groq.com/openai/v1/chat/completions', options);
      if (response.status < 500) return response;
    } catch (error) {
      if (signal.aborted) throw error;
    }
    await new Promise(done => setTimeout(done, retryDelay));
    return request('https://api.groq.com/openai/v1/chat/completions', options);
  }
  const schema = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
  const jsonInstruction = `Return one JSON object obeying this schema: ${JSON.stringify(schema)}. Include every required key. Use null for fields that did not change.`;
  const fallbackMessages = messages[0]?.role === 'system' ? [
    { ...messages[0], content: `${messages[0].content}\n${jsonInstruction}` }, ...messages.slice(1),
  ] : [{ role: 'system', content: jsonInstruction }, ...messages];
  for (const strict of [true, false]) {
    const response = await send({
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model, temperature: strict ? 0 : 0.2, max_completion_tokens: strict ? 1024 : 1500,
        ...(model.startsWith('openai/gpt-oss-') ? { reasoning_effort: 'low' } : {}),
        messages: strict ? messages : fallbackMessages,
        response_format: strict
          ? { type: 'json_schema', json_schema: { name: 'rakt_khoj_plan', strict: true, schema } }
          : { type: 'json_object' },
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      if (strict && response.status === 400 && body?.error?.code === 'json_validate_failed') continue;
      if (!strict && response.status === 400 && body?.error?.code === 'json_validate_failed') break;
      const error = new Error(response.status === 401 ? 'Groq rejected the key. Check GROQ_API_KEY on the server.'
        : response.status === 429 ? 'Groq is busy or the quota is reached. Please retry shortly.'
        : 'Groq could not complete the request. Please retry.');
      error.status = response.status === 429 ? 429 : 502;
      throw error;
    }
    let patch;
    try { patch = JSON.parse(body?.choices?.[0]?.message?.content); } catch {}
    if (validPatch(patch, properties)) return patch;
  }
  const error = new Error('Groq returned an incomplete interpretation. Your dictation is still here. Send it again or rephrase.');
  error.status = 502;
  throw error;
}
