'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '../../components/app-shell';
import { getMessageTemplates, type MessageTemplate } from '../../lib/api';

export default function MessageTemplatesPage() {
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { getMessageTemplates().then(setTemplates).catch(() => setError('Không tải được mẫu tin.')); }, []);
  return <AppShell title="Mẫu tin">
    <main className="page-body training-templates">
      <p className="muted">Mẫu tin dùng để tham khảo trong thời gian đào tạo.</p>
      {error && <p className="notice">{error}</p>}
      {templates.map((item) => <article className="screen-card" key={item._id}>
        <h2>{item.name}</h2><p className="muted">{item.channel === 'instagram' ? 'Instagram' : 'WhatsApp'}</p>
        <pre>{item.renderedBody ?? item.body}</pre>
        <button type="button" className="outline-button" onClick={() => void navigator.clipboard.writeText(item.renderedBody ?? item.body)}>Sao chép mẫu</button>
      </article>)}
      {!error && templates.length === 0 && <p className="muted">Chưa có mẫu tin đang hoạt động.</p>}
    </main>
  </AppShell>;
}
