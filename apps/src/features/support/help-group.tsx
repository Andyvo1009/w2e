import { hasAPI } from '@/api/client';
import { Group, Row } from '@/components/group';

import { emailSupport, supportEmail } from './contact';
import { openLegalPage } from './legal';

// The support contact and public pages in Cá nhân. Each row needs its own build setting.
export function HelpGroup() {
  if (!supportEmail && !hasAPI) return null;
  return (
    <Group title="Trợ giúp">
      {supportEmail && <Row label="Hỗ trợ và góp ý" detail="Gửi email cho Dibo" onPress={() => void emailSupport('Hỗ trợ và góp ý về Dibo')} />}
      {hasAPI && <Row label="Chính sách quyền riêng tư" onPress={() => openLegalPage('privacy')} />}
      {hasAPI && <Row label="Điều khoản sử dụng" onPress={() => openLegalPage('terms')} />}
    </Group>
  );
}
