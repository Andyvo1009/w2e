import { useState, type FormEvent } from 'react';
import { Link } from 'wouter';

import { ApiError, errorText } from '../../api/client';
import { Avatar, Empty, ErrorText, Loaded, Notice, useTitle } from '../../components/ui';
import { useCreatePartner, usePartners, useRenamePartner } from './api';
import type { Partner } from './dto';

export function PartnersPage() {
  useTitle('Đối tác');
  const partners = usePartners();
  const [notice, setNotice] = useState('');
  return (
    <>
      <h1>Đối tác</h1>
      <Notice>{notice}</Notice>
      <section>
        <h2>Thêm đối tác</h2>
        <CreateForm onNotice={setNotice} />
      </section>
      <Loaded query={partners}>
        {(list) =>
          list.length > 0 ? (
            <section>
              <h2>Danh sách</h2>
              <ul className="partners">
                {list.map((partner) => (
                  <li key={partner.id}>
                    <RenameForm partner={partner} onNotice={setNotice} />
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section>
              <Empty icon="store">Chưa có đối tác nào.</Empty>
            </section>
          )
        }
      </Loaded>
    </>
  );
}

function CreateForm({ onNotice }: { onNotice: (text: string) => void }) {
  // The ID is chosen here, so sending the form twice cannot add two partners.
  const [id, setID] = useState(() => crypto.randomUUID());
  const create = useCreatePartner();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    onNotice('');
    create.mutate(
      { id, name: nameIn(form) },
      {
        onSuccess: () => {
          form.reset();
          setID(crypto.randomUUID());
          onNotice('Đã thêm đối tác.');
        },
      },
    );
  };
  return (
    <form className="inline" onSubmit={submit}>
      <label htmlFor="name">Tên đối tác</label>
      <input
        id="name"
        name="name"
        required
        maxLength={100}
        aria-invalid={create.isError || undefined}
        aria-describedby={create.isError ? 'name-error' : undefined}
      />
      <button disabled={create.isPending}>Thêm</button>
      <ErrorText id="name-error">{create.isError ? partnerError(create.error) : null}</ErrorText>
    </form>
  );
}

function RenameForm({ partner, onNotice }: { partner: Partner; onNotice: (text: string) => void }) {
  const rename = useRenamePartner();
  const errorID = `rename-error-${partner.id}`;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onNotice('');
    rename.mutate({ id: partner.id, name: nameIn(event.currentTarget) }, { onSuccess: () => onNotice('Đã đổi tên đối tác.') });
  };
  return (
    <form className="inline" onSubmit={submit}>
      <Avatar name={partner.name} />
      <input
        name="name"
        aria-label={`Tên của ${partner.name}`}
        required
        maxLength={100}
        defaultValue={partner.name}
        aria-invalid={rename.isError || undefined}
        aria-describedby={rename.isError ? errorID : undefined}
      />
      <button className="secondary" disabled={rename.isPending}>
        Đổi tên
      </button>
      <span className="muted">{partner.campaigns} chiến dịch</span>
      <Link href={`/campaigns/new?partner=${partner.id}`}>Tạo chiến dịch</Link>
      <ErrorText id={errorID}>{rename.isError ? partnerError(rename.error) : null}</ErrorText>
    </form>
  );
}

const nameIn = (form: HTMLFormElement) => String(new FormData(form).get('name'));

function partnerError(error: unknown): string {
  switch (error instanceof ApiError ? error.code : '') {
    case 'invalid_fields':
      return 'Nhập tên đối tác, tối đa 100 ký tự.';
    case 'partner_exists':
      return 'Đã có đối tác với tên này.';
    default:
      return errorText(error);
  }
}
