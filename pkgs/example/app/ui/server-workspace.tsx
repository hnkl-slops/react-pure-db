"use client";

import type { ComponentProps } from "react";
import type { Backend } from "@/lib/backend";
import * as actions from "../actions";
import { Workspace } from "./workspace";

const backend: Backend = { ...actions, getFileUrl: ({ id }) => `/files/${id}` };

/** Shows the data that the server keeps. */
export function ServerWorkspace(props: Omit<ComponentProps<typeof Workspace>, "backend">) {
  return <Workspace {...props} backend={backend} />;
}
