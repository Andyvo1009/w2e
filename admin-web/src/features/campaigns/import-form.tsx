import { useRef, type FormEvent } from 'react';

import { ApiError, errorText } from '../../api/client';
import { ErrorText, Notice } from '../../components/ui';
import { formatCount } from '../../format';
import { useImportCodes } from './api';
import type { ImportResult } from './dto';

const MAX_CODES = 10_000;

/** Adds codes to a campaign. The API takes all of them or none. */
export function ImportForm({ campaignID }: { campaignID: string }) {
  const importCodes = useImportCodes(campaignID);
  const file = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData();
    data.set('codes', String(new FormData(form).get('codes')));
    const chosen = file.current?.files?.[0];
    if (chosen) data.set('file', chosen);
    // Typed codes stay in the form only when the import was refused.
    importCodes.mutate(data, { onSuccess: () => form.reset() });
  };
  const describedBy = importCodes.isError ? 'codes-hint codes-error' : 'codes-hint';
  return (
    <>
      <Notice>{importCodes.isSuccess ? importNote(importCodes.data) : null}</Notice>
      <form onSubmit={submit}>
        <label htmlFor="codes">Dán mã, mỗi dòng một mã</label>
        <textarea
          id="codes"
          name="codes"
          rows={5}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={importCodes.isError || undefined}
          aria-describedby={describedBy}
        />
        <label htmlFor="file">Hoặc chọn tệp .txt hay .csv chỉ có một cột mã</label>
        <input
          ref={file}
          id="file"
          name="file"
          type="file"
          accept=".txt,.csv,text/plain,text/csv"
          aria-describedby={describedBy}
        />
        <p className="muted" id="codes-hint">
          Tối đa {formatCount(MAX_CODES)} mã mỗi lần. Mã trùng sẽ được bỏ qua.
        </p>
        <ErrorText id="codes-error">{importCodes.isError ? importError(importCodes.error) : null}</ErrorText>
        <button disabled={importCodes.isPending}>{importCodes.isPending ? 'Đang nhập…' : 'Nhập mã'}</button>
      </form>
    </>
  );
}

function importNote({ added, duplicates, elsewhere }: ImportResult): string {
  let note = `Đã thêm ${formatCount(added)} mã.`;
  if (duplicates > 0) note += ` Bỏ qua ${formatCount(duplicates)} mã trùng.`;
  if (elsewhere > 0) note += ` Bỏ qua ${formatCount(elsewhere)} mã đã có trong chiến dịch khác của đối tác này.`;
  return note;
}

function importError(error: unknown): string {
  if (!(error instanceof ApiError)) return errorText(error);
  switch (error.code) {
    case 'invalid_codes': {
      const lines = error.details.lines as number[];
      const others = (error.details.line_count as number) - lines.length;
      const list = lines.join(', ') + (others > 0 ? ` và ${formatCount(others)} dòng khác` : '');
      return `Chưa nhập mã nào. Mỗi dòng chỉ được có một mã, tối đa 100 ký tự. Kiểm tra dòng ${list}.`;
    }
    case 'codes_and_file':
      return 'Chỉ dán mã hoặc chọn tệp, không dùng cả hai.';
    case 'no_codes':
      return 'Dán mã hoặc chọn tệp trước khi nhập.';
    case 'too_many_codes':
      return `Chưa nhập mã nào. Mỗi lần chỉ nhập tối đa ${formatCount(MAX_CODES)} mã.`;
    default:
      return errorText(error);
  }
}
