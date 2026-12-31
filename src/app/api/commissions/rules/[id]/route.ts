import { retiredCommissionResponse } from "@/lib/retired-endpoint";

export const dynamic = "force-dynamic";

export async function PATCH() {
  return retiredCommissionResponse();
}

export async function DELETE() {
  return retiredCommissionResponse();
}
