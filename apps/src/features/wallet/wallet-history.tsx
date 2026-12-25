import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';
import { walletStyles } from '@/styles/wallet';

import { TransactionRow } from './transaction-row';
import { useWallet, type WalletFeed } from './use-wallet';

const numberFormat = new Intl.NumberFormat('vi-VN');

export function WalletHistory() {
  const feed = useWallet();
  const { state, refreshing, refresh, more, loadMore } = feed;
  const wallet = state.status === 'ready' ? state.wallet : null;
  const canRefresh = state.status === 'ready' || state.status === 'error';

  return (
    <FlatList
      data={wallet?.transactions ?? []}
      keyExtractor={(transaction) => transaction.id}
      renderItem={({ item }) => <TransactionRow transaction={item} />}
      contentContainerStyle={[screenStyles.content, screenStyles.list]}
      refreshControl={canRefresh
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.forest} />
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
  return (
    <View style={screenStyles.listHeader}>
      <ThemedText accessibilityRole="header" type="title">Ví điểm</ThemedText>
      {state.status === 'loading' && (
        <View style={[screenStyles.card, screenStyles.loadingCard]}>
          <ActivityIndicator accessibilityLabel="Đang tải ví điểm" color={palette.forest} />
        </View>
      )}
      {state.status === 'unavailable' && (
        <Message title="Chưa có dữ liệu ví" body="Ví điểm chưa sẵn sàng trong phiên bản này." />
      )}
      {state.status === 'error' && (
        <Message
          alert
          title="Chưa thể tải ví điểm"
          body="Hãy kiểm tra kết nối rồi thử lại."
          busy={refreshing}
          onRetry={refresh}
        />
      )}
      {state.status === 'ready' && (
        <>
          <View accessible style={[screenStyles.card, screenStyles.forest]}>
            <ThemedText type="small" style={textStyles.onForestMuted}>Số dư hiện tại</ThemedText>
            <ThemedText type="display" numberOfLines={1} adjustsFontSizeToFit style={textStyles.onForest}>
              {numberFormat.format(state.wallet.balance)}
            </ThemedText>
            <ThemedText style={textStyles.onForestMuted}>điểm</ThemedText>
          </View>
          {state.stale && (
            <Message
              alert
              title="Chưa thể cập nhật ví điểm"
              body="Đang hiển thị dữ liệu từ lần tải trước."
              busy={refreshing}
              onRetry={refresh}
            />
          )}
          <ThemedText accessibilityRole="header" type="emphasis">Lịch sử điểm</ThemedText>
          {state.wallet.transactions.length === 0 && (
            <Message
              title="Chưa có giao dịch nào"
              body="Điểm từ số bước hợp lệ sẽ xuất hiện ở đây sau khi đồng bộ."
            />
          )}
        </>
      )}
    </View>
  );
}

function Footer({ more, onLoadMore }: { more: WalletFeed['more']; onLoadMore: () => void }) {
  return (
    <View style={walletStyles.footer}>
      {more === 'loading' ? (
        <ActivityIndicator accessibilityLabel="Đang tải thêm giao dịch" color={palette.forest} />
      ) : (
        <>
          {more === 'error' && (
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>Chưa thể tải thêm giao dịch.</ThemedText>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={onLoadMore}
            style={({ pressed }) => [controlStyles.textAction, walletStyles.footerAction, pressed && controlStyles.pressed]}>
            <ThemedText type="smallBold">{more === 'error' ? 'Thử lại' : 'Xem thêm'}</ThemedText>
          </Pressable>
        </>
      )}
    </View>
  );
}

type MessageProps = { title: string; body: string; alert?: boolean; busy?: boolean; onRetry?: () => void };

function Message({ title, body, alert = false, busy = false, onRetry }: MessageProps) {
  return (
    <View style={[screenStyles.card, screenStyles.spaced]}>
      <ThemedText accessibilityRole={alert ? 'alert' : undefined} style={alert && textStyles.error}>{title}</ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>{body}</ThemedText>
      {onRetry && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          onPress={onRetry}
          style={({ pressed }) => [controlStyles.button, controlStyles.primary, busy && controlStyles.disabled, pressed && controlStyles.pressed]}>
          <ThemedText type="smallBold" style={controlStyles.buttonText}>{busy ? 'Đang thử lại…' : 'Thử lại'}</ThemedText>
        </Pressable>
      )}
    </View>
  );
}
