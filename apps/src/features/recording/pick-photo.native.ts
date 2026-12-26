import { launchImageLibraryAsync } from 'expo-image-picker';

// Opens the phone's own photo picker, which gives the app only the chosen photo and needs no
// permission. Null when the user closes it.
export async function pickPhoto(): Promise<string | null> {
  // Full quality would hand over the original file, which can be in a format that Android cannot show.
  const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, exif: false });
  return assets?.[0]?.uri ?? null;
}
