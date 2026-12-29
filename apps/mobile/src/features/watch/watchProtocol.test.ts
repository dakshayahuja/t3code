import { describe, expect, it } from "vite-plus/test";

import { buildWatchSnapshot, parseWatchAction, type WatchThreadInput } from "./watchProtocol";

function thread(
  overrides: Partial<WatchThreadInput> & Pick<WatchThreadInput, "threadId">,
): WatchThreadInput {
  return {
    environmentId: "env",
    title: overrides.threadId,
    projectTitle: "App",
    branch: "main",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    runtimeStatus: "idle",
    lastError: null,
    updatedAt: "2026-10-28T00:00:00.000Z",
    ...overrides,
  };
}

describe("buildWatchSnapshot", () => {
  it("keeps agents the watch can act on and puts approvals first", () => {
    const snapshot = buildWatchSnapshot(
      [
        thread({
          threadId: "done",
          runtimeStatus: "completed",
          updatedAt: "2026-10-28T03:00:00.000Z",
        }),
        thread({
          threadId: "work",
          runtimeStatus: "running",
          updatedAt: "2026-10-28T02:00:00.000Z",
        }),
        thread({
          threadId: "ask",
          hasPendingApprovals: true,
          runtimeStatus: "waiting",
          updatedAt: "2026-10-28T01:00:00.000Z",
        }),
      ],
      "2026-10-28T04:00:00.000Z",
    );

    expect(snapshot.agents.map((agent) => agent.threadId)).toEqual(["ask", "work"]);
    expect(snapshot.agents[0]).toMatchObject({
      phase: "waiting_for_approval",
      status: "Needs approval",
      projectTitle: "App",
    });
  });

  it("shows a failed run and a waiting run without treating idle threads as work", () => {
    const snapshot = buildWatchSnapshot(
      [
        thread({ threadId: "quiet" }),
        thread({
          threadId: "broke",
          runtimeStatus: "failed",
          lastError: "The command exited",
          branch: null,
        }),
        thread({ threadId: "hold", runtimeStatus: "waiting" }),
      ],
      "2026-10-28T04:00:00.000Z",
    );

    expect(snapshot.agents.map((agent) => [agent.threadId, agent.status])).toEqual([
      ["broke", "Failed"],
      ["hold", "Waiting"],
    ]);
    expect(snapshot.agents[0]?.detail).toBe("The command exited");
  });
});

describe("parseWatchAction", () => {
  it("accepts an approval and a dictated reply", () => {
    expect(
      parseWatchAction(
        JSON.stringify({
          version: 1,
          kind: "action",
          id: "1",
          action: "approve",
          environmentId: "env",
          threadId: "thread",
        }),
      ),
    ).toMatchObject({ action: "approve", text: "" });

    expect(
      parseWatchAction(
        JSON.stringify({
          version: 1,
          kind: "action",
          id: "2",
          action: "reply",
          environmentId: "env",
          threadId: "thread",
          text: "  ship it  ",
        }),
      ),
    ).toMatchObject({ action: "reply", text: "ship it" });
  });

  it("rejects a reply with no text and an unknown version", () => {
    expect(
      parseWatchAction(
        JSON.stringify({
          version: 1,
          kind: "action",
          id: "3",
          action: "reply",
          environmentId: "env",
          threadId: "thread",
          text: "   ",
        }),
      ),
    ).toBeNull();
    expect(parseWatchAction(JSON.stringify({ version: 2, kind: "refresh" }))).toBeNull();
    expect(parseWatchAction("not json")).toBeNull();
    expect(parseWatchAction(JSON.stringify({ version: 1, kind: "refresh" }))).toEqual({
      kind: "refresh",
    });
  });
});
