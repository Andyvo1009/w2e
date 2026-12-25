import Storage from 'expo-sqlite/kv-store';

const keyOf = (userID: string) => `reward-goal/${userID}`;

export function readRewardGoal(userID: string): Promise<string | null> {
  return Storage.getItem(keyOf(userID));
}

export async function writeRewardGoal(userID: string, voucherID: string | null): Promise<void> {
  if (voucherID === null) await Storage.removeItem(keyOf(userID));
  else await Storage.setItem(keyOf(userID), voucherID);
}
