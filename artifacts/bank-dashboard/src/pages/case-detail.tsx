import { useParams } from "wouter";
import { useGetCase, useUpdateCase, getGetCaseQueryKey, getListCasesQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useQueryClient } from "@tanstack/react-query";
import { StatusBadge, TrustScore } from "@/components/StatusBadge";
import { LiveActivityLog } from "@/components/LiveActivityLog";
import { format } from "date-fns";
import { ArrowLeft, CheckCircle2, XCircle, AlertTriangle, ShieldCheck, MapPin, CreditCard, User, Layers, History, Activity, Camera, Navigation } from "lucide-react";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { AssignOfficerSelect } from "@/components/AssignOfficerSelect";
import { AppealPanel } from "@/components/AppealPanel";

export default function CaseDetail() {
  const params = useParams();
  const id = params.id ? parseInt(params.id, 10) : 0;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: caseData, isLoading } = useGetCase(id, {
    query: { enabled: !!id, queryKey: getGetCaseQueryKey(id) }
  });

  const updateCase = useUpdateCase();

  const handleAction = (status: 'approved' | 'rejected') => {
    updateCase.mutate(
      { id, data: { status } },
      {
        onSuccess: () => {
          toast({
            title: `Case ${status === 'approved' ? 'Approved' : 'Rejected'}`,
            description: `Case #${id} has been successfully ${status}.`,
            variant: status === 'approved' ? 'default' : 'destructive',
          });
          queryClient.invalidateQueries({ queryKey: getGetCaseQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListCasesQueryKey() });
        },
        onError: () => {
          toast({
            title: "Action Failed",
            description: "An error occurred while updating the case status.",
            variant: "destructive",
          });
        }
      }
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-10" />
          <Skeleton className="h-10 w-64" />
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          <div className="md:col-span-1 space-y-6">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
          <div className="md:col-span-2 space-y-6">
            <Skeleton className="h-96 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (!caseData) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] space-y-4">
        <AlertTriangle className="h-12 w-12 text-destructive" />
        <h2 className="text-2xl font-bold">Case Not Found</h2>
        <p className="text-muted-foreground">The requested case could not be located.</p>
        <Button asChild variant="outline">
          <Link href="/cases">Back to Cases</Link>
        </Button>
      </div>
    );
  }

  const isFinalStatus = caseData.status === 'approved' || caseData.status === 'rejected';

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" asChild className="h-10 w-10 shrink-0">
            <Link href="/cases">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Case #{caseData.id}</h1>
              <StatusBadge status={caseData.status} />
            </div>
            <p className="text-muted-foreground mt-1">Submitted on {format(new Date(caseData.createdAt), 'MMMM d, yyyy')}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <Button 
            variant="outline" 
            className="border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground"
            disabled={isFinalStatus || updateCase.isPending}
            onClick={() => handleAction('rejected')}
          >
            <XCircle className="h-4 w-4 mr-2" />
            Reject Application
          </Button>
          <Button 
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={isFinalStatus || updateCase.isPending}
            onClick={() => handleAction('approved')}
          >
            <CheckCircle2 className="h-4 w-4 mr-2" />
            Approve Application
          </Button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Left Column */}
        <div className="md:col-span-1 space-y-6">
          <Card className="border-border/50 bg-card/50 backdrop-blur">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Trust Assessment
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="p-6 bg-background rounded-lg border border-border/50 text-center">
                <div className="text-sm text-muted-foreground uppercase tracking-widest font-mono mb-2">Overall Score</div>
                <TrustScore score={caseData.trustScore} size="lg" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/50 bg-card/50 backdrop-blur">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <User className="h-5 w-5 text-primary" />
                Applicant Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <AssignOfficerSelect caseId={caseData.id} currentOfficer={caseData.assignedOfficer} />
              <div className="border-t border-border/40 pt-4">
                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                  <User className="h-3 w-3" /> Full Name
                </div>
                <div className="font-medium text-base">{caseData.applicantName}</div>
              </div>
              <div>
                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                  <CreditCard className="h-3 w-3" /> NID Number
                </div>
                <div className="font-mono text-sm bg-muted/50 px-2 py-1 rounded inline-block">{caseData.nidNumber}</div>
              </div>
              <div>
                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                  <MapPin className="h-3 w-3" /> Claimed Address
                </div>
                <div className="text-sm">{caseData.claimedAddress}</div>
              </div>
              <div>
                <div className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                  <Activity className="h-3 w-3" /> Loan Amount
                </div>
                <div className="font-mono font-medium text-lg">৳{caseData.loanAmount.toLocaleString()}</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="md:col-span-2 space-y-6">

          {/* GPS + Photo Evidence */}
          {(caseData.gpsLat != null || caseData.premisesPhotoUrl) && (
            <Card className="border-border/50 bg-card/50 backdrop-blur">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Navigation className="h-5 w-5 text-primary" />
                  Address Evidence
                </CardTitle>
                <CardDescription>GPS location and premises photo submitted by the applicant</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {caseData.gpsLat != null && caseData.gpsLng != null && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-primary" /> GPS Coordinates
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {caseData.gpsLat.toFixed(6)}, {caseData.gpsLng.toFixed(6)}
                        {caseData.gpsAccuracy != null && ` ±${Math.round(caseData.gpsAccuracy)}m`}
                      </span>
                    </div>
                    <div className="rounded-lg overflow-hidden border border-border/50" style={{ height: "240px" }}>
                      <iframe
                        title="Applicant GPS Location"
                        width="100%"
                        height="100%"
                        style={{ border: 0 }}
                        src={`https://www.openstreetmap.org/export/embed.html?bbox=${caseData.gpsLng - 0.008},${caseData.gpsLat - 0.006},${caseData.gpsLng + 0.008},${caseData.gpsLat + 0.006}&layer=mapnik&marker=${caseData.gpsLat},${caseData.gpsLng}`}
                      />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${caseData.gpsLat}&mlon=${caseData.gpsLng}#map=17/${caseData.gpsLat}/${caseData.gpsLng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline flex items-center gap-1"
                      >
                        Open in OpenStreetMap ↗
                      </a>
                      {(() => {
                        const gps = caseData.layerScores?.gps as { details?: { plusCode?: string } } | undefined;
                        const plusCode = gps?.details?.plusCode;
                        return plusCode ? (
                          <>
                            <span className="text-muted-foreground text-xs">·</span>
                            <a
                              href={`https://maps.google.com/?q=${encodeURIComponent(plusCode)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-primary hover:underline flex items-center gap-1"
                            >
                              Open Plus Code in Google Maps ↗
                            </a>
                            <span className="ml-auto font-mono text-xs bg-muted px-2 py-0.5 rounded border" title="Open Location Code (Plus Code) — ~2m precision">
                              {plusCode}
                            </span>
                          </>
                        ) : null;
                      })()}
                    </div>
                  </div>
                )}

                {caseData.premisesPhotoUrl && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium">
                      <Camera className="h-3.5 w-3.5 text-primary" /> Premises Photo
                    </div>
                    <img
                      src={caseData.premisesPhotoUrl}
                      alt="Applicant premises"
                      className="w-full rounded-lg border border-border/50 object-cover"
                      style={{ maxHeight: "300px" }}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="border-border/50 bg-card/50 backdrop-blur">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Layers className="h-5 w-5 text-primary" />
                Agent Swarm Analysis
              </CardTitle>
              <CardDescription>Multi-layered cross-verification results</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {Object.entries(caseData.layerScores || {}).map(([layerName, layerData]) => (
                  <div key={layerName} className="p-4 rounded-lg border border-border/50 bg-background/50">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <h4 className="font-medium uppercase tracking-wider text-sm font-mono text-foreground mb-1">{layerName.replace(/_/g, ' ')}</h4>
                      </div>
                      <Badge 
                        variant={layerData.status === 'pass' ? 'default' : layerData.status === 'fail' ? 'destructive' : 'outline'}
                        className={`uppercase text-[10px] tracking-wider ${layerData.status === 'pass' ? 'bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20 border-emerald-500/20 border' : ''}`}
                      >
                        {layerData.status}
                      </Badge>
                    </div>
                    <div className="mb-3">
                      <TrustScore score={layerData.score} size="md" />
                    </div>
                    {layerData.details && (
                      <div className="mt-4 pt-4 border-t border-border/50">
                        <pre className="text-xs text-muted-foreground font-mono whitespace-pre-wrap bg-muted/30 p-2 rounded">
                          {JSON.stringify(layerData.details, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              
              {caseData.fallbacks && caseData.fallbacks.length > 0 && (
                <div className="mt-6">
                  <h4 className="text-sm font-medium text-muted-foreground mb-3 uppercase tracking-wider font-mono">Fallback Methods Triggered</h4>
                  <div className="flex flex-wrap gap-2">
                    {caseData.fallbacks.map((fallback, i) => (
                      <Badge key={i} variant="secondary" className="font-mono text-xs text-amber-500 bg-amber-500/10 border border-amber-500/20">
                        {fallback}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50 bg-card/50 backdrop-blur">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <History className="h-5 w-5 text-primary" />
                Agent Timeline
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {caseData.agentNotes?.map((note, index) => (
                  <div key={index} className="flex gap-4 p-3 rounded-lg border border-border/50 bg-background/50 hover:bg-muted/50 transition-colors">
                    <div className="mt-0.5">
                      {note.severity === 'error' && <XCircle className="h-4 w-4 text-destructive" />}
                      {note.severity === 'warning' && <AlertTriangle className="h-4 w-4 text-amber-500" />}
                      {note.severity === 'info' && <Activity className="h-4 w-4 text-blue-500" />}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-mono text-xs font-bold text-foreground">[{note.agent}]</span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {format(new Date(note.timestamp), 'HH:mm:ss.SSS')}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground">{note.message}</p>
                    </div>
                  </div>
                ))}
                {(!caseData.agentNotes || caseData.agentNotes.length === 0) && (
                  <div className="text-center py-6 text-sm text-muted-foreground">
                    No agent notes available for this case.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {caseData.status === "rejected" && caseData.assignedOfficer && (
            <AppealPanel caseId={caseData.id} assignedOfficer={caseData.assignedOfficer} />
          )}

          <LiveActivityLog
            caseId={id}
            limit={30}
            title="Live Agent Log"
            pollInterval={4000}
            showCaseLink={false}
          />
        </div>
      </div>
    </div>
  );
}
