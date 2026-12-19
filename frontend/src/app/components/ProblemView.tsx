import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Play, ExternalLink } from "lucide-react";
import { api, type Clarification, type LanguageOption, type ProblemDetail, type Submission } from "../api";
import { getVerdictMeta, VERDICT_LEGEND_ORDER, VERDICT_META } from "../verdicts";
import { ContestStandings } from "./Standings";

const DEFAULT_TEMPLATES: Record<string, string> = {
  cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    return 0;\n}\n`,
  cpp20: `#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    return 0;\n}\n`,
  c: `#include <stdio.h>\n\nint main(void) {\n\n    return 0;\n}\n`,
  python: `# Your Python 3 solution\n`,
  pypy3: `# Your PyPy 3 solution\n`,
  java: `import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n\n    }\n}\n`,
  kotlin: `fun main() {\n\n}\n`,
  csharp: `using System;\n\nclass Program {\n    static void Main() {\n\n    }\n}\n`,
  go: `package main\n\nimport "fmt"\n\nfunc main() {\n    _ = fmt.Println\n}\n`,
  nodejs: `'use strict';\nconst fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n`,
  rust: `use std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n}\n`,
};

function codeStorageKey(contestId: string, problemId: string, language: string) {
  const user = api.currentUser()?.username ?? "anon";
  return `opencontest_code:${user}:${contestId}:${problemId}:${language}`;
}

function langStorageKey(contestId: string, problemId: string) {
  const user = api.currentUser()?.username ?? "anon";
  return `opencontest_lang:${user}:${contestId}:${problemId}`;
}

function loadSavedLang(contestId?: string, problemId?: string, available?: LanguageOption[]) {
  const fallback = available?.[0]?.id ?? "cpp";
  if (!contestId || !problemId) return fallback;
  try {
    const saved = localStorage.getItem(langStorageKey(contestId, problemId));
    if (saved && (!available || available.length === 0 || available.some((item) => item.id === saved))) {
      return saved;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function loadSavedCode(contestId?: string, problemId?: string, language?: string) {
  const fallback = (language && DEFAULT_TEMPLATES[language]) || "";
  if (!contestId || !problemId || !language) return fallback;
  try {
    const saved = localStorage.getItem(codeStorageKey(contestId, problemId, language));
    return saved !== null ? saved : fallback;
  } catch {
    return fallback;
  }
}

export function ProblemView() {
  const { contestId, problemId } = useParams();
  const [activeTab, setActiveTab] = useState<"statement" | "editor" | "submissions" | "standings" | "clarifications">("statement");
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [languagesLoaded, setLanguagesLoaded] = useState(false);
  const [selectedLanguage, setSelectedLanguageState] = useState(() => loadSavedLang(contestId, problemId));
  const [problemLetters, setProblemLetters] = useState<string[]>(["A"]);
  const [problem, setProblem] = useState<ProblemDetail | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [submitMessage, setSubmitMessage] = useState("");
  const [runMessage, setRunMessage] = useState("");
  const [code, setCodeState] = useState(() => loadSavedCode(contestId, problemId, selectedLanguage));

  const setSelectedLanguage = (lang: string) => {
    setSelectedLanguageState(lang);
    if (contestId && problemId && lang) {
      try {
        localStorage.setItem(langStorageKey(contestId, problemId), lang);
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  const setCode = (nextCode: string) => {
    setCodeState(nextCode);
    if (contestId && problemId && selectedLanguage) {
      try {
        localStorage.setItem(langStorageKey(contestId, problemId), selectedLanguage);
        localStorage.setItem(codeStorageKey(contestId, problemId, selectedLanguage), nextCode);
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  useEffect(() => {
    setSubmitMessage("");
    setRunMessage("");
    const nextLang = loadSavedLang(contestId, problemId, languagesLoaded ? languages : undefined);
    setSelectedLanguageState(nextLang);
    setCodeState(loadSavedCode(contestId, problemId, nextLang));
  }, [contestId, problemId]);

  useEffect(() => {
    setCodeState(loadSavedCode(contestId, problemId, selectedLanguage));
  }, [selectedLanguage]);

  useEffect(() => {
    if (!contestId) return;
    api.contestProblems(contestId).then((items) => setProblemLetters(items.map((item) => item.letter)));

    const loadLanguages = () => {
      api.languages().then((items) => {
        setLanguages(items);
        setLanguagesLoaded(true);
        setSelectedLanguageState((current) => {
          if (current && items.some((item) => item.id === current)) return current;
          return loadSavedLang(contestId, problemId, items);
        });
      });
    };
    loadLanguages();
    const interval = window.setInterval(loadLanguages, 5000);
    return () => window.clearInterval(interval);
  }, [contestId, problemId]);

  useEffect(() => {
    if (!contestId || !problemId) return;
    setProblem(null);
    api.problem(contestId, problemId).then(setProblem);
    const loadSubmissions = () => {
      api
        .submissions({ mine: true, contestId, problemLetter: problemId })
        .then((items) => setSubmissions(items))
        .catch(() => undefined);
    };
    loadSubmissions();
    const interval = window.setInterval(loadSubmissions, 3000);
    return () => window.clearInterval(interval);
  }, [contestId, problemId]);

  const submitSolution = async () => {
    if (!contestId || !problemId) return;
    if (!selectedLanguage) {
      setSubmitMessage("No online runner languages available.");
      return;
    }
    setSubmitMessage("Submitting...");
    try {
      const submission = await api.submit({
        contest_id: contestId,
        problem_letter: problemId,
        language: selectedLanguage,
        source_code: code,
      });
      setSubmissions((current) => [submission, ...current]);
      setSubmitMessage("Решение отправлено на проверку");
      setActiveTab("submissions");
    } catch (error) {
      setSubmitMessage(error instanceof Error ? error.message : "Submit failed");
    }
  };

  const runSample = () => {
    if (!problem) {
      setRunMessage("Problem is still loading.");
      return;
    }
    if (!problem.samples.length) {
      setRunMessage("No sample tests are available for this problem.");
      return;
    }
    setRunMessage("Sample run requires a connected runner. Submit to queue this code for judging.");
  };

  const problems = problemLetters.length ? problemLetters : ["A"];

  return (
    <div className="max-w-[1440px] mx-auto">
      <div className="border-b border-[#646669] px-6 py-3 flex items-center justify-between sticky top-[60px] bg-[#323437] z-40">
        <div className="flex items-center gap-4">
          <Link to="/contests" className="text-[#646669] hover:text-[#e2b714] transition-colors">
            Back to Contests
          </Link>
          <div className="h-4 w-px bg-[#646669]" />
          <span className="text-[#646669]">{contestId}</span>
        </div>
        <div className="flex items-center gap-2">
          {problems.map((letter) => (
            <Link
              key={letter}
              to={`/problem/${contestId}/${letter}`}
              className={`w-8 h-8 flex items-center justify-center border rounded transition-colors ${
                letter === problemId
                  ? "bg-[#e2b714] text-[#323437] border-[#e2b714]"
                  : "border-[#646669] text-[#646669] hover:border-[#e2b714] hover:text-[#e2b714]"
              }`}
            >
              {letter}
            </Link>
          ))}
        </div>
      </div>

      <div className="border-b border-[#646669] flex sticky top-[109px] bg-[#323437] z-30 overflow-x-auto">
        {(["statement", "editor", "submissions", "standings", "clarifications"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`min-w-fit flex-1 px-4 py-3 text-sm ${
              activeTab === tab ? "text-[#e2b714] border-b-2 border-[#e2b714]" : "text-[#646669]"
            }`}
          >
            {tab[0].toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {activeTab === "statement" && <ProblemStatement problemId={problemId || "A"} problem={problem} />}
      {activeTab === "editor" && (
        <div className="min-h-[calc(100vh-160px)] bg-[#2c2e31]">
          <CodeEditor
            key={`${contestId}:${problemId}`}
            problemLabel={problem ? `${problemId}. ${problem.name}` : `Задача ${problemId || "A"}`}
            code={code}
            setCode={setCode}
            selectedLanguage={selectedLanguage}
            setSelectedLanguage={setSelectedLanguage}
            languages={languages}
            languagesLoaded={languagesLoaded}
            onSubmit={submitSolution}
            submitMessage={submitMessage}
            onRun={runSample}
            runMessage={runMessage}
            editorKey={`${contestId}:${problemId}:${selectedLanguage}`}
          />
        </div>
      )}
      {activeTab === "submissions" && <SubmissionsList submissions={submissions} />}
      {activeTab === "standings" && (
        <ContestStandings contestId={contestId} />
      )}
      {activeTab === "clarifications" && contestId && (
        <ContestClarifications
          contestId={contestId}
          problemLetters={problemLetters}
          currentProblemLetter={problemId || "A"}
        />
      )}
    </div>
  );
}

function ProblemStatement({ problemId, problem }: { problemId: string; problem: ProblemDetail | null }) {
  if (!problem) {
    return <div className="border-r border-[#646669] p-6 md:p-8 text-[#646669]">Loading problem...</div>;
  }

  return (
    <div className="p-6 md:p-8 overflow-y-auto">
      <div className="max-w-2xl">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-[#e2b714] text-2xl">{problemId}.</span>
            <h1 className="text-[#d1d0c5]">{problem.name}</h1>
          </div>
          <div className="flex gap-4 text-sm text-[#646669]">
            <span>Time limit: {problem.time_limit_ms}ms</span>
            <span>Memory limit: {problem.memory_limit_mb} MB</span>
          </div>
        </div>

        <section className="mb-8">
          <p className="text-[#d1d0c5] leading-relaxed whitespace-pre-wrap">{problem.statement}</p>
        </section>

        <section className="mb-8">
          <h3 className="text-[#e2b714] mb-3">Input</h3>
          <div className="bg-[#2c2e31] border border-[#646669] rounded p-4">
            <p className="text-[#d1d0c5] text-sm leading-relaxed">{problem.input_format}</p>
          </div>
        </section>

        <section className="mb-8">
          <h3 className="text-[#e2b714] mb-3">Output</h3>
          <div className="bg-[#2c2e31] border border-[#646669] rounded p-4">
            <p className="text-[#d1d0c5] text-sm leading-relaxed">{problem.output_format}</p>
          </div>
        </section>

        <section className="mb-8">
          <h3 className="text-[#e2b714] mb-3">Examples</h3>
          <div className="space-y-4">
            {problem.samples.map((sample, index) => (
              <div key={index} className="grid md:grid-cols-2 gap-4">
                <div>
                  <div className="text-[#646669] text-xs mb-2">Input</div>
                  <div className="bg-[#2c2e31] border border-[#646669] rounded p-3">
                    <pre className="text-[#d1d0c5] text-sm whitespace-pre-wrap">{sample.input}</pre>
                  </div>
                </div>
                <div>
                  <div className="text-[#646669] text-xs mb-2">Output</div>
                  <div className="bg-[#2c2e31] border border-[#646669] rounded p-3">
                    <pre className="text-[#d1d0c5] text-sm whitespace-pre-wrap">{sample.output}</pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {problem.note && (
          <section>
            <h3 className="text-[#e2b714] mb-3">Note</h3>
            <p className="text-[#646669] text-sm leading-relaxed">{problem.note}</p>
          </section>
        )}
      </div>
    </div>
  );
}

function CodeEditor({
  problemLabel,
  code,
  setCode,
  selectedLanguage,
  setSelectedLanguage,
  languages,
  languagesLoaded,
  onSubmit,
  submitMessage,
  onRun,
  runMessage,
  editorKey,
}: {
  problemLabel: string;
  code: string;
  setCode: (code: string) => void;
  selectedLanguage: string;
  setSelectedLanguage: (lang: string) => void;
  languages: LanguageOption[];
  languagesLoaded: boolean;
  onSubmit: () => void;
  submitMessage: string;
  onRun: () => void;
  runMessage: string;
  editorKey: string;
}) {
  const hasLanguages = languages.length > 0;

  return (
    <div className="flex flex-col bg-[#2c2e31]">
      <div className="border-b border-[#646669] px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="px-2.5 py-1 border border-[#e2b714]/60 text-[#e2b714] rounded text-xs">
            {problemLabel}
          </span>
          <select
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value)}
            disabled={!hasLanguages}
            className="bg-[#323437] border border-[#646669] rounded px-3 py-1.5 text-[#d1d0c5] text-sm focus:outline-none focus:border-[#e2b714]"
          >
            {hasLanguages ? (
              languages.map((language) => (
                <option key={language.id} value={language.id}>
                  {language.label}
                </option>
              ))
            ) : (
              <option value="">{languagesLoaded ? "No online runner" : "Loading..."}</option>
            )}
          </select>
        </div>
        <div className="flex items-center gap-2 text-[#646669] text-xs">
          <span>Tab: 4 spaces</span>
        </div>
      </div>

      <div className="flex-1 relative min-h-[400px]">
        <HighlightedCodeArea key={editorKey} code={code} language={selectedLanguage} onChange={setCode} />
      </div>

      <div className="border-t border-[#646669] px-6 py-4 flex items-center justify-between bg-[#323437]">
        <div className="flex items-center gap-4">
          <button
            onClick={onRun}
            className="px-4 py-1.5 text-sm border border-[#646669] rounded text-[#646669] hover:border-[#e2b714] hover:text-[#e2b714] transition-colors flex items-center gap-2"
          >
            <Play size={14} />
            Run
          </button>
          <span className="text-[#646669] text-xs">{runMessage || "Ctrl + Enter"}</span>
        </div>
        <div className="flex items-center gap-3">
          {submitMessage && <span className="text-[#646669] text-xs">{submitMessage}</span>}
          <button
            onClick={onSubmit}
            disabled={!hasLanguages}
            className="px-6 py-1.5 text-sm bg-[#e2b714] text-[#323437] rounded hover:bg-[#d1a613] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            Submit
          </button>
        </div>
      </div>
    </div>
  );
}

function HighlightedCodeArea({
  code,
  language,
  onChange,
}: {
  code: string;
  language: string;
  onChange: (code: string) => void;
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const isPython = language === "python" || language === "pypy3";
  const keywords = isPython
    ? /\b(import|from|def|class|return|if|elif|else|for|while|in|not|and|or|try|except|with|as|True|False|None|print|input|range|int|float|str|list|dict|set|len|map|sum|max|min)\b/
    : /\b(#include|using|namespace|int|long long|long|double|float|char|bool|string|vector|map|set|queue|stack|return|if|else|for|while|cin|cout|std|true|false|void|auto|const)\b/;

  const renderLine = (line: string, index: number) => {
    const commentStart = isPython ? line.indexOf("#") : line.indexOf("//");
    const codePart = commentStart >= 0 ? line.slice(0, commentStart) : line;
    const commentPart = commentStart >= 0 ? line.slice(commentStart) : "";
    const tokens = codePart.split(/("[^"]*"|'[^']*'|\b\d+(?:\.\d+)?\b)/g);
    return (
      <span key={index}>
        {tokens.map((token, tokenIndex) => {
          if (!token) return null;
          if (/^["']/.test(token)) return <span key={tokenIndex} className="text-[#879f27]">{token}</span>;
          if (/^\d/.test(token)) return <span key={tokenIndex} className="text-[#e2b714]">{token}</span>;
          const parts = token.split(keywords);
          return parts.map((part, partIndex) =>
            keywords.test(part) ? (
              <span key={`${tokenIndex}-${partIndex}`} className="text-[#d19a66]">{part}</span>
            ) : (
              <span key={`${tokenIndex}-${partIndex}`}>{part}</span>
            ),
          );
        })}
        {commentPart && <span className="text-[#646669]">{commentPart}</span>}
        {"\n"}
      </span>
    );
  };

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#2c2e31]">
      <pre
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 min-h-full whitespace-pre-wrap break-words p-6 font-mono text-sm leading-relaxed text-[#d1d0c5]"
        style={{ transform: `translateY(-${scrollTop}px)`, tabSize: 4 }}
      >
        {code.split("\n").map(renderLine)}
      </pre>
      <textarea
        value={code}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          e.preventDefault();
          const target = e.currentTarget;
          const next = `${code.slice(0, target.selectionStart)}    ${code.slice(target.selectionEnd)}`;
          const cursor = target.selectionStart + 4;
          onChange(next);
          window.requestAnimationFrame(() => {
            target.selectionStart = cursor;
            target.selectionEnd = cursor;
          });
        }}
        className="absolute inset-0 w-full h-full resize-none bg-transparent p-6 font-mono text-sm leading-relaxed text-transparent caret-[#d1d0c5] selection:bg-[#e2b71455] focus:outline-none"
        spellCheck={false}
        style={{ tabSize: 4 }}
      />
    </div>
  );
}

function SubmissionsList({ submissions, compact = false }: { submissions: Submission[]; compact?: boolean }) {
  return (
    <div className={compact ? "p-4" : "max-w-5xl mx-auto p-6 space-y-5"}>
      <div className="space-y-3">
        <h3 className="text-[#e2b714]">Мои отправки</h3>
        <div className="flex flex-wrap gap-2 text-xs">
          {VERDICT_LEGEND_ORDER.map((code) => {
            const meta = VERDICT_META[code];
            return (
              <span
                key={code}
                title={meta.description}
                className="inline-flex items-center gap-1.5 px-2 py-1 border border-[#3c3f43] rounded bg-[#2c2e31] text-[#d1d0c5]"
              >
                <span className={`font-mono ${meta.textClass}`}>{meta.short}</span>
                <span className="text-[#646669]">— {meta.label}</span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        {submissions.map((sub) => {
          const meta = getVerdictMeta(sub.status);
          return (
            <div
              key={sub.publicId || sub.id}
              className="border border-[#646669] bg-[#2c2e31] rounded px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:border-[#e2b714] transition-colors"
            >
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <span
                  title={meta.description}
                  className={`px-2 py-0.5 border rounded text-xs font-mono shrink-0 ${meta.badgeClass}`}
                >
                  {meta.short}
                </span>
                <span className={`text-sm shrink-0 ${meta.textClass}`}>{meta.label}</span>
                <span className="text-xs text-[#d1d0c5] truncate">{sub.problem}</span>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[#646669]">
                <span>{sub.language}</span>
                <span>{sub.time}</span>
                <span>{sub.memory}</span>
                <span>{new Date(sub.submittedAt).toLocaleString()}</span>
                <Link
                  to={`/submissions/${sub.publicId}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#e2b714] text-[#e2b714] rounded hover:bg-[#e2b714] hover:text-[#323437] transition-colors"
                >
                  <span>Открыть</span>
                  <ExternalLink size={12} />
                </Link>
              </div>
            </div>
          );
        })}
        {submissions.length === 0 && (
          <div className="text-[#646669] border border-[#3c3f43] rounded p-4 text-sm">
            Пока нет ваших отправок по этой задаче.
          </div>
        )}
      </div>
    </div>
  );
}

function ContestClarifications({
  contestId,
  problemLetters,
  currentProblemLetter,
}: {
  contestId: string;
  problemLetters: string[];
  currentProblemLetter: string;
}) {
  const [items, setItems] = useState<Clarification[]>([]);
  const [selectedLetter, setSelectedLetter] = useState(currentProblemLetter);
  const [question, setQuestion] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const loadClarifications = () => {
    api
      .clarifications(contestId)
      .then((data) => setItems(data))
      .catch((err) => setStatusMessage(err instanceof Error ? err.message : "Failed to load clarifications"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setSelectedLetter(currentProblemLetter);
  }, [currentProblemLetter]);

  useEffect(() => {
    loadClarifications();
    const interval = window.setInterval(loadClarifications, 10000);
    return () => window.clearInterval(interval);
  }, [contestId]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setStatusMessage("Sending question...");
    try {
      const created = await api.createClarification({
        contest_id: contestId,
        problem_letter: selectedLetter === "general" ? "" : selectedLetter,
        question: question.trim(),
      });
      setItems((prev) => [created, ...prev]);
      setQuestion("");
      setStatusMessage("Question submitted.");
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Failed to submit question.");
    }
  };

  const announcements = items.filter((item) => item.status === "broadcast");
  const myQuestions = items.filter((item) => item.status !== "broadcast");

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Ask Question Form */}
      <form onSubmit={handleAsk} className="border border-[#646669] rounded p-5 bg-[#2c2e31] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[#e2b714] text-base">Ask a Question</h2>
          <select
            value={selectedLetter}
            onChange={(e) => setSelectedLetter(e.target.value)}
            className="bg-[#323437] border border-[#646669] rounded px-3 py-1.5 text-sm text-[#d1d0c5] focus:outline-none focus:border-[#e2b714]"
          >
            <option value="general">General (Contest)</option>
            {problemLetters.map((letter) => (
              <option key={letter} value={letter}>
                Problem {letter}
              </option>
            ))}
          </select>
        </div>

        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Describe your question about the problem statement or contest rules..."
          rows={3}
          className="w-full bg-[#323437] border border-[#646669] rounded p-3 text-sm text-[#d1d0c5] placeholder-[#646669] focus:outline-none focus:border-[#e2b714]"
          required
        />

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#646669]">{statusMessage}</span>
          <button
            type="submit"
            className="px-4 py-2 bg-[#e2b714] text-[#323437] rounded text-sm hover:bg-[#d1a613] transition-colors"
          >
            Send Question
          </button>
        </div>
      </form>

      {/* Announcements */}
      <div className="space-y-3">
        <h3 className="text-sm uppercase tracking-wider text-[#e2b714]">Announcements</h3>
        {announcements.length === 0 ? (
          <div className="text-sm text-[#646669] border border-[#3c3f43] rounded p-4">
            {loading ? "Loading announcements..." : "No announcements yet."}
          </div>
        ) : (
          announcements.map((item) => (
            <div key={item.id} className="border border-[#e2b714]/60 bg-[#2c2e31] rounded p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-[#646669]">
                <span className="px-2 py-0.5 border border-[#e2b714] text-[#e2b714] rounded">
                  BROADCAST{item.problemLabel ? ` · ${item.problemLabel}` : ""}
                </span>
                <span>{new Date(item.updatedAt || item.submittedAt).toLocaleString()}</span>
              </div>
              {item.question && item.question !== item.reply && (
                <div className="text-xs text-[#646669]">{item.question}</div>
              )}
              <div className="text-sm text-[#d1d0c5] whitespace-pre-wrap">{item.reply}</div>
            </div>
          ))
        )}
      </div>

      {/* My Questions */}
      <div className="space-y-3">
        <h3 className="text-sm uppercase tracking-wider text-[#d1d0c5]">My Questions</h3>
        {myQuestions.length === 0 ? (
          <div className="text-sm text-[#646669] border border-[#3c3f43] rounded p-4">
            {loading ? "Loading questions..." : "You haven't asked any questions yet."}
          </div>
        ) : (
          myQuestions.map((item) => (
            <div key={item.id} className="border border-[#646669] bg-[#2c2e31] rounded p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#e2b714]">
                  {item.problemLabel || "General"}
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 border rounded uppercase ${
                      item.status === "replied"
                        ? "border-[#879f27] text-[#879f27]"
                        : "border-[#e2b714] text-[#e2b714]"
                    }`}
                  >
                    {item.status}
                  </span>
                  <span className="text-[#646669]">{new Date(item.submittedAt).toLocaleString()}</span>
                </div>
              </div>
              <div className="text-sm text-[#d1d0c5] whitespace-pre-wrap">{item.question}</div>
              {item.reply && (
                <div className="border-t border-[#3c3f43] pt-2 text-sm text-[#879f27] whitespace-pre-wrap">
                  Jury reply: {item.reply}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
