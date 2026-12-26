import { setImageAsync } from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { type HostInstance, Platform } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';

// Saves the view as a temporary image and opens the system share sheet.
export async function shareImage(view: HostInstance) {
  const uri = await captureRef(view, { format: 'png', result: 'tmpfile' });
  try {
    await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Chia sẻ buổi tập' });
  } finally {
    // On Android the chosen app can still be reading the image. It is removed the next time the app opens.
    if (Platform.OS === 'ios') releaseCapture(uri);
  }
}

// Copies the view as an image, which keeps its transparent parts when it is pasted on a photo.
export async function copyImage(view: HostInstance) {
  await setImageAsync(await captureRef(view, { format: 'png', result: 'base64' }));
}
