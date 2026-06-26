import { Badge } from "@/components/ui/badge";

type Status = "pending" | "processing" | "approved" | "rejected" | "review";

export function StatusBadge({ status }: { status: Status }) {
  const variants: Record<Status, { variant: "default" | "secondary" | "destructive" | "outline", className: string }> = {
    pending: { variant: "secondary", className: "bg-muted text-muted-foreground hover:bg-muted" },
    processing: { variant: "default", className: "bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 border-blue-500/20 border" },
    review: { variant: "default", className: "bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 border-amber-500/20 border" },
    approved: { variant: "default", className: "bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20 border-emerald-500/20 border" },
    rejected: { variant: "destructive", className: "" },
  };

  const config = variants[status] || variants.pending;

  return (
    <Badge variant={config.variant} className={`uppercase tracking-wider text-[10px] font-mono px-2 py-0.5 ${config.className}`}>
      {status}
    </Badge>
  );
}

export function TrustScore({ score, size = "md" }: { score: number, size?: "sm" | "md" | "lg" }) {
  let color = "text-emerald-500";
  let bg = "bg-emerald-500";
  
  if (score < 50) {
    color = "text-destructive";
    bg = "bg-destructive";
  } else if (score < 80) {
    color = "text-amber-500";
    bg = "bg-amber-500";
  }

  const sizes = {
    sm: "h-1.5 w-16",
    md: "h-2 w-24",
    lg: "h-3 w-full"
  };

  return (
    <div className="flex items-center gap-3">
      <span className={`font-mono font-bold ${color} ${size === 'lg' ? 'text-2xl' : 'text-sm'}`}>
        {score}
      </span>
      <div className={`overflow-hidden rounded-full bg-secondary/50 ${sizes[size]}`}>
        <div 
          className={`h-full transition-all duration-1000 ease-out ${bg}`} 
          style={{ width: `${score}%` }} 
        />
      </div>
    </div>
  );
}
