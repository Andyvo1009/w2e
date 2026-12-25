// The voucher each user is saving points for. It is only a reminder on this phone, so the server
// does not know about it. Web forgets it on reload; iOS and Android use reward-goal-store.native.ts.
const goals = new Map<string, string>();

export async function readRewardGoal(userID: string): Promise<string | null> {
  return goals.get(userID) ?? null;
}

export async function writeRewardGoal(userID: string, voucherID: string | null): Promise<void> {
  if (voucherID === null) goals.delete(userID);
  else goals.set(userID, voucherID);
}
