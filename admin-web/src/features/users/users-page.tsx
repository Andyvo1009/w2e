import { useEffect, useRef, type FormEvent } from 'react';
import { Link, useSearchParams } from 'wouter';

import { Empty, Loaded, Table, useTitle } from '../../components/ui';
import { formatTime } from '../../format';
import { useUsers } from './api';

const MAX_QUERY = 200;

const columns = [{ label: 'Email' }, { label: 'Tên' }, { label: 'Vai trò' }, { label: 'Ngày tham gia' }];

export function UsersPage() {
  useTitle('Người dùng');
  const [params, setParams] = useSearchParams();
  const query = (params.get('q') ?? '').trim().slice(0, MAX_QUERY);
  const users = useUsers(query);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.value = query; // also after going back
  }, [query]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = String(new FormData(event.currentTarget).get('q')).trim();
    if (typed === query) void users.refetch();
    else setParams(typed ? { q: typed } : {});
  };
  return (
    <>
      <h1>Người dùng</h1>
      <form className="inline panel" role="search" onSubmit={submit}>
        <label htmlFor="q">Tìm theo email, tên hoặc mã người dùng</label>
        <input
          ref={input}
          id="q"
          name="q"
          type="search"
          maxLength={MAX_QUERY}
          defaultValue={query}
          autoComplete="off"
          spellCheck={false}
        />
        <button>Tìm</button>
      </form>
      <Loaded query={users}>
        {({ users: list, limit }) =>
          list.length > 0 ? (
            <>
              <p className="muted">
                {query ? `Kết quả cho “${query}”` : 'Người dùng mới nhất'}
                {list.length === limit ? `, hiển thị ${limit} người đầu tiên. Hãy tìm cụ thể hơn để thu hẹp` : ''}.
              </p>
              <Table columns={columns}>
                {list.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <Link href={`/users/${user.id}`}>{user.email || 'Không có email'}</Link>
                    </td>
                    <td>{user.full_name}</td>
                    <td>{user.role === 'operator' ? 'Vận hành' : 'Người dùng'}</td>
                    <td>{formatTime(user.created_at)}</td>
                  </tr>
                ))}
              </Table>
            </>
          ) : (
            <Empty icon="person">{query ? `Không tìm thấy người dùng nào khớp “${query}”.` : 'Chưa có người dùng nào.'}</Empty>
          )
        }
      </Loaded>
    </>
  );
}
