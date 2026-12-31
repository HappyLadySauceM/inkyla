import { useSettingsText } from "@/lib/i18n/controls";
import { useAdminLocale } from "@/lib/i18n/admin";
import { version as messagesCatalog } from "@/lib/i18n/catalogs";
import { releaseNotes } from "@/lib/i18n/release";
import { DeskText } from "./desk-heading";
import { tip } from "@/components/ui/tips";
import { useEffect, useState } from "react";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowRight,
  CircleCheck,
  CircleAlert,
  Download,
  LoaderCircle,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "./ui/button";
import { Modal } from "./ui/modal";
import { api, decode, message } from "@/lib/api/client";

const descriptions = {
  unchecked: "stableReleasesHaveNotBeenChecked",
  checking: "checkingStableReleases",
  disabled: "onlineChecksAreDisabledInDeploymentSettings",
  missing_key: "onlineChecksSuspendedNoValidReleasePublicKey",
  no_release: "noStableReleaseIsAvailableOnGithubReleases",
  no_pro_access: "proUpdatesUnavailableCheckYourSiteLicenseAnd",
  no_manifest: "theLatestReleaseHasNoUpdateManifest",
  unavailable: "cannotRetrieveTheManifestOrSignatureTryAgain",
  invalid_signature: "manifestSignatureVerificationFailedUpdateRejected",
  invalid_manifest: "invalidManifestFormatOrPlatformUpdateRejected",
  current: "upToDate",
  available: "updateAvailable",
  external: "aStableVersionIsAvailableUseExternalTools",
} as const;
const phases = {
  preparing: "downloadAndVerifyPackage",
  unpacking: "extractAndCheckPackage",
  draining: "pauseWrites",
  backup: "offlineBackup",
  preflight: "testFrontendStartup",
  verifying: "restartAndVerifyServices",
  recovery: "manualRecoveryRequired",
  success: "upgradeSuccessful",
  failed: "upgradeFailedOriginalVersionRetained",
  rolled_back: "restoredOriginalVersion",
} as const;
export type Job = {
  download?: { received: number; size: number };
  id: string;
  from: string;
  version: string;
  phase: keyof typeof phases;
  failed_at?: keyof typeof phases;
  backup?: string;
  started: string;
  finished?: string;
};
const pendingKey = "kc-update-job";
type Status = {
  managed: boolean;
  jobs?: Job[];
  current: {
    edition: "free" | "pro";
    version: string;
    commit: string;
    build_date: string;
  };
  combined: boolean;
  state: keyof typeof descriptions;
  checking: boolean;
  checked_at?: string;
  verified_at?: string;
  latest?: {
    version: string;
    manifest_sha256: string;
    notes: string;
    published_at: string;
    min_version: string;
    runtime: string;
  };
};
const path = "/admin/updates";
const queryKey = [path];

type Snapshot = Status | { jobs: Job[] };

export function trackJob(cache: QueryClient, job: Job) {
  sessionStorage.setItem(pendingKey, job.id);
  void cache.cancelQueries({ queryKey });
  cache.setQueryData<Snapshot>(queryKey, (old) => ({
    ...old,
    jobs: [job, ...(old?.jobs ?? []).filter((item) => item.id !== job.id)],
  }));
  void cache.invalidateQueries({ queryKey });
}

const steps = [
  "preparing",
  "unpacking",
  "draining",
  "backup",
  "preflight",
  "verifying",
  "success",
] as const;
const progressText = {
  preparing: "downloadingAndVerifyingPackageTheSiteIsStill",
  unpacking: "extractingPackageAndCheckingCompatibility",
  draining: "waitingForActiveRequestsTheSiteWillBe",
  backup: "creatingAnOfflineBackupKeepTheServiceRunning",
  preflight: "testingTheNewFrontendAndCheckingPageLoads",
  verifying: "restartingServicesAndCheckingSiteAvailability",
} as const;

function isLivePhase(
  value: string | null,
): value is keyof typeof progressText | "recovery" {
  return (
    value !== null &&
    (Object.hasOwn(progressText, value) || value === "recovery")
  );
}

// While the API is stopped, the launcher can advance a known job but cannot confirm success.
// API 停机时仅用启动器的阶段更新已知任务，最终结果须等待后台恢复后确认。
async function readUpdates(
  old: Snapshot | undefined,
  trackedId: string | null,
  signal: AbortSignal,
): Promise<Snapshot> {
  const last = old?.jobs?.[0];
  const id = last && !last.finished ? last.id : trackedId;
  if (!id || !/^[a-f0-9]{32}$/.test(id)) return api<Status>(path, { signal });
  const res = await fetch("/api/v1" + path, {
    signal,
    cache: "no-store",
    credentials: "same-origin",
    headers: { Accept: "application/json", "X-Inkyla-Job": id },
  });
  const phase = res.headers.get("X-Inkyla-Update-Phase");
  const status =
    res.status === 503 &&
    isLivePhase(phase) &&
    last?.id === id &&
    !last.finished &&
    old
      ? old
      : await decode<Status>(res);
  // A control socket timeout can return HTTP 200 without jobs while the gateway drains.
  // 停止写入时控制套接字可能超时，HTTP 200 的空列表不能覆盖进行中的任务。
  if (last && !last.finished && !status.jobs?.length)
    throw new Error("暂时无法读取升级任务");
  const job = status.jobs?.[0];
  if (!job || job.finished || job.id !== id || !isLivePhase(phase))
    return status;
  const [received, size] = (res.headers.get("X-Inkyla-Download") ?? "")
    .split("/")
    .map(Number);
  const download =
    phase === "preparing" &&
    size > 0 &&
    received >= 0 &&
    received <= size &&
    Number.isSafeInteger(size) &&
    Number.isSafeInteger(received)
      ? { received, size }
      : undefined;
  return {
    ...status,
    jobs: [{ ...job, phase, download }, ...(status.jobs?.slice(1) ?? [])],
  };
}

export function UpdateSettings() {
  const ui = useSettingsText();

  const locale = useAdminLocale();
  const t = messagesCatalog.useText(locale);
  const date = (s: string) =>
    ui.format.dateTime(new Date(s), {
      dateStyle: "medium",
      timeStyle: "medium",
    });
  const cache = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [trackedId, setPending] = useState(() =>
    typeof window === "undefined" ? null : sessionStorage.getItem(pendingKey),
  );
  const { data, error, errorUpdateCount } = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      readUpdates(cache.getQueryData<Snapshot>(queryKey), trackedId, signal),
    retry: false,
    refetchInterval: (query) => {
      const job = query.state.data?.jobs?.[0];
      if (
        (trackedId && (!query.state.data || query.state.error)) ||
        (job && !job.finished)
      )
        return query.state.error
          ? Math.min(4000, 1000 * query.state.errorUpdateCount)
          : job?.phase === "recovery"
            ? 5000
            : 600;
      return query.state.data &&
        "checking" in query.state.data &&
        query.state.data.checking
        ? 1500
        : false;
    },
  });
  const check = useMutation({
    mutationFn: () => api<Status>(path + "/check", { method: "POST" }),
    onSuccess: (result) => {
      cache.setQueryData(queryKey, result);
      tip(
        result.checking ? ui("checkingForUpdates") : ui("updateCheckComplete"),
      );
    },
    onError: (e) => tip(message(e, ui), "error"),
  });
  const install = useMutation({
    mutationFn: (target: { version: string; manifest_sha256: string }) =>
      api<Job>(path + "/install", { method: "POST", body: target }),
    onSuccess: (job) => {
      trackJob(cache, job);
      setPending(job.id);
    },
    onError: (e) => {
      tip(message(e, ui), "error");
      void cache.invalidateQueries({ queryKey });
    },
  });
  const recent = data?.jobs?.[0];
  const active = recent && !recent.finished ? recent : undefined;
  const tracked = data?.jobs?.find((job) => job.id === trackedId);

  const success =
    tracked?.finished && tracked.phase === "success" ? tracked : undefined;
  useEffect(() => {
    if (!tracked?.finished || sessionStorage.getItem(pendingKey) !== tracked.id)
      return;
    if (tracked.phase !== "success") {
      sessionStorage.removeItem(pendingKey);
      return;
    }
    const timer = window.setTimeout(() => {
      if (sessionStorage.getItem(pendingKey) !== tracked.id) return;
      sessionStorage.removeItem(pendingKey);
      window.location.reload();
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [tracked?.id, tracked?.finished, tracked?.phase]);
  if (!data && trackedId) return <UpdateProgress id={trackedId} reconnecting />;
  if (!data)
    return <p role="status">{error ? message(error, ui) : ui("loading2")}</p>;
  if (active || success || install.isPending || !("current" in data))
    return (
      <UpdateProgress
        job={active ?? success}
        id={active?.id ?? success?.id}
        reconnecting={!!error && !!active}
        delayed={errorUpdateCount >= 8}
      />
    );
  const checking = check.isPending || data.checking;
  const { current, latest } = data;
  const notes = releaseNotes(latest?.notes ?? "", locale, t("changes"));
  const offline = ["disabled", "missing_key"].includes(data.state);
  const available = data.state === "available";
  const canInstall = data.managed && available && !!latest;
  const failed = recent?.finished && recent.phase !== "success";
  return (
    <>
      <div className="sheet-scroll">
        <div className="agent-fields">
          {failed && (
            <p
              role="alert"
              className="mb-4 rounded-lg bg-destructive/10 p-4 text-destructive"
            >
              {ui(phases[recent.phase])}
              {ui("check")}
              {t("recent")}
              {ui("andContainerLogs")}
            </p>
          )}
          <section className="panel update-summary">
            <h2 aria-live="polite">
              {checking ? (
                <RefreshCw className="motion-safe:animate-spin" />
              ) : data.state === "current" ? (
                <CircleCheck />
              ) : (
                <PackageCheck />
              )}
              {checking
                ? ui(descriptions.checking)
                : ui(descriptions[data.state])}
            </h2>
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <small>
                  {t("current")} · {current.edition === "pro" ? "Pro" : "Free"}
                </small>
                <strong className="text-2xl">
                  <DeskText>{current.version}</DeskText>
                </strong>
              </div>
              {latest &&
                data.verified_at &&
                (available || data.state === "external") && (
                  <>
                    <ArrowRight className="text-muted-foreground" size={20} />
                    <div className="text-primary">
                      <small>{t("stable")}</small>
                      <strong className="text-2xl">
                        <DeskText>{latest.version}</DeskText>
                      </strong>
                    </div>
                  </>
                )}
            </div>
            {!data.managed && available && (
              <p>{ui("useDeploymentToolsToUpdateAdminInstallationRequires")}</p>
            )}
            <small>
              {t("channel")} ·{" "}
              {current.edition === "pro"
                ? ui("licensedProDownload")
                : "GitHub Releases"}
              {data.checked_at &&
                " · " + t("last") + " " + date(data.checked_at)}
            </small>
            <details className="border-t pt-3">
              <summary className="w-fit text-sm">
                <DeskText>{t("build")}</DeskText>
              </summary>
              <div className="mt-2 text-sm text-muted-foreground">
                {data.combined
                  ? ui("singleContainer")
                  : ui("standaloneDeployment")}{" "}
                ·{" "}
                {current.commit === "unknown"
                  ? ui("localBuild")
                  : current.commit}
                {current.build_date !== "unknown" && (
                  <p>
                    {ui("buildTime")} {date(current.build_date)}
                  </p>
                )}
                {latest && data.verified_at && (
                  <p>
                    {ui("manifestVerifiedAt")} {date(data.verified_at)}{" "}
                    {ui("runtime")} {latest.runtime}{" "}
                    {ui("minimumInstalledVersion")} {latest.min_version}
                  </p>
                )}
              </div>
            </details>
          </section>
          {latest && data.verified_at && (
            <section className="panel">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2>
                  {t("notes")} · {latest.version}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary">
                  <ShieldCheck size={14} />
                  {t("verified")}
                </span>
              </div>
              <small>
                {!available && data.state !== "current" && t("prior") + " · "}
                {t("published")} {date(latest.published_at)}
              </small>
              {latest.notes && (
                <div className="update-notes">
                  {notes.fallback && <p role="status">{t("fallback")}</p>}
                  <div lang={notes.fallback ? "zh-CN" : locale}>
                    <Markdown
                      skipHtml
                      disallowedElements={["img", "input"]}
                      remarkPlugins={[remarkGfm]}
                      components={{
                        a: ({ href, children }) =>
                          href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {children}
                            </a>
                          ) : (
                            <>{children}</>
                          ),
                      }}
                    >
                      {notes.text}
                    </Markdown>
                  </div>
                </div>
              )}
            </section>
          )}
          {trackedId && !tracked && (
            <p role="status">
              {ui("cannotReadTheLastTaskRun")}{" "}
              <code>inkyla launcher --status</code>
              {ui("olderImagesUse")}{" "}
              <code>knowledge-core launcher --status</code>
              {ui("toVerifyTheUpdate")}
            </p>
          )}
          {data.jobs?.some((job) => job.finished) && (
            <section className="panel">
              <h2>
                <DeskText>{t("recent")}</DeskText>
              </h2>
              {data.jobs
                .filter((job) => job.finished)
                .map((job) => (
                  <div data-desk-item key={job.id}>
                    <p>
                      <DeskText>
                        {job.from === job.version ? "Free " : ""}
                        {job.from} → {job.from === job.version ? "Pro " : ""}
                        {job.version} · {ui(phases[job.phase])}
                      </DeskText>
                    </p>
                    <small>
                      {date(job.started)}
                      {job.failed_at &&
                        " " +
                          ui("failedAtCheckContainerLogs", {
                            phase: ui(phases[job.failed_at]),
                          })}
                      {job.backup &&
                        " " + ui("backupDirectory", { directory: job.backup })}
                    </small>
                  </div>
                ))}
            </section>
          )}
        </div>
      </div>
      <footer className="flex-wrap">
        {error ? (
          <span role="alert">{message(error, ui)}</span>
        ) : (
          !offline && <small>{t("daily")}</small>
        )}
        <div className="ml-auto flex gap-3">
          <Button
            variant={canInstall ? "outline" : "default"}
            disabled={offline || checking}
            onClick={() => check.mutate()}
          >
            <RefreshCw className={checking ? "motion-safe:animate-spin" : ""} />
            <DeskText>{checking ? t("checking") : t("check")}</DeskText>
          </Button>
          {canInstall && (
            <Button
              disabled={checking || !!error}
              onClick={() => setConfirming(latest.manifest_sha256)}
            >
              <Download />
              <DeskText>{t("install")}</DeskText>
            </Button>
          )}
        </div>
      </footer>
      {canInstall && (
        <Modal
          title={ui("confirmSystemUpdate")}
          description={ui("confirmVersion", {
            from: current.version,
            to: latest.version,
          })}
          open={confirming === latest.manifest_sha256}
          onClose={() => setConfirming(null)}
        >
          <div className="flex gap-3 rounded-lg bg-amber-500/10 p-4 text-sm leading-6 text-amber-900 dark:text-amber-200">
            <CircleAlert className="mt-0.5 shrink-0" size={19} />
            <div>
              <strong>{ui("theSiteWillBeUnavailableDuringTheUpdate")}</strong>
              <p>{ui("verifyDatabaseAndMediaBackupsFirstBothServices")}</p>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setConfirming(null)}>
              {ui("cancel")}
            </Button>
            <Button
              disabled={checking || !!error}
              onClick={() => {
                setConfirming(null);
                install.mutate({
                  version: latest.version,
                  manifest_sha256: latest.manifest_sha256,
                });
              }}
            >
              {ui("confirmUpdate")}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function UpdateProgress({
  job,
  id,
  reconnecting,
  delayed,
}: {
  job?: Job;
  id?: string;
  reconnecting: boolean;
  delayed?: boolean;
}) {
  const ui = useSettingsText();

  const recovery = job?.phase === "recovery";
  const done = job?.phase === "success";
  const swap = job && job.from === job.version;
  const flow = swap ? ["authorization" as const, ...steps] : steps;
  const index = flow.findIndex((step) => step === job?.phase);
  const download = job?.download;
  const percent = download
    ? Math.floor((100 * download.received) / download.size)
    : undefined;
  return (
    <div className="sheet-scroll">
      <div className="mx-auto grid max-w-lg gap-6 py-6 text-sm [overflow-wrap:anywhere]">
        <div
          role={recovery ? "alert" : "status"}
          className="grid justify-items-center gap-3 text-center"
        >
          <div
            className={
              recovery
                ? "rounded-full bg-destructive/10 p-4 text-destructive"
                : "rounded-full bg-primary/10 p-4 text-primary"
            }
          >
            {recovery ? (
              <CircleAlert size={32} />
            ) : done ? (
              <CircleCheck size={32} />
            ) : (
              <LoaderCircle size={32} className="motion-safe:animate-spin" />
            )}
          </div>
          <h2 className="text-xl font-semibold">
            {recovery
              ? ui("updatePausedManualRecoveryRequired")
              : done
                ? swap
                  ? ui("upgradedToPro")
                  : ui("systemUpdated")
                : reconnecting
                  ? ui("reconnecting")
                  : job
                    ? ui("updatingSystemPleaseWait")
                    : ui("submittingUpdatePleaseWait")}
          </h2>
          {job && (
            <div className="flex items-center gap-3 font-medium">
              {swap ? "Free " : ""}
              {job.from}
              <ArrowRight size={16} />
              {swap ? "Pro " : ""}
              {job.version}
            </div>
          )}
          <p className="text-muted-foreground">
            {recovery
              ? ui("keepYourBackupInspectContainerLogsAndFollow")
              : done
                ? ui("serviceRestoredRefreshingSoon")
                : reconnecting
                  ? delayed
                    ? ui("stillReconnectingToConfirmTheUpdateDoNot")
                    : ui("backupOrRestartMayBeInProgressProgress")
                  : job && isLivePhase(job.phase) && job.phase !== "recovery"
                    ? ui(progressText[job.phase])
                    : ui("doNotSubmitAgain")}
          </p>
        </div>
        {index >= 0 && (
          <ol
            aria-label={ui("updateProgress")}
            className="grid gap-1 rounded-xl border bg-card p-3"
          >
            {flow.map((step, i) => {
              const complete = done || i < index;
              const current = !done && i === index;
              return (
                <li
                  key={step}
                  aria-current={current ? "step" : undefined}
                  className={`flex items-start gap-3 rounded-lg px-4 py-2.5 leading-5 ${current ? "bg-amber-500/10 font-medium text-amber-900 dark:text-amber-200" : complete ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {complete ? (
                    <CircleCheck
                      size={20}
                      className="shrink-0 text-emerald-700 dark:text-emerald-400"
                      aria-label={ui("completed")}
                    />
                  ) : current ? (
                    <LoaderCircle
                      size={20}
                      className="shrink-0 motion-safe:animate-spin"
                      aria-hidden
                    />
                  ) : (
                    <span
                      className="size-5 shrink-0 rounded-full border text-center text-xs leading-[18px]"
                      aria-hidden
                    >
                      {i + 1}
                    </span>
                  )}
                  <div className="min-w-0 grow">
                    {step === "authorization"
                      ? ui("verifySiteLicense")
                      : ui(phases[step])}
                    {current && step === "preparing" && download && (
                      <div className="mt-2 space-y-1.5">
                        <progress
                          aria-label={ui("packageDownloadProgress")}
                          className="block h-1.5 w-full overflow-hidden rounded-full accent-amber-600"
                          value={download.received}
                          max={download.size}
                        />
                        <div className="flex justify-between gap-2 text-xs tabular-nums">
                          <span>
                            {(download.received / 1048576).toFixed(1)} /{" "}
                            {(download.size / 1048576).toFixed(1)} MiB
                          </span>
                          <span>{percent}%</span>
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {id && !done && (
          <div className="text-center text-xs leading-6 text-muted-foreground">
            {ui("task")} {id}
            {reconnecting || recovery ? (
              <p>
                {ui("runInTheContainer")} <code>inkyla launcher --status</code>
                {ui("olderImagesUse")}{" "}
                <code>knowledge-core launcher --status</code>
                {ui("toSeeResults")}
              </p>
            ) : (
              <p>{ui("closingThisPanelWillNotInterruptTheUpdate")}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
