import * as Clipboard from 'expo-clipboard';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import type { OwnedVoucher } from './api';
import { expiryText, formatDate, formatPoints } from './format';
import { Message } from './message';
import { rewardStyles } from './styles';
import { useMyVoucher } from './use-my-voucher';
import { VoucherImage } from './voucher-image';

const copiedFor = 2000;

export function MyVoucherDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { state, retry } = useMyVoucher(id);

  return (
    <ScrollView contentContainerStyle={screenStyles.content}>
      <View style={rewardStyles.titleBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={onBack}
          style={({ pressed }) => [controlStyles.back, pressed && controlStyles.pressed]}>
          <SymbolView
            name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
            size={size.tabIcon}
            tintColor={palette.forest}
          />
        </Pressable>
        <ThemedText accessibilityRole="header" type="emphasis" style={rewardStyles.titleBarText}>Mã ưu đãi</ThemedText>
      </View>
      {state.status === 'loading' && (
        <View style={rewardStyles.centered}>
          <ActivityIndicator accessibilityLabel="Đang tải mã ưu đãi" color={palette.forest} />
        </View>
      )}
      {state.status === 'error' && (
        <Message alert title="Chưa thể tải mã ưu đãi" body="Hãy kiểm tra kết nối rồi thử lại." action="Thử lại" onPress={retry} />
      )}
      {state.status === 'gone' && (
        <Message title="Không tìm thấy ưu đãi" body="Ưu đãi này không có trong tài khoản của bạn." action="Quay lại" onPress={onBack} />
      )}
      {state.status === 'ready' && <Details voucher={state.voucher} />}
    </ScrollView>
  );
}

function Details({ voucher }: { voucher: OwnedVoucher }) {
  const expired = voucher.status === 'expired';

  return (
    <>
      <VoucherImage voucher={voucher.voucher} style={[rewardStyles.detailImage, expired && rewardStyles.expired]} />
      <View>
        <ThemedText type="title">{voucher.voucher.title}</ThemedText>
        <ThemedText type="smallBold">{voucher.voucher.partner}</ThemedText>
      </View>
      <CodeCard code={voucher.code} expired={expired} expiry={expiryText(voucher)} />
      <View>
        <Fact label="Ngày đổi" value={formatDate(voucher.redeemed_at)} />
        <Fact label="Hạn sử dụng" value={formatDate(voucher.expires_at)} />
        <Fact label="Điểm đã dùng" value={formatPoints(voucher.points_price)} />
      </View>
      <View>
        <ThemedText accessibilityRole="header" type="caption" style={[textStyles.secondary, rewardStyles.eyebrow]}>ĐIỀU KIỆN</ThemedText>
        <ThemedText type="small">{voucher.voucher.terms}</ThemedText>
      </View>
    </>
  );
}

function CodeCard({ code, expired, expiry }: { code: string; expired: boolean; expiry: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      await Clipboard.setStringAsync(code);
      setFailed(false);
      setCopied(true);
      AccessibilityInfo.announceForAccessibility('Đã sao chép mã ưu đãi');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), copiedFor);
    } catch {
      setFailed(true);
    }
  }

  return (
    <View style={[screenStyles.card, rewardStyles.codeCard]}>
      <ThemedText type="caption" style={[textStyles.secondary, rewardStyles.eyebrow]}>MÃ ƯU ĐÃI</ThemedText>
      <ThemedText
        selectable
        accessibilityLabel={`Mã ưu đãi ${code.split('').join(' ')}`}
        style={[rewardStyles.code, expired && textStyles.secondary]}>
        {code}
      </ThemedText>
      <ThemedText type="small" style={expired ? textStyles.error : textStyles.secondary}>
        {expired ? `${expiry}. Mã có thể không còn được đối tác chấp nhận.` : `${expiry}. Đưa mã này cho đối tác khi thanh toán.`}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Sao chép mã vào bộ nhớ tạm"
        onPress={() => { void copy(); }}
        style={({ pressed }) => [controlStyles.button, expired ? controlStyles.secondary : controlStyles.primary, pressed && controlStyles.pressed]}>
        <ThemedText type="smallBold" style={controlStyles.buttonText}>{copied ? 'Đã sao chép' : 'Sao chép mã'}</ThemedText>
      </Pressable>
      {failed && (
        <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
          Chưa thể sao chép. Hãy nhấn giữ mã để sao chép.
        </ThemedText>
      )}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible style={rewardStyles.fact}>
      <ThemedText style={textStyles.secondary}>{label}</ThemedText>
      <ThemedText style={rewardStyles.factValue}>{value}</ThemedText>
    </View>
  );
}
