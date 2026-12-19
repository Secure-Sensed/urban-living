// Filled in during Phase 3 — Trust layer: verifies an operator's ECDSA P-256
// signature over a canonicalized intake payload against their registered
// signing_public_key before an e-WR is issued. See the architecture plan's §3.
Deno.serve(async () => {
  return new Response(JSON.stringify({ error: "not implemented until Phase 3" }), {
    status: 501,
    headers: { "content-type": "application/json" },
  });
});
