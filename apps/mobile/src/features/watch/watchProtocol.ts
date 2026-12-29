export const WATCH_PROTOCOL_VERSION = 1;

export const WATCH_PHASES = [
  "starting",
  "running",
  "waiting_for_approval",
  "waiting_for_input",
  "failed",
  "completed",
] as const;

export type WatchPhase = (typeof WATCH_PHASES)[number];

export const WATCH_ACTIONS = ["approve", "decline", "stop", "reply"] as const;

export type WatchActionName = (typeof WATCH_ACTIONS)[number];

export interface WatchAgent {
  readonly id: string;
  readonly environmentId: string;
  readonly threadId: string;
  readonly projectTitle: string;
  readonly threadTitle: string;
  readonly phase: WatchPhase;
  readonly status: string;
  readonly detail: string;
  readonly updatedAt: string;
}

export interface WatchSnapshot {
  readonly version: typeof WATCH_PROTOCOL_VERSION;
  readonly kind: "snapshot";
  readonly updatedAt: string;
  readonly agents: ReadonlyArray<WatchAgent>;
}

export interface WatchAction {
  readonly version: typeof WATCH_PROTOCOL_VERSION;
  readonly kind: "action";
  readonly id: string;
  readonly action: WatchActionName;
  readonly environmentId: string;
  readonly threadId: string;
  readonly text: string;
}

export interface WatchThreadInput {
  readonly environmentId: string;
  readonly threadId: string;
  readonly title: string;
  readonly projectTitle: string;
  readonly branch: string | null;
  readonly hasPendingApprovals: boolean;
  readonly hasPendingUserInput: boolean;
  readonly runtimeStatus: string | null;
  readonly lastError: string | null;
  readonly updatedAt: string;
}

const MAX_AGENTS = 8;
const MAX_TEXT = 80;

const PHASE_RANK: Record<WatchPhase, number> = {
  waiting_for_approval: 0,
  waiting_for_input: 1,
  failed: 2,
  running: 3,
  starting: 4,
  completed: 5,
};

function clip(value: string, max = MAX_TEXT): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

function presentThread(thread: WatchThreadInput): WatchAgent | null {
  const phase = phaseForThread(thread);
  if (phase === null) return null;
  const detail =
    phase === "failed" ? clip(thread.lastError ?? "", 140) : clip(thread.branch ?? "", 140);
  return {
    id: `${thread.environmentId}:${thread.threadId}`,
    environmentId: thread.environmentId,
    threadId: thread.threadId,
    projectTitle: clip(thread.projectTitle) || "Project",
    threadTitle: clip(thread.title) || "Untitled",
    phase,
    status: statusForPhase(phase, thread.runtimeStatus),
    detail,
    updatedAt: thread.updatedAt,
  };
}

function phaseForThread(thread: WatchThreadInput): WatchPhase | null {
  if (thread.hasPendingApprovals) return "waiting_for_approval";
  if (thread.hasPendingUserInput) return "waiting_for_input";
  switch (thread.runtimeStatus) {
    case "preparing":
    case "queued":
    case "starting":
      return "starting";
    case "running":
    case "waiting":
      return "running";
    case "failed":
      return "failed";
    default:
      return null;
  }
}

function statusForPhase(phase: WatchPhase, runtimeStatus: string | null): string {
  switch (phase) {
    case "waiting_for_approval":
      return "Needs approval";
    case "waiting_for_input":
      return "Needs a reply";
    case "failed":
      return "Failed";
    case "completed":
      return "Done";
    case "starting":
      return "Starting";
    case "running":
      return runtimeStatus === "waiting" ? "Waiting" : "Working";
  }
}

export function buildWatchSnapshot(
  threads: ReadonlyArray<WatchThreadInput>,
  updatedAt: string,
): WatchSnapshot {
  const agents = threads
    .flatMap((thread) => {
      const agent = presentThread(thread);
      return agent === null ? [] : [agent];
    })
    .sort((left, right) => {
      const rank = PHASE_RANK[left.phase] - PHASE_RANK[right.phase];
      if (rank !== 0) return rank;
      return right.updatedAt < left.updatedAt ? -1 : right.updatedAt > left.updatedAt ? 1 : 0;
    })
    .slice(0, MAX_AGENTS);
  return { version: WATCH_PROTOCOL_VERSION, kind: "snapshot", updatedAt, agents };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function parseWatchAction(
  payload: string,
): WatchAction | { readonly kind: "refresh" } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== WATCH_PROTOCOL_VERSION) return null;
  if (parsed.kind === "refresh") return { kind: "refresh" };
  if (parsed.kind !== "action") return null;
  const action = parsed.action;
  if (typeof action !== "string" || !WATCH_ACTIONS.includes(action as WatchActionName)) return null;
  const id = readString(parsed.id);
  const environmentId = readString(parsed.environmentId);
  const threadId = readString(parsed.threadId);
  if (id === null || environmentId === null || threadId === null) return null;
  const text = typeof parsed.text === "string" ? parsed.text.trim() : "";
  if (action === "reply" && text.length === 0) return null;
  return {
    version: WATCH_PROTOCOL_VERSION,
    kind: "action",
    id,
    action: action as WatchActionName,
    environmentId,
    threadId,
    text: text.slice(0, 280),
  };
}
