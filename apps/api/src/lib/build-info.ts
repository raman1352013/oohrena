/**
 * Which code is running. Render sets RENDER_GIT_COMMIT; other hosts or CI can set GIT_COMMIT.
 * startedAt is when this process started (a deploy starts a new process).
 */
const startedAt = new Date().toISOString();

export function buildInfo() {
  const full = process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT ?? null;
  return { commit: full ? full.slice(0, 7) : null, startedAt };
}
