import { Link } from "wouter";
import { ShieldCheck, Clock, CheckCircle2, ArrowRight, Search } from "lucide-react";

export default function Landing() {
  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <span className="font-bold text-lg tracking-tight">Shothik</span>
            <span className="text-xs text-muted-foreground font-medium border border-border rounded px-1.5 py-0.5 ml-1">Verification</span>
          </div>
          <Link
            href="/status"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
          >
            <Search className="h-3.5 w-3.5" />
            Track Application
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="max-w-5xl mx-auto px-4 pt-20 pb-16 text-center">
          <div className="inline-flex items-center gap-2 bg-primary/10 text-primary text-xs font-semibold px-3 py-1.5 rounded-full mb-6">
            <ShieldCheck className="h-3.5 w-3.5" />
            AI-Powered Identity Verification
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-foreground mb-4 leading-tight">
            Fast, Secure Loan<br />Verification
          </h1>
          <p className="text-lg text-muted-foreground max-w-xl mx-auto mb-10">
            Submit your loan application online. Our AI verification system processes your NID and details in minutes — no branch visit required.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
            <Link
              href="/apply"
              className="inline-flex items-center gap-2 bg-primary text-white font-semibold px-6 py-3 rounded-lg hover:bg-primary/90 transition-colors shadow-sm w-full sm:w-auto justify-center"
            >
              Apply Now
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/status"
              className="inline-flex items-center gap-2 bg-white border border-border text-foreground font-semibold px-6 py-3 rounded-lg hover:bg-muted/50 transition-colors w-full sm:w-auto justify-center"
            >
              <Search className="h-4 w-4" />
              Track Application
            </Link>
          </div>
        </section>

        {/* Steps */}
        <section className="bg-white border-y">
          <div className="max-w-5xl mx-auto px-4 py-14">
            <h2 className="text-center text-xl font-semibold mb-10">How it works</h2>
            <div className="grid sm:grid-cols-3 gap-8">
              {[
                {
                  icon: <ShieldCheck className="h-6 w-6 text-primary" />,
                  title: "Submit your details",
                  desc: "Enter your NID number, personal information, and loan amount. Takes under 3 minutes.",
                },
                {
                  icon: <Clock className="h-6 w-6 text-primary" />,
                  title: "AI verification",
                  desc: "Our AI swarm verifies your NID against national records and assesses your trust score automatically.",
                },
                {
                  icon: <CheckCircle2 className="h-6 w-6 text-primary" />,
                  title: "Get your decision",
                  desc: "Track your application status online. Approved applications are processed same day.",
                },
              ].map((step, i) => (
                <div key={i} className="flex flex-col items-center text-center gap-3">
                  <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                    {step.icon}
                  </div>
                  <div className="font-semibold">{step.title}</div>
                  <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="max-w-5xl mx-auto px-4 py-16 text-center">
          <h2 className="text-2xl font-bold mb-3">Ready to apply?</h2>
          <p className="text-muted-foreground mb-6">Start your loan application in minutes.</p>
          <Link
            href="/apply"
            className="inline-flex items-center gap-2 bg-primary text-white font-semibold px-8 py-3 rounded-lg hover:bg-primary/90 transition-colors shadow-sm"
          >
            Start Application
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Shothik AI Verification System. Powered by Bangladesh National ID Registry.
      </footer>
    </div>
  );
}
