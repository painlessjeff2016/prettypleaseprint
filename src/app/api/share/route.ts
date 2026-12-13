/** If the local worker is not active, do not accept or persist the shared body. */
export function POST() {
  return new Response(null, {
    status: 303,
    headers: { Location: "/upload?shared=unavailable", "Cache-Control": "no-store" },
  });
}
