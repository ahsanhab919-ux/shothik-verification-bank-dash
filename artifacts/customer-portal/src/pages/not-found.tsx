import { Link } from "wouter";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center px-4">
      <p className="text-6xl font-bold text-primary">404</p>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">The page you're looking for doesn't exist.</p>
      <Link href="/" className="mt-2 inline-flex items-center gap-1 text-primary underline underline-offset-4 hover:opacity-80">
        Go back home
      </Link>
    </div>
  );
}
