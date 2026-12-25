// Web has no haptics, so there is nothing to remember. iOS and Android use goal-reached-store.native.ts.

export function claimGoalReached(userID: string, day: string): boolean {
  void userID;
  void day;
  return false;
}

export async function forgetGoalReached(userID: string): Promise<void> {
  void userID;
}
