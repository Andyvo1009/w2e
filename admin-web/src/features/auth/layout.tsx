import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';

import icon from '../../assets/dibo-icon.svg';
import { Icon, type IconName } from '../../components/icon';
import { Avatar, ErrorText, Loaded } from '../../components/ui';
import { useLogout, useOperator } from './api';

const pages = [
  { path: '/campaigns', label: 'Chiến dịch' },
  { path: '/partners', label: 'Đối tác' },
  { path: '/challenges', label: 'Thử thách' },
  { path: '/users', label: 'Người dùng' },
  { path: '/holds', label: 'Duyệt điểm' },
  { path: '/analytics', label: 'Báo cáo' },
];

const icons: Record<string, IconName> = {
  '/campaigns': 'gift',
  '/partners': 'store',
  '/challenges': 'trophy',
  '/users': 'person',
  '/analytics': 'chart',
};

/** The frame around every page, shown once the API confirms the session. */
export function Layout({ onSignedOut, children }: { onSignedOut: () => void; children: ReactNode }) {
  const operator = useOperator();
  const logout = useLogout();
  const [path] = useLocation();
  const main = useRef<HTMLElement>(null);

  // Following a link moves the keyboard to the new page, as loading one would.
  const shown = useRef(path);
  useEffect(() => {
    if (shown.current === path) return;
    shown.current = path;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [path]);

  return (
    <div className="shell">
      {operator.data ? (
        <header className="bar">
          <strong className="brand">
            <img src={icon} alt="" width="36" height="36" />
            Dibo
          </strong>
          <nav aria-label="Trang quản trị">
            {pages.map((page) => (
              <Link key={page.path} href={page.path} aria-current={isWithin(path, page.path) ? 'page' : undefined}>
                <Icon name={icons[page.path] ?? 'flag'} />
                {page.label}
              </Link>
            ))}
          </nav>
          <div className="account">
            <Avatar name={operator.data.email} />
            <span className="who">{operator.data.email || 'Nhân viên vận hành'}</span>
            <button
              type="button"
              className="secondary"
              disabled={logout.isPending}
              onClick={() => logout.mutate(undefined, { onSuccess: onSignedOut })}
            >
              Đăng xuất
            </button>
          </div>
        </header>
      ) : null}
      <main ref={main} tabIndex={-1}>
        <ErrorText>{logout.isError ? 'Chưa đăng xuất được. Hãy thử lại.' : null}</ErrorText>
        <Loaded query={operator}>{() => children}</Loaded>
      </main>
    </div>
  );
}

const isWithin = (path: string, section: string) => path === section || path.startsWith(`${section}/`);
