import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useCreateCase } from "@workspace/api-client-react";
import { ShieldCheck, ArrowLeft, ArrowRight, CheckCircle2, Loader2, Copy, Check } from "lucide-react";
import { PasskeyPrompt } from "@/components/PasskeyPrompt";

type Step = 1 | 2 | 3 | 4;

interface FormData {
  nidNumber: string;
  applicantName: string;
  claimedAddress: string;
  loanAmount: string;
}

const LOAN_OPTIONS = [
  { value: "50000", label: "৳50,000" },
  { value: "100000", label: "৳1,00,000" },
  { value: "200000", label: "৳2,00,000" },
  { value: "500000", label: "৳5,00,000" },
  { value: "1000000", label: "৳10,00,000" },
  { value: "custom", label: "Custom amount" },
];

function ProgressBar({ step }: { step: Step }) {
  const steps = ["NID Verification", "Personal Info", "Loan Details", "Confirmation"];
  return (
    <div className="w-full mb-8">
      <div className="flex items-center justify-between mb-2">
        {steps.map((label, i) => (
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
          style={{ width: `${((step - 1) / 3) * 100}%` }}
        />
      </div>
    </div>
  );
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

  function validateStep3() {
    const amount = loanPreset === "custom" ? Number(customAmount) : Number(loanPreset);
    const e: Partial<FormData> = {};
    if (!loanPreset) e.loanAmount = "Please select a loan amount";
    else if (loanPreset === "custom" && (!customAmount || Number(customAmount) < 10000))
      e.loanAmount = "Custom amount must be at least ৳10,000";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function next() {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;
    if (step === 3) {
      if (!validateStep3()) return;
      const amount = loanPreset === "custom" ? Number(customAmount) : Number(loanPreset);
      set("loanAmount", String(amount));
      // Submit
      createCase.mutate(
        {
          data: {
            nidNumber: form.nidNumber.trim(),
            applicantName: form.applicantName.trim(),
            claimedAddress: form.claimedAddress.trim(),
            loanAmount: amount,
          },
        },
        {
          onSuccess: (data) => {
            setCreatedCaseId(data.id);
            setStep(4);
          },
        }
      );
      return;
    }
    setStep((s) => (s < 4 ? ((s + 1) as Step) : s));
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
      {/* Header */}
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
          {step < 4 && <ProgressBar step={step} />}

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

            {/* Step 3 — Loan Details */}
            {step === 3 && (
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
                </div>
              </div>
            )}

            {/* Step 4 — Success */}
            {step === 4 && (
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
            {step < 4 && (
              <div className="flex items-center justify-between mt-8 pt-6 border-t">
                {step > 1 ? (
                  <button
                    onClick={() => setStep((s) => (s > 1 ? ((s - 1) as Step) : s))}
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
                  disabled={createCase.isPending}
                  className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-lg hover:bg-primary/90 transition-colors text-sm disabled:opacity-60"
                >
                  {createCase.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting…
                    </>
                  ) : step === 3 ? (
                    <>
                      Submit Application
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
