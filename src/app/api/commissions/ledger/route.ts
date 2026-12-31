import { retiredCommissionResponse } from "@/lib/retired-endpoint";

export const dynamic = "force-dynamic";

export async function GET() {
  return retiredCommissionResponse();
}

export async function POST() {
  return retiredCommissionResponse();
}
