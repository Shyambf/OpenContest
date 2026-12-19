import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Copy, Check } from "lucide-react";
import { api, type Submission } from "../api";
import { getVerdictMeta } from "../verdicts";

export function SubmissionDetail() {
  const { publicId } = useParams();
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!publicId) return;
    let cancelled = false;
    let timer: number | undefined;

    const load = () => {
      api
        .submissionDetail(publicId)
        .then((data) => {
          if (cancelled) return;
          setSubmission(data);
          setError("");
          if (data.status === "Pending" || data.status === "Running") {
            timer = window.setTimeout(load, 2000);
          }
        })
        .catch(() => {
          if (cancelled) return;
          setSubmission(null);
          setError("Посылка не найдена или у вас нет доступа к ней.");
        });
    };

    load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [publicId]);

  const handleCopy = () => {
    if (!submission?.source_code) return;
    navigator.clipboard.writeText(submission.source_code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-12 space-y-4">
        <Link
          to="/contests"
          className="inline-flex items-center gap-2 text-sm text-[#646669] hover:text-[#e2b714] transition-colors"
        >
          <ArrowLeft size={16} />
          К списку соревнований
        </Link>
        <div className="border border-[#ca4754] bg-[#ca4754]/10 rounded p-6 text-[#ca4754]">
          {error}
        </div>
      </div>
    );
  }

  if (!submission) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-12 text-[#646669]">
        Загрузка посылки...
      </div>
    );
  }

  const meta = getVerdictMeta(submission.status);
  const backLink = submission.problemLetter
    ? `/problem/${submission.contestId}/${submission.problemLetter}`
    : "/contests";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backLink}
          className="inline-flex items-center gap-2 text-sm text-[#646669] hover:text-[#e2b714] transition-colors"
        >
          <ArrowLeft size={16} />
          Назад к задаче
        </Link>
        <span className="text-xs font-mono text-[#646669]">
          ID: {submission.publicId}
        </span>
      </div>

      {/* Verdict & Metadata */}
      <div className="border border-[#646669] bg-[#2c2e31] rounded p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`px-2.5 py-0.5 border rounded text-sm font-mono ${meta.badgeClass}`}>
                {meta.short}
              </span>
              <span className={`text-base font-medium ${meta.textClass}`}>
                {meta.label}
              </span>
            </div>
            <p className="text-xs text-[#646669]">{meta.description}</p>
          </div>
          <span className="text-xs text-[#646669]">
            {new Date(submission.submittedAt).toLocaleString()}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#3c3f43] text-sm">
          <div>
            <div className="text-xs text-[#646669]">Задача</div>
            <div className="text-[#d1d0c5]">{submission.problem}</div>
          </div>
          <div>
            <div className="text-xs text-[#646669]">Язык</div>
            <div className="text-[#d1d0c5]">{submission.language}</div>
          </div>
          <div>
            <div className="text-xs text-[#646669]">Время</div>
            <div className="text-[#d1d0c5]">{submission.time}</div>
          </div>
          <div>
            <div className="text-xs text-[#646669]">Память</div>
            <div className="text-[#d1d0c5]">{submission.memory}</div>
          </div>
        </div>
      </div>

      {/* System Result */}
      <div className="border border-[#646669] bg-[#2c2e31] rounded overflow-hidden">
        <div className="px-5 py-3 border-b border-[#3c3f43] text-xs uppercase tracking-wider text-[#646669]">
          Результат проверки (System result)
        </div>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words p-5 text-xs leading-relaxed text-[#d1d0c5] font-mono">
          {submission.judge_output ||
            (submission.status === "Pending" || submission.status === "Running"
              ? "Ожидание ответа от раннера..."
              : "Подробного вывода нет.")}
        </pre>
      </div>

      {/* Source Code */}
      <div className="border border-[#646669] bg-[#2c2e31] rounded overflow-hidden">
        <div className="px-5 py-3 border-b border-[#3c3f43] flex items-center justify-between gap-2">
          <span className="text-xs uppercase tracking-wider text-[#646669]">
            Отправленный код
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#646669] rounded text-xs text-[#d1d0c5] hover:border-[#e2b714] hover:text-[#e2b714] transition-colors"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? "Скопировано" : "Копировать"}
          </button>
        </div>
        <pre className="overflow-auto whitespace-pre p-5 text-xs leading-relaxed text-[#d1d0c5] font-mono max-h-[520px]">
          {submission.source_code || ""}
        </pre>
      </div>
    </div>
  );
}
