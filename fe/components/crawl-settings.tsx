'use client';

import { useEffect, useState } from 'react';
import { request, runAction } from '../lib/api';
import { Toast } from './ui';

export function CrawlSettings() {
  const [keywords, setKeywords] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    request<{ searchStringsArray: string[] }>('/leads/crawl-settings')
      .then((settings) => setKeywords(settings.searchStringsArray.join('\n')))
      .catch(() => setNotice('Không tải được cấu hình. Hãy kiểm tra backend.'))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    const searchStringsArray = keywords.split('\n').map((item) => item.trim()).filter(Boolean);
    if (!searchStringsArray.length) {
      setNotice('Nhập ít nhất một từ khóa, mỗi từ khóa một dòng.');
      return;
    }

    setSaving(true);
    try {
      const result = await runAction<{ searchStringsArray: string[] }>(
        '/leads/crawl-settings',
        'PATCH',
        { searchStringsArray },
      );
      setKeywords(result.searchStringsArray.join('\n'));
      setNotice('Đã lưu từ khóa crawl vào MongoDB.');
    } catch {
      setNotice('Không lưu được cấu hình. Hãy kiểm tra backend.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel crawl-settings">
    <Toast message={notice} onClose={() => setNotice('')} />
    <div>
      <p className="eyebrow">APIFY · GOOGLE MAPS</p>
      <h2>Từ khóa tìm khách hàng</h2>
      <p>Mỗi dòng là một cụm tìm kiếm. Nút crawl và lịch tự động sẽ dùng danh sách này. Cần có APIFY_TOKEN và APIFY_GOOGLE_MAPS_ACTOR_ID trong <code>be/.env</code> để lấy dữ liệu thật; nếu thiếu, backend trả dữ liệu mẫu.</p>
    </div>
    <textarea
      aria-label="Từ khóa crawl, mỗi dòng một từ khóa"
      value={keywords}
      onChange={(event) => setKeywords(event.target.value)}
      disabled={loading || saving}
      rows={6}
      placeholder={'hair extension salon in New York\nhair extension supplier in London'}
    />
    <div className="crawl-settings-actions">
      <span role="status">{loading ? 'Đang tải…' : ''}</span>
      <button className="primary-button" onClick={save} disabled={loading || saving}>
        {saving ? 'Đang lưu…' : 'Lưu từ khóa'}
      </button>
    </div>
  </section>;
}
