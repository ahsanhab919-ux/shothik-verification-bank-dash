import { useState, useRef, useCallback } from "react";
import { Link, useLocation } from "wouter";
import { useCreateCase } from "@workspace/api-client-react";
import { ShieldCheck, ArrowLeft, ArrowRight, CheckCircle2, Loader2, Copy, Check, MapPin, Camera, X, Navigation, AlertCircle } from "lucide-react";
import { PasskeyPrompt } from "@/components/PasskeyPrompt";

type Step = 1 | 2 | 3 | 4 | 5;

interface FormData {
  nidNumber: string;
  applicantName: string;
  claimedAddress: string;
  loanAmount: string;
}

interface LocationData {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  status: "idle" | "loading" | "success" | "denied" | "error";
  error?: string;
  liveAccuracy?: number;
}

interface PhotoData {
  dataUrl: string | null;
  capturing: boolean;
  objectPath: string | null;
  uploadStatus: "idle" | "uploading" | "done" | "error";
}

const LOAN_OPTIONS = [
  { value: "50000", label: "৳50,000" },
  { value: "100000", label: "৳1,00,000" },
  { value: "200000", label: "৳2,00,000" },
  { value: "500000", label: "৳5,00,000" },
  { value: "1000000", label: "৳10,00,000" },
  { value: "custom", label: "Custom amount" },
];

const STEPS = ["NID Verification", "Personal Info", "Verify Home", "Loan Details", "Confirmation"];

function ProgressBar({ step }: { step: Step }) {
  return (
    <div className="w-full mb-8">
      <div className="flex items-center justify-between mb-2">
        {STEPS.map((label, i) => (
          <div key={i} className="flex flex-col items-center gap-1 flex-1">
            <div
              className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                i + 1 < step
                  ? "bg-primary text-white"
                  : i + 1 === step
                  ? "bg-primary text-white ring-4 ring-primary/20"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {i + 1 < step ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
            </div>
            <span className={`text-[10px] font-medium hidden sm:block ${i + 1 === step ? "text-primary" : "text-muted-foreground"}`}>
              {label}
            </span>
          </div>
        ))}
        <div className="absolute left-0 right-0 h-0.5 bg-muted -z-10" />
      </div>
      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className="h-full bg-primary transition-all duration-500 ease-out rounded-full"
          style={{ width: `${((step - 1) / 4) * 100}%` }}
        />
      </div>
    </div>
  );
}

function compressPhoto(dataUrl: string, maxWidth = 1024, quality = 0.75): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, maxWidth / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.src = dataUrl;
  });
}

export default function Apply() {
  const [, navigate] = useLocation();
  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<FormData>({
    nidNumber: "",
    applicantName: "",
    claimedAddress: "",
    loanAmount: "",
  });
  const [loanPreset, setLoanPreset] = useState("");
  const [customAmount, setCustomAmount] = useState("");
  const [errors, setErrors] = useState<Partial<FormData>>({});
  const [createdCaseId, setCreatedCaseId] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [passkeyDone, setPasskeyDone] = useState(false);

  const [location, setLocation] = useState<LocationData>({ lat: null, lng: null, accuracy: null, status: "idle" });
  const [photo, setPhoto] = useState<PhotoData>({ dataUrl: null, capturing: false, objectPath: null, uploadStatus: "idle" });
  const [createdCase, setCreatedCase] = useState<{ id: number; layerScores?: Record<string, unknown> } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const bestReadingRef = useRef<GeolocationPosition | null>(null);

  const createCase = useCreateCase();

  function set(key: keyof FormData, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function validateStep1() {
    const e: Partial<FormData> = {};
    if (!form.nidNumber.trim()) e.nidNumber = "NID number is required";
    else if (!/^\d{10,17}$/.test(form.nidNumber.trim())) e.nidNumber = "Enter a valid NID (10–17 digits)";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function validateStep2() {
    const e: Partial<FormData> = {};
    if (!form.applicantName.trim()) e.applicantName = "Full name is required";
    if (!form.claimedAddress.trim()) e.claimedAddress = "Address is required";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function validateStep4() {
    const e: Partial<FormData> = {};
    if (!loanPreset) e.loanAmount = "Please select a loan amount";
    else if (loanPreset === "custom" && (!customAmount || Number(customAmount) < 10000))
      e.loanAmount = "Custom amount must be at least ৳10,000";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  const requestLocation = useCallback(() => {
    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    bestReadingRef.current = null;
    setLocation({ lat: null, lng: null, accuracy: null, status: "loading" });

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (!bestReadingRef.current || pos.coords.accuracy < bestReadingRef.current.coords.accuracy) {
          bestReadingRef.current = pos;
        }
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          status: "loading",
          liveAccuracy: Math.round(pos.coords.accuracy),
        });
        // Lock in immediately if excellent fix (≤15m)
        if (pos.coords.accuracy <= 15 && watchIdRef.current != null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
          setLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
            status: "success",
          });
        }
      },
      (err) => {
        if (watchIdRef.current != null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        if (!bestReadingRef.current) {
          setLocation({
            lat: null, lng: null, accuracy: null,
            status: err.code === 1 ? "denied" : "error",
            error: err.code === 1 ? "Location access was denied" : "Could not get location",
          });
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );

    // After 8 seconds, lock in best reading obtained
    setTimeout(() => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      const best = bestReadingRef.current;
      if (best) {
        setLocation({
          lat: best.coords.latitude,
          lng: best.coords.longitude,
          accuracy: Math.round(best.coords.accuracy),
          status: "success",
        });
      }
    }, 8000);
  }, []);

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
      setPhoto((p) => ({ ...p, capturing: true }));
    } catch {
      setPhoto((p) => ({ ...p, capturing: false }));
    }
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setPhoto((p) => ({ ...p, capturing: false }));
  }, []);

  const capturePhoto = useCallback(async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    canvas.getContext("2d")!.drawImage(videoRef.current, 0, 0);
    const raw = canvas.toDataURL("image/jpeg", 0.9);
    const compressed = await compressPhoto(raw);
    stopCamera();
    setPhoto({ dataUrl: compressed, capturing: false, objectPath: null, uploadStatus: "idle" });
  }, [stopCamera]);

  const retakePhoto = useCallback(() => {
    setPhoto({ dataUrl: null, capturing: false, objectPath: null, uploadStatus: "idle" });
  }, []);

  async function uploadPhotoToStorage(dataUrl: string): Promise<string> {
    const blob = await fetch(dataUrl).then((r) => r.blob());
    const urlRes = await fetch("/api/storage/uploads/request-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "premises-photo.jpg", size: blob.size, contentType: "image/jpeg" }),
    });
    if (!urlRes.ok) throw new Error("Failed to get upload URL");
    const { uploadURL, objectPath } = await urlRes.json() as { uploadURL: string; objectPath: string };
    const putRes = await fetch(uploadURL, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob });
    if (!putRes.ok) throw new Error("GCS upload failed");
    return objectPath;
  }

  function next() {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;
    if (step === 3) {
      stopCamera();
      setStep(4);
      return;
    }
    if (step === 4) {
      if (!validateStep4()) return;
      const amount = loanPreset === "custom" ? Number(customAmount) : Number(loanPreset);
      set("loanAmount", String(amount));

      const submitWithPhoto = (photoUrl?: string) => {
        createCase.mutate(
          {
            data: {
              nidNumber: form.nidNumber.trim(),
              applicantName: form.applicantName.trim(),
              claimedAddress: form.claimedAddress.trim(),
              loanAmount: amount,
              gpsLat: location.lat ?? undefined,
              gpsLng: location.lng ?? undefined,
              gpsAccuracy: location.accuracy ?? undefined,
              premisesPhotoUrl: photoUrl,
            },
          },
          {
            onSuccess: (data) => {
              setCreatedCaseId(data.id);
              setCreatedCase({ id: data.id, layerScores: data.layerScores as Record<string, unknown> });
              setStep(5);
            },
          }
        );
      };

      if (photo.dataUrl && photo.uploadStatus !== "done") {
        setPhoto((p) => ({ ...p, uploadStatus: "uploading" }));
        uploadPhotoToStorage(photo.dataUrl)
          .then((objectPath) => {
            const servingUrl = `/api/storage${objectPath}`;
            setPhoto((p) => ({ ...p, objectPath, uploadStatus: "done" }));
            submitWithPhoto(servingUrl);
          })
          .catch(() => {
            setPhoto((p) => ({ ...p, uploadStatus: "error" }));
            submitWithPhoto(undefined);
          });
      } else {
        const photoUrl = photo.objectPath ? `/api/storage${photo.objectPath}` : undefined;
        submitWithPhoto(photoUrl);
      }
      return;
    }
    setStep((s) => (s < 5 ? ((s + 1) as Step) : s));
  }

  function back() {
    if (step === 4) { stopCamera(); }
    setStep((s) => (s > 1 ? ((s - 1) as Step) : s));
  }

  function copyId() {
    if (createdCaseId) {
      navigator.clipboard.writeText(String(createdCaseId));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="min-h-screen bg-muted/30 flex flex-col">
      <header className="border-b bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center gap-3">
          <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <span className="font-semibold">Loan Application</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center py-10 px-4">
        <div className="w-full max-w-lg">
          {step < 5 && <ProgressBar step={step} />}

          <div className="bg-white rounded-2xl border shadow-sm p-6 sm:p-8">
            {/* Step 1 — NID */}
            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold mb-1">Enter your NID Number</h2>
                  <p className="text-sm text-muted-foreground">Your National Identity Card number is required to start verification.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">NID Number</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="e.g. 1234567890"
                    value={form.nidNumber}
                    onChange={(e) => set("nidNumber", e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all font-mono tracking-wider ${
                      errors.nidNumber ? "border-destructive" : "border-input"
                    }`}
                  />
                  {errors.nidNumber && <p className="text-xs text-destructive mt-1">{errors.nidNumber}</p>}
                  <p className="text-xs text-muted-foreground mt-1.5">10–17 digit number on your NID card</p>
                </div>
              </div>
            )}

            {/* Step 2 — Personal Info */}
            {step === 2 && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold mb-1">Personal Information</h2>
                  <p className="text-sm text-muted-foreground">Enter your details exactly as they appear on your NID.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Full Name</label>
                  <input
                    type="text"
                    placeholder="As on your NID card"
                    value={form.applicantName}
                    onChange={(e) => set("applicantName", e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all ${
                      errors.applicantName ? "border-destructive" : "border-input"
                    }`}
                  />
                  {errors.applicantName && <p className="text-xs text-destructive mt-1">{errors.applicantName}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Permanent Address</label>
                  <textarea
                    rows={3}
                    placeholder="Village/Area, Upazila, District"
                    value={form.claimedAddress}
                    onChange={(e) => set("claimedAddress", e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all resize-none ${
                      errors.claimedAddress ? "border-destructive" : "border-input"
                    }`}
                  />
                  {errors.claimedAddress && <p className="text-xs text-destructive mt-1">{errors.claimedAddress}</p>}
                </div>
              </div>
            )}

            {/* Step 3 — Verify Home */}
            {step === 3 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-bold mb-1">Verify Your Home</h2>
                  <p className="text-sm text-muted-foreground">
                    Share your location and a photo of your house to speed up verification. Both are optional but recommended.
                  </p>
                </div>

                {/* GPS Section */}
                <div className="border rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Navigation className="h-4 w-4 text-primary" />
                    <span className="font-medium text-sm">GPS Location</span>
                    {location.status === "success" && (
                      <span className="ml-auto text-xs text-emerald-600 font-medium flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Captured
                      </span>
                    )}
                  </div>

                  {location.status === "idle" && (
                    <button
                      onClick={requestLocation}
                      className="w-full border border-primary/30 text-primary bg-primary/5 hover:bg-primary/10 rounded-lg py-2.5 text-sm font-medium transition-all flex items-center justify-center gap-2"
                    >
                      <MapPin className="h-4 w-4" />
                      Share My Location
                    </button>
                  )}

                  {location.status === "loading" && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-center gap-2 py-1 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        <span>Improving accuracy…</span>
                      </div>
                      {location.liveAccuracy != null && (
                        <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-xs text-blue-700 flex items-center justify-between">
                          <span>Current reading</span>
                          <span className="font-mono font-medium">±{location.liveAccuracy}m</span>
                        </div>
                      )}
                    </div>
                  )}

                  {location.status === "success" && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs font-mono text-emerald-700 space-y-1">
                      <div className="flex justify-between"><span className="text-emerald-500">Lat</span><span>{location.lat?.toFixed(6)}</span></div>
                      <div className="flex justify-between"><span className="text-emerald-500">Lng</span><span>{location.lng?.toFixed(6)}</span></div>
                      <div className="flex justify-between"><span className="text-emerald-500">Accuracy</span><span>±{location.accuracy}m</span></div>
                    </div>
                  )}

                  {(location.status === "denied" || location.status === "error") && (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700 flex items-start gap-2">
                      <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-medium">{location.error}</p>
                        <p className="mt-0.5 text-amber-600">You can still continue — the officer will verify manually.</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Camera Section */}
                <div className="border rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Camera className="h-4 w-4 text-primary" />
                    <span className="font-medium text-sm">Photo of Your House</span>
                    {photo.dataUrl && (
                      <span className="ml-auto text-xs text-emerald-600 font-medium flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Captured
                      </span>
                    )}
                  </div>

                  {!photo.capturing && !photo.dataUrl && (
                    <button
                      onClick={startCamera}
                      className="w-full border border-primary/30 text-primary bg-primary/5 hover:bg-primary/10 rounded-lg py-2.5 text-sm font-medium transition-all flex items-center justify-center gap-2"
                    >
                      <Camera className="h-4 w-4" />
                      Open Camera
                    </button>
                  )}

                  {photo.capturing && (
                    <div className="space-y-2">
                      <div className="relative rounded-lg overflow-hidden bg-black">
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full rounded-lg"
                          style={{ maxHeight: "240px", objectFit: "cover" }}
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={capturePhoto}
                          className="flex-1 bg-primary text-white rounded-lg py-2.5 text-sm font-medium flex items-center justify-center gap-2 hover:bg-primary/90 transition-colors"
                        >
                          <Camera className="h-4 w-4" />
                          Take Photo
                        </button>
                        <button
                          onClick={stopCamera}
                          className="border rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted/50 transition-colors"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {photo.dataUrl && !photo.capturing && (
                    <div className="space-y-2">
                      <img
                        src={photo.dataUrl}
                        alt="Premises photo"
                        className="w-full rounded-lg object-cover"
                        style={{ maxHeight: "200px" }}
                      />
                      <button
                        onClick={retakePhoto}
                        className="w-full border rounded-lg py-2 text-sm text-muted-foreground hover:bg-muted/50 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <X className="h-3.5 w-3.5" />
                        Retake Photo
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-xs text-muted-foreground text-center">
                  Providing location and photo helps the bank officer verify your address faster and may speed up approval.
                </p>
              </div>
            )}

            {/* Step 4 — Loan Details */}
            {step === 4 && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold mb-1">Loan Details</h2>
                  <p className="text-sm text-muted-foreground">Select the amount you'd like to apply for.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Loan Amount</label>
                  <div className="grid grid-cols-3 gap-2">
                    {LOAN_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => { setLoanPreset(opt.value); setErrors((e) => ({ ...e, loanAmount: undefined })); }}
                        className={`border rounded-lg py-2.5 text-sm font-medium transition-all ${
                          loanPreset === opt.value
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-input hover:border-primary/50 hover:bg-muted/50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {loanPreset === "custom" && (
                    <div className="mt-3">
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">৳</span>
                        <input
                          type="number"
                          min="10000"
                          step="1000"
                          placeholder="Enter amount"
                          value={customAmount}
                          onChange={(e) => setCustomAmount(e.target.value)}
                          className="w-full border border-input rounded-lg pl-7 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
                        />
                      </div>
                    </div>
                  )}
                  {errors.loanAmount && <p className="text-xs text-destructive mt-1">{errors.loanAmount}</p>}
                </div>

                <div className="bg-muted/50 rounded-lg p-4 text-sm space-y-1.5">
                  <p className="font-medium text-foreground">Application summary</p>
                  <div className="flex justify-between text-muted-foreground">
                    <span>NID Number</span>
                    <span className="font-mono">{form.nidNumber}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Applicant</span>
                    <span>{form.applicantName}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Location verified</span>
                    <span className={location.status === "success" ? "text-emerald-600 font-medium" : "text-amber-600"}>
                      {location.status === "success" ? "✓ GPS captured" : "Not provided"}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>House photo</span>
                    <span className={photo.dataUrl ? "text-emerald-600 font-medium" : "text-amber-600"}>
                      {photo.uploadStatus === "uploading" ? (
                        <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Uploading…</span>
                      ) : photo.uploadStatus === "done" ? "✓ Uploaded" : photo.dataUrl ? "✓ Photo taken" : "Not provided"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Step 5 — Success */}
            {step === 5 && (
              <div className="text-center space-y-5">
                <div className="h-16 w-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="h-8 w-8 text-green-600" />
                </div>
                <div>
                  <h2 className="text-xl font-bold mb-1">Application Submitted!</h2>
                  <p className="text-sm text-muted-foreground">
                    Your loan application has been received and is being processed by our AI verification system.
                  </p>
                </div>

                <div className="bg-muted/50 rounded-xl p-5 space-y-3">
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Your Reference Number</p>
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-3xl font-bold font-mono text-primary">#{createdCaseId}</span>
                    <button onClick={copyId} className="text-muted-foreground hover:text-foreground transition-colors">
                      {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">Save this number to track your application status.</p>
                  {(() => {
                    const gps = createdCase?.layerScores?.gps as { details?: { plusCode?: string } } | undefined;
                    const plusCode = gps?.details?.plusCode;
                    return plusCode ? (
                      <div className="border-t pt-3 mt-1">
                        <p className="text-xs text-muted-foreground mb-1">Your location Plus Code</p>
                        <p className="font-mono text-sm font-semibold text-foreground tracking-wide">{plusCode}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Paste into Google Maps to see your exact location pin.</p>
                      </div>
                    ) : null;
                  })()}
                </div>

                {!passkeyDone && createdCaseId && (
                  <PasskeyPrompt caseId={createdCaseId} onDone={() => setPasskeyDone(true)} />
                )}

                <div className="space-y-2 pt-2">
                  <Link
                    href={`/status/${createdCaseId}`}
                    className="w-full inline-flex items-center justify-center gap-2 bg-primary text-white font-semibold px-4 py-2.5 rounded-lg hover:bg-primary/90 transition-colors text-sm"
                  >
                    Track my Application
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/"
                    className="w-full inline-flex items-center justify-center text-muted-foreground text-sm hover:text-foreground transition-colors py-2"
                  >
                    Back to home
                  </Link>
                </div>
              </div>
            )}

            {/* Nav buttons */}
            {step < 5 && (
              <div className="flex items-center justify-between mt-8 pt-6 border-t">
                {step > 1 ? (
                  <button
                    onClick={back}
                    className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>
                ) : (
                  <Link href="/" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Link>
                )}
                <button
                  onClick={next}
                  disabled={createCase.isPending || photo.uploadStatus === "uploading"}
                  className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-lg hover:bg-primary/90 transition-colors text-sm disabled:opacity-60"
                >
                  {photo.uploadStatus === "uploading" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Uploading photo…
                    </>
                  ) : createCase.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting…
                    </>
                  ) : step === 4 ? (
                    <>
                      Submit Application
                      <ArrowRight className="h-4 w-4" />
                    </>
                  ) : step === 3 ? (
                    <>
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
