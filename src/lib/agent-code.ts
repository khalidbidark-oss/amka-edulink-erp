import type { Prisma } from "@prisma/client";

/**
 * Generates the next unique sequential Agent Code (e.g. AGT-0001, AGT-0002, ...).
 * Inspects existing AGT-XXXX codes across AgentProfile & AgentCollege so codes
 * never collide with legacy or manually entered entries.
 */
export async function generateNextAgentCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const [profiles, links] = await Promise.all([
    tx.agentProfile.findMany({ select: { agentCode: true } }),
    tx.agentCollege.findMany({ select: { agentCode: true } }),
  ]);

  let maxNum = 0;
  const regex = /^AGT-(\d+)$/i;

  for (const row of [...profiles, ...links]) {
    const match = row.agentCode?.match(regex);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }

  return `AGT-${String(maxNum + 1).padStart(4, "0")}`;
}
