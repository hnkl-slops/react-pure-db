import { createContext, createElement, Suspense } from "react";
import type { ReactNode } from "react";
import createReconciler from "react-reconciler";
import type { Fiber, ReactContext } from "react-reconciler";
import { ConcurrentRoot, DefaultEventPriority, NoEventPriority } from "react-reconciler/constants.js";
import { getRegion, hasPending } from "./elements.ts";
import type { ActivityMode, HostNode, HostProps, SuspenseNode, TreeNode } from "./elements.ts";

export interface RenderedTree {
  /** Stands for the whole element. It is pending when something waits outside of any `<Suspense>`. */
  root: SuspenseNode;
  /** Resolves when it is worth rendering again, or `null` when nothing waits. */
  resumed: Promise<void> | null;
  /** Callbacks of `useLayoutEffect`, which belong before COMMIT. */
  layoutEffects: Effect[];
  /** Callbacks of `useEffect`, which belong after COMMIT. */
  passiveEffects: Effect[];
}

export interface Effect {
  run: () => unknown;
  /** The region of the `<Suspense>` around the component. */
  region: string;
}

interface Container {
  takeEffects: () => void;
  onProgress: () => void;
}

type HostType = keyof HostProps;
type ElementProps = HostProps[HostType] & { children?: ReactNode };

const HOST_TYPES = new Set<string>([
  "db-row",
  "db-collection",
  "db-unmount",
  "db-transaction",
  "db-fallback",
] satisfies HostType[]);

let updatePriority: number = NoEventPriority;

const reconciler = createReconciler<
  HostType, ElementProps, Container, object, never, never, never, never, never, object,
  object, never, ReturnType<typeof setTimeout>, -1, null, null, never, never, never, never
>({
  rendererPackageName: "react-pure-db",
  rendererVersion: "0.1.0",
  extraDevToolsConfig: null,
  isPrimaryRenderer: false,
  warnsIfNotActing: false,
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  supportsMicrotasks: false,
  bindToConsole: (method, args) => console[method as "error"].bind(console, ...args),

  // Instances carry nothing, because the tree is read from React's own once it is complete.
  createInstance(type) {
    if (!HOST_TYPES.has(type)) throw new Error(`<${type}> is not a table.`);
    return {};
  },
  createTextInstance(text) {
    throw new Error(`Text "${text}" cannot be stored outside a column.`);
  },
  appendInitialChild() {},
  appendChild() {},
  appendChildToContainer() {},
  insertBefore() {},
  insertInContainerBefore() {},
  removeChild() {},
  removeChildFromContainer() {},
  clearContainer() {},
  commitUpdate() {},
  hideInstance() {},
  unhideInstance() {},
  hideTextInstance() {},
  unhideTextInstance() {},
  finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false,
  getRootHostContext: () => ({}),
  getChildHostContext: (parent) => parent,
  getPublicInstance: (instance) => instance,
  prepareForCommit: () => null,
  resetAfterCommit(container) {
    container.takeEffects();
    container.onProgress();
  },
  preparePortalMount() {},
  detachDeletedInstance() {},
  getInstanceFromNode: () => null,
  beforeActiveInstanceBlur() {},
  afterActiveInstanceBlur() {},
  prepareScopeUpdate() {},
  getInstanceFromScope: () => null,

  // React holds back the content after a fallback to avoid flicker, but nobody watches a database.
  scheduleTimeout: (callback) => setTimeout(callback, 0),
  cancelTimeout: clearTimeout,
  noTimeout: -1,
  setCurrentUpdatePriority(priority) {
    updatePriority = priority;
  },
  getCurrentUpdatePriority: () => updatePriority,
  resolveUpdatePriority: () => updatePriority || DefaultEventPriority,
  trackSchedulerEvent() {},
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1.1,
  shouldAttemptEagerTransition: () => false,
  requestPostPaintCallback() {},
  maySuspendCommit: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  preloadInstance: () => true,
  startSuspendingCommit: () => null,
  suspendInstance() {},
  suspendOnActiveViewTransition() {},
  getSuspendedCommitReason: () => null,
  waitForCommitToBeReady: () => null,
  NotPendingTransition: null,
  HostTransitionContext: createContext(null) as unknown as ReactContext<null>,
  resetFormInstance() {},
});

/** Renders an element synchronously without running its effects. */
export function renderToTree(element: ReactNode): RenderedTree {
  const layoutEffects: Effect[] = [];
  const passiveEffects: Effect[] = [];
  const container: Container = {
    onProgress() {},
    // React switches to the new tree only after this call.
    takeEffects: () => takeEffects(root.current.alternate.child, "", "", layoutEffects, passiveEffects),
  };
  const errors: unknown[] = [];
  const root = reconciler.createContainer(
    container,
    ConcurrentRoot,
    null,
    false,
    null,
    "",
    (error) => {
      errors.push(error);
      container.onProgress();
    },
    () => {},
    (error) => errors.push(error),
    () => {},
    null,
  );
  // Without a boundary at the root, a suspended render commits nothing and reports nothing.
  reconciler.updateContainerSync(createElement(Suspense, null, element), root, null, null);
  renderHiddenWithSyncWork(root);
  reconciler.flushSyncWork();
  if (errors.length > 0) throw errors[0];

  const [boundary] = buildNodes(root.current.child, "", null) as [SuspenseNode];
  const resumed = hasPending([boundary])
    ? new Promise<void>((resolve) => {
        container.onProgress = resolve;
      })
    : null;
  return { root: boundary, resumed, layoutEffects, passiveEffects };
}

// The numbers below are React's own and may change with any version of react-reconciler.
const HOST_COMPONENT_TAG = 5;
const SUSPENSE_COMPONENT_TAG = 13;
const ACTIVITY_COMPONENT_TAG = 31;
const OFFSCREEN_COMPONENT_TAG = 22;
const LAYOUT_EFFECT = 1 << 2;
const PASSIVE_EFFECT = 1 << 3;
const SYNC_LANE = 1 << 1;
const SYNC_LANE_INDEX = 1;
const OFFSCREEN_LANE = 1 << 29;

/** React leaves the children of a hidden `<Activity>` for later, but a write has only one render. */
function renderHiddenWithSyncWork(root: { entangledLanes: number; entanglements: number[] }): void {
  root.entangledLanes |= SYNC_LANE | OFFSCREEN_LANE;
  root.entanglements[SYNC_LANE_INDEX]! |= OFFSCREEN_LANE;
}

function buildNodes(first: Fiber | null, parentPath: string, mode: ActivityMode | null): TreeNode[] {
  const nodes: TreeNode[] = [];
  for (let fiber = first; fiber; fiber = fiber.sibling) {
    const path = extendPath(parentPath, fiber);
    if (fiber.tag === HOST_COMPONENT_TAG) {
      const children = buildNodes(fiber.child, path, mode);
      nodes.push({ type: fiber.type, props: omitChildren(fiber.memoizedProps), mode, path, children } as HostNode);
    } else if (fiber.tag === SUSPENSE_COMPONENT_TAG) {
      const isPending = fiber.memoizedState !== null;
      // The fallback follows the content, which React keeps in the tree while it is incomplete.
      const shown = isPending ? fiber.child!.sibling : fiber.child;
      const children = buildNodes(shown, getRegion({ path, isPending }), mode);
      nodes.push({ type: "suspense", path, isPending, children });
    } else if (fiber.tag === ACTIVITY_COMPONENT_TAG) {
      // A hidden `<Activity>` hides everything inside it, including the visible ones.
      const isHidden = mode === "hidden" || fiber.memoizedProps.mode === "hidden";
      nodes.push(...buildNodes(fiber.child, path, isHidden ? "hidden" : "visible"));
    } else {
      nodes.push(...buildNodes(fiber.child, path, mode));
    }
  }
  return nodes;
}

function extendPath(parentPath: string, { key, index }: Fiber): string {
  return `${parentPath}/${key ?? index}`;
}

const skipEffect = () => undefined;

interface HookEffect {
  tag: number;
  create: () => unknown;
  next: HookEffect;
}

/** Collects effects in the order React runs them, children first, and keeps React from running them itself. */
function takeEffects(
  first: Fiber | null,
  parentPath: string,
  region: string,
  layoutEffects: Effect[],
  passiveEffects: Effect[],
): void {
  for (let fiber = first; fiber; fiber = fiber.sibling) {
    if (fiber.tag === OFFSCREEN_COMPONENT_TAG && fiber.memoizedState !== null) continue;
    const path = extendPath(parentPath, fiber);
    if (fiber.tag === SUSPENSE_COMPONENT_TAG) {
      const inner = getRegion({ path, isPending: fiber.memoizedState !== null });
      takeEffects(fiber.child, inner, inner, layoutEffects, passiveEffects);
      continue;
    }
    takeEffects(fiber.child, path, region, layoutEffects, passiveEffects);

    const lastEffect: HookEffect | undefined = (fiber.updateQueue as { lastEffect?: HookEffect } | null)?.lastEffect;
    let effect = lastEffect;
    while (effect) {
      effect = effect.next;
      if (effect.create !== skipEffect && effect.tag & (LAYOUT_EFFECT | PASSIVE_EFFECT)) {
        (effect.tag & LAYOUT_EFFECT ? layoutEffects : passiveEffects).push({ run: effect.create, region });
        // React runs effects inside Suspense regardless of whether they are marked as due.
        effect.create = skipEffect;
      }
      if (effect === lastEffect) break;
    }
  }
}

function omitChildren(props: ElementProps): HostProps[HostType] {
  return Object.fromEntries(Object.entries(props).filter(([name]) => name !== "children")) as HostProps[HostType];
}
