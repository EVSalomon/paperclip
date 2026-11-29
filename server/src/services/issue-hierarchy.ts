import { and, eq, sql } from "drizzle-orm";
import { companies, issues, type Db } from "@paperclipai/db";
import { MAX_AGENT_TASK_HIERARCHY_DEPTH, type IssueParentAdjustment } from "@paperclipai/shared";

/**
 * `flatten` (the default) applies the agent hierarchy limit: a new parent edge
 * may not make the task deeper than the company's configured depth. Board users
 * pass `allow_nested` and may build trees of any depth.
 */
export type IssueParentDepthPolicy = "flatten" | "allow_nested";

/** One issue on the path from a requested parent up to its tree root. */
export type ParentChainRow = {
  id: string;
  identifier: string | null;
  parentId: string | null;
  conversationAgentId: string | null;
  executionPolicy: unknown;
};

export type ParentPlacement = { effectiveParentId: string | null; adjustment: IssueParentAdjustment | null };

// Ancestor walks are not depth-capped: placement needs the real root even for
// legacy trees deeper than any fixed bound. Both loaders stop on a cycle.

/** Root of a low-trust authorization boundary recorded on an issue's execution policy. */
function lowTrustBoundaryRootIssueId(executionPolicy: unknown): string | null {
  const policy = executionPolicy as { authorizationPolicy?: { trustBoundary?: { rootIssueId?: unknown } | null } | null } | null;
  const root = policy?.authorizationPolicy?.trustBoundary?.rootIssueId;
  return typeof root === "string" && root.length > 0 ? root : null;
}

/**
 * Places a new parent edge given the requested parent's ancestor chain
 * (`chain[0]` is the requested parent, the last entry its root). Under
 * `flatten`, a parent deeper than `maxDepth - subtreeHeight` is replaced by its
 * ancestor at the allowed depth, which makes the task a sibling of the
 * requester. Never throws for depth.
 */
export function placeTaskParent(
  chain: ParentChainRow[],
  policy: IssueParentDepthPolicy,
  maxDepth: number = MAX_AGENT_TASK_HIERARCHY_DEPTH,
  subtreeHeight: number = 1,
): ParentPlacement {
  const requested = chain[0];
  if (!requested || policy === "allow_nested") {
    return { effectiveParentId: requested?.id ?? null, adjustment: null };
  }
  // A parent at depth d (root = 1) puts the moved subtree's deepest node at d + subtreeHeight.
  const maxParentDepth = Math.max(maxDepth - subtreeHeight, 0);
  if (chain.length <= maxParentDepth) return { effectiveParentId: requested.id, adjustment: null };
  const targetIndex = chain.length - maxParentDepth;
  // Low-trust boundaries are subtrees. Never move a task above the root of a
  // boundary that contains the requester; keep the requested parent instead.
  const boundaryRoots = new Set(chain.flatMap((row) => lowTrustBoundaryRootIssueId(row.executionPolicy) ?? []));
  if (chain.slice(0, Math.max(targetIndex, 0)).some((row) => boundaryRoots.has(row.id))) {
    return { effectiveParentId: requested.id, adjustment: null };
  }
  const target = maxParentDepth > 0 ? chain[targetIndex] : null;
  // Conversations never take new children; legacy trees under one fall back to top level.
  const effective = target && !target.conversationAgentId ? target : null;
  return {
    effectiveParentId: effective?.id ?? null,
    adjustment: {
      reason: "max_agent_depth",
      applied: true,
      requestedParent: { id: requested.id, identifier: requested.identifier },
      effectiveParent: effective ? { id: effective.id, identifier: effective.identifier } : null,
    },
  };
}

/**
 * Callers authorize the parent they request. When depth placement moves a task
 * above that parent, the ancestor is written only if the caller also authorized
 * it and says so with `expectedParentId` (the routes and the runner do). Other
 * callers get standalone work instead: no structural parent, never an edge
 * under an ancestor nobody checked.
 */
export function confirmPlacement(placement: ParentPlacement, expectedParentId: string | null | undefined): ParentPlacement {
  if (expectedParentId !== undefined || !placement.adjustment?.applied || placement.effectiveParentId === null) {
    return placement;
  }
  return { effectiveParentId: null, adjustment: { ...placement.adjustment, effectiveParent: null } };
}

/** Loads a company's agent task hierarchy depth for flatten placement. */
export async function loadCompanyAgentTaskHierarchyDepth(db: Pick<Db, "select">, companyId: string): Promise<number> {
  const [row] = await db
    .select({ agentTaskHierarchyDepth: companies.agentTaskHierarchyDepth })
    .from(companies)
    .where(eq(companies.id, companyId));
  return row?.agentTaskHierarchyDepth ?? MAX_AGENT_TASK_HIERARCHY_DEPTH;
}

/** Height of an issue's descendant subtree; the issue itself counts as 1. */
export async function loadIssueSubtreeHeight(db: Pick<Db, "execute">, companyId: string, issueId: string): Promise<number> {
  const result = await db.execute(sql`
    WITH RECURSIVE subtree AS (
      SELECT ${issues.id} AS id, 1 AS height, ARRAY[${issues.id}] AS path
      FROM ${issues}
      WHERE ${issues.companyId} = ${companyId} AND ${issues.id} = ${issueId}
      UNION ALL
      SELECT child.id, subtree.height + 1, subtree.path || child.id
      FROM ${issues} AS child
      JOIN subtree ON child.parent_id = subtree.id
      WHERE child.company_id = ${companyId}
        AND NOT child.id = ANY(subtree.path)
    )
    SELECT COALESCE(MAX(height), 1)::int AS height FROM subtree
  `);
  const rows = (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as Array<{ height: number }>;
  return rows[0]?.height ?? 1;
}

/** Loads a requested parent's ancestor chain in one recursive query. Empty when it does not exist. */
export async function loadParentChain(
  db: Pick<Db, "execute">,
  companyId: string,
  parentId: string,
): Promise<ParentChainRow[]> {
  const result = await db.execute(sql`
    WITH RECURSIVE chain AS (
      SELECT ${issues.id} AS id, ${issues.identifier} AS identifier, ${issues.parentId} AS parent_id,
        ${issues.conversationAgentId} AS conversation_agent_id, ${issues.executionPolicy} AS execution_policy,
        1 AS depth, ARRAY[${issues.id}] AS path
      FROM ${issues}
      WHERE ${issues.companyId} = ${companyId} AND ${issues.id} = ${parentId}
      UNION ALL
      SELECT parent.id, parent.identifier, parent.parent_id, parent.conversation_agent_id, parent.execution_policy,
        chain.depth + 1, chain.path || parent.id
      FROM ${issues} AS parent
      JOIN chain ON parent.id = chain.parent_id
      WHERE parent.company_id = ${companyId}
        AND NOT parent.id = ANY(chain.path)
    )
    SELECT id, identifier, parent_id, conversation_agent_id, execution_policy FROM chain ORDER BY depth
  `);
  const rows = (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as Array<{
    id: string; identifier: string | null; parent_id: string | null; conversation_agent_id: string | null; execution_policy: unknown;
  }>;
  return rows.map((row) => ({
    id: row.id,
    identifier: row.identifier,
    parentId: row.parent_id,
    conversationAgentId: row.conversation_agent_id,
    executionPolicy: row.execution_policy,
  }));
}

/** Loads an ancestor chain one issue at a time through a caller-supplied, company-scoped reader. */
export async function loadParentChainWith(
  load: (id: string) => Promise<ParentChainRow | null>,
  parentId: string,
): Promise<ParentChainRow[]> {
  const chain: ParentChainRow[] = [];
  const visited = new Set<string>();
  let nextId: string | null = parentId;
  while (nextId && !visited.has(nextId)) {
    visited.add(nextId);
    const row = await load(nextId);
    if (!row) break;
    chain.push(row);
    nextId = row.parentId;
  }
  return chain;
}

/**
 * Resolves the parent a new edge should use. Unknown parents pass through
 * unchanged so the caller's own existence and authorization checks still apply.
 */
export async function resolveNewTaskParent(
  db: Pick<Db, "execute" | "select">,
  companyId: string,
  requestedParentId: string | null | undefined,
  policy: IssueParentDepthPolicy = "flatten",
  maxDepth?: number,
): Promise<ParentPlacement> {
  if (!requestedParentId || policy === "allow_nested") {
    return { effectiveParentId: requestedParentId ?? null, adjustment: null };
  }
  const chain = await loadParentChain(db, companyId, requestedParentId);
  if (chain.length === 0) return { effectiveParentId: requestedParentId, adjustment: null };
  const depthLimit = maxDepth ?? (await loadCompanyAgentTaskHierarchyDepth(db, companyId));
  return placeTaskParent(chain, policy, depthLimit, 1);
}

/**
 * Plans a parent change for an existing issue from the requested parent's
 * chain. Under `flatten`, a move is clamped to the deepest ancestor that keeps
 * the moved subtree within the company depth limit; when the subtree itself is
 * taller than the limit, the move is skipped (`parentId: undefined`). Never
 * throws for depth.
 */
export function planParentChange(
  existing: { id: string; parentId: string | null },
  chain: ParentChainRow[],
  requestedParentId: string,
  subtreeHeight: number,
  currentParent: { id: string; identifier: string | null } | null,
  policy: IssueParentDepthPolicy,
  maxDepth: number = MAX_AGENT_TASK_HIERARCHY_DEPTH,
): { parentId: string | null | undefined; adjustment: IssueParentAdjustment | null } {
  const requested = chain[0];
  if (policy === "allow_nested" || requestedParentId === existing.parentId || !requested) {
    return { parentId: requestedParentId, adjustment: null };
  }
  if (subtreeHeight > maxDepth) {
    return {
      parentId: undefined,
      adjustment: {
        reason: "has_children",
        applied: false,
        requestedParent: { id: requested.id, identifier: requested.identifier },
        effectiveParent: currentParent,
      },
    };
  }
  const placement = placeTaskParent(chain, "flatten", maxDepth, subtreeHeight);
  const movedIndex = chain.findIndex((row) => row.id === existing.id);
  const parentIndex = chain.findIndex((row) => row.id === placement.effectiveParentId);
  if (placement.effectiveParentId !== null && movedIndex >= 0 && parentIndex >= 0 && parentIndex <= movedIndex) {
    return { parentId: undefined, adjustment: { reason: "has_children", applied: false, requestedParent: { id: requested.id, identifier: requested.identifier }, effectiveParent: currentParent } };
  }
  return { parentId: placement.effectiveParentId, adjustment: placement.adjustment };
}

/** Database-backed {@link planParentChange} for the issue service. */
export async function planIssueParentChange(
  db: Pick<Db, "execute" | "select">,
  existing: { id: string; companyId: string; parentId: string | null },
  requestedParentId: string,
  policy: IssueParentDepthPolicy = "flatten",
  maxDepth?: number,
) {
  if (policy === "allow_nested" || requestedParentId === existing.parentId) {
    return { parentId: requestedParentId as string | null | undefined, adjustment: null as IssueParentAdjustment | null };
  }
  const depthLimit = maxDepth ?? (await loadCompanyAgentTaskHierarchyDepth(db, existing.companyId));
  const [chain, subtreeHeight] = await Promise.all([
    loadParentChain(db, existing.companyId, requestedParentId),
    loadIssueSubtreeHeight(db, existing.companyId, existing.id),
  ]);
  const [currentParent] = existing.parentId
    ? await db
        .select({ id: issues.id, identifier: issues.identifier })
        .from(issues)
        .where(and(eq(issues.companyId, existing.companyId), eq(issues.id, existing.parentId)))
    : [];
  return planParentChange(
    existing,
    chain,
    requestedParentId,
    subtreeHeight,
    currentParent ? { id: currentParent.id, identifier: currentParent.identifier } : null,
    policy,
    depthLimit,
  );
}

/** Adds `parentAdjusted` to a create/update result only when the parent was adjusted. */
export function withParentAdjustment<T extends object>(
  issue: T,
  adjustment: IssueParentAdjustment | null,
): T & { parentAdjusted?: IssueParentAdjustment } {
  return adjustment ? { ...issue, parentAdjusted: adjustment } : issue;
}