export const Progress = ({ value }: { value: number }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
    <div className="h-full rounded-full bg-neutral-900 transition-all duration-500" style={{ width: `${value}%` }} />
  </div>
)
