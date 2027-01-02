export type LeadStatus =
  "new" | "contacted" | "replied" | "interested" | "won" | "lost" | string;

export type Lead = {
  _id: string;
  businessName: string;
  country?: string;
  market?: string;
  city?: string;
  type?: string;
  instagramUrl?: string;
  whatsapp?: string;
  phone?: string;
  phoneNeedsReview?: boolean;
  address?: string;
  street?: string;
  callingCode?: string;
  countryCode?: string;
  countryInfo?: { code: string; name: string } | null;
  recommendedChannel?: "instagram" | "whatsapp" | "phone" | "email" | "website" | null;
  previouslyContacted?: boolean;
  awaitingQuoteReply?: boolean;
  awaitingQuoteReplyLabel?: string | null;
  imageUrl?: string;
  googleMapsUrl?: string;
  website?: string;
  source?: string;
  score?: number;
  potentialScore?: number;
  status: LeadStatus;
  outreachEntryMethod?: "ai_scoring" | "manual_transfer";
  priceType?: string;
  outreachAngle?: string;
  messageDraft?: string;
  note?: string;
  email?: string;
  ownerId?: string;
  ownerLabel?: string;
  holdBy?: string;
  holdByLabel?: string;
  holdUntil?: string;
  contactedChannels?: string[];
  firstContactAt?: string;
  skipReason?: string;
  skipReasonNote?: string;
  skippedBy?: string;
  skippedByLabel?: string;
  skippedAt?: string;
  lastContactedAt?: string;
  suspectedDuplicate?: boolean;
  suspectedDuplicateOf?: string;
  suspectedDuplicateCriteria?: string[];
  droppedBeforeMessage?: { actor: string; at: string };
  duplicateMatches?: Array<{
    id: string;
    businessName: string;
    matchedOn: string[];
  }>;
  secondaryContacts?: Array<{ kind: string; value: string }>;
  placeId?: string;
  profileUrl?: string;
  sourceActor?: string;
  sourceRunId?: string;
  doNotContact?: boolean;
  inQueue?: boolean;
  canClaim?: boolean;
  doNotContactReason?: string;
  lostReason?: string;
  orderValue?: number;
  orderCurrency?: string;
  rating?: number;
  reviewCount?: number;
  reviewsCount?: number;
  hiddenAsDuplicate?: boolean;
  duplicateOf?: string;
  customerType?: string;
  state?: string;
  categories?: string[];
  location?: { lat: number; lng: number };
  openingHours?: { day: string; hours: string }[];
  searchString?: string;
  scrapedAt?: string;
  phoneE164?: string;
  phoneKeys?: string[];
  whatsappE164?: string;
  instagramHandle?: string;
  websiteDomain?: string;
  domain?: string;
  facebook?: string;
  chainDomain?: string;
  relatedLeadIds?: string[];
  createdAt?: string;
  importedAt?: string;
  firstSeenAt?: string;
  updatedAt?: string;
  lastUpdatedBy?: { actorType?: string; actorId?: string; actorLabel?: string; at?: string };
};

export function mediaSrc(url: string) {
  const marker = url.indexOf("/uploads/");
  if (marker >= 0) return `/backend${url.slice(marker)}`;
  return url;
}

export type CrawlHistory = {
  _id: string;
  source: string;
  searchStringsArray: string[];
  maxCrawledPlacesPerSearch?: number;
  status: "running" | "completed" | "failed" | string;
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
  mediaType?: "image" | "video" | string;
  createdByAutomation?: boolean;
  inputVideoUrl?: string;
  outputVideoUrl?: string;
  errorMessage?: string;
};

export type StoredAsset = {
  filename: string;
  originalName: string;
  mimeType: string;
  kind: "image" | "video";
  size: number;
  folder: string;
  url: string;
  publicUrl?: string;
  createdAt: string;
  extension: string;
  isUsed: boolean;
  usedIn: ("post" | "reel")[];
  posted?: boolean;
  postedAt?: string | null;
  postUrl?: string | null;
  channel?: string | null;
  sentToLeadIds?: string[];
  library?: 'social' | 'gui_khach';
  allowRepost?: boolean;
  postedByLabel?: string;
  uploadedBy?: string;
  uploadedByLabel?: string;
  postCount?: number;
  postedByUserIds?: string[];
};

export type AssetFolderYear = {
  year: string;
  months: { month: string; days: string[] }[];
};

export type ApiResult<T> = { data: T; isDemo: boolean };

export type SessionUser = {
  kind: "user";
  id: string;
  email: string;
  name: string;
  role: "admin" | "sales_lead" | "lead_finder" | "viewer" | "reporter";
  mustChangePassword?: boolean;
};

export type ApiKeySummary = {
  id: string;
  name: string;
  prefix: string;
  role: string;
  scopes: string[];
  createdAt?: string;
  revokedAt?: string | null;
  disabledAt?: string | null;
  disabledReason?: string | null;
  lastUsedAt?: string | null;
};

export type MessageTemplate = {
  _id: string;
  name: string;
  channel: "instagram" | "whatsapp";
  body: string;
  renderedBody?: string;
  bodyVi?: string;
  active: boolean;
  usageCount: number;
  replyCount: number;
};
export type ContactInfo = { websiteUrl: string; instagramUrl: string; whatsappNumber: string };
export type SystemSetting = Record<string, Record<string, unknown>>;
export type CrawlRecord = {
  _id: string;
  criteria?: Record<string, unknown>;
  received: number;
  added: number;
  duplicates: number;
  errorCount: number;
  createdAt?: string;
  bot?: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

const apiUrl = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

function apiBase() {
  if (typeof window === "undefined") return apiUrl;
  return "/backend";
}

const demoPosts: ContentItem[] = [
  {
    _id: "post-1",
    product: "bulk_hair",
    vibe: "luxury",
    status: "pending_review",
    scheduledAt: new Date().toISOString(),
    caption: "Premium bulk hair, sourced directly from Vietnam.",
  },
];

const demoReels: ContentItem[] = [
  {
    _id: "reel-1",
    product: "weft_hair",
    vibe: "beauty",
    status: "rendered",
    scheduledAt: new Date().toISOString(),
    caption: "Behind every flawless install is quality hair.",
  },
];

const demoCrawlHistory: CrawlHistory[] = [
  {
    _id: "demo-crawl-1",
    source: "apify_google_maps",
    searchStringsArray: ["hair extension salon in New York"],
    status: "completed",
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    totalFound: 50,
    newLeads: 18,
    existingLeads: 32,
  },
];

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase()}${path}`, {
    ...init,
    credentials: "include",
    headers:
      init?.body instanceof FormData
        ? init.headers
        : { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const body = await response.text();
    const parsed = parseError(body, response.status);
    if (response.status === 423 && typeof window !== 'undefined') window.dispatchEvent(new Event('sales-paused'));
    throw new ApiError(parsed.message, response.status, parsed.code, parsed.details);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function parseError(body: string, status: number) {
  try {
    const parsed = JSON.parse(body) as { message?: unknown; code?: unknown; duplicates?: unknown };
    const code = typeof parsed.code === "string" ? parsed.code : undefined;
    if (typeof parsed.message === "string")
      return { message: parsed.message, code, details: parsed.duplicates };
    if (Array.isArray(parsed.message)) {
      return {
        message: parsed.message
          .map((item) =>
            typeof item === "string" ? item : JSON.stringify(item),
          )
          .join(", "),
        code,
      };
    }
    return { message: body || `API error ${status}`, code };
  } catch {
    return { message: body || `API error ${status}` };
  }
}

export type LeadListOptions = {
  skip?: number; limit?: number; page?: number; status?: string; sort?: 'score_desc' | 'createdAt_asc' | 'createdAt_desc' | 'oldest' | 'newest';
  notMessaged?: boolean; includeDoNotContact?: boolean; includeDuplicates?: boolean; duplicates?: 'hide' | 'include' | 'only';
  market?: string; source?: string; type?: string; search?: string; missing?: string;
};

export async function getLeads(phoneReview = false, options: LeadListOptions = {}): Promise<ApiResult<Lead[]>> {
  const params = new URLSearchParams({ limit: String(options.limit ?? 200) });
  if (options.skip) params.set('skip', String(options.skip));
  if (options.page) params.set('page', String(options.page));
  if (phoneReview) params.set('phoneReview', '1');
  if (options.status) params.set('status', options.status);
  if (options.sort) params.set('sort', options.sort);
  if (options.notMessaged) params.set('notMessaged', 'true');
  if (options.includeDoNotContact) params.set('includeDoNotContact', 'true');
  if (options.duplicates && options.duplicates !== 'hide') params.set('duplicates', options.duplicates);
  else if (options.includeDuplicates) params.set('includeDuplicates', 'true');
  for (const key of ['market', 'source', 'type', 'search', 'missing'] as const) if (options[key]) params.set(key, options[key]!);
  return { data: await request<Lead[]>(`/leads?${params}`), isDemo: false };
}

export async function getAllLeads(phoneReview = false, options: LeadListOptions = {}): Promise<ApiResult<Lead[]>> {
  const data: Lead[] = [];
  const limit = 200;
  for (let skip = 0; ; skip += limit) {
    const page = await getLeads(phoneReview, { ...options, skip, limit });
    data.push(...page.data);
    if (page.data.length < limit) break;
  }
  return { data, isDemo: false };
}

export function getLeadCounts(): Promise<{ statuses: Record<string, number>; total: number; held: number; replied: number }> {
  return request<{ statuses: Record<string, number>; total: number; held: number; replied: number }>("/leads/counts");
}

export function createLead(body: {
  businessName: string;
  city?: string;
  country?: string;
  phone?: string;
  website?: string;
}) {
  return request<Lead>("/leads", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getLead(id: string): Promise<ApiResult<Lead>> {
  return {
    data: await request<Lead>(`/leads/${encodeURIComponent(id)}`),
    isDemo: false,
  };
}

export async function getCrawlHistory(): Promise<ApiResult<CrawlHistory[]>> {
  const data: CrawlHistory[] = [];
  const limit = 200;
  for (let skip = 0; ; skip += limit) {
    const page = await request<CrawlHistory[]>(`/leads/crawl-history?limit=${limit}&skip=${skip}`);
    data.push(...page);
    if (page.length < limit) break;
  }
  return {
    data,
    isDemo: false,
  };
}

export const getSystemSettings = () => request<SystemSetting>("/api/settings");
export const getSalesActive = () => request<{ salesActive: boolean }>("/api/settings/sales-active");
export const updateSalesActive = (salesActive: boolean) =>
  request<{ salesActive: boolean; releasedCount?: number }>("/api/settings/sales-active", { method: "PATCH", body: JSON.stringify({ salesActive }) });
export const releaseAllSalesLeads = () => request<{ releasedCount: number }>("/leads/release-all-sales", { method: "POST" });
export const updateContactInfo = (value: ContactInfo) =>
  request<ContactInfo>("/api/settings/contact-info", { method: "PATCH", body: JSON.stringify(value) });
export const updateSystemSetting = (
  key: string,
  value: Record<string, unknown>,
) =>
  request<SystemSetting>(`/api/settings/${encodeURIComponent(key)}`, {
    method: "PATCH",
    body: JSON.stringify({ value }),
  });
export const getSystemNotes = () =>
  request<
    Array<{
      _id: string;
      body: string;
      active: boolean;
      updatedBy: string;
      createdAt?: string;
    }>
  >("/api/system-notes");
export const createSystemNote = (body: string) =>
  request("/api/system-notes", {
    method: "POST",
    body: JSON.stringify({ body }),
  });
export const getMessageTemplates = (includeInactive = false) =>
  request<MessageTemplate[]>(
    `/api/message-templates${includeInactive ? "?includeInactive=true" : ""}`,
  );
export const createMessageTemplate = (
  body: Pick<MessageTemplate, "name" | "channel" | "body"> & { bodyVi?: string },
) =>
  request<MessageTemplate>("/api/message-templates", {
    method: "POST",
    body: JSON.stringify(body),
  });
export const updateMessageTemplate = (
  id: string,
  body: Partial<Pick<MessageTemplate, "name" | "channel" | "body" | "bodyVi" | "active">>,
) =>
  request<MessageTemplate>(`/api/message-templates/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
export async function getCrawlRecords(limit = 200) {
  const size = Math.min(Math.max(Math.floor(limit) || 200, 1), 200);
  const records: CrawlRecord[] = [];
  for (let skip = 0; ; skip += size) {
    const page = await request<CrawlRecord[]>(`/api/crawl-runs?limit=${size}&skip=${skip}`);
    records.push(...page);
    if (page.length < size) break;
  }
  return records;
}
export const getCrawlDuplicates = (id: string) =>
  request<
    Array<{
      rawRecord: Record<string, unknown>;
      leadId?: string;
      matchedOn: string[];
      sameBatch: boolean;
    }>
  >(`/api/crawl-runs/${encodeURIComponent(id)}/duplicates`);
export const getCrawlRaw = (id: string) =>
  request<unknown>(`/api/crawl-runs/${encodeURIComponent(id)}/raw`);
export const claimLead = (id: string) =>
  request<Lead>(`/leads/${encodeURIComponent(id)}/claim`, { method: "POST" });
export const releaseLeadHold = (id: string) =>
  request<Lead>(`/leads/${encodeURIComponent(id)}/release-hold`, {
    method: "POST",
  });
export const getFirstContactLimits = () =>
  request<{
    date: string;
    channels: Array<{
      channel: string;
      limit: number;
      used: number;
      remaining: number;
    }>;
  }>("/leads/first-contact-limits");
export const regenerateApiKey = (id: string) =>
  request<ApiKeySummary & { apiKey: string }>(
    `/api-keys/${encodeURIComponent(id)}/regenerate`,
    { method: "POST" },
  );
export const setAllowRepost = (
  asset: Pick<StoredAsset, "folder" | "filename">,
  allowRepost: boolean,
) =>
  request("/assets/allow-repost", {
    method: "PATCH",
    body: JSON.stringify({
      folder: asset.folder,
      filename: asset.filename,
      allowRepost,
    }),
  });

export async function getContent(
  filters: { mode?: "day" | "month"; date?: string; month?: string } = {},
): Promise<ApiResult<{ posts: ContentItem[]; reels: ContentItem[] }>> {
  try {
    const params = new URLSearchParams();
    if (filters.mode === "month" && filters.month)
      params.set("month", filters.month);
    else if (filters.date) params.set("date", filters.date);
    const query = params.size ? `?${params}` : "";
    const [posts, reels] = await Promise.all([
      request<ContentItem[]>(`/posts${query}`),
      request<ContentItem[]>(`/reels${query}`),
    ]);
    return { data: { posts, reels }, isDemo: false };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw error;
    if (error instanceof ApiError && error.status === 403)
      return { data: { posts: [], reels: [] }, isDemo: false };
    return { data: { posts: demoPosts, reels: demoReels }, isDemo: true };
  }
}

export async function runAction<T>(
  path: string,
  method = "POST",
  body?: unknown,
): Promise<T> {
  return request<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function updateLeadContact(
  id: string,
  contact: { phone: string; instagramUrl: string },
): Promise<Lead> {
  return runAction<Lead>(
    `/leads/${encodeURIComponent(id)}/contact`,
    "PATCH",
    contact,
  );
}

export async function updateLeadContactDetails(
  id: string,
  contact: { phone: string; whatsapp: string; instagramUrl: string; email: string; website: string; facebook: string; address: string; street: string },
): Promise<Lead> {
  return runAction<Lead>(`/leads/${encodeURIComponent(id)}/contact-details`, "PATCH", contact);
}

export function getApiUrl() {
  return apiUrl;
}

export async function getAssets(
  filters: { year?: string; month?: string; day?: string } = {},
) {
  const params = new URLSearchParams();
  if (filters.year) params.set("year", filters.year);
  if (filters.month) params.set("month", filters.month);
  if (filters.day) params.set("day", filters.day);
  return request<{ folders: AssetFolderYear[]; assets: StoredAsset[] }>(
    `/assets${params.size ? `?${params}` : ""}`,
  );
}

export async function uploadAsset(file: File, library: "social" | "gui_khach" = "social") {
  const form = new FormData();
  form.append("file", file);
  form.append("library", library);
  const response = await fetch(`${apiBase()}/assets/upload`, {
    method: "POST",
    body: form,
    credentials: "include",
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Upload lỗi (${response.status})`);
  }
  return response.json() as Promise<StoredAsset>;
}

export async function deleteAsset(
  asset: Pick<StoredAsset, "folder" | "filename">,
) {
  const params = new URLSearchParams({
    folder: asset.folder,
    filename: asset.filename,
  });
  return request<{ deleted: boolean }>(`/assets?${params}`, {
    method: "DELETE",
  });
}

export function getMe() {
  return request<SessionUser>("/auth/me");
}

export function login(email: string, password: string) {
  return request<{ user: SessionUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function changePassword(currentPassword: string, newPassword: string) {
  return request<{ user: SessionUser }>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export function logout() {
  return request<{ ok: boolean }>("/auth/logout", { method: "POST" });
}

export function updateLeadStatus(
  id: string,
  body: {
    status: string;
      lostReason?: string;
    lostReasonNote?: string;
    skipReason?: string;
    skipReasonNote?: string;
  },
) {
  return request<Lead>(`/leads/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function updateLeadNote(id: string, note: string): Promise<Lead> {
  return request<Lead>(`/leads/${encodeURIComponent(id)}/note`, {
    method: "PATCH",
    body: JSON.stringify({ note }),
  });
}

export async function clearDuplicateLabel(id: string): Promise<Lead> {
  return request<Lead>(`/leads/${id}/duplicate-label`, { method: 'PATCH' });
}

export function getUsers() {
  return request<
    Array<{
      _id: string;
      email: string;
      name: string;
      role: string;
      active: boolean;
      mustChangePassword?: boolean;
    }>
  >("/users");
}

export function createUser(body: {
  email: string;
  name: string;
  password: string;
  role: string;
}) {
  return request("/users", { method: "POST", body: JSON.stringify(body) });
}

export function updateUser(
  id: string,
  body: { name?: string; role?: string; active?: boolean; password?: string },
) {
  return request(`/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function resetUserPassword(id: string, body: { newPassword: string; currentPassword: string; mustChangePassword?: boolean }) {
  return request(`/users/${encodeURIComponent(id)}/reset-password`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getApiKeys() {
  return request<ApiKeySummary[]>("/api-keys");
}

export function createApiKey(body: {
  name: string;
  role: string;
  scopes: string[];
}) {
  return request<ApiKeySummary & { apiKey: string }>("/api-keys", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function revokeApiKey(id: string) {
  return request<ApiKeySummary>(`/api-keys/${encodeURIComponent(id)}/revoke`, {
    method: "POST",
  });
}

export function disableApiKey(id: string, reason?: string) {
  return request<ApiKeySummary>(`/api-keys/${encodeURIComponent(id)}/disable`, { method: "POST", body: JSON.stringify({ reason }) });
}

export function enableApiKey(id: string) {
  return request<ApiKeySummary>(`/api-keys/${encodeURIComponent(id)}/enable`, { method: "POST" });
}

export type SeedingNetwork = { _id: string; code: string; name: string; active: boolean };
export type SeedingAccount = { _id: string; networkId: string; handle: string; profileUrl?: string; displayName?: string; note?: string; active: boolean; deletedAt?: string; tickedToday?: boolean };
export type SeedingPost = { _id: string; userId: string; userName?: string; url: string; note?: string; day: string };
export type SeedingTickDay = { day: string; count: number };
export type SeedingTickDetail = { accountId: string; handle: string; profileUrl: string | null; userId: string; userName: string; tickedAt: string; postLinks: string[] };
export const getSeedingNetworks = () => request<SeedingNetwork[]>("/api/seeding/networks");
export const getSeedingPeople = () => request<Array<{ userId: string; name: string }>>("/api/seeding/people");
export const getSeedingAccounts = (query = "") => request<{ items: SeedingAccount[]; total: number }>(`/api/seeding/accounts${query ? `?${query}` : ""}`);
export const getSeedingPosts = (id: string, query = "") => request<SeedingPost[]>(`/api/seeding/accounts/${encodeURIComponent(id)}/posts${query ? `?${query}` : ""}`);
export const tickSeeding = (id: string, day: string, ticked: boolean, userId?: string) => request(`/api/seeding/accounts/${encodeURIComponent(id)}/ticks/${day}${!ticked && userId ? `?userId=${encodeURIComponent(userId)}` : ""}`, { method: ticked ? "PUT" : "DELETE", body: ticked && userId ? JSON.stringify({ userId }) : undefined });
export const getSeedingTicks = (id: string, query = "") => request<Array<{ userId: string; userName: string; day: string; tickedAt: string }>>(`/api/seeding/accounts/${encodeURIComponent(id)}/ticks${query ? `?${query}` : ""}`);
export const getSeedingSummary = (query = "") => request<Array<{ userId: string; name: string; tickedAccounts: number; posts: number }>>(`/api/seeding/summary${query ? `?${query}` : ""}`);
export const getSeedingMonthStatistics = (month: string) => request<{ month: string; days: SeedingTickDay[] }>(`/api/seeding/statistics/month?month=${encodeURIComponent(month)}`);
export const getSeedingDayStatistics = (day: string) => request<SeedingTickDetail[]>(`/api/seeding/statistics/day?day=${encodeURIComponent(day)}`);
export const addSeedingPost = (id: string, body: { url: string; note?: string; day?: string }) => request<SeedingPost>(`/api/seeding/accounts/${encodeURIComponent(id)}/posts`, { method: "POST", body: JSON.stringify(body) });
export const createSeedingAccount = (body: Partial<SeedingAccount>) => request<SeedingAccount>("/api/seeding/accounts", { method: "POST", body: JSON.stringify(body) });
export const patchSeedingAccount = (id: string, body: Partial<SeedingAccount>) => request<SeedingAccount>(`/api/seeding/accounts/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
export const deleteSeedingAccount = (id: string) => request(`/api/seeding/accounts/${encodeURIComponent(id)}`, { method: "DELETE" });
export const restoreSeedingAccount = (id: string) => request(`/api/seeding/accounts/${encodeURIComponent(id)}/restore`, { method: "POST" });
export const createSeedingNetwork = (name: string) => request<SeedingNetwork>("/api/seeding/networks", { method: "POST", body: JSON.stringify({ name }) });
export const updateSeedingNetwork = (id: string, body: Partial<SeedingNetwork>) => request<SeedingNetwork>(`/api/seeding/networks/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
export const deleteSeedingNetwork = (id: string) => request(`/api/seeding/networks/${encodeURIComponent(id)}`, { method: "DELETE" });
export const patchSeedingPost = (id: string, body: Partial<SeedingPost>) => request<SeedingPost>(`/api/seeding/posts/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
export const deleteSeedingPost = (id: string) => request(`/api/seeding/posts/${encodeURIComponent(id)}`, { method: "DELETE" });

export function markAssetPosted(
  asset: Pick<StoredAsset, "folder" | "filename">,
  posted: boolean,
  extra?: { postUrl?: string; channel?: string; postedAt?: string },
) {
  return request<{
    posted: boolean;
    postUrl?: string | null;
    channel?: string | null;
    postedAt?: string | null;
  }>(`/assets/posted`, {
    method: "PATCH",
    body: JSON.stringify({
      folder: asset.folder,
      filename: asset.filename,
      posted,
      ...extra,
    }),
  });
}

export type ImportSummary = {
  id: string;
  actor: string;
  runId: string;
  cost: number | null;
  counts: { total: number; added: number; duplicate: number; error: number };
  rawBytes: number;
  mapperError: string | null;
  rawUnavailable?: boolean;
  submittedBy: string | null;
  createdAt: string | null;
};

export type ImportResultRow = {
  index: number;
  outcome: "added" | "duplicate" | "error";
  name?: string;
  leadId?: string;
  matchedOn?: string[];
  field?: string;
  reason?: string;
  enriched?: string[];
};

export async function getImports() {
  const rows: ImportSummary[] = [];
  const limit = 200;
  for (let skip = 0; ; skip += limit) {
    const page = await request<ImportSummary[]>(`/imports?limit=${limit}&skip=${skip}`);
    rows.push(...page);
    if (page.length < limit) break;
  }
  return rows;
}

export async function getImport(id: string) {
  const limit = 200;
  const first = await request<ImportSummary & { results: ImportResultRow[]; offset?: number }>(`/imports/${encodeURIComponent(id)}?offset=0&limit=${limit}`);
  const results = [...first.results];
  for (let offset = limit; first.results.length === limit; offset += limit) {
    const page = await request<{ results: ImportResultRow[] }>(`/imports/${encodeURIComponent(id)}?offset=${offset}&limit=${limit}`);
    results.push(...page.results);
    if (page.results.length < limit) break;
  }
  return { ...first, results };
}

export function getImportRaw(id: string) {
  return request<unknown>(`/imports/${encodeURIComponent(id)}/raw`);
}

export function reprocessImport(id: string) {
  return request<ImportSummary & { results: ImportResultRow[] }>(
    `/imports/${encodeURIComponent(id)}/reprocess`,
    { method: "POST" },
  );
}

export async function getMissingContacts() {
  const rows: Array<Lead & { missingWhatsapp: boolean; missingInstagram: boolean }> = [];
  const limit = 200;
  for (let skip = 0; ; skip += limit) {
    const page = await request<Array<Lead & { missingWhatsapp: boolean; missingInstagram: boolean }>>(`/leads/missing-contact?limit=${limit}&skip=${skip}`);
    rows.push(...page);
    if (page.length < limit) break;
  }
  return rows;
}

export type LeadMessage = {
  _id: string;
  direction: string;
  channel: string;
  body?: string;
  summary?: string;
  occurredAt: string;
  loggedAt?: string;
  loggedBy?: string;
  loggedByKeyId?: string;
  actorLabel?: string;
  actorType?: string;
};

export type CommercialDoc = {
  _id: string;
  kind: "quote" | "order";
  currency: string;
  total: number;
  lines: { product: string; quantity: number; unitPrice: number; unit?: string; lineTotal?: number }[];
  createdAt?: string;
  cancelled?: boolean;
  cancelledAt?: string;
  cancelReason?: string;
  quoteNumber?: string;
  validUntil?: string;
  orderCreated?: boolean;
  orderId?: string | null;
  sentAt?: string;
  sentBy?: string;
  discount?: number;
  customerText?: string;
};

export type StatusEvent = {
  from?: string;
  to: string;
  at: string;
  actorLabel?: string;
  lostReason?: string;
};

export type ScoreEvent = { oldScore: number; newScore: number; at: string; actorLabel?: string; actorType?: string };

export function getScoreHistory(id: string) {
  return request<ScoreEvent[]>(`/leads/${encodeURIComponent(id)}/score-history`);
}

export function getLeadMessages(id: string) {
  return request<LeadMessage[]>(`/leads/${encodeURIComponent(id)}/messages`);
}

export function logLeadMessage(
  id: string,
  body: {
    direction: string;
    channel?: string;
    text?: string;
    summary?: string;
    templateId?: string;
    occurredAt?: string;
  },
) {
  return request<{ lead: Lead; warning?: string }>(`/leads/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getQuotes(id: string) {
  return request<CommercialDoc[]>(`/leads/${encodeURIComponent(id)}/quotes`);
}

export function getOrders(id: string) {
  return request<CommercialDoc[]>(`/leads/${encodeURIComponent(id)}/orders`);
}

export function getLeadQuotes(id: string) {
  return request<CommercialDoc[]>(`/leads/${encodeURIComponent(id)}/quotes`);
}

export function markQuoteSent(leadId: string, quoteId: string, input: { channel?: string; body?: string; content?: string; templateId?: string } = {}) {
  return request<{ quoteId: string; quoteNumber: string; sentAt: string; sentBy: string }>(`/leads/${encodeURIComponent(leadId)}/quotes/${encodeURIComponent(quoteId)}/mark-sent`, {
    method: "POST", body: JSON.stringify(input),
  });
}

export function createOrderFromQuote(quoteId: string) {
  return request<CommercialDoc>(`/api/pricing/${encodeURIComponent(quoteId)}/order`, { method: "POST" });
}

export function addCommercial(
  id: string,
  kind: "quote" | "order",
  body: {
    currency: string;
    lines: { product: string; quantity: number; unitPrice: number }[];
  },
) {
  return request<CommercialDoc>(
    `/leads/${encodeURIComponent(id)}/${kind === "quote" ? "quotes" : "orders"}`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function cancelOrder(leadId: string, orderId: string, reason: string) {
  return request<CommercialDoc>(`/leads/${encodeURIComponent(leadId)}/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST", body: JSON.stringify({ reason }),
  });
}

export function updateOrder(leadId: string, orderId: string, body: { currency: string; lines: { product: string; quantity: number; unitPrice: number }[] }) {
  return request<CommercialDoc>(`/leads/${encodeURIComponent(leadId)}/orders/${encodeURIComponent(orderId)}`, {
    method: "PATCH", body: JSON.stringify(body),
  });
}

export function getStatusHistory(id: string) {
  return request<StatusEvent[]>(
    `/leads/${encodeURIComponent(id)}/status-history`,
  );
}

export function setDoNotContact(
  id: string,
  doNotContact: boolean,
  reason?: string,
  note?: string,
) {
  return request<Lead>(`/leads/${encodeURIComponent(id)}/do-not-contact`, {
    method: "PATCH",
    body: JSON.stringify({ doNotContact, reason, note }),
  });
}

export type Report = {
  range: { from: string; to: string };
  leadsByDay: {
    date: string;
    source: string;
    country: string;
    count: number;
  }[];
  statusCounts: { status: string; count: number }[];
  messagesSent: number;
  replies: number;
  repliedLeads?: number;
  replyRate: number;
  replyRateDefinition?: string;
  scoreDistributionInRange?: { range: string; count: number }[];
  scoreDistribution?: { range: string; count: number }[];
  scoreDistributionDefinition?: string;
  mediaPosted: number;
  importsByDay: {
    date: string;
    runs: number;
    added: number;
    duplicate: number;
    error: number;
    cost: number;
  }[];
  revenue: { currency: string; total: number; orders: number }[];
  averageTimeToCloseHours: number | null;
  crawl: { runs: number; received: number; added: number; duplicates: number; errors: number };
  contactQuality: { missing: number; phoneNeedsReview: number; scoreBands: { band: string; count: number }[] };
  contactChannels: { channel: string; count: number }[];
  lostReasons: { reason: string; count: number }[];
  templatePerformance: { id: string; name: string; channel: string; used: number; replies: number; replyRate: number | null }[];
  doNotContact: number;
  mediaLibraries: { library: string; total: number; posted: number; unposted: number }[];
  bySales?: { id: string; name: string; droppedBeforeMessage: number; replyRate?: number }[];
  droppedBeforeMessage?: number;
};

export type GeoReport = {
  byCountry: { country: string; countryCode?: string; count: number }[];
  byCity: { city: string; country: string; countryCode?: string; count: number }[];
};

export function getGeoReport(range?: { from?: string; to?: string }) {
  const params = new URLSearchParams();
  if (range?.from) params.set("from", range.from);
  if (range?.to) params.set("to", range.to);
  const query = params.size ? `?${params}` : "";
  return request<GeoReport>(`/reports/geo${query}`);
}

export function getReport(range?: { from?: string; to?: string }) {
  const params = new URLSearchParams();
  if (range?.from) params.set("from", range.from);
  if (range?.to) params.set("to", range.to);
  const query = params.size ? `?${params}` : "";
  return request<Report>(`/reports${query}`);
}
