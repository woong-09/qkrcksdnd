-- 선택 사항: 시제품 검증용 예시 3개. 실제 신청 링크가 아닙니다.
insert into public.programs (id, title, activity_date, application_start, application_deadline, application_url) values
('00000000-0000-4000-8000-000000000001', '교내 AI 활용 경진대회', '2026.12.28 14:00~16:00', '2026-12-14', '2026-12-23 17:00', 'https://example.com/ai'),
('00000000-0000-4000-8000-000000000002', '진로 탐색 특강', '2026.12.29 14:00~15:30', '2026-12-15', '2026-12-24 16:00', 'https://example.com/career'),
('00000000-0000-4000-8000-000000000003', '과학 탐구 발표대회', '2026.12.30 09:00~12:00', '2026-12-16', '2026-12-26 18:00', 'https://example.com/science')
on conflict (id) do nothing;
