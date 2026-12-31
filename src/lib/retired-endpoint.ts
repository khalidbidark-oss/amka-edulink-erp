import { NextResponse } from "next/server";

export const RETIRED_COMMISSION_ERROR =
  "Legacy commission payout system retired. Use 3-Ledger Fixed-Rate & Agent Paid to AMKA.";

/**
 * Returns HTTP 410 Gone for retired legacy commission & payout endpoints.
 */
export function retiredCommissionResponse(): NextResponse {
  return NextResponse.json(
    {
      error: RETIRED_COMMISSION_ERROR,
      code: "ENDPOINT_RETIRED",
    },
    { status: 410, headers: { "Cache-Control": "no-store" } }
  );
}
