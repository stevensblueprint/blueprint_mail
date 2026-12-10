import type {
  ApiError,
  AttachmentLinkResponse,
  ComposeRequest,
  ConversationDetail,
  ConversationSummary,
  ListConversationsQuery,
  ListConversationsResponse,
  Me,
  MessagePage,
  PhotoUploadRequest,
  PhotoUploadTicket,
  Profile,
  ProfileUpdate,
  ReplyRequest,
  SendAttemptView,
  SendResponse,
  SesMessageLocation,
  Signature,
  SignatureInput,
  StatusRequest,
  TeamMember,
  Template,
  TemplateInput,
  TrashRequest,
} from "./types";

/** A non-2xx API response, with the server's code, message and (for conflicts) current state. */
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiError["error"]["code"],
    message: string,
    readonly current?: ApiError["error"]["current"],
  ) {
    super(message);
  }
}

/**
 * The request never got an HTTP answer (offline, DNS, connection refused). Kept apart from
 * ApiFailure on purpose: for a send it means "may or may not have gone out", never "refused".
 */
export class NetworkError extends Error {
  constructor() {
    super("Can’t reach the mail service. Check your connection and try again.");
    this.name = "NetworkError";
  }
}

type TokenSource = () => Promise<string | undefined>;

/**
 * Where the bearer token comes from. src/auth sets it: `local-dev:<user>` for the local mail API,
 * or the Cognito ID token (refreshed by Amplify). With `required`, a missing token fails as a 401
 * without calling the API. Until it is set, requests go out unauthenticated.
 */
let tokenSource: TokenSource = async () => undefined;
let tokenRequired = false;
let unauthenticated: (() => void) | undefined;

export function setTokenSource(source: TokenSource, opts?: { required?: boolean }): void {
  tokenSource = source;
  tokenRequired = Boolean(opts?.required);
}

/** Called on every 401 (and on a missing required token), before the request fails. */
export function onUnauthenticated(handler: (() => void) | undefined): void {
  unauthenticated = handler;
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = await tokenSource();
  if (!token && tokenRequired) {
    unauthenticated?.();
    throw new ApiFailure(401, "unauthenticated", "Sign in to continue.");
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    // An abort is the caller's own doing; anything else is the network.
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) throw err;
    throw new NetworkError();
  }
  if (res.ok) return (await res.json()) as T;
  if (res.status === 401) unauthenticated?.();
  let payload: ApiError | undefined;
  try {
    payload = (await res.json()) as ApiError;
  } catch {
    payload = undefined;
  }
  throw new ApiFailure(
    res.status,
    payload?.error.code ?? (res.status === 401 ? "unauthenticated" : "internal"),
    payload?.error.message ?? `The mail service returned an error (${res.status}). Try again in a moment.`,
    payload?.error.current,
  );
}

function query(q: ListConversationsQuery): string {
  const p = new URLSearchParams();
  if (q.mailboxId) p.set("mailboxId", q.mailboxId);
  if (q.view) p.set("view", q.view);
  if (q.q) p.set("q", q.q);
  if (q.cursor) p.set("cursor", q.cursor);
  if (q.limit) p.set("limit", String(q.limit));
  const s = p.toString();
  return s ? `?${s}` : "";
}

const seg = encodeURIComponent;

/**
 * Posts a photo to the storage form a PhotoUploadTicket describes: every field the ticket lists,
 * then the file, last, as `file`. The storage service answers without the mail service's JSON
 * errors, so any refusal reads as one message.
 */
async function uploadToTicket(ticket: PhotoUploadTicket, file: Blob): Promise<void> {
  const form = new FormData();
  for (const [name, value] of Object.entries(ticket.fields)) form.append(name, value);
  form.append("file", file);
  let res: Response;
  try {
    res = await fetch(ticket.url, { method: "POST", body: form });
  } catch {
    throw new NetworkError();
  }
  if (!res.ok) throw new ApiFailure(res.status, "invalid", "The photo didn’t upload. Choose a PNG or JPG up to 1 MB and try again.");
}

export const api = {
  me: (signal?: AbortSignal) => request<Me>("GET", "/me", undefined, signal),
  updateProfile: (body: ProfileUpdate) => request<Profile>("PUT", "/me/profile", body),
  photoUpload: (body: PhotoUploadRequest) => request<PhotoUploadTicket>("POST", "/me/photo/upload", body),
  uploadPhoto: uploadToTicket,
  confirmPhoto: (uploadId: string) => request<Profile>("POST", "/me/photo/confirm", { uploadId }),
  deletePhoto: () => request<Profile>("DELETE", "/me/photo"),
  team: (signal?: AbortSignal) => request<TeamMember[]>("GET", "/team", undefined, signal),
  conversations: (q: ListConversationsQuery, signal?: AbortSignal) =>
    request<ListConversationsResponse>("GET", `/conversations${query(q)}`, undefined, signal),
  conversation: (mailboxId: string, id: string, signal?: AbortSignal) =>
    request<ConversationDetail>("GET", `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}`, undefined, signal),
  /** Messages older than `before` (a cursor from the conversation or an earlier page). */
  messagePage: (mailboxId: string, id: string, before: string, signal?: AbortSignal) =>
    request<MessagePage>(
      "GET",
      `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}/messages?before=${encodeURIComponent(before)}`,
      undefined,
      signal,
    ),
  /** A link to download one message as the original email. It expires after five minutes; 403 on spam. */
  originalLink: (mailboxId: string, id: string, messageId: string) =>
    request<AttachmentLinkResponse>("GET", `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}/messages/${seg(messageId)}/original`),
  setStatus: (mailboxId: string, id: string, body: StatusRequest) =>
    request<ConversationSummary>("POST", `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}/status`, body),
  /** Moves the conversation to Trash; it is deleted for good 30 days later unless restored. */
  trash: (mailboxId: string, id: string, body: TrashRequest) =>
    request<ConversationSummary>("POST", `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}/trash`, body),
  restore: (mailboxId: string, id: string, body: TrashRequest) =>
    request<ConversationSummary>("POST", `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}/restore`, body),
  sesLocation: (mailboxId: string, sesMessageId: string, signal?: AbortSignal) =>
    request<SesMessageLocation>("GET", `/mailboxes/${seg(mailboxId)}/ses/${seg(sesMessageId)}`, undefined, signal),

  // Sending, signatures and templates (composer and settings).
  reply: (mailboxId: string, id: string, body: ReplyRequest) =>
    request<SendResponse>("POST", `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}/reply`, body),
  compose: (body: ComposeRequest) => request<SendResponse>("POST", "/compose", body),
  sendAttempt: (requestKey: string, signal?: AbortSignal) =>
    request<SendAttemptView>("GET", `/send-attempts/${seg(requestKey)}`, undefined, signal),
  attachmentLink: (mailboxId: string, id: string, messageId: string, index: number) =>
    request<AttachmentLinkResponse>(
      "GET",
      `/mailboxes/${seg(mailboxId)}/conversations/${seg(id)}/messages/${seg(messageId)}/attachments/${index}`,
    ),
  signatures: (signal?: AbortSignal) => request<Signature[]>("GET", "/signatures", undefined, signal),
  createSignature: (body: SignatureInput) => request<Signature>("POST", "/signatures", body),
  updateSignature: (id: string, body: SignatureInput) =>
    request<Signature>("PUT", `/signatures/${seg(id)}`, body),
  deleteSignature: (id: string) => request<{ deleted: true }>("DELETE", `/signatures/${seg(id)}`),
  templates: (signal?: AbortSignal) => request<Template[]>("GET", "/templates", undefined, signal),
  createTemplate: (body: TemplateInput) => request<Template>("POST", "/templates", body),
  updateTemplate: (id: string, body: TemplateInput & { expectedVersion: number }) =>
    request<Template>("PUT", `/templates/${seg(id)}`, body),
  deleteTemplate: (id: string, expectedVersion: number) =>
    request<{ deleted: true }>("DELETE", `/templates/${seg(id)}?expectedVersion=${encodeURIComponent(String(expectedVersion))}`),
};
