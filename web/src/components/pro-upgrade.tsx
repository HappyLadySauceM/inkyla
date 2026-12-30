"use client";
import { useSettingsText } from "@/lib/i18n/controls";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { api, APIError, message } from "@/lib/api/client";
import { DeskText } from "./desk-heading";
import { Button } from "./ui/button";
import { Modal } from "./ui/modal";
import { trackJob, type Job } from "./update-settings";

type Status = {
  configured: boolean;
  supported: boolean;
  managed: boolean;
  bound: boolean;
  busy: boolean;
  version: string;
};

const endpoint = "/admin/updates/pro";

export function ProUpgrade({ onTrack }: { onTrack: () => void }) {
  const ui = useSettingsText();

  const cache = useQueryClient();
  const { data, error, refetch } = useQuery({
    queryKey: [endpoint],
    queryFn: ({ signal }) => api<Status>(endpoint, { signal }),
    retry: false,
  });
  const [code, setCode] = useState("");
  const [replace, setReplace] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const retry = data?.bound && !replace;

  async function submit() {
    if (busy) return;
    setBusy(true);
    setConfirm(false);
    setProblem("");
    const body = retry ? {} : { activation_code: code.trim() };
    setCode("");
    try {
      const job = await api<Job>(endpoint, { method: "POST", body });
      trackJob(cache, job);
      onTrack();
    } catch (e) {
      setProblem(
        e instanceof APIError && e.status === 409 ? e.message : message(e, ui),
      );
      await refetch();
      setReplace(false);
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <div className="space-y-2">
        <p role="alert">{message(error, ui)}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {ui("checkAgain")}
        </Button>
      </div>
    );
  if (!data) return <p role="status">{ui("checkingLicense")}</p>;
  if (data.busy)
    return (
      <Button variant="outline" onClick={onTrack}>
        {ui("viewUpgradeProgress")} <ArrowRight />
      </Button>
    );
  if (!data.configured || !data.supported || !data.managed)
    return (
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>
          {!data.configured
            ? ui("aTrustedLicenseServiceIsRequiredContactThe")
            : ui("checkTheManagedLauncherReleaseKeyAndLinux")}
        </p>
        <Button variant="outline" onClick={() => void refetch()}>
          {ui("checkAgain")}
        </Button>
      </div>
    );
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) setConfirm(true);
      }}
    >
      <p className="flex items-center gap-2 text-sm font-medium">
        <ShieldCheck size={16} aria-hidden />
        Free {data.version} <ArrowRight size={14} aria-hidden /> Pro{" "}
        {data.version}
      </p>
      {retry ? (
        <p className="text-sm text-muted-foreground">
          {ui("thisSiteIsLinkedRetryWithoutEnteringThe")}
        </p>
      ) : (
        <label className="block space-y-2 text-sm">
          <span>
            {replace
              ? ui("newCodeForAnInvalidLinkOnly")
              : ui("enterYourSiteActivationCode")}
          </span>
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="KC-…"
            className="w-full rounded-md border bg-background p-3"
            value={code}
            maxLength={80}
            disabled={busy}
            required
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="solid"
          type="submit"
          aria-busy={busy}
          disabled={busy || (!retry && !code.trim())}
        >
          {busy ? (
            <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
          ) : (
            <ShieldCheck aria-hidden />
          )}
          <DeskText>
            {busy
              ? ui("verifyingLicense")
              : retry
                ? ui("continueUpgradingToPro")
                : ui("activateAndUpgradeToPro")}
          </DeskText>
        </Button>
        {data.bound && (
          <Button
            variant="outline"
            type="button"
            disabled={busy}
            onClick={() => {
              setCode("");
              setProblem("");
              setReplace(!replace);
            }}
          >
            {replace ? ui("useExistingLink") : ui("replaceInvalidLicense")}
          </Button>
        )}
      </div>
      <Modal
        title={ui("confirmUpgradeToPro")}
        description={ui("keepVersionPostsAndSiteSettings", {
          version: data.version,
        })}
        open={confirm}
        onClose={() => setConfirm(false)}
      >
        <p className="text-sm leading-6">
          {retry
            ? ui("useTheSavedSiteLink")
            : ui("theCodeWillBeLinkedToThisSite")}
          {ui("theSiteWillBrieflyGoOfflineDuringSignature")}
        </p>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirm(false)}
          >
            {ui("cancel")}
          </Button>
          <Button
            className="solid"
            type="button"
            disabled={busy}
            onClick={() => void submit()}
          >
            {ui("confirmUpgrade")}
          </Button>
        </div>
      </Modal>
    </form>
  );
}
