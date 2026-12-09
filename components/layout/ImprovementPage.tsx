import { site } from "@/lib/site";

export function ImprovementPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-20">
      <div className="max-w-md text-center">
        <p className="font-mono text-xs text-neutral-500">{site.name}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          블로그를 개선하고 있습니다
        </h1>
        <p className="mt-4 text-sm leading-7 text-neutral-600 dark:text-neutral-400">
          더 나은 모습으로 곧 돌아오겠습니다.
          <br />
          잠시 후 다시 방문해 주세요.
        </p>
      </div>
    </main>
  );
}
