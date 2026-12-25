import { Switch, View } from 'react-native';

import { Button, TextAction } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { DataUse } from '@/features/auth/health-consent-form';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import type { UploadConsentFeed } from './use-upload-consent';

// A short description of the choice, for the row that opens the settings.
export function uploadLabel({ consent, uploading, error }: UploadConsentFeed) {
  if (error) return 'Chưa tải được';
  if (consent === null) return 'Đang tải…';
  return uploading ? 'Đang bật' : 'Đang tắt';
}

// What agreeing means. A change here needs a new consent version in api.ts and on the server.
function Terms() {
  return (
    <>
      <DataUse kept title="Gửi đường đi và thời gian lên Dibo" detail="Gồm các vị trí GPS và thời điểm trong buổi tập đã kết thúc." />
      <DataUse kept title="Để sao lưu, xem trên điện thoại khác và kiểm tra hoạt động" detail="Dibo có thể xem lại các buổi tập bất thường. Điểm thưởng vẫn tính theo số bước." />
      <DataUse kept title="Đường đi bị xóa khỏi Dibo sau 90 ngày" detail="Quãng đường và thời gian được giữ đến khi bạn xóa buổi tập." />
      <DataUse title="Không gửi các buổi tập đã kết thúc trước đó" detail="Các buổi đó chỉ được lưu trên điện thoại." />
    </>
  );
}

function Problem({ feed: { error, saving, reload } }: { feed: UploadConsentFeed }) {
  if (error === '') return null;
  return (
    <View>
      <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>
      <TextAction label="Tải lại lựa chọn" disabled={saving} onPress={reload} />
    </View>
  );
}

// Asks once, after a recording is finished.
export function UploadConsentForm({ feed, onDone }: { feed: UploadConsentFeed; onDone: () => void }) {
  const { consent, saving, save } = feed;
  const choose = async (granted: boolean) => {
    if (await save(granted)) onDone();
  };

  return (
    <>
      <Terms />
      <Problem feed={feed} />
      <View style={screenStyles.tight}>
        <Button label="Đồng ý sao lưu" busy={saving} disabled={consent === null} onPress={() => void choose(true)} />
        <Button variant="plain" label="Chỉ lưu trên điện thoại này" disabled={saving || consent === null} onPress={() => void choose(false)} />
      </View>
    </>
  );
}

// Changes the choice later, in Cá nhân.
export function UploadSettings({ feed }: { feed: UploadConsentFeed }) {
  const { consent, uploading, saving, save } = feed;

  return (
    <>
      <Terms />
      <View style={screenStyles.row}>
        <View style={screenStyles.flex}>
          <ThemedText type="headline">Sao lưu buổi tập mới</ThemedText>
          <ThemedText type="small" style={textStyles.secondary}>
            Khi tắt, Dibo không nhận thêm buổi tập mới. Các bản đã sao lưu vẫn được giữ đến khi bạn xóa từng buổi.
          </ThemedText>
        </View>
        <Switch
          accessibilityLabel="Sao lưu buổi tập mới"
          disabled={saving || consent === null}
          value={uploading}
          onValueChange={(on) => void save(on)}
          trackColor={{ true: palette.accent }}
        />
      </View>
      <Problem feed={feed} />
    </>
  );
}
