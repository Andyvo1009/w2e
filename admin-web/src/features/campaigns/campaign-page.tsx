import type { UseMutationResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'wouter';
import { useHistoryState } from 'wouter/use-browser-location';

import { ApiError, errorText } from '../../api/client';
import { BackLink, ErrorText, Field, Loaded, Notice, useTitle } from '../../components/ui';
import { formatCount } from '../../format';
import { usePartners } from '../partners/api';
import type { Partner } from '../partners/dto';
import { useCampaign, useCreateCampaign, useSetActive, useUpdateCampaign } from './api';
import { CampaignFields } from './campaign-fields';
import { fieldErrors, inputsOf, newInputs, readDetails, type CampaignInputs } from './campaign-form';
import { StatusLabel } from './campaign-status';
import type { Campaign } from './dto';
import { ImportForm } from './import-form';

const backLink = <BackLink href="/campaigns">Chiến dịch</BackLink>;

export function NewCampaignPage() {
  useTitle('Chiến dịch mới');
  const partners = usePartners();
  return (
    <>
      {backLink}
      <div className="heading">
        <h1>Chiến dịch mới</h1>
      </div>
      <section className="form">
        <h2>Thông tin ưu đãi</h2>
        <Loaded query={partners}>
          {(list) =>
            list.length > 0 ? (
              <CreateForm partners={list} />
            ) : (
              <p>
                Hãy <Link href="/partners">thêm đối tác</Link> trước khi tạo chiến dịch.
              </p>
            )
          }
        </Loaded>
      </section>
    </>
  );
}

function CreateForm({ partners }: { partners: Partner[] }) {
  const [params] = useSearchParams();
  const [, navigate] = useLocation();
  // The ID is chosen here, so sending the form twice cannot create two campaigns.
  const [id] = useState(() => crypto.randomUUID());
  const [inputs] = useState(() => newInputs(new Date()));
  const create = useCreateCampaign();
  const partner = params.get('partner');
  return (
    <DetailsForm
      inputs={inputs}
      change={create}
      button="Tạo chiến dịch"
      onSubmit={(form) =>
        create.mutate(
          { id, partner_id: String(form.get('partner_id')), ...readDetails(form) },
          { onSuccess: () => navigate(`/campaigns/${id}`, { state: { created: true } }) },
        )
      }
    >
      {(refused) => (
        <Field name="partner_id" label="Đối tác" error={refused.includes('partner_id') ? fieldErrors.partner_id : undefined}>
          {(control) => (
            <select {...control} required defaultValue={partners.some(({ id }) => id === partner) ? partner! : ''}>
              <option value="">Chọn đối tác</option>
              {partners.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
    </DetailsForm>
  );
}

export function CampaignPage({ id }: { id: string }) {
  const campaign = useCampaign(id);
  return <Loaded query={campaign}>{(data) => <SavedCampaign campaign={data} />}</Loaded>;
}

function SavedCampaign({ campaign }: { campaign: Campaign }) {
  useTitle(campaign.title);
  const created = useHistoryState<{ created?: boolean } | null>()?.created;
  const [notice, setNotice] = useState(created ? 'Đã tạo chiến dịch. Hãy nhập mã rồi bật chiến dịch.' : '');
  return (
    <>
      {backLink}
      <div className="heading">
        <h1>{campaign.title}</h1>
        <StatusLabel status={campaign.status} />
      </div>
      <Notice>{notice}</Notice>
      <div className="split">
        <div>
          <section>
            <h2>Kho mã</h2>
            <dl className="stock">
              <div>
                <dt>Còn lại</dt>
                <dd>{formatCount(campaign.codes_left)}</dd>
              </div>
              <div>
                <dt>Đã đổi</dt>
                <dd>{formatCount(campaign.codes_assigned)}</dd>
              </div>
            </dl>
            <ImportForm campaignID={campaign.id} />
          </section>
          <ActiveSection campaign={campaign} onNotice={setNotice} />
        </div>
        <EditSection campaign={campaign} />
      </div>
    </>
  );
}

function ActiveSection({ campaign, onNotice }: { campaign: Campaign; onNotice: (text: string) => void }) {
  const setActive = useSetActive(campaign.id);
  const { active } = campaign;
  const label = active ? 'Tắt chiến dịch' : 'Bật chiến dịch';
  const explanation = active
    ? 'Người dùng sẽ không còn thấy và không đổi được ưu đãi này. Mã đã đổi vẫn dùng được.'
    : campaign.codes_left > 0
      ? 'Người dùng sẽ thấy ưu đãi này trong thời gian diễn ra.'
      : 'Chiến dịch chưa có mã nào còn lại, nên người dùng sẽ thấy ưu đãi đã hết.';
  const toggle = () => {
    onNotice('');
    setActive.mutate(!active, {
      onSuccess: () =>
        onNotice(active ? 'Đã tắt chiến dịch. Người dùng không còn thấy và không đổi được ưu đãi này.' : 'Đã bật chiến dịch.'),
    });
  };
  return (
    <section>
      <h2>{label}</h2>
      <p>{explanation}</p>
      <ErrorText>{setActive.isError ? errorText(setActive.error) : null}</ErrorText>
      <button type="button" className={active ? 'danger' : undefined} disabled={setActive.isPending} onClick={toggle}>
        {label}
      </button>
    </section>
  );
}

function EditSection({ campaign }: { campaign: Campaign }) {
  const update = useUpdateCampaign(campaign.id);
  return (
    <section>
      <h2>Thông tin ưu đãi</h2>
      <DetailsForm
        inputs={inputsOf(campaign)}
        change={update}
        button="Lưu thay đổi"
        onSubmit={(form) => update.mutate(readDetails(form))}
      >
        {() => (
          <>
            <p>
              Đối tác: <strong>{campaign.partner}</strong>
            </p>
            <p className="muted">Thay đổi chỉ áp dụng cho lượt đổi mới. Mã đã đổi giữ nguyên số điểm và hạn dùng.</p>
          </>
        )}
      </DetailsForm>
      <Notice>{update.isSuccess ? 'Đã lưu thay đổi.' : null}</Notice>
    </section>
  );
}

interface DetailsFormProps {
  inputs: CampaignInputs;
  change: Pick<UseMutationResult<unknown, Error, never>, 'error' | 'isPending'>;
  button: string;
  onSubmit: (form: FormData) => void;
  /** What comes before the shared inputs. refused names the inputs to fix. */
  children: (refused: string[]) => ReactNode;
}

/** The inputs keep what was typed, also when the API refuses it. */
function DetailsForm({ inputs, change, button, onSubmit, children }: DetailsFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const { error } = change;
  const invalid = error instanceof ApiError && error.code === 'invalid_fields';
  const refused = invalid ? (error.details.fields as string[]) : [];
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus();
  }, [error]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget));
  };
  return (
    <form ref={form} onSubmit={submit}>
      <ErrorText>{invalid ? 'Chưa lưu. Hãy sửa các mục được đánh dấu.' : error ? errorText(error) : null}</ErrorText>
      {children(refused)}
      <CampaignFields inputs={inputs} refused={refused} />
      <button disabled={change.isPending}>{change.isPending ? 'Đang lưu…' : button}</button>
    </form>
  );
}
