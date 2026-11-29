export type LeadStatus =
  | 'new'
  | 'qualified'
  | 'drafted'
  | 'approved'
  | 'contacted'
  | 'replied'
  | 'interested'
  | 'converted'
  | string;

export type Lead = {
  _id: string;
  businessName: string;
  country?: string;
  city?: string;
  type?: string;
  instagramUrl?: string;
  whatsapp?: string;
  phone?: string;
  address?: string;
  street?: string;
  callingCode?: string;
  countryCode?: string;
  imageUrl?: string;
  googleMapsUrl?: string;
  website?: string;
  source?: string;
  score?: number;
  status: LeadStatus;
  outreachEntryMethod?: 'ai_scoring' | 'manual_transfer';
  priceType?: string;
  outreachAngle?: string;
  messageDraft?: string;
  note?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type CrawlHistory = {
  _id: string;
  source: string;
  searchStringsArray: string[];
  maxCrawledPlacesPerSearch?: number;
  status: 'running' | 'completed' | 'failed' | string;
  startedAt: string;
  completedAt?: string;
  totalFound: number;
  newLeads: number;
  existingLeads: number;
  skippedLeads?: number;
  errorMessage?: string;
};

export type ContentItem = {
  _id: string;
  product: string;
  vibe?: string;
  caption?: string;
  hashtags?: string[];
  status: string;
  scheduledAt?: string;
  postedAt?: string;
  outputVideoPath?: string;
  imageUrl?: string;
  videoUrl?: string;
  mediaType?: 'image' | 'video' | string;
  createdByAutomation?: boolean;
  inputVideoUrl?: string;
  outputVideoUrl?: string;
  errorMessage?: string;
};

export type StoredAsset = {
  filename: string;
  originalName: string;
  mimeType: string;
  kind: 'image' | 'video';
  size: number;
  folder: string;
  url: string;
  createdAt: string;
  extension: string;
  isUsed: boolean;
  usedIn: ('post' | 'reel')[];
};

export type AssetFolderYear = {
  year: string;
  months: { month: string; days: string[] }[];
};

export type ApiResult<T> = { data: T; isDemo: boolean };

const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const demoLeads: Lead[] = [
  { _id: 'demo-1', businessName: 'Glow Hair Studio', country: 'US', city: 'New York', type: 'Hair salon', score: 92, status: 'approved', source: 'apify_google_maps', messageDraft: 'Hi Glow Hair Studio, we love your transformation work. Are you currently sourcing premium Vietnamese hair for clients?' },
  { _id: 'demo-2', businessName: 'The Extension House', country: 'UK', city: 'London', type: 'Hair extension supplier', score: 87, status: 'drafted', source: 'apify_google_maps', messageDraft: 'Hi, TL Hair Vietnam supplies wholesale raw hair directly from our factory. May I send your team our current catalogue?' },
  { _id: 'demo-3', businessName: 'Sleek & Co.', country: 'Canada', city: 'Toronto', type: 'Hair salon', score: 78, status: 'qualified', source: 'manual' },
  { _id: 'demo-4', businessName: 'Mane District', country: 'US', city: 'Atlanta', type: 'Hair salon', score: 74, status: 'contacted', source: 'apify_google_maps' },
  { _id: 'demo-5', businessName: 'Noble Hair Supply', country: 'US', city: 'Houston', type: 'Hair supplier', score: 69, status: 'new', source: 'apify_google_maps' },
  { _id: 'demo-6', businessName: 'Salon Aurora', country: 'France', city: 'Paris', type: 'Hair salon', score: 83, status: 'replied', source: 'apify_google_maps' },
  { _id: 'demo-7', businessName: 'Velvet Hair Lab', country: 'UK', city: 'Manchester', type: 'Hair salon', score: 80, status: 'interested', source: 'manual' },
  { _id: 'demo-8', businessName: 'Blush Extensions', country: 'Canada', city: 'Vancouver', type: 'Hair salon', score: 65, status: 'new', source: 'apify_google_maps' },
];

const demoPosts: ContentItem[] = [
  { _id: 'post-1', product: 'bulk_hair', vibe: 'luxury', status: 'pending_review', scheduledAt: new Date().toISOString(), caption: 'Premium bulk hair, sourced directly from Vietnam.' },
];

const demoReels: ContentItem[] = [
  { _id: 'reel-1', product: 'weft_hair', vibe: 'beauty', status: 'rendered', scheduledAt: new Date().toISOString(), caption: 'Behind every flawless install is quality hair.' },
];

const demoCrawlHistory: CrawlHistory[] = [
  { _id: 'demo-crawl-1', source: 'apify_google_maps', searchStringsArray: ['hair extension salon in New York'], status: 'completed', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), totalFound: 50, newLeads: 18, existingLeads: 32 },
];

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `API error ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function getLeads(): Promise<ApiResult<Lead[]>> {
  try {
    return { data: await request<Lead[]>('/leads?limit=0'), isDemo: false };
  } catch {
    return { data: demoLeads, isDemo: true };
  }
}

export async function getLead(id: string): Promise<ApiResult<Lead>> {
  try {
    return { data: await request<Lead>(`/leads/${encodeURIComponent(id)}`), isDemo: false };
  } catch {
    const fallback = await getLeads();
    const lead = fallback.data.find((item) => item._id === id);
    if (!lead) throw new Error('Không tìm thấy thông tin khách hàng.');
    return { data: lead, isDemo: fallback.isDemo };
  }
}

export async function getCrawlHistory(): Promise<ApiResult<CrawlHistory[]>> {
  try {
    return { data: await request<CrawlHistory[]>('/leads/crawl-history?limit=100'), isDemo: false };
  } catch {
    return { data: demoCrawlHistory, isDemo: true };
  }
}

export async function getContent(filters: { mode?: 'day' | 'month'; date?: string; month?: string } = {}): Promise<ApiResult<{ posts: ContentItem[]; reels: ContentItem[] }>> {
  try {
    const params = new URLSearchParams();
    if (filters.mode === 'month' && filters.month) params.set('month', filters.month);
    else if (filters.date) params.set('date', filters.date);
    const query = params.size ? `?${params}` : '';
    const [posts, reels] = await Promise.all([
      request<ContentItem[]>(`/posts${query}`),
      request<ContentItem[]>(`/reels${query}`),
    ]);
    return { data: { posts, reels }, isDemo: false };
  } catch {
    return { data: { posts: demoPosts, reels: demoReels }, isDemo: true };
  }
}

export async function runAction<T>(path: string, method = 'POST', body?: unknown): Promise<T> {
  return request<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function updateLeadContact(id: string, contact: { phone: string; instagramUrl: string }): Promise<Lead> {
  return runAction<Lead>(`/leads/${encodeURIComponent(id)}/contact`, 'PATCH', contact);
}

export function getApiUrl() {
  return apiUrl;
}

export async function getAssets(filters: { year?: string; month?: string; day?: string } = {}) {
  const params = new URLSearchParams();
  if (filters.year) params.set('year', filters.year);
  if (filters.month) params.set('month', filters.month);
  if (filters.day) params.set('day', filters.day);
  return request<{ folders: AssetFolderYear[]; assets: StoredAsset[] }>(`/assets${params.size ? `?${params}` : ''}`);
}

export type PostAutomationSettings = { enabled: boolean; startedAt: string | null; schedule: string };

export function getPostAutomationSettings() {
  return request<PostAutomationSettings>('/posts/automation');
}

export function setPostAutomationEnabled(enabled: boolean) {
  return request<PostAutomationSettings>('/posts/automation', {
    method: 'PATCH',
    body: JSON.stringify({ enabled }),
  });
}

export function runPostAutomationNow() {
  return request<{ enabled: boolean; created: number }>('/posts/automation/run', { method: 'POST' });
}

export async function uploadAsset(file: File) {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`${apiUrl}/assets/upload`, { method: 'POST', body: form });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Upload lỗi (${response.status})`);
  }
  return response.json() as Promise<StoredAsset>;
}

export async function deleteAsset(asset: Pick<StoredAsset, 'folder' | 'filename'>) {
  const params = new URLSearchParams({ folder: asset.folder, filename: asset.filename });
  return request<{ deleted: boolean }>(`/assets?${params}`, { method: 'DELETE' });
}
