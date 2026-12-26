import type { UseMutationResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'wouter';
import { useHistoryState } from 'wouter/use-browser-location';

import { ApiError, errorText } from '../../api/client';
import { Icon } from '../../components/icon';
import { BackLink, ErrorText, Field, Loaded, Notice, useTitle } from '../../components/ui';
import { formatCount } from '../../format';
import { useChallenge, useCreateChallenge, useSetChallengeActive, useUpdateChallenge } from './api';
import { ChallengeStatusLabel } from './challenge-status';
import type { Challenge, ChallengeDetails } from './dto';

const backLink = <BackLink href="/challenges">Thử thách</BackLink>;

export function NewChallengePage() {
  useTitle('Thử thách mới');
  const [, navigate] = useLocation();
  // The ID is chosen here, so sending the form twice cannot create two challenges.
  const [id] = useState(() => crypto.randomUUID());
  const create = useCreateChallenge();
  return (
    <>
      {backLink}
      <div className="heading">
        <h1>Thử thách mới</h1>
      </div>
      <section className="form">
        <h2>Thông tin thử thách</h2>
        <DetailsForm
          change={create}
          button="Tạo thử thách"
          onSubmit={(details) =>
            create.mutate({ id, ...details }, { onSuccess: () => navigate(`/challenges/${id}`, { state: { created: true } }) })
          }
        />
      </section>
    </>
  );
}

export function ChallengePage({ id }: { id: string }) {
  const challenge = useChallenge(id);
  return <Loaded query={challenge}>{(data) => <SavedChallenge challenge={data} />}</Loaded>;
}

function SavedChallenge({ challenge }: { challenge: Challenge }) {
  useTitle(challenge.title);
  const created = useHistoryState<{ created?: boolean } | null>()?.created;
  const [notice, setNotice] = useState(created ? 'Đã tạo thử thách. Người dùng chỉ thấy sau khi bạn bật.' : '');
  const update = useUpdateChallenge(challenge.id);
  return (
    <>
      {backLink}
      <div className="heading">
        <h1>{challenge.title}</h1>
        <ChallengeStatusLabel status={challenge.status} />
      </div>
      <Notice>{notice}</Notice>
      {challenge.reward_points !== null ? (
        <section className="form">
          <h2>Phần thưởng</h2>
          <div className="reward">
            <span className="badge reached">
              <Icon name="trophy" />
            </span>
            <p>{formatCount(challenge.rewarded_users)} người dùng đã đạt mục tiêu và được thưởng.</p>
          </div>
        </section>
      ) : null}
      {challenge.status !== 'stopped' ? <ActiveSection challenge={challenge} onNotice={setNotice} /> : null}
      <section className="form">
        <h2>Thông tin thử thách</h2>
        {challenge.started ? (
          <p className="muted">Thử thách đã bắt đầu, nên chỉ sửa được tên.</p>
        ) : null}
        <DetailsForm challenge={challenge} change={update} button="Lưu thay đổi" onSubmit={(details) => update.mutate(details)} />
        <Notice>{update.isSuccess ? 'Đã lưu thay đổi.' : null}</Notice>
      </section>
    </>
  );
}

function ActiveSection({ challenge, onNotice }: { challenge: Challenge; onNotice: (text: string) => void }) {
  const setActive = useSetChallengeActive(challenge.id);
  const { active, started } = challenge;
  const label = active ? 'Tắt thử thách' : 'Bật thử thách';
  const explanation = !active
    ? 'Mọi người dùng sẽ thấy và tự động tham gia. Khi thử thách bắt đầu, bạn chỉ còn sửa được tên.'
    : started
      ? 'Người dùng sẽ không còn thấy thử thách này và không ai được thưởng thêm. Điểm đã thưởng vẫn giữ nguyên. Thử thách đã bắt đầu nên không bật lại được.'
      : 'Người dùng sẽ không còn thấy thử thách này cho đến khi bạn bật lại.';
  const toggle = () => {
    if (active && started && !window.confirm('Tắt hẳn thử thách này? Bạn sẽ không bật lại được.')) return;
    onNotice('');
    setActive.mutate(!active, { onSuccess: () => onNotice(active ? 'Đã tắt thử thách.' : 'Đã bật thử thách.') });
  };
  return (
    <section className="form">
      <h2>{label}</h2>
      <p>{explanation}</p>
      <ErrorText>{setActive.isError ? challengeError(setActive.error) : null}</ErrorText>
      <button type="button" className={active ? 'danger' : undefined} disabled={setActive.isPending} onClick={toggle}>
        {label}
      </button>
    </section>
  );
}

interface DetailsFormProps {
  /** The saved challenge, or none for a new one. */
  challenge?: Challenge;
  change: Pick<UseMutationResult<unknown, Error, never>, 'error' | 'isPending'>;
  button: string;
  onSubmit: (details: ChallengeDetails) => void;
}

/** The inputs keep what was typed, also when the API refuses it. */
function DetailsForm({ challenge, change, button, onSubmit }: DetailsFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const { error } = change;
  const refused = error instanceof ApiError && error.code === 'invalid_fields' ? (error.details.fields as string[]) : [];
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus();
  }, [error]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(readDetails(new FormData(event.currentTarget)));
  };
  const field = (name: keyof ChallengeDetails) => ({
    name,
    error: refused.includes(name) ? fieldErrors[name] : undefined,
  });
  // Read-only inputs still send their value, which the API compares with the saved one.
  const fixed = challenge?.started;
  return (
    <form ref={form} onSubmit={submit}>
      <ErrorText>{refused.length > 0 ? 'Chưa lưu. Hãy sửa các mục được đánh dấu.' : error ? challengeError(error) : null}</ErrorText>
      <Field {...field('title')} label="Tên thử thách">
        {(control) => <input {...control} required maxLength={100} defaultValue={challenge?.title} />}
      </Field>
      <div className="columns">
        <Field {...field('first_day')} label="Ngày đầu tiên (giờ Việt Nam)">
          {(control) => <input {...control} type="date" required readOnly={fixed} defaultValue={challenge?.first_day} />}
        </Field>
        <Field {...field('last_day')} label="Ngày cuối cùng" hint="Tính cả ngày này. Tối đa 31 ngày.">
          {(control) => <input {...control} type="date" required readOnly={fixed} defaultValue={challenge?.last_day} />}
        </Field>
      </div>
      <div className="columns">
        <Field {...field('target_steps')} label="Mục tiêu (tổng số bước)">
          {(control) => (
            <input {...control} type="number" min={1} max={3_100_000} step={1} required readOnly={fixed} defaultValue={challenge?.target_steps} />
          )}
        </Field>
        <Field {...field('reward_points')} label="Điểm thưởng (để trống nếu không thưởng)" hint="Mỗi người đạt mục tiêu được cộng một lần.">
          {(control) => (
            <input {...control} type="number" min={1} max={1_000_000} step={1} readOnly={fixed} defaultValue={challenge?.reward_points ?? ''} />
          )}
        </Field>
      </div>
      <button disabled={change.isPending}>{change.isPending ? 'Đang lưu…' : button}</button>
    </form>
  );
}

/** Reads the form. A number it cannot read becomes 0, which the API refuses. */
function readDetails(form: FormData): ChallengeDetails {
  const text = (name: keyof ChallengeDetails) => String(form.get(name) ?? '').trim();
  const whole = (value: string) => (/^\d{1,9}$/.test(value) ? Number(value) : 0);
  return {
    title: text('title'),
    first_day: text('first_day'),
    last_day: text('last_day'),
    target_steps: whole(text('target_steps')),
    reward_points: text('reward_points') ? whole(text('reward_points')) : null,
  };
}

const fieldErrors: Record<keyof ChallengeDetails, string> = {
  title: 'Nhập tên thử thách, tối đa 100 ký tự.',
  first_day: 'Chọn ngày từ hôm nay trở đi.',
  last_day: 'Chọn ngày không trước ngày đầu tiên, tối đa 31 ngày.',
  target_steps: 'Nhập số nguyên từ 1 đến 3.100.000.',
  reward_points: 'Nhập số nguyên từ 1 đến 1.000.000, hoặc để trống.',
};

function challengeError(error: unknown): string {
  switch (error instanceof ApiError ? error.code : '') {
    case 'challenge_overlap':
      return 'Đã có thử thách khác đang bật trong những ngày này.';
    case 'challenge_started':
      return 'Thử thách đã bắt đầu, nên chỉ sửa được tên hoặc tắt. Hãy tải lại trang.';
    case 'first_day_passed':
      return 'Ngày đầu tiên đã qua. Hãy chọn ngày mới rồi bật.';
    default:
      return errorText(error);
  }
}
