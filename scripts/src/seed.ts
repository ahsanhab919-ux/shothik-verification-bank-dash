import { db, casesTable, agentLogsTable } from "@workspace/db";

const NAMES = [
  "Md. Abdur Rahman",
  "Fatima Begum",
  "Karim Hossain",
  "Ayesha Khanam",
  "Hasan Ali",
  "Nusrat Jahan",
  "Shahidul Islam",
  "Razia Sultana",
  "Mizanur Rahman",
  "Taslima Akter",
  "Habibur Rahman",
  "Sumaiya Khatun",
  "Saiful Islam",
  "Nasrin Akter",
  "Mohammad Faruk",
];

const ADDRESSES = [
  "House 12, Road 4, Dhanmondi, Dhaka",
  "Flat 3B, Block F, Gulshan-2, Dhaka",
  "Agrabad C/A, Chittagong",
  "Zindabazar, Sylhet",
  "New Market Area, Rajshahi",
  "Jessore Road, Khulna",
  "Lalkuthi, Barisal",
  "Court Road, Mymensingh",
  "Shaheb Bazar, Rajshahi",
  "Station Road, Comilla",
];

const STATUSES: Array<"pending" | "processing" | "approved" | "rejected" | "review"> = [
  "approved",
  "approved",
  "approved",
  "processing",
  "review",
  "pending",
  "rejected",
  "approved",
  "processing",
  "approved",
  "review",
  "pending",
  "approved",
  "rejected",
  "processing",
];

const LAYER_SCORES: Record<string, { score: number; status: "pass" | "fail" | "review"; details: Record<string, unknown> }[]> = {
  approved: [
    { gps: { score: 92, status: "pass", details: { accuracy: "8m", inBangladesh: true } } },
    { wifi: { score: 88, status: "pass", details: { networks: 4, matchedKnown: true } } },
    { video: { score: 85, status: "pass", details: { duration: "12s", brightness: 78 } } },
    { nid: { score: 96, status: "pass", details: { match: true, biometric: true } } },
    { behavioral: { score: 90, status: "pass", details: { naturalness: 0.87, imuSamples: 310 } } },
    { network: { score: 84, status: "pass", details: { vpn: false, proxy: false } } },
    { consensus: { score: 90, status: "pass", details: { agentsAgreed: 7 } } },
  ],
  review: [
    { gps: { score: 65, status: "review", details: { accuracy: "45m", inBangladesh: true } } },
    { wifi: { score: 58, status: "review", details: { networks: 1, matchedKnown: false } } },
    { video: { score: 72, status: "pass", details: { duration: "8s", brightness: 55 } } },
    { nid: { score: 80, status: "pass", details: { match: true, biometric: false } } },
    { behavioral: { score: 60, status: "review", details: { naturalness: 0.52, imuSamples: 185 } } },
    { network: { score: 70, status: "pass", details: { vpn: false, proxy: false } } },
    { consensus: { score: 67, status: "review", details: { agentsAgreed: 4 } } },
  ],
  rejected: [
    { gps: { score: 30, status: "fail", details: { accuracy: "180m", inBangladesh: false } } },
    { wifi: { score: 20, status: "fail", details: { networks: 0, matchedKnown: false } } },
    { video: { score: 35, status: "fail", details: { duration: "3s", brightness: 18 } } },
    { nid: { score: 25, status: "fail", details: { match: false, biometric: false } } },
    { behavioral: { score: 15, status: "fail", details: { naturalness: 0.12, imuSamples: 30 } } },
    { network: { score: 40, status: "review", details: { vpn: true, proxy: false } } },
    { consensus: { score: 27, status: "fail", details: { agentsAgreed: 1 } } },
  ],
};

function getLayerScores(status: string) {
  const key = status === "approved" ? "approved" : status === "rejected" ? "rejected" : "review";
  const sets = LAYER_SCORES[key];
  const set = sets[Math.floor(Math.random() * sets.length)];
  const layers: Record<string, unknown> = {};
  Object.entries(set).forEach(([k, v]) => { layers[k] = v; });
  return layers;
}

function getTrustScore(status: string) {
  if (status === "approved") return 80 + Math.floor(Math.random() * 18);
  if (status === "rejected") return 15 + Math.floor(Math.random() * 25);
  if (status === "review") return 55 + Math.floor(Math.random() * 15);
  if (status === "processing") return 0;
  return 0;
}

function getAgentNotes(status: string, caseIdx: number) {
  const base = [
    { agent: "GPS Verifier", timestamp: new Date(Date.now() - 1000 * 60 * 30).toISOString(), message: "GPS coordinates verified within Bangladesh boundary", severity: "info" },
    { agent: "Video Analyzer", timestamp: new Date(Date.now() - 1000 * 60 * 25).toISOString(), message: "Video quality meets minimum threshold for analysis", severity: "info" },
    { agent: "NID Checker", timestamp: new Date(Date.now() - 1000 * 60 * 20).toISOString(), message: "NID number cross-referenced with national database", severity: "info" },
  ];
  if (status === "rejected") {
    base.push({ agent: "Consensus Engine", timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString(), message: "Multiple verification layers failed threshold — case rejected", severity: "error" });
  }
  if (status === "review") {
    base.push({ agent: "Consensus Engine", timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString(), message: "Inconclusive GPS accuracy — manual review required", severity: "warning" });
  }
  return base.slice(0, caseIdx % 3 + 1);
}

const AGENT_NAMES = ["GPS Verifier", "WiFi Scanner", "Video Analyzer", "NID Checker", "Behavioral Agent", "Network Intel", "Consensus Engine"];
const LOG_MESSAGES = [
  "Starting location verification for new case",
  "GPS lock acquired — accuracy within 15m",
  "WiFi fingerprint scan complete — 4 networks detected",
  "Video quality analysis: brightness=78, stability=0.92",
  "NID cross-reference complete — match confirmed",
  "Behavioral IMU pattern analysis complete",
  "Network origin verified — no VPN detected",
  "Consensus reached: 6/7 agents approve",
  "Case moved to review — manual inspection required",
  "Trust score computed and recorded",
  "Consent signature verified on ICP chain",
  "Chunked upload complete — 3 segments received",
];

async function seed() {
  console.log("Seeding Shothik database...");

  const existing = await db.select().from(casesTable).limit(1);
  if (existing.length > 0) {
    console.log("Database already seeded — skipping cases.");
  } else {
    const caseValues = NAMES.map((name, i) => {
      const status = STATUSES[i % STATUSES.length];
      const createdAt = new Date(Date.now() - 1000 * 60 * 60 * 24 * (i + 1));
      return {
        applicantName: name,
        nidNumber: String(1234567890 + i * 13),
        claimedAddress: ADDRESSES[i % ADDRESSES.length],
        loanAmount: [300000, 500000, 750000, 1000000, 1500000, 2000000][i % 6],
        status,
        trustScore: getTrustScore(status),
        layerScores: status === "pending" || status === "processing" ? {} : getLayerScores(status),
        fallbacks: status === "rejected" ? ["gps-accuracy-low", "video-too-short"] : status === "review" ? ["wifi-unrecognized"] : [],
        agentNotes: getAgentNotes(status, i),
        createdAt,
        updatedAt: createdAt,
      };
    });

    await db.insert(casesTable).values(caseValues);
    console.log(`Inserted ${caseValues.length} cases.`);
  }

  const logCount = await db.select().from(agentLogsTable).limit(1);
  if (logCount.length > 0) {
    console.log("Logs already seeded — skipping.");
  } else {
    const logs = Array.from({ length: 40 }, (_, i) => ({
      level: (["info", "info", "info", "success", "warning", "error"] as const)[i % 6],
      agentName: AGENT_NAMES[i % AGENT_NAMES.length],
      message: LOG_MESSAGES[i % LOG_MESSAGES.length],
      caseId: i < 20 ? (i % 15) + 1 : null,
      createdAt: new Date(Date.now() - 1000 * 60 * (40 - i) * 2),
    }));

    await db.insert(agentLogsTable).values(logs);
    console.log(`Inserted ${logs.length} log entries.`);
  }

  console.log("Seed complete.");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
