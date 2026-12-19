export interface VerdictMeta {
  short: string;
  label: string;
  description: string;
  textClass: string;
  badgeClass: string;
}

export const VERDICT_META: Record<string, VerdictMeta> = {
  AC: {
    short: "AC",
    label: "Принято",
    description: "Accepted — все тесты пройдены успешно",
    textClass: "text-[#879f27]",
    badgeClass: "border-[#879f27] text-[#879f27] bg-[#879f27]/10",
  },
  WA: {
    short: "WA",
    label: "Неправильный ответ",
    description: "Wrong Answer — вывод программы не совпал с ожидаемым",
    textClass: "text-[#ca4754]",
    badgeClass: "border-[#ca4754] text-[#ca4754] bg-[#ca4754]/10",
  },
  TLE: {
    short: "TLE",
    label: "Превышено время",
    description: "Time Limit Exceeded — программа работала дольше лимита времени",
    textClass: "text-[#ca4754]",
    badgeClass: "border-[#ca4754] text-[#ca4754] bg-[#ca4754]/10",
  },
  MLE: {
    short: "MLE",
    label: "Превышена память",
    description: "Memory Limit Exceeded — превышен лимит оперативной памяти",
    textClass: "text-[#ca4754]",
    badgeClass: "border-[#ca4754] text-[#ca4754] bg-[#ca4754]/10",
  },
  RE: {
    short: "RE",
    label: "Ошибка выполнения",
    description: "Runtime Error — программа завершилась с ошибкой во время работы",
    textClass: "text-[#ca4754]",
    badgeClass: "border-[#ca4754] text-[#ca4754] bg-[#ca4754]/10",
  },
  CE: {
    short: "CE",
    label: "Ошибка компиляции",
    description: "Compilation Error — код не скомпилировался",
    textClass: "text-[#ca4754]",
    badgeClass: "border-[#ca4754] text-[#ca4754] bg-[#ca4754]/10",
  },
  Pending: {
    short: "Pending",
    label: "В очереди",
    description: "Посылка ожидает свободного раннера",
    textClass: "text-[#e2b714]",
    badgeClass: "border-[#e2b714] text-[#e2b714] bg-[#e2b714]/10",
  },
  Running: {
    short: "Running",
    label: "Проверяется",
    description: "Идёт компиляция или запуск на тестах",
    textClass: "text-[#e2b714]",
    badgeClass: "border-[#e2b714] text-[#e2b714] bg-[#e2b714]/10",
  },
};

export const VERDICT_LEGEND_ORDER = ["AC", "WA", "TLE", "MLE", "RE", "CE"] as const;

export function getVerdictMeta(status: string): VerdictMeta {
  return (
    VERDICT_META[status] ?? {
      short: status,
      label: status,
      description: status,
      textClass: "text-[#d1d0c5]",
      badgeClass: "border-[#646669] text-[#d1d0c5]",
    }
  );
}
