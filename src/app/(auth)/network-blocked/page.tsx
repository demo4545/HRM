"use client";

import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { useRouter } from "next/navigation";

import { AccessDenied } from "@/components/ui/access-denied";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/contexts/auth-provider";
import { fetchPublicIpv4FromBrowser } from "@/lib/network-access/ip";

export default function NetworkBlockedPage() {
  const router = useRouter();
  const { logout, loading, user } = useAuth();
  const [clientIp, setClientIp] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [checking, setChecking] = useState(true);
  const [checkError, setCheckError] = useState<string>("");
  const [retryAttempt, setRetryAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function verifyNetwork() {
      setChecking(true);
      setCheckError("");

      try {
        let publicIp = "";
        try {
          publicIp = await fetchPublicIpv4FromBrowser();
        } catch {
          // The server can still determine the public IP from forwarded headers.
        }

        const url = publicIp
          ? `/api/auth/network-access?publicIp=${encodeURIComponent(publicIp)}`
          : "/api/auth/network-access";
        const res = await fetch(url, {
          credentials: "include",
          cache: "no-store",
        });
        const data = (await res.json()) as {
          allowed?: boolean;
          clientIp?: string;
          reason?: string;
          error?: string;
        };

        if (cancelled) return;

        if (!res.ok || typeof data.allowed !== "boolean") {
          throw new Error(data.error || "Unable to verify your network. Please try again.");
        }

        if (data.allowed) {
          router.replace("/dashboard");
          return;
        }

        setClientIp(data.clientIp?.trim() || publicIp || "");
        setReason(data.reason || "");
      } catch (error) {
        if (cancelled) return;
        setCheckError(
          error instanceof Error
            ? error.message
            : "Unable to verify your network. Please try again.",
        );
      } finally {
        if (!cancelled) setChecking(false);
      }
    }

    void verifyNetwork();
    return () => {
      cancelled = true;
    };
  }, [retryAttempt, router]);

  return (
    <div className="bg-ex-bg relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div
        aria-hidden
        className="from-ex-secondary/8 pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] via-transparent to-transparent"
      />
      <Card className="border-ex-border relative z-10 w-full max-w-lg shadow-lg dark:shadow-none">
        <CardContent className="pt-8">
          <BrandLogo size="md" className="mx-auto mb-6" />
          <AccessDenied
            title="Office network required"
            description={
              user
                ? `This HRM portal is only available on the office Wi‑Fi${
                    clientIp ? ` (your current IP: ${clientIp})` : ""
                  }. Connect to an office network, or ask HR to enable remote access for your account if you work from home.${
                    reason ? ` [${reason}]` : ""
                  }${checkError ? ` ${checkError}` : ""}`
                : "This HRM portal is only available on the office Wi‑Fi."
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading || checking}
                  onClick={() => setRetryAttempt((attempt) => attempt + 1)}
                >
                  {checking ? "Checking..." : "Try again"}
                </Button>
                <Button type="button" disabled={loading} onClick={() => void logout()}>
                  Sign out
                </Button>
              </div>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
