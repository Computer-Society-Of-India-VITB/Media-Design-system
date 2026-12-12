import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { eq, desc, sql } from 'drizzle-orm';
import { createDb } from './db';
import {
  users,
  events,
  tasks,
  designs,
  designVersions,
  comments,
  publications,
  notifications,
  auditLogs,
} from './db/schema';
import { requirePerm, type AuthUser } from './access/middleware';
import type { Role } from './access/permissions';

type Bindings = {
  HYPERDRIVE?: Hyperdrive;
  DATABASE_URL?: string;
  FRONTEND_URL?: string;
  SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
};

type Variables = {
  user: AuthUser;
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

async function signSession(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const sigHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${btoa(payload)}.${sigHex}`;
}

async function verifySession(token: string, secret: string): Promise<AuthUser | null> {
  const [encoded, sigHex] = token.split('.');
  if (!encoded || !sigHex) return null;
  const payload = atob(encoded);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const sigBytes = new Uint8Array(sigHex.match(/.{2}/g)?.map((h) => parseInt(h, 16)) ?? []);
  const valid = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(payload));
  if (!valid) return null;
  return JSON.parse(payload) as AuthUser;
}

function getConnectionString(env: Bindings): string {
  const conn = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!conn) {
    throw new Error('No database connection configured (HYPERDRIVE or DATABASE_URL)');
  }
  return conn;
}

app.use(
  '/api/*',
  cors({
    origin: (origin, c) => {
      const allowed = [c.env.FRONTEND_URL, 'http://localhost:5173', 'http://localhost:4173'].filter(
        Boolean,
      ) as string[];
      if (!origin || allowed.includes(origin)) return origin || 'http://localhost:5173';
      return allowed[0];
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
);

// Auth middleware for protected /api/* routes (skips health & auth endpoints)
app.use('/api/*', async (c, next) => {
  const path = c.req.path;
  if (
    path === '/api/health' ||
    path === '/api/db-health' ||
    path.startsWith('/api/auth/')
  ) {
    return next();
  }

  const sessionCookie = getCookie(c, 'csi_session');
  const secret = c.env.SESSION_SECRET;
  if (!sessionCookie || !secret) {
    return c.json({ error: 'Not logged in' }, 401);
  }

  try {
    const parsed = await verifySession(sessionCookie, secret);
    if (!parsed?.id) {
      return c.json({ error: 'Invalid session' }, 401);
    }

    const { db, client } = createDb(getConnectionString(c.env));
    try {
      const [dbUser] = await db.select().from(users).where(eq(users.id, parsed.id)).limit(1);
      if (!dbUser || !dbUser.isActive) {
        return c.json({ error: 'Account inactive or not found' }, 401);
      }
      c.set('user', { id: dbUser.id, email: dbUser.email, role: dbUser.role as Role });
    } finally {
      await client.end();
    }
  } catch {
    return c.json({ error: 'Invalid session' }, 401);
  }

  return next();
});

// Health checks
app.get('/', (c) => c.text('CSI Backend is running!'));

app.get('/api/health', (c) =>
  c.json({
    status: 'success',
    message: 'CSI Backend is running',
    timestamp: new Date().toISOString(),
  }),
);

app.get('/api/db-health', async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    await db.execute(sql`SELECT 1`);
    return c.json({ status: 'success', message: 'Supabase database connected successfully!' });
  } catch (error) {
    console.error('Database connection failed:', error);
    return c.json({ status: 'error', message: 'Database connection failed' }, 500);
  } finally {
    await client.end();
  }
});

// ── Auth ──────────────────────────────────────────────────────────────────────
app.post('/api/auth/login', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { idToken?: string };
  if (!body.idToken) {
    return c.json({ error: 'Google idToken is required' }, 400);
  }

  const secret = c.env.SESSION_SECRET;
  if (!secret) {
    return c.json({ error: 'Server session secret not configured' }, 500);
  }

  const tokenRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.idToken)}`,
  );
  if (!tokenRes.ok) {
    return c.json({ error: 'Invalid Google token' }, 401);
  }

  const tokenInfo = (await tokenRes.json()) as {
    email?: string;
    email_verified?: string;
    name?: string;
    aud?: string;
  };
  if (
    !tokenInfo.email ||
    tokenInfo.email_verified !== 'true' ||
    (c.env.GOOGLE_CLIENT_ID && tokenInfo.aud !== c.env.GOOGLE_CLIENT_ID)
  ) {
    return c.json({ error: 'Unverified or invalid Google token' }, 401);
  }

  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [user] = await db.select().from(users).where(eq(users.email, tokenInfo.email)).limit(1);
    if (!user || !user.isActive) {
      return c.json({ error: 'User not authorized or inactive' }, 403);
    }

    const sessionPayload: AuthUser = { id: user.id, email: user.email, role: user.role as Role };
    const signed = await signSession(JSON.stringify(sessionPayload), secret);
    setCookie(c, 'csi_session', signed, {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return c.json({ user });
  } finally {
    await client.end();
  }
});

app.get('/api/auth/me', async (c) => {
  const sessionCookie = getCookie(c, 'csi_session');
  const secret = c.env.SESSION_SECRET;
  if (!sessionCookie || !secret) return c.json({ error: 'Not authenticated' }, 401);

  try {
    const session = await verifySession(sessionCookie, secret);
    if (!session?.id) return c.json({ error: 'Invalid session' }, 401);
    const { db, client } = createDb(getConnectionString(c.env));
    try {
      const [user] = await db.select().from(users).where(eq(users.id, session.id)).limit(1);
      if (!user || !user.isActive) return c.json({ error: 'User not found or inactive' }, 401);
      return c.json(user);
    } finally {
      await client.end();
    }
  } catch {
    return c.json({ error: 'Invalid session' }, 401);
  }
});

app.post('/api/auth/logout', (c) => {
  deleteCookie(c, 'csi_session', { path: '/' });
  return c.body(null, 204);
});

// ── Analytics ─────────────────────────────────────────────────────────────────
app.get('/api/analytics', requirePerm('event:view'), async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [allEvents, allTasks, allDesigns] = await Promise.all([
      db.select().from(events),
      db.select().from(tasks),
      db.select().from(designs),
    ]);

    const pendingDesigns = allTasks.filter((t) => t.status !== 'completed').length;
    const pendingApprovals = allDesigns.filter((d) => d.status === 'pending_review').length;
    const readyForMedia = allDesigns.filter((d) => d.status === 'approved').length;

    return c.json({
      totalEvents: allEvents.length,
      activeTasks: pendingDesigns,
      pendingDesigns,
      pendingApprovals,
      approvedDesigns: readyForMedia,
      readyForMedia,
      publishedThisMonth: 0,
      upcomingDeadlinesCount: 0,
      upcomingDeadlines: [],
    });
  } finally {
    await client.end();
  }
});

// ── Events ────────────────────────────────────────────────────────────────────
app.get('/api/events', requirePerm('event:view'), async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const rows = await db.select().from(events).orderBy(desc(events.startDate));
    return c.json(rows);
  } finally {
    await client.end();
  }
});

app.get('/api/events/:id', requirePerm('event:view'), async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [row] = await db.select().from(events).where(eq(events.id, c.req.param('id'))).limit(1);
    if (!row) return c.json({ error: 'Event not found' }, 404);
    return c.json(row);
  } finally {
    await client.end();
  }
});

app.post('/api/events', requirePerm('event:manage'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!body.title || !body.startDate || !body.endDate) {
    return c.json({ error: 'title, startDate, and endDate are required' }, 400);
  }
  const user = c.get('user');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [created] = await db
      .insert(events)
      .values({
        title: String(body.title),
        description: String(body.description ?? ''),
        category: String(body.category ?? 'general'),
        status: String(body.status ?? 'planned'),
        startDate: String(body.startDate),
        endDate: String(body.endDate),
        location: body.location ? String(body.location) : undefined,
        assignedMemberIds: Array.isArray(body.assignedMemberIds) ? (body.assignedMemberIds as string[]) : [],
        createdBy: user.id,
      })
      .returning();
    await db.insert(auditLogs).values({ userId: user.id, action: 'event:create', entityType: 'event', entityId: created.id });
    return c.json(created, 201);
  } finally {
    await client.end();
  }
});

app.patch('/api/events/:id', requirePerm('event:manage'), async (c) => {
  const body = await c.req.json();
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [updated] = await db
      .update(events)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(events.id, c.req.param('id')))
      .returning();
    if (!updated) return c.json({ error: 'Event not found' }, 404);
    return c.json(updated);
  } finally {
    await client.end();
  }
});

// ── Tasks ─────────────────────────────────────────────────────────────────────
app.get('/api/tasks', requirePerm('event:view'), async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const rows = await db.select().from(tasks).orderBy(desc(tasks.createdAt));
    return c.json(rows);
  } finally {
    await client.end();
  }
});

app.post('/api/tasks', requirePerm('task:manage'), async (c) => {
  const body = await c.req.json();
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [created] = await db.insert(tasks).values(body).returning();
    return c.json(created, 201);
  } finally {
    await client.end();
  }
});

app.patch('/api/tasks/:id', requirePerm('task:update_own'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const user = c.get('user');
  const taskId = c.req.param('id');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [existing] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (!existing) return c.json({ error: 'Task not found' }, 404);
    if (user.role === 'design_team' && existing.assigneeId !== user.id) {
      return c.json({ error: 'Can only update your own tasks' }, 403);
    }
    const [updated] = await db
      .update(tasks)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(tasks.id, taskId))
      .returning();
    return c.json(updated);
  } finally {
    await client.end();
  }
});

// ── Designs & Versions ────────────────────────────────────────────────────────
app.get('/api/designs', requirePerm('design:view_approved'), async (c) => {
  const eventId = c.req.query('eventId');
  const readyForMedia = c.req.query('readyForMedia') === 'true';
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    let rows = await db.select().from(designs).orderBy(desc(designs.updatedAt));
    if (eventId) rows = rows.filter((d) => d.eventId === eventId);
    if (readyForMedia) rows = rows.filter((d) => d.status === 'approved');
    return c.json(rows);
  } finally {
    await client.end();
  }
});

app.post('/api/designs', requirePerm('design:upload'), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const user = c.get('user');
  const fileUrl = (body.fileUrl ?? body.downloadUrl) as string | undefined;
  if (!fileUrl) {
    return c.json({ error: 'fileUrl or downloadUrl is required' }, 400);
  }
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [created] = await db
      .insert(designs)
      .values({
        taskId: body.taskId as string | undefined,
        eventId: body.eventId as string,
        title: body.title as string,
        description: (body.description as string | undefined) ?? '',
        fileUrl,
        thumbnailUrl: body.thumbnailUrl as string | undefined,
        status: 'pending_review',
        submittedBy: user.id,
      })
      .returning();
    return c.json(created, 201);
  } finally {
    await client.end();
  }
});

app.get('/api/designs/:id/versions', requirePerm('design:view_approved'), async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const rows = await db
      .select()
      .from(designVersions)
      .where(eq(designVersions.designId, c.req.param('id')))
      .orderBy(desc(designVersions.versionNumber));
    return c.json(rows);
  } finally {
    await client.end();
  }
});

app.post('/api/designs/:id/versions', requirePerm('design:upload'), async (c) => {
  const body = await c.req.json();
  const user = c.get('user');
  const designId = c.req.param('id');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [created] = await db
      .insert(designVersions)
      .values({ ...body, designId, uploadedBy: user.id })
      .returning();
    return c.json(created, 201);
  } finally {
    await client.end();
  }
});

// ── Comments & Approvals ──────────────────────────────────────────────────────
app.post('/api/comments', requirePerm('comment:create'), async (c) => {
  const body = await c.req.json();
  const user = c.get('user');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [created] = await db
      .insert(comments)
      .values({ ...body, authorId: user.id })
      .returning();
    return c.json(created, 201);
  } finally {
    await client.end();
  }
});

app.post('/api/approvals/:id', requirePerm('approval:create'), async (c) => {
  const designId = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as { decision?: 'approve' | 'request_changes'; comment?: string };
  if (body.decision !== 'approve' && body.decision !== 'request_changes') {
    return c.json({ error: 'decision must be approve or request_changes' }, 400);
  }
  const user = c.get('user');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [existing] = await db.select().from(designs).where(eq(designs.id, designId)).limit(1);
    if (!existing) return c.json({ error: 'Submission not found' }, 404);
    if (existing.submittedBy === user.id) {
      return c.json({ error: 'Cannot approve or review your own design' }, 403);
    }

    const nextStatus = body.decision === 'approve' ? 'approved' : 'revision_required';
    const [updated] = await db
      .update(designs)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(designs.id, designId))
      .returning();

    if (body.comment?.trim()) {
      await db.insert(comments).values({
        designId,
        authorId: user.id,
        content: body.comment.trim(),
      });
    }

    await db.insert(auditLogs).values({
      userId: user.id,
      action: `approval:${body.decision}`,
      entityType: 'design',
      entityId: designId,
    });

    return c.json(updated);
  } finally {
    await client.end();
  }
});

// ── Publications ──────────────────────────────────────────────────────────────
app.post('/api/publications', requirePerm('publication:create'), async (c) => {
  const body = await c.req.json();
  const user = c.get('user');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [created] = await db
      .insert(publications)
      .values({ ...body, publishedBy: user.id })
      .returning();
    return c.json(created, 201);
  } finally {
    await client.end();
  }
});

// ── Notifications ─────────────────────────────────────────────────────────────
app.get('/api/notifications', async (c) => {
  const user = c.get('user');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt));
    return c.json(rows);
  } finally {
    await client.end();
  }
});

app.patch('/api/notifications/:id', async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    await db
      .update(notifications)
      .set({ read: true })
      .where(eq(notifications.id, c.req.param('id')));
    return c.body(null, 204);
  } finally {
    await client.end();
  }
});

app.post('/api/notifications/read-all', async (c) => {
  const user = c.get('user');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    await db.update(notifications).set({ read: true }).where(eq(notifications.userId, user.id));
    return c.body(null, 204);
  } finally {
    await client.end();
  }
});

// ── Users ─────────────────────────────────────────────────────────────────────
app.get('/api/users', requirePerm('user:manage'), async (c) => {
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const rows = await db.select().from(users);
    return c.json(
      rows.map((u) => ({
        ...u,
        active: (u as { active?: boolean }).active ?? true,
        joinedAt: (u as { joinedAt?: string; createdAt?: Date | string }).joinedAt ?? u.createdAt,
      })),
    );
  } finally {
    await client.end();
  }
});

app.patch('/api/users/:id', requirePerm('user:manage'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const user = c.get('user');
  const targetId = c.req.param('id');
  const { db, client } = createDb(getConnectionString(c.env));
  try {
    const [updated] = await db
      .update(users)
      .set(body)
      .where(eq(users.id, targetId))
      .returning();
    if (!updated) return c.json({ error: 'User not found' }, 404);
    await db.insert(auditLogs).values({
      userId: user.id,
      action: 'user:update',
      entityType: 'user',
      entityId: targetId,
      details: body,
    });
    return c.json(updated);
  } finally {
    await client.end();
  }
});

export default app;
