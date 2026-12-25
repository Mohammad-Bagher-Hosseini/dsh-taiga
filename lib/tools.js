/** Model-facing Taiga tools registered on ctx.tools. */

import { ITEM_KINDS, buildQueryString, truncate, validateRelativeApiPath } from './client.js';

const DEFAULT_TIMEOUT_MS = 30000;
const MAX_JSON_OUTPUT_CHARS = 32000;

function jsonRender(_args, value) {
  const text = JSON.stringify(value, null, 2);
  if (text.length <= MAX_JSON_OUTPUT_CHARS) {
    return [{ type: 'text', text }];
  }
  return [{
    type: 'text',
    text: text.slice(0, MAX_JSON_OUTPUT_CHARS) + `\n... [truncated ${text.length - MAX_JSON_OUTPUT_CHARS} chars; narrow query or use pagination]`,
  }];
}

function makeTool({ name, description, properties, required, readOnly = false, execute }) {
  const tool = {
    name,
    description,
    parameters: {
      type: 'object',
      properties,
      ...(required && required.length > 0 ? { required } : {}),
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object' },
      render: jsonRender,
    },
    host: 'independent',
    timeoutMs: DEFAULT_TIMEOUT_MS,
    // DSH rejects results holding undefined; Taiga omits fields by version and endpoint.
    execute: async (args, exec) => JSON.parse(JSON.stringify(await execute(args, exec))),
  };
  if (readOnly) {
    tool.isConcurrencySafe = () => true;
  }
  return tool;
}

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  return tags.map((t) => (Array.isArray(t) ? String(t[0]) : String(t)));
}

function summarizeProject(p) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: truncate(p.description || '', 240),
    is_private: Boolean(p.is_private),
    total_members: p.total_memberships ?? p.members?.length ?? undefined,
    total_milestones: p.total_milestones ?? undefined,
    modified_date: p.modified_date,
  };
}

function summarizeCatalogEntry(entry) {
  return {
    id: entry.id,
    name: entry.name,
    ...(entry.is_closed !== undefined ? { is_closed: Boolean(entry.is_closed) } : {}),
    ...(entry.order !== undefined ? { order: entry.order } : {}),
    ...(entry.value !== undefined ? { value: entry.value } : {}),
  };
}

function summarizeItem(kind, item) {
  const base = {
    kind,
    id: item.id,
    ref: item.ref,
    subject: item.subject,
    status: item.status_extra_info?.name || item.status,
    status_id: item.status,
    is_closed: Boolean(item.is_closed ?? item.status_extra_info?.is_closed),
    assigned_to: item.assigned_to_extra_info?.full_name_display || item.assigned_to_extra_info?.username || item.assigned_to || null,
    milestone_id: item.milestone ?? null,
    milestone: item.milestone_name ?? null,
    tags: normalizeTags(item.tags),
    version: item.version,
    modified_date: item.modified_date,
  };
  if (kind === 'issue') {
    base.type = item.type;
    base.priority = item.priority;
    base.severity = item.severity;
  }
  if (kind === 'task' && item.user_story !== undefined) {
    base.user_story_id = item.user_story;
  }
  return base;
}

function detailedItem(kind, item, comments) {
  return {
    ...summarizeItem(kind, item),
    project_id: item.project,
    project_slug: item.project_extra_info?.slug || undefined,
    description: truncate(item.description || '', 8000),
    owner: item.owner_extra_info?.full_name_display || item.owner_extra_info?.username || item.owner || null,
    created_date: item.created_date,
    due_date: item.due_date ?? null,
    blocked_note: item.is_blocked ? (item.blocked_note || true) : false,
    ...(item.user_story_extra_info ? { user_story: { id: item.user_story_extra_info.id, ref: item.user_story_extra_info.ref, subject: item.user_story_extra_info.subject } } : {}),
    ...(item.total_points !== undefined ? { total_points: item.total_points } : {}),
    ...(item.tasks ? { total_tasks: item.tasks.length } : {}),
    comments,
  };
}

function pickKind(kind) {
  const meta = ITEM_KINDS[kind];
  if (!meta) {
    throw new Error(`Unsupported item kind: ${kind}. Use userstory, task, issue, or epic.`);
  }
  return meta;
}

function summarizeHistoryComments(history, limit = 15) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((entry) => entry && typeof entry.comment === 'string' && entry.comment.trim() && !entry.delete_comment_date)
    .slice(0, limit)
    .map((entry) => ({
      id: entry.id,
      author: entry.user?.name || entry.user?.username || null,
      created_at: entry.created_at,
      comment: truncate(entry.comment, 1200),
    }));
}

function clampPageSize(value, fallback = 30, max = 100) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) return fallback;
  return Math.min(value, max);
}

const KIND_SCHEMA = {
  type: 'string',
  enum: ['userstory', 'task', 'issue', 'epic'],
  description: 'Taiga work item type.',
};

export function createTaigaTools(client) {
  return [
    makeTool({
      name: 'taiga_status',
      description: 'Check connectivity to the configured Taiga server and report whether valid credentials are stored.',
      readOnly: true,
      properties: {},
      async execute(_args, exec) {
        return client.getStatus(exec.signal);
      },
    }),

    makeTool({
      name: 'taiga_login',
      description: 'Sign in to Taiga with username/password or store an existing auth_token in DSH credentials. Arguments are recorded in the session log, so prefer asking the user to sign in under Settings > Taiga.',
      properties: {
        username: { type: 'string', description: 'Taiga username or email (pair with password).' },
        password: { type: 'string', description: 'Taiga password (pair with username).' },
        auth_token: { type: 'string', description: 'Existing Taiga Bearer JWT auth token (alternative to username/password).' },
        refresh_token: { type: 'string', description: 'Optional refresh token paired with auth_token.' },
      },
      async execute(args, exec) {
        if (args.auth_token) {
          const result = await client.loginWithToken({
            authToken: args.auth_token,
            refreshToken: args.refresh_token,
            signal: exec.signal,
          });
          return { authenticated: true, method: 'token', ...result };
        }
        if (args.username && args.password) {
          const result = await client.loginWithPassword({
            username: args.username,
            password: args.password,
            signal: exec.signal,
          });
          return { authenticated: true, method: 'password', ...result };
        }
        throw new Error('Provide either auth_token or both username and password.');
      },
    }),

    makeTool({
      name: 'taiga_logout',
      description: 'Remove stored Taiga credentials from DSH credentials.',
      properties: {},
      async execute() {
        await client.clearGrant();
        return { logged_out: true };
      },
    }),

    makeTool({
      name: 'taiga_list_projects',
      description: 'List Taiga projects accessible to the current user.',
      readOnly: true,
      properties: {
        member_only: { type: 'boolean', description: 'When true (default), return only projects the authenticated user belongs to.' },
        page: { type: 'integer', description: '1-based page number (default 1).' },
        page_size: { type: 'integer', description: 'Results per page, 1–100 (default 30).' },
      },
      async execute(args, exec) {
        const memberOnly = args.member_only !== false;
        const auth = await client.resolveAuth();
        let memberId;
        if (memberOnly && auth.authToken) {
          const me = await client.getCurrentUser(exec.signal);
          memberId = me.id;
        }
        const page = typeof args.page === 'number' && args.page >= 1 ? args.page : 1;
        const pageSize = clampPageSize(args.page_size, 30, 100);
        const qs = buildQueryString({ member: memberId, page, page_size: pageSize });
        const res = await client.request('GET', `/api/v1/projects${qs}`, { signal: exec.signal });
        const items = Array.isArray(res.data) ? res.data.map(summarizeProject) : [];
        return {
          projects: items,
          ...(res.pagination ? { pagination: res.pagination } : {}),
        };
      },
    }),

    makeTool({
      name: 'taiga_get_project',
      description: 'Get a Taiga project summary with status, type, priority, severity, member, and milestone IDs.',
      readOnly: true,
      properties: {
        project: { type: 'integer', description: 'Project numeric ID (or pass project_slug).' },
        project_slug: { type: 'string', description: 'Project URL slug (or pass project).' },
      },
      async execute(args, exec) {
        let data;
        if (args.project_slug && !args.project) {
          const qs = buildQueryString({ slug: args.project_slug.trim() });
          const res = await client.request('GET', `/api/v1/projects/by_slug${qs}`, { signal: exec.signal });
          data = res.data;
        } else {
          const projectId = await client.resolveProjectId(args.project, args.project_slug, exec.signal);
          const res = await client.request('GET', `/api/v1/projects/${projectId}`, { signal: exec.signal });
          data = res.data;
        }
        return {
          ...summarizeProject(data),
          us_statuses: (data.us_statuses || []).map(summarizeCatalogEntry),
          task_statuses: (data.task_statuses || []).map(summarizeCatalogEntry),
          issue_statuses: (data.issue_statuses || []).map(summarizeCatalogEntry),
          epic_statuses: (data.epic_statuses || []).map(summarizeCatalogEntry),
          issue_types: (data.issue_types || []).map(summarizeCatalogEntry),
          priorities: (data.priorities || []).map(summarizeCatalogEntry),
          severities: (data.severities || []).map(summarizeCatalogEntry),
          points: (data.points || []).map(summarizeCatalogEntry),
          members: (data.members || []).map((m) => ({
            id: m.id,
            username: m.username,
            full_name: m.full_name_display || m.full_name,
            role: m.role_name,
          })),
          milestones: (data.milestones || []).map((ms) => ({
            id: ms.id,
            name: ms.name,
            slug: ms.slug,
            closed: Boolean(ms.closed),
          })),
        };
      },
    }),

    makeTool({
      name: 'taiga_list_milestones',
      description: 'List sprints/milestones for a Taiga project.',
      readOnly: true,
      properties: {
        project: { type: 'integer', description: 'Project numeric ID (or pass project_slug).' },
        project_slug: { type: 'string', description: 'Project URL slug (or pass project).' },
        closed: { type: 'boolean', description: 'Optional filter for closed (true) or open (false) milestones.' },
        page: { type: 'integer', description: '1-based page number (default 1).' },
        page_size: { type: 'integer', description: 'Results per page, 1–100 (default 30).' },
      },
      async execute(args, exec) {
        const projectId = await client.resolveProjectId(args.project, args.project_slug, exec.signal);
        const qs = buildQueryString({
          project: projectId,
          closed: args.closed,
          page: args.page >= 1 ? args.page : 1,
          page_size: clampPageSize(args.page_size, 30, 100),
        });
        const res = await client.request('GET', `/api/v1/milestones${qs}`, { signal: exec.signal });
        const milestones = Array.isArray(res.data)
          ? res.data.map((ms) => ({
              id: ms.id,
              name: ms.name,
              slug: ms.slug,
              closed: Boolean(ms.closed),
              estimated_start: ms.estimated_start,
              estimated_finish: ms.estimated_finish,
              total_points: ms.total_points,
              closed_points: ms.closed_points,
              user_stories_count: Array.isArray(ms.user_stories) ? ms.user_stories.length : undefined,
            }))
          : [];
        return {
          project_id: projectId,
          milestones,
          ...(res.pagination ? { pagination: res.pagination } : {}),
        };
      },
    }),

    makeTool({
      name: 'taiga_list_items',
      description: 'List user stories, tasks, issues, or epics in a Taiga project with optional filters.',
      readOnly: true,
      properties: {
        kind: KIND_SCHEMA,
        project: { type: 'integer', description: 'Project numeric ID (or pass project_slug).' },
        project_slug: { type: 'string', description: 'Project URL slug (or pass project).' },
        milestone: { type: 'integer', description: 'Filter by milestone/sprint ID.' },
        status: { type: 'integer', description: 'Filter by status ID.' },
        assigned_to: { type: 'integer', description: 'Filter by assignee user ID.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Filter by tag names.' },
        only_open: { type: 'boolean', description: 'When true, exclude closed items (status__is_closed=false).' },
        page: { type: 'integer', description: '1-based page number (default 1).' },
        page_size: { type: 'integer', description: 'Results per page, 1–100 (default 30).' },
      },
      required: ['kind'],
      async execute(args, exec) {
        const meta = pickKind(args.kind);
        const projectId = await client.resolveProjectId(args.project, args.project_slug, exec.signal);
        const page = typeof args.page === 'number' && args.page >= 1 ? args.page : 1;
        const pageSize = clampPageSize(args.page_size, 30, 100);
        const qs = buildQueryString({
          project: projectId,
          milestone: args.milestone,
          status: args.status,
          assigned_to: args.assigned_to,
          tags: args.tags,
          status__is_closed: args.only_open === true ? 'false' : undefined,
          page,
          page_size: pageSize,
        });
        const res = await client.request('GET', `/api/v1/${meta.collection}${qs}`, { signal: exec.signal });
        const items = Array.isArray(res.data) ? res.data.map((i) => summarizeItem(args.kind, i)) : [];
        return {
          project_id: projectId,
          kind: args.kind,
          items,
          ...(res.pagination ? { pagination: res.pagination } : {}),
        };
      },
    }),

    makeTool({
      name: 'taiga_get_item',
      description: 'Get details and recent comments for a Taiga user story, task, issue, or epic by ID or by project + ref.',
      readOnly: true,
      properties: {
        kind: KIND_SCHEMA,
        id: { type: 'integer', description: 'Item numeric ID (or pass ref + project/project_slug).' },
        ref: { type: 'integer', description: 'Project-scoped reference number shown as #N in Taiga UI.' },
        project: { type: 'integer', description: 'Project numeric ID (used with ref).' },
        project_slug: { type: 'string', description: 'Project URL slug (used with ref).' },
        include_comments: { type: 'boolean', description: 'Include up to 15 recent comments (default true).' },
      },
      required: ['kind'],
      async execute(args, exec) {
        const meta = pickKind(args.kind);
        let item;
        if (typeof args.id === 'number' && Number.isInteger(args.id) && args.id > 0) {
          const res = await client.request('GET', `/api/v1/${meta.collection}/${args.id}`, { signal: exec.signal });
          item = res.data;
        } else if (typeof args.ref === 'number' && Number.isInteger(args.ref) && args.ref > 0) {
          const projectId = await client.resolveProjectId(args.project, args.project_slug, exec.signal);
          const qs = buildQueryString({ ref: args.ref, project: projectId });
          const res = await client.request('GET', `/api/v1/${meta.collection}/${meta.byRef}${qs}`, { signal: exec.signal });
          item = res.data;
        } else {
          throw new Error('Provide either id or ref (with project or project_slug).');
        }
        let comments = [];
        let commentsError;
        if (args.include_comments !== false && item?.id) {
          try {
            const hist = await client.request('GET', `/api/v1/history/${meta.history}/${item.id}`, { signal: exec.signal });
            comments = summarizeHistoryComments(hist.data, 15);
          } catch (err) {
            exec.signal?.throwIfAborted();
            commentsError = err.message;
          }
        }
        return { ...detailedItem(args.kind, item, comments), comments_error: commentsError };
      },
    }),

    makeTool({
      name: 'taiga_create_item',
      description: 'Create a Taiga user story, task, issue, or epic.',
      properties: {
        kind: KIND_SCHEMA,
        project: { type: 'integer', description: 'Project numeric ID (or pass project_slug).' },
        project_slug: { type: 'string', description: 'Project URL slug (or pass project).' },
        subject: { type: 'string', description: 'Short title/subject for the item.' },
        description: { type: 'string', description: 'Markdown description.' },
        status: { type: 'integer', description: 'Status ID (from taiga_get_project).' },
        assigned_to: { type: 'integer', description: 'Assignee user ID.' },
        milestone: { type: 'integer', description: 'Sprint/milestone ID.' },
        user_story: { type: 'integer', description: 'Parent user story ID (for tasks).' },
        priority: { type: 'integer', description: 'Priority ID (for issues).' },
        severity: { type: 'integer', description: 'Severity ID (for issues).' },
        type: { type: 'integer', description: 'Issue type ID (for issues).' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Tag names.' },
      },
      required: ['kind', 'subject'],
      async execute(args, exec) {
        const meta = pickKind(args.kind);
        const projectId = await client.resolveProjectId(args.project, args.project_slug, exec.signal);
        const payload = {
          project: projectId,
          subject: args.subject,
        };
        for (const field of ['description', 'status', 'assigned_to', 'milestone', 'user_story', 'priority', 'severity', 'type', 'tags']) {
          if (args[field] !== undefined) payload[field] = args[field];
        }
        const res = await client.request('POST', `/api/v1/${meta.collection}`, {
          body: payload,
          signal: exec.signal,
          requireAuth: true,
        });
        return summarizeItem(args.kind, res.data);
      },
    }),

    makeTool({
      name: 'taiga_update_item',
      description: 'Update fields on a Taiga user story, task, issue, or epic. Automatically fetches current version if omitted.',
      properties: {
        kind: KIND_SCHEMA,
        id: { type: 'integer', description: 'Item numeric ID.' },
        version: { type: 'integer', description: 'Optimistic-lock version; omit to auto-fetch latest.' },
        subject: { type: 'string', description: 'Updated title/subject.' },
        description: { type: 'string', description: 'Updated markdown description.' },
        status: { type: 'integer', description: 'Updated status ID (from taiga_get_project).' },
        assigned_to: { oneOf: [{ type: 'integer' }, { type: 'null' }], description: 'Updated assignee user ID; null unassigns.' },
        milestone: { oneOf: [{ type: 'integer' }, { type: 'null' }], description: 'Updated sprint/milestone ID; null moves the item out of its sprint.' },
        priority: { type: 'integer', description: 'Updated priority ID (for issues).' },
        severity: { type: 'integer', description: 'Updated severity ID (for issues).' },
        type: { type: 'integer', description: 'Updated issue type ID (for issues).' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Replacement tag list.' },
        comment: { type: 'string', description: 'Optional comment recorded alongside the update.' },
      },
      required: ['kind', 'id'],
      async execute(args, exec) {
        const meta = pickKind(args.kind);
        let version = args.version;
        if (typeof version !== 'number' || !Number.isInteger(version)) {
          const current = await client.request('GET', `/api/v1/${meta.collection}/${args.id}`, {
            signal: exec.signal,
            requireAuth: true,
          });
          version = current.data.version;
        }
        const payload = { version };
        for (const field of ['subject', 'description', 'status', 'assigned_to', 'milestone', 'priority', 'severity', 'type', 'tags', 'comment']) {
          if (args[field] !== undefined) payload[field] = args[field];
        }
        const res = await client.request('PATCH', `/api/v1/${meta.collection}/${args.id}`, {
          body: payload,
          signal: exec.signal,
          requireAuth: true,
        });
        return summarizeItem(args.kind, res.data);
      },
    }),

    makeTool({
      name: 'taiga_comment',
      description: 'Post a comment on a Taiga user story, task, issue, or epic.',
      properties: {
        kind: KIND_SCHEMA,
        id: { type: 'integer', description: 'Item numeric ID.' },
        comment: { type: 'string', description: 'Markdown comment text.' },
      },
      required: ['kind', 'id', 'comment'],
      async execute(args, exec) {
        const meta = pickKind(args.kind);
        const current = await client.request('GET', `/api/v1/${meta.collection}/${args.id}`, {
          signal: exec.signal,
          requireAuth: true,
        });
        const res = await client.request('PATCH', `/api/v1/${meta.collection}/${args.id}`, {
          body: { version: current.data.version, comment: args.comment },
          signal: exec.signal,
          requireAuth: true,
        });
        return {
          ok: true,
          kind: args.kind,
          id: res.data.id,
          ref: res.data.ref,
          version: res.data.version,
        };
      },
    }),

    makeTool({
      name: 'taiga_request',
      description: 'Make a request to any relative /api/v1/ endpoint on the configured Taiga server (for endpoints such as wiki, custom attributes, or attachments).',
      properties: {
        method: { type: 'string', enum: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'], description: 'HTTP method.' },
        path: { type: 'string', description: 'Relative path starting with /api/v1/, optionally including a query string.' },
        body: { description: 'Optional JSON request body for POST/PATCH/PUT.' },
      },
      required: ['method', 'path'],
      async execute(args, exec) {
        const safePath = validateRelativeApiPath(args.path);
        const res = await client.request(args.method, safePath, {
          body: args.body,
          signal: exec.signal,
        });
        return {
          status: res.status,
          ...(res.pagination ? { pagination: res.pagination } : {}),
          data: res.data,
        };
      },
    }),
  ];
}
