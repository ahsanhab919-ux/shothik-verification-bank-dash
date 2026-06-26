import { Router, type IRouter } from "express";
import { ListAgentsResponse } from "@workspace/api-zod";

const router: IRouter = Router();

const AGENTS = [
  { id: "gps-verifier", name: "GPS Verifier", type: "location", status: "active" as const },
  { id: "wifi-scanner", name: "WiFi Scanner", type: "network", status: "active" as const },
  { id: "video-analyzer", name: "Video Analyzer", type: "vision", status: "active" as const },
  { id: "nid-checker", name: "NID Checker", type: "identity", status: "active" as const },
  { id: "behavioral", name: "Behavioral Agent", type: "ml", status: "active" as const },
  { id: "network-intel", name: "Network Intel", type: "network", status: "active" as const },
  { id: "consensus", name: "Consensus Engine", type: "orchestrator", status: "active" as const },
];

router.get("/agents", async (_req, res): Promise<void> => {
  const agents = AGENTS.map((a) => ({
    ...a,
    currentCaseId: null,
  }));

  res.json(ListAgentsResponse.parse(agents));
});

export default router;
