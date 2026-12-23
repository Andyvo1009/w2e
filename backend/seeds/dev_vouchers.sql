-- Sample vouchers for local development. Never run this against a shared database.
-- It is safe to run again: existing rows stay as they are.
INSERT INTO partners (id, name) VALUES
    ('00000000-0000-4000-8000-000000000001', 'Quán cà phê mẫu'),
    ('00000000-0000-4000-8000-000000000002', 'Quán ăn mẫu'),
    ('00000000-0000-4000-8000-000000000003', 'Cửa hàng mẫu')
ON CONFLICT DO NOTHING;

INSERT INTO voucher_campaigns (id, partner_id, title, description, category, points_price, terms, valid_days, active) VALUES
    ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'Giảm 30.000đ',
     'Cà phê sữa đá hoặc cà phê đen tại quán đối tác. Mẫu minh họa.', 'coffee', 1000,
     'Áp dụng cho một đồ uống mỗi hóa đơn. Không dùng cùng ưu đãi khác.', 30, TRUE),
    ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', 'Giảm 20.000đ',
     'Phở và đồ ăn tại quán đối tác. Mẫu minh họa.', 'food', 800,
     'Áp dụng cho hóa đơn từ 60.000đ. Không dùng cùng ưu đãi khác.', 30, TRUE),
    ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000002', 'Giảm 25.000đ',
     'Đồ ăn nhẹ tại quán đối tác. Mẫu minh họa.', 'food', 600,
     'Áp dụng cho một phần ăn mỗi hóa đơn.', 14, TRUE),
    ('00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000003', 'Giảm 50.000đ',
     'Mua sắm tại cửa hàng đối tác. Mẫu minh họa.', 'lifestyle', 1500,
     'Áp dụng cho hóa đơn từ 300.000đ. Không quy đổi thành tiền mặt.', 30, TRUE)
ON CONFLICT DO NOTHING;

-- The lifestyle voucher has no codes, so it shows as out of stock.
INSERT INTO voucher_codes (campaign_id, code)
SELECT campaign_id::uuid, 'MAU-' || right(campaign_id, 2) || '-' || n
FROM unnest(ARRAY[
    '00000000-0000-4000-8000-000000000011',
    '00000000-0000-4000-8000-000000000012',
    '00000000-0000-4000-8000-000000000013'
]) AS campaign_id, generate_series(1, 5) AS n
ON CONFLICT DO NOTHING;
