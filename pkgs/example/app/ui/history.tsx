import type { Rows, Statement } from "react-pure-db";

const VERB_COLORS: Record<string, string> = {
  INSERT: "text-[light-dark(#0f7a4c,#74dcab)]",
  UPDATE: "text-medium",
  DELETE: "text-high",
};

export function History({ commits }: { commits: Rows["commits"][] }) {
  return (
    <div className="w-[34rem] max-w-full p-6">
      <h2 className="text-lg font-bold">SQL履歴</h2>
      <p className="mt-1 text-sm text-quiet">最近の操作で実行したSQLです。</p>
      <ol className="mt-5 grid gap-5">
        {commits.map(({ id, component, statements, created_at }) => (
          <li key={id} className="grid gap-2 border-t border-line pt-4 font-mono text-xs leading-relaxed">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold">{`<${component} />`}</span>
              <time dateTime={created_at} className="text-quiet" suppressHydrationWarning>
                {new Date(created_at).toLocaleTimeString("ja-JP")}
              </time>
            </div>
            <Statements statements={JSON.parse(statements)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Statements({ statements }: { statements: Statement[] }) {
  if (statements.length === 0) return <p className="text-quiet">差分がないので何も書いていません。</p>;
  return statements.map(({ sql, params }, index) => {
    const verb = sql.split(" ", 1)[0]!;
    return (
      <p key={index} className="wrap-anywhere">
        <span className={`font-bold ${VERB_COLORS[verb]}`}>{verb}</span>
        {sql.slice(verb.length)}
        <span className="block text-quiet">{JSON.stringify(params)}</span>
      </p>
    );
  });
}
