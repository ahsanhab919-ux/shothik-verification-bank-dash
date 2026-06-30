import { Link, useLocation } from "wouter";
import { LayoutDashboard, FileText, Cpu, Settings, LogOut, ShieldCheck, UserCheck, Zap, Gavel } from "lucide-react";

import { NotificationBell } from "@/components/NotificationBell";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

const NAV_ITEMS = [
  { title: "Dashboard", href: "/", icon: LayoutDashboard },
  { title: "Verification Cases", href: "/cases", icon: FileText },
  { title: "My Queue", href: "/my-queue", icon: UserCheck },
  { title: "Assignment Rules", href: "/rules", icon: Zap },
  { title: "Appeal Audit", href: "/appeals", icon: Gavel },
  { title: "AI Swarm", href: "/agents", icon: Cpu },
];

function officerInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

interface AppSidebarProps {
  onLogout?: () => void;
  officerName?: string;
}

export function AppSidebar({ onLogout, officerName }: AppSidebarProps) {
  const [location] = useLocation();

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-border/50 py-4">
        <div className="flex items-center gap-3 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ShieldCheck size={18} />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight">Shothik</span>
            <span className="text-[10px] text-muted-foreground uppercase tracking-widest">Verification Node</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent className="py-4">
        <SidebarMenu>
          {NAV_ITEMS.map((item) => {
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton asChild isActive={isActive} tooltip={item.title}>
                  <Link href={item.href}>
                    <item.icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter className="border-t border-border/50 py-4">
        {officerName && (
          <div className="flex items-center gap-3 px-3 py-2 mb-1">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[11px] font-bold select-none">
              {officerInitials(officerName)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium truncate">{officerName}</p>
              <p className="text-[10px] text-muted-foreground">Officer</p>
            </div>
          </div>
        )}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={location === "/settings"} tooltip="Settings">
              <Link href="/settings">
                <Settings />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sign Out" onClick={onLogout}>
              <LogOut />
              <span>Sign Out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

interface ShellProps {
  children: React.ReactNode;
  onLogout?: () => void;
  officerName?: string;
}

export function Shell({ children, onLogout, officerName }: ShellProps) {
  return (
    <SidebarProvider>
      <AppSidebar onLogout={onLogout} officerName={officerName} />
      <div className="flex w-full flex-col min-h-screen bg-background">
        <header className="flex h-14 items-center gap-4 border-b border-border/50 bg-card/50 px-6 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <SidebarTrigger />
          <div className="flex-1" />
          <NotificationBell />
          <div className="text-xs text-muted-foreground font-mono">
            SYS_STATUS: OPTIMAL
          </div>
        </header>
        <main className="flex-1 overflow-auto p-6 md:p-8 space-y-6">
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}
