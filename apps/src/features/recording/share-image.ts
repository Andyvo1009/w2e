import type { HostInstance } from 'react-native';

// Web has no recordings to share. iOS and Android use share-image.native.ts.
export async function shareImage(view: HostInstance): Promise<void> {
  void view;
}

export async function copyImage(view: HostInstance): Promise<void> {
  void view;
}
