import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { useTabBarSpace } from '@/components/app-tabs';
import { TextAction } from '@/components/button';
import { Group, Row } from '@/components/group';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';
import { walletStyles } from '@/styles/wallet';

import { HoldNotice, RejectedNotice } from './hold-notice';
import { TransactionRow } from './transaction-row';
import { useWallet, type Wallet, type WalletFeed } from './use-wallet';

const numberFormat = new Intl.NumberFormat('vi-VN');

export function WalletHistory() {
  const feed = useWallet();
  const { state, refreshing, refresh, more, loadMore } = feed;
  const paddingBottom = useTabBarSpace();
  const wallet = state.status === 'ready' ? state.wallet : null;
  const canRefresh = state.status === 'ready' || state.status === 'error';

  return (
    <FlatList
      data={wallet?.transactions ?? []}
      keyExtractor={(transaction) => transaction.id}
      renderItem={({ item }) => <TransactionRow transaction={item} />}
      contentContainerStyle={[screenStyles.content, screenStyles.list, { paddingBottom }]}
      refreshControl={canRefresh
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.accent} colors={[palette.accent]} />
        : undefined}
      // After a failure the reader retries from the footer instead of by scrolling.
      onEndReached={more === 'idle' ? loadMore : undefined}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={<Header feed={feed} />}
      ListFooterComponent={wallet?.cursor ? <Footer more={more} onLoadMore={loadMore} /> : undefined}
    />
  );
}

function Header({ feed: { state, refreshing, refresh } }: { feed: WalletFeed }) {
  const router = useRouter();

  return (
    <View style={screenStyles.listHeader}>
      <ThemedText accessibilityRole="header" type="title">Ví</ThemedText>
      {state.status === 'loading' && <Loading label="Đang tải ví điểm" />}
      {state.status === 'unavailable' && (
        <Message title="Chưa có dữ liệu ví" body="Ví điểm chưa sẵn sàng trong phiên bản này." />
      )}
      {state.status === 'error' && (
        <Message
          alert
          title="Chưa thể tải ví điểm"
          body="Hãy kiểm tra kết nối rồi thử lại."
          action={refreshing ? 'Đang thử lại…' : 'Thử lại'}
          busy={refreshing}
          onPress={refresh}
        />
      )}
      {state.status === 'ready' && <Balance wallet={state.wallet} />}
      {state.status === 'ready' && state.wallet.held !== null && <HoldNotice held={state.wallet.held} />}
      {state.status === 'ready' && state.wallet.rejected > 0 && <RejectedNotice points={state.wallet.rejected} />}
      {state.status === 'ready' && state.stale && (
        <Message
          alert
          title="Chưa thể cập nhật ví điểm"
          body="Đang hiển thị dữ liệu từ lần tải trước."
          action={refreshing ? 'Đang thử lại…' : 'Thử lại'}
          busy={refreshing}
          onPress={refresh}
        />
      )}
      {/* Vouchers load on their own, so they stay reachable when the points do not. */}
      <Group>
        <Row label="Voucher của tôi" onPress={() => router.push('/wallet/my-vouchers')} />
      </Group>
      {state.status === 'ready' && <ThemedText accessibilityRole="header" type="section">Giao dịch gần đây</ThemedText>}
      {state.status === 'ready' && state.wallet.transactions.length === 0 && (
        <Message title="Chưa có giao dịch nào" body={state.wallet.held === null ? 'Điểm từ số bước hợp lệ sẽ xuất hiện ở đây sau khi đồng bộ.' : undefined} />
      )}
    </View>
  );
}

function Balance({ wallet: { balance, today, held } }: { wallet: Wallet }) {
  return (
    <View style={screenStyles.card}>
      <View accessible accessibilityLabel={`Số điểm hiện có: ${numberFormat.format(balance)}`}>
        <ThemedText type="small" style={textStyles.secondary}>Số điểm hiện có</ThemedText>
        <ThemedText type="display" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{numberFormat.format(balance)}</ThemedText>
      </View>
      {/* Today's points can be among those on hold, so they are not shown as earned. */}
      {today !== null && !held && (
        <>
          <View style={screenStyles.divider} />
          <View accessible style={screenStyles.spread}>
            <ThemedText type="small" style={textStyles.secondary}>Hôm nay</ThemedText>
            <ThemedText type="smallBold" style={textStyles.accent}>{`+${numberFormat.format(today)} điểm`}</ThemedText>
          </View>
        </>
      )}
    </View>
  );
}

function Footer({ more, onLoadMore }: { more: WalletFeed['more']; onLoadMore: () => void }) {
  return (
    <View style={walletStyles.footer}>
      {more === 'loading' ? (
        <ActivityIndicator accessibilityLabel="Đang tải thêm giao dịch" color={palette.accent} />
      ) : (
        <>
          {more === 'error' && (
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>Chưa thể tải thêm giao dịch.</ThemedText>
          )}
          <View style={walletStyles.footerAction}>
            <TextAction label={more === 'error' ? 'Thử lại' : 'Xem thêm'} onPress={onLoadMore} />
          </View>
        </>
      )}
    </View>
  );
}
