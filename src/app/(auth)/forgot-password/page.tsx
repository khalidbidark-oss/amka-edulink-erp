"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);
  const [devNotice, setDevNotice] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to send OTP");
        setLoading(false);
        return;
      }
      setSent(data.message);
      setDevNotice(data.devModeNotice ?? null);
      toast.success("OTP request processed");
    } catch {
      toast.error("Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-5"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to sign in
        </Link>

        <h1 className="text-xl font-bold text-slate-900">Reset your password</h1>
        <p className="mt-1 text-xs text-slate-500">
          We will generate a 6-digit one-time password (OTP) valid for 15 minutes.
        </p>

        {sent ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
              <div className="flex items-start gap-2.5">
                <MailCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                <div>
                  <p className="font-semibold">{sent}</p>
                  {devNotice && <p className="mt-1 text-emerald-700">{devNotice}</p>}
                </div>
              </div>
            </div>
            <Link
              href={`/reset-password?email=${encodeURIComponent(email)}`}
              className="block"
            >
              <Button className="w-full">Enter OTP &amp; Set New Password</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <Label htmlFor="email">Registered Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="name@college.edu.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Sending OTP..." : "Send 6-Digit OTP"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
