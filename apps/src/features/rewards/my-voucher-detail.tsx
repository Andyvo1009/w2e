import * as Clipboard from 'expo-clipboard';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';

import { useTabBarSpace } from '@/components/app-tabs';
import { BackButton } from '@/components/back-button';
import { Button } from '@/components/button';
import { Fact } from '@/components/fact';
import { haptics } from '@/components/haptics';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ThemedText } from '@/components/themed-text';
import { TitleBar } from '@/components/title-bar';
import { textStyles } from '@/styles/components';
import { rewardStyles } from '@/styles/rewards';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import type { OwnedVoucher } from './dto';
import { expiryText, formatDate, formatPoints } from './format';
import { useMyVoucher } from './use-my-voucher';
import { Terms } from './voucher-detail';

const copiedFor = 2000;

type Props = { id: string; justRedeemed: boolean; onBack: () => void };

export function MyVoucherDetail({ id, justRedeemed, onBack }: Props) {
  const { state, retry } = useMyVoucher(id);
  const paddingBottom = useTabBarSpace();

  return (
    <ScrollView contentContainerStyle={[screenStyles.content, { paddingBottom }]}>
      {justRedeemed ? <BackButton onPress={onBack} /> : <TitleBar title="Mã ưu đãi" onBack={onBack} />}
      {justRedeemed && <Success />}
      {state.status === 'loading' && <Loading label="Đang tải mã ưu đãi" />}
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

function Success() {
  return (
    <View style={rewardStyles.success}>
      <View style={rewardStyles.successMark}>
        <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={size.icon} tintColor={palette.surface} weight="semibold" />
      </View>
      <ThemedText accessibilityRole="header" type="title" style={textStyles.center}>Đổi quà thành công</ThemedText>
      <ThemedText style={[textStyles.center, textStyles.secondary]}>Voucher đã được lưu trong ví của bạn.</ThemedText>
    </View>
  );
}

function Details({ voucher }: { voucher: OwnedVoucher }) {
  const expired = voucher.status === 'expired';

  return (
    <>
      <CodeCard voucher={voucher} expired={expired} />
      {!expired && (
        <View style={screenStyles.tight}>
          <ThemedText accessibilityRole="header" type="smallBold" style={textStyles.secondary}>Cách dùng</ThemedText>
          <ThemedText>{`1. Đến ${voucher.voucher.partner}.`}</ThemedText>
          <ThemedText>2. Đưa mã này cho nhân viên khi thanh toán.</ThemedText>
          <ThemedText>3. Mã chỉ dùng một lần trước ngày hết hạn.</ThemedText>
        </View>
      )}
      <View>
        <Fact label="Ngày đổi" value={formatDate(voucher.redeemed_at)} />
        <Fact label="Điểm đã dùng" value={formatPoints(voucher.points_price)} />
      </View>
      <Terms text={voucher.voucher.terms} />
    </>
  );
}

function CodeCard({ voucher, expired }: { voucher: OwnedVoucher; expired: boolean }) {
  const { code } = voucher;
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
      haptics.success();
      AccessibilityInfo.announceForAccessibility('Đã sao chép mã ưu đãi');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), copiedFor);
    } catch {
      setFailed(true);
      haptics.failed();
    }
  }

  return (
    <View style={[screenStyles.card, screenStyles.spaced]}>
      <View>
        <ThemedText type="section">{voucher.voucher.title}</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>{voucher.voucher.partner}</ThemedText>
      </View>
      <View style={screenStyles.divider} />
      <View>
        <ThemedText type="caption" style={textStyles.secondary}>Mã đổi</ThemedText>
        <ThemedText
          selectable
          accessibilityLabel={`Mã ưu đãi ${code.split('').join(' ')}`}
          type="title"
          style={[rewardStyles.code, expired && textStyles.secondary]}>
          {code}
        </ThemedText>
        <ThemedText type="smallBold" style={expired && textStyles.error}>
          {expired ? `${expiryText(voucher)}. Mã có thể không còn được đối tác chấp nhận.` : expiryText(voucher)}
        </ThemedText>
      </View>
      <Button
        variant={expired ? 'secondary' : 'primary'}
        hint="Sao chép mã vào bộ nhớ tạm"
        label={copied ? 'Đã sao chép' : 'Sao chép mã'}
        onPress={() => { void copy(); }}
      />
      {failed && (
        <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
          Chưa thể sao chép. Hãy nhấn giữ mã để sao chép.
        </ThemedText>
      )}
    </View>
  );
}
