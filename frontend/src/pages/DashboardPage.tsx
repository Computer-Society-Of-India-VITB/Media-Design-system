import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  FolderCheck,
  Layers,
  Palette,
  Plus,
  Send,
} from 'lucide-react';
import { EventFormModal } from '@/components/calendar/EventFormModal';
import { PageTransition, StaggerItem } from '@/components/shared/MotionPrimitives';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth, useRole } from '@/hooks/useAuth';
import { useDashboardAnalytics, useDesigns, useMediaAssets, useTasks } from '@/hooks/useQueries';
import { ROLE_LABELS } from '@/lib/status';
import { formatShortDate } from '@/lib/utils';

export function DashboardPage() {
  const { user } = useAuth();
  const {
    isAdmin,
    isDesignTeam,
    isReviewer,
    canManageEvents,
    canUploadDesigns,
    canReviewApprovals,
    canRecordPublication,
  } = useRole();
  const { data, isLoading, isError, refetch } = useDashboardAnalytics();
  const { data: tasks = [] } = useTasks();
  const { data: designs = [] } = useDesigns();
  const { data: mediaAssets = [] } = useMediaAssets();
  const [newEventOpen, setNewEventOpen] = useState(false);
  const reducedMotion = useReducedMotion();

  const focusQueue = useMemo(() => {
    if (isDesignTeam) {
      return tasks
        .filter(
          (t) =>
            t.assigneeId === user?.id &&
            (t.status === 'draft' || t.status === 'in_progress' || t.status === 'revision_required')
        )
        .slice(0, 4)
        .map((t) => ({
          id: t.id,
          title: t.title,
          subtitle: t.eventTitle,
          status: t.status,
          to: '/tasks',
        }));
    }
    if (isReviewer) {
      return designs
        .filter((d) => d.status === 'ready_for_review')
        .slice(0, 4)
        .map((d) => ({
          id: d.id,
          title: d.title,
          subtitle: `${d.eventTitle} · v${d.currentVersion}`,
          status: d.status,
          to: '/approvals',
        }));
    }
    if (canRecordPublication && !isAdmin) {
      return mediaAssets
        .filter((m) => m.publishStatus === 'ready')
        .slice(0, 4)
        .map((m) => ({
          id: m.id,
          title: m.title,
          subtitle: m.eventTitle,
          status: 'approved' as const,
          to: '/media',
        }));
    }
    return designs
      .filter((d) => d.status === 'ready_for_review' || d.status === 'revision_required')
      .slice(0, 4)
      .map((d) => ({
        id: d.id,
        title: d.title,
        subtitle: `${d.eventTitle} · ${d.submittedByName}`,
        status: d.status,
        to: '/approvals',
      }));
  }, [isAdmin, isDesignTeam, isReviewer, canRecordPublication, tasks, designs, mediaAssets, user?.id]);

  if (isLoading) return <PageLoadingState cards={4} />;
  if (isError || !data) return <ErrorState title="Unable to load studio overview" onRetry={() => refetch()} />;

  const metrics = [
    {
      label: 'Active Events',
      value: data.totalEvents,
      caption: 'Scheduled this cycle',
      icon: Layers,
      to: '/events',
      accent: 'bg-sky-500/12 text-sky-600 dark:bg-sky-500/18 dark:text-sky-300',
    },
    {
      label: 'Pending Designs',
      value: data.pendingDesigns,
      caption: 'Drafts & revisions',
      icon: Palette,
      to: '/tasks',
      accent: 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/18 dark:text-indigo-300',
    },
    {
      label: 'Pending Approvals',
      value: data.pendingApprovals,
      caption: 'Awaiting sign-off',
      icon: FolderCheck,
      to: '/approvals',
      accent: 'bg-amber-500/12 text-amber-700 dark:bg-amber-500/18 dark:text-amber-300',
    },
    {
      label: 'Ready for Media',
      value: data.readyForMedia,
      caption: 'Cleared to publish',
      icon: Send,
      to: '/media',
      accent: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/18 dark:text-emerald-300',
    },
  ];

  const primaryAction = canManageEvents
    ? { label: 'New Event', onClick: () => setNewEventOpen(true), icon: Plus }
    : canUploadDesigns
      ? { label: 'Open My Tasks', to: '/tasks', icon: Palette }
      : canReviewApprovals
        ? { label: 'Review Submissions', to: '/approvals', icon: CheckCircle2 }
        : { label: 'Media Handoff', to: '/media', icon: Send };

  const PrimaryIcon = primaryAction.icon;

  const focusHeader = isDesignTeam
    ? { title: 'Your Active Briefs', desc: 'Tasks assigned to you needing work or revision.', to: '/tasks', cta: 'Open board' }
    : isReviewer
      ? { title: 'Awaiting Your Sign-off', desc: 'Design submissions ready for review.', to: '/approvals', cta: 'Review queue' }
      : canRecordPublication && !isAdmin
        ? { title: 'Ready to Publish', desc: 'Approved assets waiting for live post links.', to: '/media', cta: 'Media handoff' }
        : { title: 'Needs Attention', desc: 'Submissions currently in review or revision.', to: '/approvals', cta: 'Open approvals' };

  return (
    <PageTransition>
      <div className="space-y-8">
        {/* Spacious Editorial Hero Banner */}
        <Card className="relative overflow-hidden border-border/80 bg-card shadow-sm">
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-60"
            style={{
              background:
                'radial-gradient(720px circle at 8% 15%, hsl(var(--primary) / 0.13), transparent 58%), radial-gradient(560px circle at 92% 85%, hsl(264 72% 58% / 0.10), transparent 58%)',
            }}
            animate={
              reducedMotion
                ? undefined
                : {
                    opacity: [0.55, 0.78, 0.55],
                    scale: [1, 1.03, 1],
                  }
            }
            transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
          />

          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-[2rem] border border-primary/15 bg-primary/[0.04] rotate-12"
            animate={reducedMotion ? undefined : { y: [0, -8, 0], rotate: [12, 16, 12] }}
            transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute right-28 -bottom-14 h-32 w-32 rounded-full border border-violet-500/15 bg-violet-500/[0.04]"
            animate={reducedMotion ? undefined : { y: [0, 7, 0], x: [0, -5, 0] }}
            transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          />

          <CardContent className="relative z-10 flex flex-col gap-6 p-7 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge variant="subtle" className="text-[11px] px-2.5 py-0.5">
                  {user ? ROLE_LABELS[user.role] : 'Member'}
                </Badge>
                <span className="text-muted-foreground">·</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {data.publishedThisMonth} published this cycle
                </span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                Welcome back, {user?.name.split(' ')[0] ?? 'Team'}
              </h1>
              <p className="text-sm sm:text-[15px] leading-relaxed text-muted-foreground max-w-xl">
                Plan upcoming chapter events, guide deliverables through review, and hand off approved media cleanly.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {isAdmin && (
                <Button variant="ghost" asChild className="text-muted-foreground hover:text-foreground">
                  <Link to="/activity">
                    <Activity className="h-4 w-4" />
                    Activity Log
                  </Link>
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link to="/calendar">
                  <CalendarDays className="h-4 w-4" />
                  Calendar
                </Link>
              </Button>
              {'to' in primaryAction && primaryAction.to ? (
                <Button asChild>
                  <Link to={primaryAction.to}>
                    <PrimaryIcon className="h-4 w-4" />
                    {primaryAction.label}
                  </Link>
                </Button>
              ) : (
                <Button onClick={primaryAction.onClick}>
                  <PrimaryIcon className="h-4 w-4" />
                  {primaryAction.label}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Airy 4-Column KPI Row */}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((metric, idx) => {
            const Icon = metric.icon;
            return (
              <StaggerItem key={metric.label} index={idx}>
                <Link to={metric.to} className="block group h-full">
                  <Card className="h-full transition-all duration-200 hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-md">
                    <CardContent className="flex items-start justify-between p-6">
                      <div className="space-y-2">
                        <span className="text-xs font-medium tracking-wide text-muted-foreground block">
                          {metric.label}
                        </span>
                        <div className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-none">
                          {metric.value}
                        </div>
                        <span className="text-xs text-muted-foreground/85 block pt-0.5">
                          {metric.caption}
                        </span>
                      </div>
                      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${metric.accent}`}>
                        <Icon className="h-5 w-5" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              </StaggerItem>
            );
          })}
        </div>

        {/* Balanced Two-Column Focus Workspace */}
        <div className="grid gap-7 lg:grid-cols-12">
          <StaggerItem index={4} className="lg:col-span-7">
            <Card className="h-full">
              <CardHeader className="flex flex-row items-center justify-between px-6 pt-6 pb-4">
                <div className="space-y-1">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <CalendarClock className="h-4 w-4 text-sky-500" />
                    Upcoming Deadlines
                  </CardTitle>
                  <CardDescription>Next {data.upcomingDeadlinesCount} deliverables due soon.</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/events" className="text-xs">
                    All events
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="px-6 pb-6 space-y-1.5">
                {(data.upcomingDeadlines ?? []).length === 0 ? (
                  <EmptyState
                    icon={<CalendarClock className="h-5 w-5" />}
                    title="No upcoming deadlines"
                    description="All deliverables are caught up."
                    action={
                      <Button variant="outline" size="sm" asChild>
                        <Link to="/calendar">Open Calendar</Link>
                      </Button>
                    }
                    className="border-0 shadow-none py-8"
                  />
                ) : (
                  (data.upcomingDeadlines ?? []).slice(0, 4).map((dl) => (
                    <Link
                      key={dl.id}
                      to={dl.linkTo}
                      className="flex items-center justify-between gap-4 rounded-lg px-3 py-3.5 -mx-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-foreground truncate">{dl.title}</p>
                        <p className="text-xs text-muted-foreground truncate">{dl.eventTitle}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-xs text-muted-foreground hidden sm:inline">
                          {formatShortDate(dl.deadline)}
                        </span>
                        <StatusBadge status={dl.status} compact />
                      </div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </StaggerItem>

          <StaggerItem index={5} className="lg:col-span-5">
            <Card className="h-full">
              <CardHeader className="flex flex-row items-center justify-between px-6 pt-6 pb-4">
                <div className="space-y-1">
                  <CardTitle className="text-lg">{focusHeader.title}</CardTitle>
                  <CardDescription>{focusHeader.desc}</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link to={focusHeader.to} className="text-xs">
                    {focusHeader.cta}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="px-6 pb-6 space-y-1.5">
                {focusQueue.length === 0 ? (
                  <EmptyState
                    icon={<CheckCircle2 className="h-5 w-5" />}
                    title="Queue is clear"
                    description="No immediate blockers require your action right now."
                    className="border-0 shadow-none py-8"
                  />
                ) : (
                  focusQueue.map((item) => (
                    <Link
                      key={item.id}
                      to={item.to}
                      className="flex items-center justify-between gap-4 rounded-lg px-3 py-3.5 -mx-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-foreground truncate">{item.title}</p>
                        <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                      </div>
                      <StatusBadge status={item.status} compact className="shrink-0" />
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </StaggerItem>
        </div>

        <EventFormModal open={newEventOpen} onOpenChange={setNewEventOpen} />
      </div>
    </PageTransition>
  );
}
