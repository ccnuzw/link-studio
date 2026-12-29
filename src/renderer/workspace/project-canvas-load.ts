import type { ProjectSession } from "@link-studio/core";

export interface ProjectCanvasLoadToken {
  epoch: number;
  projectHandle: string;
}

export interface ProjectCanvasLoadEpoch {
  begin(projectHandle: string): ProjectCanvasLoadToken;
  current(): ProjectCanvasLoadToken | null;
  isCurrent(candidate: ProjectCanvasLoadToken | null | undefined): boolean;
  isCurrentSession(
    candidate: ProjectCanvasLoadToken | null | undefined,
    session: Pick<ProjectSession, "projectHandle"> | null | undefined,
  ): boolean;
}

export function createProjectCanvasLoadEpoch(): ProjectCanvasLoadEpoch {
  let epoch = 0;
  let current: ProjectCanvasLoadToken | null = null;
  return {
    begin(projectHandle) {
      current = { epoch: ++epoch, projectHandle };
      return current;
    },
    current() {
      return current;
    },
    isCurrent(candidate) {
      return candidate !== null && candidate !== undefined && candidate === current;
    },
    isCurrentSession(candidate, session) {
      return (
        candidate !== null &&
        candidate !== undefined &&
        session !== null &&
        session !== undefined &&
        candidate === current &&
        candidate.projectHandle === session.projectHandle
      );
    },
  };
}
