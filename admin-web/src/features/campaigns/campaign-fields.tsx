import { Field } from '../../components/ui';
import { fieldErrors, type CampaignInputs } from './campaign-form';
import type { Category } from './dto';

const categories: { value: Category; label: string }[] = [
  { value: 'coffee', label: 'Cà phê' },
  { value: 'food', label: 'Ăn uống' },
  { value: 'lifestyle', label: 'Phong cách sống' },
];

// A year has four digits in the API's times.
const LAST_TIME = '9999-12-31T23:59';

/** The inputs that a new and a saved campaign share. refused names the ones to fix. */
export function CampaignFields({ inputs, refused }: { inputs: CampaignInputs; refused: string[] }) {
  const field = (name: keyof CampaignInputs) => ({
    name,
    error: refused.includes(name) ? fieldErrors[name] : undefined,
  });
  return (
    <>
      <Field {...field('title')} label="Tên ưu đãi">
        {(control) => <input {...control} required maxLength={100} defaultValue={inputs.title} />}
      </Field>
      <Field {...field('description')} label="Mô tả (không bắt buộc)">
        {(control) => <textarea {...control} rows={3} defaultValue={inputs.description} />}
      </Field>
      <div className="columns">
        <Field {...field('category')} label="Danh mục">
          {(control) => (
            // Unlike an input, a select ignores a new default, so a changed one starts over.
            <select key={inputs.category} {...control} required defaultValue={inputs.category}>
              <option value="">Chọn danh mục</option>
              {categories.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field {...field('points_price')} label="Giá (điểm)">
          {(control) => (
            <input {...control} type="number" min={1} max={1_000_000} step={1} required defaultValue={inputs.points_price} />
          )}
        </Field>
        <Field {...field('valid_days')} label="Hạn dùng sau khi đổi (ngày)">
          {(control) => <input {...control} type="number" min={1} max={3650} step={1} required defaultValue={inputs.valid_days} />}
        </Field>
      </div>
      <Field
        {...field('limit_per_user')}
        label="Số lần đổi tối đa mỗi người (để trống nếu không giới hạn)"
        hint="Tính trên cả chiến dịch. Giảm số này không ảnh hưởng đến mã đã đổi."
      >
        {(control) => <input {...control} type="number" min={1} max={1000} step={1} defaultValue={inputs.limit_per_user} />}
      </Field>
      <Field
        {...field('required_steps')}
        label="Số bước cần đi để mở khóa (để trống nếu không yêu cầu)"
        hint="Thêm vào giá điểm, không thay thế. Tính số bước hợp lệ của mỗi người từ ngày bắt đầu chiến dịch, theo giờ Việt Nam."
      >
        {(control) => <input {...control} inputMode="numeric" maxLength={20} defaultValue={inputs.required_steps} />}
      </Field>
      <Field {...field('terms')} label="Điều kiện sử dụng">
        {(control) => <textarea {...control} rows={4} required defaultValue={inputs.terms} />}
      </Field>
      <Field
        {...field('unit_cost_vnd')}
        label="Chi phí mỗi mã đã đổi (VND, không bắt buộc)"
        hint="Số tiền trả đối tác cho mỗi mã người dùng đổi. Dùng để tính chi phí thưởng trong báo cáo."
      >
        {(control) => <input {...control} inputMode="numeric" maxLength={20} defaultValue={inputs.unit_cost_vnd} />}
      </Field>
      <Field {...field('image_url')} label="Địa chỉ ảnh (không bắt buộc)">
        {(control) => <input {...control} type="url" placeholder="https://" defaultValue={inputs.image_url} />}
      </Field>
      <div className="columns">
        <Field {...field('starts_at')} label="Bắt đầu (giờ Việt Nam)">
          {(control) => <input {...control} type="datetime-local" max={LAST_TIME} required defaultValue={inputs.starts_at} />}
        </Field>
        <Field {...field('ends_at')} label="Kết thúc (để trống nếu không có)">
          {(control) => <input {...control} type="datetime-local" max={LAST_TIME} defaultValue={inputs.ends_at} />}
        </Field>
      </div>
    </>
  );
}
