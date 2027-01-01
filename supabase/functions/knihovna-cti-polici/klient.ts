// Nastavení klienta Supabase na jednom místě: používá ho index.ts i tests/klient.test.mjs.
// Klient vystupuje jako volající uživatel, ne jako service_role.
// Velké A v Authorization je nutné: s malým přidá supabase-js pro auth vlastní hlavičku, odejde „Bearer X, Bearer X“ a getUser odmítne každého.
export const nastaveniKlienta = (authorization: string) => ({
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: authorization } }
});
