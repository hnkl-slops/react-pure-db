import { createContext, createElement, Suspense } from "react";
import type { ReactNode } from "react";
import createReconciler from "react-reconciler";
import type { Fiber, ReactContext } from "react-reconciler";
import { ConcurrentRoot, DefaultEventPriority, NoEventPriority } from "react-reconciler/constants.js";
import type { ActivityMode, HostNode, HostProps } from "./elements.ts";

interface Parent {
  children: HostNode[];
}

export interface RenderedTree {
  nodes: HostNode[];
  /** Callbacks of `useLayoutEffect`, which belong before COMMIT. */
  layoutEffects: Effect[];
  /** Callbacks of `useEffect`, which belong after COMMIT. */
  passiveEffects: Effect[];
}

type Effect = () => unknown;

interface Container extends Parent {
  takeEffects: () => void;
  onProgress: () => void;
}

/** Interrupts a render that waits for a promise. */
export class Suspended extends Error {
  /** Resolves when it is worth rendering again. */
  readonly resumed: Promise<void>;

  constructor(resumed: Promise<void>) {
    super("The render is waiting for a promise.");
    this.resumed = resumed;
  }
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
  HostType, ElementProps, Container, HostNode, never, never, never, never, never, HostNode,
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

  createInstance(...[type, props, , , fiber]) {
    if (!HOST_TYPES.has(type)) throw new Error(`<${type}> is not a table.`);
    return { type, props: omitChildren(props), mode: findActivityMode(fiber), children: [] } as HostNode;
  },
  createTextInstance(text) {
    throw new Error(`Text "${text}" cannot be stored outside a column.`);
  },
  appendInitialChild: append,
  appendChild: append,
  appendChildToContainer: append,
  insertBefore: insert,
  insertInContainerBefore: insert,
  removeChild: remove,
  removeChildFromContainer: remove,
  clearContainer(container) {
    container.children = [];
  },
  commitUpdate(...[instance, , , props]) {
    instance.props = omitChildren(props);
  },
  // Hiding is written to the database from the mode of each node, so the tree itself does not change.
  hideInstance() {},
  unhideInstance() {},
  hideTextInstance() {},
  unhideTextInstance() {},
  finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false,
  getRootHostContext: () => ({}),
  getChildHostContext: (parent) => parent,
  getPublicInstance: (instance) => instance as HostNode,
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

/** Renders an element synchronously without running its effects. Throws `Suspended` when the result is incomplete. */
export function renderToTree(element: ReactNode): RenderedTree {
  const layoutEffects: Effect[] = [];
  const passiveEffects: Effect[] = [];
  const container: Container = {
    children: [],
    onProgress() {},
    // React switches to the new tree only after this call.
    takeEffects: () => takeEffects(root.current.alternate, layoutEffects, passiveEffects),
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
  if (showsFallback(root.current)) {
    throw new Suspended(
      new Promise((resolve) => {
        container.onProgress = resolve;
      }),
    );
  }
  return { nodes: container.children, layoutEffects, passiveEffects };
}

// The numbers below are React's own and may change with any version of react-reconciler.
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

const skipEffect: Effect = () => undefined;

interface HookEffect {
  tag: number;
  create: Effect;
  next: HookEffect;
}

/** Collects effects in the order React runs them, children first, and keeps React from running them itself. */
function takeEffects(fiber: Fiber | null, layoutEffects: Effect[], passiveEffects: Effect[]): void {
  if (!fiber) return;
  const isHidden = fiber.tag === OFFSCREEN_COMPONENT_TAG && fiber.memoizedState !== null;
  if (!isHidden) takeEffects(fiber.child, layoutEffects, passiveEffects);

  const lastEffect: HookEffect | undefined = (fiber.updateQueue as { lastEffect?: HookEffect } | null)?.lastEffect;
  let effect = lastEffect;
  while (effect) {
    effect = effect.next;
    if (effect.create !== skipEffect && effect.tag & (LAYOUT_EFFECT | PASSIVE_EFFECT)) {
      (effect.tag & LAYOUT_EFFECT ? layoutEffects : passiveEffects).push(effect.create);
      // React runs effects inside Suspense regardless of whether they are marked as due.
      effect.create = skipEffect;
    }
    if (effect === lastEffect) break;
  }
  takeEffects(fiber.sibling, layoutEffects, passiveEffects);
}

/** A hidden `<Activity>` hides everything inside it, including the visible ones. */
function findActivityMode(fiber: Fiber): ActivityMode | null {
  let mode: ActivityMode | null = null;
  for (let ancestor = fiber.return; ancestor; ancestor = ancestor.return) {
    if (ancestor.tag !== ACTIVITY_COMPONENT_TAG) continue;
    if (ancestor.pendingProps.mode === "hidden") return "hidden";
    mode = "visible";
  }
  return mode;
}

/** The host tree looks the same with a fallback in it, so only React's own tree can tell. */
function showsFallback(fiber: Fiber | null): boolean {
  if (!fiber) return false;
  if (fiber.tag === SUSPENSE_COMPONENT_TAG && fiber.memoizedState !== null) return true;
  return showsFallback(fiber.child) || showsFallback(fiber.sibling);
}

function omitChildren(props: ElementProps): HostProps[HostType] {
  return Object.fromEntries(Object.entries(props).filter(([name]) => name !== "children")) as HostProps[HostType];
}

function append(parent: Parent, child: HostNode): void {
  remove(parent, child);
  parent.children.push(child);
}

function insert(parent: Parent, child: HostNode, before: HostNode): void {
  remove(parent, child);
  parent.children.splice(parent.children.indexOf(before), 0, child);
}

function remove(parent: Parent, child: HostNode): void {
  parent.children = parent.children.filter((candidate) => candidate !== child);
}
