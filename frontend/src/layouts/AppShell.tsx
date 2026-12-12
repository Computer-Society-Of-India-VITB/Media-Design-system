import { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  CalendarDays,
  CheckSquare,
  FolderCheck,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Send,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { EventFormModal } from '@/components/calendar/EventFormModal';
import { TaskFormModal } from '@/components/designs/TaskFormModal';
import { AddMediaAssetDialog } from '@/components/media/AddMediaAssetDialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAuth, useRole } from '@/hooks/useAuth';
import { useEvents, useNotifications, useTasks } from '@/hooks/useQueries';
import { useTheme } from '@/hooks/useTheme';
import { ROLE_LABELS } from '@/lib/status';
import { cn, getInitials } from '@/lib/utils';
import type { UserRole } from '@/types';

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Calendar', to: '/calendar', icon: CalendarDays },
  { label: 'Events', to: '/events', icon: Layers },
  { label: 'Design Tasks', to: '/tasks', icon: Palette },
  { label: 'Approvals', to: '/approvals', icon: FolderCheck },
  { label: 'Media Handoff', to: '/media', icon: Send },
  { label: 'Recent Activity', to: '/activity', icon: Activity },
  { label: 'Notifications', to: '/notifications', icon: Bell },
  { label: 'Team', to: '/team', icon: Users },
  { label: 'Settings', to: '/settings', icon: Settings },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/calendar': 'Content Calendar',
  '/events': 'Events',
  '/tasks': 'Design Tasks',
  '/approvals': 'Approvals & Library',
  '/media': 'Media Handoff',
  '/activity': 'Recent Activity',
  '/notifications': 'Notifications',
  '/team': 'Team Management',
  '/settings': 'Settings',
};

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const [quickEventOpen, setQuickEventOpen] = useState(false);
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [quickAssetOpen, setQuickAssetOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, isMockMode, switchMockRole } = useAuth();
  const { canAccessPath, canManageEvents, canManageTasks, canRecordPublication } = useRole();
  const { resolvedTheme, toggleTheme } = useTheme();

  const { data: notifications = [] } = useNotifications();
  const { data: events = [] } = useEvents();
  const { data: tasks = [] } = useTasks();

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);
  const visibleNav = useMemo(() => NAV_ITEMS.filter((item) => canAccessPath(item.to)), [canAccessPath]);

  const hasQuickCreate = canManageEvents || canManageTasks || canRecordPublication;

  const currentPageTitle = useMemo(() => {
    if (location.pathname.startsWith('/events/')) return 'Event Details';
    return PAGE_TITLES[location.pathname] ?? 'CSI StudioFlow';
  }, [location.pathname]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const eventMatches = events
      .filter((e) => e.title.toLowerCase().includes(q) || e.category.toLowerCase().includes(q))
      .slice(0, 3)
      .map((e) => ({ id: e.id, label: e.title, meta: 'Event', to: `/events/${e.id}` }));
    const taskMatches = tasks
      .filter((t) => t.title.toLowerCase().includes(q) || t.eventTitle.toLowerCase().includes(q))
      .slice(0, 3)
      .map((t) => ({ id: t.id, label: t.title, meta: 'Task', to: '/tasks' }));
    return [...eventMatches, ...taskMatches];
  }, [searchQuery, events, tasks]);

  const renderNavLinks = (isCollapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 px-2.5 py-3" aria-label="Primary navigation">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        const showUnread = item.to === '/notifications' && unreadCount > 0;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-all',
                isActive
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-primary-subtle/70 hover:text-foreground',
                isCollapsed && 'justify-center px-2'
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span className="truncate flex-1">{item.label}</span>}
            {!isCollapsed && showUnread && (
              <span className="rounded-full bg-background/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                {unreadCount}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Desktop Sidebar — distinct surface from canvas & cards */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r bg-sidebar transition-[width] duration-200 ease-out shrink-0 sticky top-0 h-screen',
          collapsed ? 'w-[68px]' : 'w-60'
        )}
      >
        <div className={cn('flex h-14 items-center border-b px-3.5', collapsed ? 'justify-center' : 'justify-between')}>
          <Link to="/" className="flex items-center gap-2.5 overflow-hidden">
            <img
              src="/csi-logo.svg"
              alt="CSI Logo"
              className="h-8 w-8 shrink-0 rounded-md border border-border bg-black p-1 object-contain shadow-xs"
            />
            {!collapsed && (
              <div className="leading-tight">
                <span className="font-display text-sm font-bold tracking-tight block">CSI StudioFlow</span>
                <span className="text-[11px] text-muted-foreground block">Content Ops</span>
              </div>
            )}
          </Link>
          {!collapsed && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </Button>
          )}
        </div>

        {renderNavLinks(collapsed)}

        <div className="border-t p-2.5">
          {collapsed ? (
            <Button
              variant="ghost"
              size="icon"
              className="w-full text-muted-foreground"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
          ) : (
            <div className="rounded-md border bg-muted/60 px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground truncate">{user?.name}</span>
                <Badge variant="subtle" className="text-[10px] px-1.5 py-0 shrink-0">
                  {user ? ROLE_LABELS[user.role].split(' ')[0] : 'Guest'}
                </Badge>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0 w-72 bg-sidebar">
          <SheetHeader className="flex h-14 flex-row items-center gap-2.5 border-b px-4">
            <img
              src="/csi-logo.svg"
              alt="CSI Logo"
              className="h-8 w-8 shrink-0 rounded-md border border-border bg-black p-1 object-contain"
            />
            <SheetTitle className="text-sm font-bold">CSI StudioFlow</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col h-[calc(100%-3.5rem)]">
            {renderNavLinks(false, () => setMobileOpen(false))}
          </div>
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b bg-card/85 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden shrink-0"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <span className="font-display text-base font-semibold truncate">{currentPageTitle}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search */}
            <div className="relative hidden md:block w-56 lg:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
                placeholder="Search events or tasks..."
                className="pl-8 pr-7 h-9 text-xs bg-muted/50"
                aria-label="Global search"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-10 z-50 rounded-md border bg-popover p-1.5 shadow-md">
                  {searchResults.length === 0 ? (
                    <p className="px-2.5 py-2 text-xs text-muted-foreground">No matches found.</p>
                  ) : (
                    searchResults.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        onMouseDown={() => {
                          navigate(hit.to);
                          setSearchQuery('');
                        }}
                        className="flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-xs hover:bg-muted"
                      >
                        <span className="font-medium truncate pr-2">{hit.label}</span>
                        <span className="text-[10px] text-muted-foreground shrink-0">{hit.meta}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Global Quick-Create Menu */}
            {hasQuickCreate && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" className="h-9 gap-1.5 shadow-xs">
                    <Plus className="h-4 w-4" />
                    <span className="hidden sm:inline">Create</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuLabel className="text-[11px] uppercase tracking-wider">Quick Create</DropdownMenuLabel>
                  {canManageEvents && (
                    <DropdownMenuItem onClick={() => setQuickEventOpen(true)}>
                      <CalendarDays className="h-4 w-4 text-primary" />
                      <span>New Event</span>
                    </DropdownMenuItem>
                  )}
                  {canManageTasks && (
                    <DropdownMenuItem onClick={() => setQuickTaskOpen(true)}>
                      <Palette className="h-4 w-4 text-primary" />
                      <span>New Design Task</span>
                    </DropdownMenuItem>
                  )}
                  {canRecordPublication && (
                    <DropdownMenuItem onClick={() => setQuickAssetOpen(true)}>
                      <Send className="h-4 w-4 text-primary" />
                      <span>Add Media Asset</span>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Theme Toggle */}
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {/* Notifications */}
            <Button
              variant="ghost"
              size="icon"
              className="relative"
              onClick={() => navigate('/notifications')}
              aria-label="Open notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />}
            </Button>

            {/* Profile Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-9 gap-2 px-2">
                  <Avatar className="h-7 w-7">
                    <AvatarFallback seed={user?.id ?? user?.name}>{getInitials(user?.name ?? 'CS')}</AvatarFallback>
                  </Avatar>
                  <span className="hidden sm:inline text-xs font-medium">{user?.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>
                  <div className="font-medium text-foreground">{user?.name}</div>
                  <div className="text-[11px] font-normal text-muted-foreground">
                    {user ? ROLE_LABELS[user.role] : 'Signed out'}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {isMockMode && (
                  <>
                    <DropdownMenuLabel className="text-[11px] uppercase tracking-wider">
                      Switch Role (Preview)
                    </DropdownMenuLabel>
                    {(['admin', 'design_team', 'media_team', 'reviewer'] as UserRole[]).map((roleOption) => (
                      <DropdownMenuItem
                        key={roleOption}
                        onClick={() => switchMockRole(roleOption)}
                        className="justify-between text-xs"
                      >
                        <span>{ROLE_LABELS[roleOption]}</span>
                        {user?.role === roleOption && <CheckSquare className="h-3.5 w-3.5 text-primary" />}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onClick={() => navigate('/settings')}>
                  <Settings className="h-4 w-4" />
                  <span>Settings</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => logout()} className="text-destructive focus:text-destructive">
                  <LogOut className="h-4 w-4" />
                  <span>Sign out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 px-4 py-5 md:px-8 md:py-7 max-w-[1380px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Global Quick-Create Modals */}
      <EventFormModal open={quickEventOpen} onOpenChange={setQuickEventOpen} />
      <TaskFormModal open={quickTaskOpen} onOpenChange={setQuickTaskOpen} />
      <AddMediaAssetDialog open={quickAssetOpen} onOpenChange={setQuickAssetOpen} />
    </div>
  );
}
