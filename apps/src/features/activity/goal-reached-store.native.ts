import Storage from 'expo-sqlite/kv-store';

const keyOf = (userID: string) => `goal-reached/${userID}`;

// Returns true only the first time for this day.
export function claimGoalReached(userID: string, day: string): boolean {
  if (Storage.getItemSync(keyOf(userID)) === day) return false;
  Storage.setItemSync(keyOf(userID), day);
  return true;
}

export async function forgetGoalReached(userID: string): Promise<void> {
  await Storage.removeItem(keyOf(userID));
}
