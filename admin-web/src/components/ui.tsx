import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'wouter';

import { ApiError, errorText } from '../api/client';
import { Icon, type IconName } from './icon';

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Dibo`;
  }, [title]);
}

/** Announces the outcome of an action. It stays mounted so screen readers notice the text. */
export function Notice({ children }: { children?: ReactNode }) {
  return <div role="status">{children ? <p className="notice">{children}</p> : null}</div>;
}

export function ErrorText({ id, children }: { id?: string; children?: ReactNode }) {
  return children ? (
    <p className="error" id={id} role="alert">
      {children}
    </p>
  ) : null;
}

/** Leads back to the list that a page belongs to. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="back" href={href}>
      <Icon name="back" />
      {children}
    </Link>
  );
}

/** Takes the place of a list that has nothing to show. */
export function Empty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="empty">
      <span className="badge">
        <Icon name={icon} />
      </span>
      <p>{children}</p>
    </div>
  );
}

/** The first letter of a name, as on the app's profile screen. */
export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" aria-hidden="true">
      {[...name.trim()][0] ?? '?'}
    </span>
  );
}

/** What an input needs to be tied to its label, hint and error. */
export interface ControlProps {
  id: string;
  name: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

interface FieldProps {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: (control: ControlProps) => ReactNode;
}

export function Field({ name, label, hint, error, children }: FieldProps) {
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ');
  return (
    <div>
      <label htmlFor={name}>{label}</label>
      {children({ id: name, name, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy || undefined })}
      {hint ? (
        <p className="muted" id={`${name}-hint`}>
          {hint}
        </p>
      ) : null}
      <ErrorText id={`${name}-error`}>{error}</ErrorText>
    </div>
  );
}

interface Column {
  label: string;
  number?: boolean;
}

export function Table({ columns, children }: { columns: Column[]; children: ReactNode }) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            {columns.map(({ label, number }) => (
              <th key={label} scope="col" className={number ? 'number' : undefined}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** The page in the address, or the first one when it makes no sense. */
export function readPage(text: string | null): number {
  const page = Number(text);
  return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1;
}

/** Links to the pages of a list before and after this one. */
export function Pages({ path, page, next }: { path: string; page: number; next: number | null }) {
  return page > 1 || next ? (
    <nav className="pages" aria-label="Phân trang">
      {page > 1 ? <Link href={`${path}?page=${page - 1}`}>Trang trước</Link> : null}
      {next ? <Link href={`${path}?page=${next}`}>Trang sau</Link> : null}
    </nav>
  ) : null;
}

export function NotFound() {
  useTitle('Không tìm thấy');
  return (
    <>
      <h1>Không tìm thấy</h1>
      <p>Không tìm thấy trang này.</p>
      <p>
        <Link href="/campaigns">Về danh sách chiến dịch</Link>
      </p>
    </>
  );
}

/** Shows a query's data, or why there is none yet. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const retry = (
    <button type="button" className="secondary" onClick={() => void query.refetch()} disabled={query.isFetching}>
      Thử lại
    </button>
  );
  if (query.data !== undefined) {
    return (
      <>
        {query.isError ? (
          <div className="stale" role="alert">
            <p>Chưa tải được dữ liệu mới nhất. {errorText(query.error)}</p>
            {retry}
          </div>
        ) : null}
        {children(query.data)}
      </>
    );
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFound />;
    return (
      <div>
        <ErrorText>Không tải được dữ liệu. {errorText(query.error)}</ErrorText>
        {retry}
      </div>
    );
  }
  return (
    <p className="muted" role="status">
      Đang tải…
    </p>
  );
}
