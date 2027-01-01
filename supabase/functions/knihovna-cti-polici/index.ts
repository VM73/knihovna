// Edge Function knihovna-cti-polici: přečte knihy z fotky police. Nasazuje se s verify_jwt = false,
// přihlášení i členství si ověřuje sama (jadro.ts) a databáze je hlídá podruhé. Bez service_role.
// Secret: KNIHOVNA_ANTHROPIC_API_KEY. Potřebuje migraci sql/002_fotka_police.sql.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import { EFFORT, MAX_VYSTUP, MODEL, obsluz, PROMPT, SCHEMA } from './jadro.ts';
import { nastaveniKlienta } from './klient.ts';

const SUPABASE_KEY = 'sb_publishable_6mo7Xg3GQ4GTi9Qu7AAeKw_HKPSXacV'; // veřejný, stejný jako v api.js
const klic = Deno.env.get('KNIHOVNA_ANTHROPIC_API_KEY') || '';
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve((req) => {
  const authorization = req.headers.get('authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, SUPABASE_KEY, nastaveniKlienta(authorization));
  const prace = obsluz(req, {
    klicNastaven: !!klic,
    uzivatel: async () => {
      const { data, error } = await sb.auth.getUser(authorization.replace(/^Bearer /i, ''));
      return data.user ? null : String(error?.code || error?.status || error?.name || 'bez_uzivatele');
    },
    rpc: async (funkce, parametry) => await sb.schema('knihovna').rpc(funkce, parametry),
    ai: (fotka) => new Anthropic({ apiKey: klic, maxRetries: 0, timeout: 120_000 }).messages.create({
      model: MODEL,
      max_tokens: MAX_VYSTUP,
      system: [{ type: 'text', text: PROMPT, cache_control: { type: 'ephemeral' } }],
      output_config: { effort: EFFORT, format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: fotka } },
        { type: 'text', text: 'Přepiš knihy z této fotky.' }
      ] }]
    }),
    log: (zprava) => console.log('[knihovna-cti-polici]', zprava)
  }).catch((e) => {
    console.error('[knihovna-cti-polici]', e?.name);
    return new Response(JSON.stringify({ stav: 'chyba', duvod: 'funkce' }), { status: 500, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' } });
  });
  // Když telefon usne nebo ztratí signál, zaplacené čtení se přesto dokončí a zapíše
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(prace);
  return prace;
});
