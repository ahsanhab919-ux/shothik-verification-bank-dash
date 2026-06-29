import { useState, useEffect } from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Shell } from "@/components/layout/Shell";
import LoginPage from "@/pages/login";
import NotFound from "@/pages/not-found";

import Dashboard from "@/pages/dashboard";
import CasesPage from "@/pages/cases";
import CaseDetail from "@/pages/case-detail";
import AgentsPage from "@/pages/agents";
import MyQueuePage from "@/pages/my-queue";
import RulesPage from "@/pages/rules";
import AppealsPage from "@/pages/appeals";

const queryClient = new QueryClient();

type AuthState = "checking" | "authenticated" | "unauthenticated";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function Router({ onLogout }: { onLogout: () => void }) {
  return (
    <Shell onLogout={onLogout}>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/cases" component={CasesPage} />
        <Route path="/cases/:id" component={CaseDetail} />
        <Route path="/agents" component={AgentsPage} />
        <Route path="/my-queue" component={MyQueuePage} />
        <Route path="/rules" component={RulesPage} />
        <Route path="/appeals" component={AppealsPage} />
        <Route component={NotFound} />
      </Switch>
    </Shell>
  );
}

function App() {
  const [authState, setAuthState] = useState<AuthState>("checking");

  useEffect(() => {
    const token = localStorage.getItem("shothik_session_token");
    if (!token) {
      setAuthState("unauthenticated");
      return;
    }
    fetch(`${BASE}/api/sessions/${token}`)
      .then((r) => {
        if (r.ok) {
          setAuthState("authenticated");
        } else {
          localStorage.removeItem("shothik_session_token");
          localStorage.removeItem("shothik_active_officer");
          setAuthState("unauthenticated");
        }
      })
      .catch(() => {
        setAuthState("unauthenticated");
      });
  }, []);

  function handleLogin(officerName: string, sessionToken: string) {
    localStorage.setItem("shothik_session_token", sessionToken);
    localStorage.setItem("shothik_active_officer", officerName);
    setAuthState("authenticated");
  }

  function handleLogout() {
    localStorage.removeItem("shothik_session_token");
    localStorage.removeItem("shothik_active_officer");
    setAuthState("unauthenticated");
  }

  if (authState === "checking") {
    return (
      <div className="min-h-screen bg-[#0d1117] flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  if (authState === "unauthenticated") {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <LoginPage onLogin={handleLogin} />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router onLogout={handleLogout} />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
