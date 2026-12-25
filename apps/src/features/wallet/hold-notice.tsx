import { Message } from '@/components/message';
import { emailSupport, supportEmail } from '@/features/support/contact';

const numberFormat = new Intl.NumberFormat('vi-VN');

// Says that new points are not reaching the wallet. It never promises that they will.
export function HoldNotice({ held }: { held: number }) {
  return (
    <Message
      title={held > 0 ? `${numberFormat.format(held)} điểm đang được tạm giữ` : 'Điểm mới đang được tạm giữ'}
      body="Chúng tôi đang kiểm tra hoạt động của bạn. Điểm mới chưa được cộng vào ví. Bạn vẫn dùng được số điểm hiện có."
      action={supportEmail ? 'Yêu cầu xem lại' : undefined}
      secondary
      onPress={() => void emailSupport('Yêu cầu xem lại điểm đang tạm giữ')}
    />
  );
}
