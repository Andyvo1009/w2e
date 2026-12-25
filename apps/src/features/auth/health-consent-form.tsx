import { SymbolView } from 'expo-symbols';
import { Platform, View } from 'react-native';

import { Button, TextAction } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { LegalLinks } from '@/features/support/legal';
import { accountStyles } from '@/styles/account';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import type { HealthConsentFeed } from './use-health-consent';

const source = Platform.select({
  ios: { name: 'Apple Health', device: 'iPhone' },
  android: { name: 'Health Connect', device: 'Điện thoại Android' },
  default: { name: 'Thiết bị của bạn', device: 'Trình duyệt' },
});

// A short description of the choice, for the row that opens this form.
export function consentLabel({ consent, sharing, error }: HealthConsentFeed) {
  if (error) return 'Chưa tải được';
  if (consent === null) return 'Đang tải…';
  if (sharing) return 'Đang chia sẻ';
  // The user agreed to an older description of what the steps are used for.
  return consent.status === 'granted' ? 'Cần đồng ý lại' : 'Chưa chia sẻ';
}

type Props = {
  feed: HealthConsentFeed;
  // After the choice is saved; `granted` asks to connect the health app next.
  onSaved: (granted: boolean) => void;
  onClose: () => void;
  // Offers to decide later, which saves nothing, instead of refusing.
  canPostpone?: boolean;
};

export function HealthConsentForm({ feed, onSaved, onClose, canPostpone = false }: Props) {
  const { consent, sharing, error, saving, reload, save } = feed;

  const choose = async (granted: boolean) => {
    if (await save(granted)) onSaved(granted);
  };

  return (
    <>
      <View style={screenStyles.spaced}>
        <ThemedText accessibilityRole="header" type="smallBold" style={textStyles.secondary}>Nguồn dữ liệu sức khỏe</ThemedText>
        <View accessible style={[screenStyles.card, screenStyles.spread]}>
          <View>
            <ThemedText type="headline">{source.name}</ThemedText>
            <ThemedText type="small" style={textStyles.secondary}>{source.device}</ThemedText>
          </View>
          <ThemedText accessibilityLiveRegion="polite" type="small" style={textStyles.secondary}>{saving ? 'Đang lưu…' : consentLabel(feed)}</ThemedText>
        </View>
      </View>
      <DataUse kept title="Đọc số bước đi mỗi ngày" detail="Dùng để tính tiến độ mục tiêu và điểm thưởng." />
      <DataUse title="Không đọc nhịp tim hay giấc ngủ" detail="Ứng dụng không truy cập các dữ liệu này." />
      <DataUse title="Không ghi vào dữ liệu sức khỏe" detail="Ứng dụng chỉ đọc, không chỉnh sửa hồ sơ." />
      <LegalLinks />
      {consent?.status === 'granted' && !sharing && (
        <ThemedText type="small">Nội dung đồng ý đã được cập nhật. Hãy đồng ý lại để tiếp tục đồng bộ số bước.</ThemedText>
      )}
      {error !== '' && (
        <View>
          <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>
          <TextAction label="Tải lại lựa chọn" disabled={saving} onPress={reload} />
        </View>
      )}
      <View style={screenStyles.tight}>
        {sharing
          ? <Button variant="secondary" label="Giữ chia sẻ" disabled={saving} onPress={onClose} />
          : <Button label="Đồng ý và kết nối" busy={saving} disabled={consent === null} onPress={() => void choose(true)} />}
        {consent?.status === 'granted' ? (
          <Button variant="destructive" label="Rút lại đồng ý" disabled={saving} onPress={() => void choose(false)} />
        ) : consent?.status === 'not_set' && !canPostpone ? (
          <Button variant="plain" label="Không đồng ý" disabled={saving} onPress={() => void choose(false)} />
        ) : (
          <Button variant="plain" label="Để sau" disabled={saving} onPress={onClose} />
        )}
      </View>
    </>
  );
}

export function DataUse({ title, detail, kept = false }: { title: string; detail: string; kept?: boolean }) {
  return (
    <View accessible accessibilityLabel={`${title}. ${detail}`} style={accountStyles.promise}>
      <View style={[accountStyles.promiseMark, kept && accountStyles.promiseKept]}>
        <SymbolView
          name={kept ? { ios: 'checkmark', android: 'check', web: 'check' } : { ios: 'xmark', android: 'close', web: 'close' }}
          size={size.smallIcon - 2}
          tintColor={kept ? palette.surface : palette.secondary}
          weight="semibold"
        />
      </View>
      <View style={screenStyles.flex}>
        <ThemedText type="headline">{title}</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>{detail}</ThemedText>
      </View>
    </View>
  );
}
