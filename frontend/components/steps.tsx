/** Where somebody is in a form of several steps. */
export const Steps = ({ names, current }: { names: string[]; current: number }) => (
  <ol className="mb-8 flex flex-wrap gap-x-8 gap-y-2">
    {names.map((name, i) => (
      <li key={name} aria-current={i === current ? "step" : undefined} className={`border-b-2 pb-1 ${i === current ? "border-terracotta font-semibold" : "border-transparent text-muted"}`}>
        {i + 1}. {name}
      </li>
    ))}
  </ol>
);
