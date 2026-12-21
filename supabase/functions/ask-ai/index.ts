// This function is retired. The app never calls it, and it ran without a sign-in check or a daily limit.
// Use the "ask" function instead.
declare const Deno: { serve(handler: (req: Request) => Response | Promise<Response>): void };

Deno.serve(() =>
  new Response(JSON.stringify({ error: "This endpoint has been retired." }), {
    status: 410,
    headers: { "Content-Type": "application/json" },
  })
);