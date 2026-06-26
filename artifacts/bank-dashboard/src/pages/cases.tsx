import { useState } from "react";
import { Link } from "wouter";
import { useListCases } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { Search, Filter } from "lucide-react";
import { StatusBadge, TrustScore } from "@/components/StatusBadge";
import { useIsMobile } from "@/hooks/use-mobile";
import { NewCaseDialog } from "@/components/NewCaseDialog";

export default function CasesPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const isMobile = useIsMobile();

  const { data, isLoading } = useListCases({
    search: search || undefined,
    status: statusFilter !== "all" ? statusFilter as any : undefined,
    limit: 50
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Verification Cases</h1>
          <p className="text-muted-foreground mt-1">Review and action loan applications.</p>
        </div>
        <NewCaseDialog />
      </div>

      <Card className="border-border/50 bg-card/50 backdrop-blur">
        <CardContent className="p-0">
          <div className="p-4 border-b border-border/50 flex flex-col sm:flex-row gap-4 items-center bg-muted/20">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by NID, Name or Address..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 bg-background"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="h-4 w-4 text-muted-foreground hidden sm:block" />
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-[180px] bg-background">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="review">Review Required</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="relative w-full overflow-auto">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="w-[100px] font-mono">Case ID</TableHead>
                  <TableHead>Applicant</TableHead>
                  <TableHead className="hidden md:table-cell">NID Number</TableHead>
                  <TableHead className="text-right">Loan Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Trust Score</TableHead>
                  <TableHead className="hidden lg:table-cell">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                      <TableCell className="hidden md:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                      <TableCell className="text-right"><Skeleton className="h-4 w-20 ml-auto" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-20" /></TableCell>
                      <TableCell className="hidden sm:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                      <TableCell className="hidden lg:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                    </TableRow>
                  ))
                ) : data?.cases?.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                      No cases found matching your criteria.
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.cases?.map((c) => (
                    <TableRow key={c.id} className="hover:bg-muted/50 cursor-pointer group">
                      <TableCell className="font-mono text-xs font-medium">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          #{c.id}
                        </Link>
                      </TableCell>
                      <TableCell className="font-medium">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          {c.applicantName}
                        </Link>
                      </TableCell>
                      <TableCell className="hidden md:table-cell font-mono text-xs text-muted-foreground">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          {c.nidNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          ৳{c.loanAmount.toLocaleString()}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          <StatusBadge status={c.status} />
                        </Link>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          <TrustScore score={c.trustScore} size="sm" />
                        </Link>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          {format(new Date(c.createdAt), 'MMM d, yyyy')}
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
