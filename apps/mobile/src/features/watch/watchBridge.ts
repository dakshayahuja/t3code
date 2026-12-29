import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { appAtomRegistry } from "../../state/atom-registry";
import { environmentProjects } from "../../state/projects";
import { environmentThreadShells } from "../../state/threads";
import { performWatchAction } from "./watchActions";
import { buildWatchSnapshot, parseWatchAction, type WatchThreadInput } from "./watchProtocol";

interface WatchNativeEvent {
  readonly id?: string;
  readonly payload?: string;
}

interface T3WatchNative {
  start(): void;
  publishSnapshot(json: string): void;
  completeAction(id: string, ok: boolean, message: string): void;
  addListener(
    event: "action" | "refresh",
    listener: (event: WatchNativeEvent) => void,
  ): { remove(): void };
}

const nativeWatch = requireOptionalNativeModule<T3WatchNative>("T3Watch");
const PUBLISH_DEBOUNCE_MS = 400;

function threadsFromShells(): WatchThreadInput[] {
  const projects = appAtomRegistry.get(environmentProjects.projectsAtom);
  const titles = new Map(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project.title] as const),
  );
  return appAtomRegistry.get(environmentThreadShells.threadShellsAtom).map((shell) => ({
    environmentId: shell.environmentId,
    threadId: shell.id,
    title: shell.title,
    projectTitle: titles.get(`${shell.environmentId}:${shell.projectId}`) ?? "Project",
    branch: shell.branch,
    hasPendingApprovals: shell.hasPendingApprovals,
    hasPendingUserInput: shell.hasPendingUserInput,
    runtimeStatus: shell.runtime?.status ?? null,
    lastError: shell.runtime?.lastError ?? null,
    updatedAt: shell.updatedAt,
  }));
}

export function installWatchBridge(): () => void {
  if (Platform.OS !== "ios" || nativeWatch === null) return () => {};
  const watch = nativeWatch;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const publish = () => {
    timer = undefined;
    if (disposed) return;
    const snapshot = buildWatchSnapshot(threadsFromShells(), new Date().toISOString());
    watch.publishSnapshot(JSON.stringify(snapshot));
  };

  const schedule = () => {
    if (disposed) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(publish, PUBLISH_DEBOUNCE_MS);
  };

  const unsubscribers = [
    appAtomRegistry.subscribe(environmentThreadShells.threadShellsAtom, schedule),
    appAtomRegistry.subscribe(environmentProjects.projectsAtom, schedule),
  ];

  const actionSubscription = watch.addListener("action", (event) => {
    const payload = event.payload;
    if (!payload) return;
    const parsed = parseWatchAction(payload);
    if (parsed === null || parsed.kind === "refresh") {
      publish();
      return;
    }
    void performWatchAction(parsed).then(
      (outcome) => {
        watch.completeAction(parsed.id, outcome.ok, outcome.message);
      },
      (error: unknown) => {
        const message = error instanceof Error ? error.message : "The iPhone could not send that.";
        watch.completeAction(parsed.id, false, message);
      },
    );
  });

  const refreshSubscription = watch.addListener("refresh", () => {
    publish();
  });

  watch.start();
  schedule();

  return () => {
    disposed = true;
    if (timer !== undefined) clearTimeout(timer);
    for (const unsubscribe of unsubscribers) unsubscribe();
    actionSubscription.remove();
    refreshSubscription.remove();
  };
}
