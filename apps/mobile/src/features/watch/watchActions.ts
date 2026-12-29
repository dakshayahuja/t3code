import {
  runAtomCommand,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type { PendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import {
  AuthOrchestrationOperateScope,
  EnvironmentId,
  MessageId,
  ThreadId,
  type ProviderUserInputAnswers,
  type RuntimeRequestId,
} from "@t3tools/contracts";

import { uuidv4 } from "../../lib/uuid";
import { appAtomRegistry } from "../../state/atom-registry";
import { readEnvironmentScope } from "../../state/session";
import {
  environmentThreadDetails,
  environmentThreadShells,
  environmentThreads,
  threadEnvironment,
} from "../../state/threads";
import type { WatchAction } from "./watchProtocol";

const PENDING_WAIT_MS = 6_000;
const FAILED_TO_SEND = "The iPhone could not send that.";

export interface WatchActionResult {
  readonly ok: boolean;
  readonly message: string;
}

function failureText(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  if (typeof error === "string" && error.length > 0) return error;
  return FAILED_TO_SEND;
}

function commandFailure<A, E>(result: AtomCommandResult<A, E>): string | null {
  if (result._tag === "Success") return null;
  return failureText(squashAtomCommandFailure(result));
}

function settled<A, E>(result: AtomCommandResult<A, E>, success: string): WatchActionResult {
  const failure = commandFailure(result);
  return failure === null ? { ok: true, message: success } : { ok: false, message: failure };
}

function refused(message: string): WatchActionResult {
  return { ok: false, message };
}

async function withPendingRequests(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  run: (pending: PendingThreadRequests | null) => Promise<WatchActionResult>,
): Promise<WatchActionResult> {
  const atom = environmentThreadDetails.pendingRequestsAtom({ environmentId, threadId });
  const release = appAtomRegistry.mount(environmentThreads.stateAtom(environmentId, threadId));
  try {
    return await run(await waitForPending(atom));
  } finally {
    release();
  }
}

function waitForPending(
  atom: ReturnType<typeof environmentThreadDetails.pendingRequestsAtom>,
): Promise<PendingThreadRequests | null> {
  const current = appAtomRegistry.get(atom);
  if (current) return Promise.resolve(current);
  return new Promise((resolve) => {
    let settledRequest = false;
    let unsubscribe = () => {};
    const finish = (value: PendingThreadRequests | null) => {
      if (settledRequest || value === null || value === undefined) return;
      settledRequest = true;
      clearTimeout(timeout);
      resolve(value);
    };
    const timeout = setTimeout(() => {
      if (settledRequest) return;
      settledRequest = true;
      unsubscribe();
      resolve(appAtomRegistry.get(atom));
    }, PENDING_WAIT_MS);
    unsubscribe = appAtomRegistry.subscribe(atom, finish);
    if (settledRequest) {
      unsubscribe();
      return;
    }
    finish(appAtomRegistry.get(atom));
    if (settledRequest) unsubscribe();
  });
}

async function respond(
  action: WatchAction,
  environmentId: EnvironmentId,
  threadId: ThreadId,
  requestId: RuntimeRequestId,
  decision: "accept" | "decline",
): Promise<WatchActionResult> {
  const result = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.respondToApproval,
    {
      environmentId,
      input: { threadId, requestId, decision, creationSource: "mobile" },
    },
    { label: `watch ${action.action}`, reportFailure: false },
  );
  return settled(result, decision === "accept" ? "Approved." : "Declined.");
}

async function answerUserInput(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  requestId: RuntimeRequestId,
  answers: ProviderUserInputAnswers,
): Promise<WatchActionResult> {
  const result = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.respondToUserInput,
    {
      environmentId,
      input: { threadId, requestId, answers, creationSource: "mobile" },
    },
    { label: "watch reply", reportFailure: false },
  );
  return settled(result, "Sent.");
}

async function sendReply(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  text: string,
): Promise<WatchActionResult> {
  const shell = appAtomRegistry.get(
    environmentThreadShells.threadShellAtom({ environmentId, threadId }),
  );
  if (!shell) return refused("That thread is not open on this iPhone.");
  const result = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.startTurn,
    {
      environmentId,
      input: {
        creationSource: "mobile",
        threadId,
        message: {
          messageId: MessageId.make(uuidv4()),
          role: "user",
          text,
          attachments: [],
        },
        modelSelection: shell.modelSelection,
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
        dispatchMode: "auto",
      },
    },
    { label: "watch reply", reportFailure: false },
  );
  return settled(result, "Sent.");
}

export async function performWatchAction(action: WatchAction): Promise<WatchActionResult> {
  const environmentId = EnvironmentId.make(action.environmentId);
  const threadId = ThreadId.make(action.threadId);
  if (!readEnvironmentScope(environmentId, AuthOrchestrationOperateScope)) {
    return refused("This iPhone connection cannot operate that thread.");
  }

  if (action.action === "stop") {
    const result = await runAtomCommand(
      appAtomRegistry,
      threadEnvironment.interruptTurn,
      { environmentId, input: { threadId, creationSource: "mobile" } },
      { label: "watch stop", reportFailure: false },
    );
    return settled(result, "Stopped.");
  }

  if (action.action === "reply") {
    return withPendingRequests(environmentId, threadId, async (pending) => {
      const request = pending?.userInputs[0];
      const question = request?.questions.length === 1 ? request.questions[0] : undefined;
      if (
        request &&
        question &&
        request.responseMode !== "message" &&
        request.responseCapability === "live" &&
        question.allowCustomAnswer !== false
      ) {
        return answerUserInput(environmentId, threadId, request.requestId, {
          [question.id]: action.text,
        });
      }
      return sendReply(environmentId, threadId, action.text);
    });
  }

  return withPendingRequests(environmentId, threadId, async (pending) => {
    const approval = pending?.approvals.find(
      (candidate) => candidate.responseCapability === "live",
    );
    if (!approval) return refused("Nothing is waiting for approval.");
    return respond(
      action,
      environmentId,
      threadId,
      approval.requestId,
      action.action === "approve" ? "accept" : "decline",
    );
  });
}
