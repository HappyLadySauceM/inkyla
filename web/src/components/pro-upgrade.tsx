"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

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
  const ui = useInterfaceText();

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
          {ui("重新检查")}
        </Button>
      </div>
    );
  if (!data) return <p role="status">{ui("正在检查站点授权…")}</p>;
  if (data.busy)
    return (
      <Button variant="outline" onClick={onTrack}>
        {ui("查看升级进度")} <ArrowRight />
      </Button>
    );
  if (!data.configured || !data.supported || !data.managed)
    return (
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>
          {!data.configured
            ? ui(
                "当前 Free 站点尚未配置可信授权服务。请联系部署管理员配置后再激活。",
              )
            : ui(
                "此部署暂不能一键升级。请检查托管启动器、发行公钥和 Linux amd64 组合版环境。",
              )}
        </p>
        <Button variant="outline" onClick={() => void refetch()}>
          {ui("重新检查")}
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
          {ui("当前站点已保存授权绑定。可直接重试升级，无需再次输入激活码。")}
        </p>
      ) : (
        <label className="block space-y-2 text-sm">
          <span>
            {replace
              ? ui("输入新激活码，仅失效绑定可更换")
              : ui("输入购买后获得的站点激活码")}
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
              ? ui("正在验证授权…")
              : retry
                ? ui("继续升级 Pro")
                : ui("激活并升级 Pro")}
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
            {replace ? ui("使用现有绑定") : ui("更换失效授权")}
          </Button>
        )}
      </div>
      <Modal
        title={ui("确认升级到 Pro")}
        description={ui("保留当前版本 {}、文章与站点设置。", data.version)}
        open={confirm}
        onClose={() => setConfirm(false)}
      >
        <p className="text-sm leading-6">
          {retry
            ? ui("将使用已保存的站点绑定。")
            : ui("激活码将绑定到当前站点。")}
          {ui(
            "系统会验证安装包签名并重启服务，期间站点将短暂停止访问。请先备份数据库、媒体和加密密钥。",
          )}
        </p>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirm(false)}
          >
            {ui("取消")}
          </Button>
          <Button
            className="solid"
            type="button"
            disabled={busy}
            onClick={() => void submit()}
          >
            {ui("确认升级")}
          </Button>
        </div>
      </Modal>
    </form>
  );
}
