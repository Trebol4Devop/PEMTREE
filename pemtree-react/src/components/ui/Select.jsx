import { useId } from 'react';

export default function Select({
  label,
  error,
  options = [],
  borderless = false,
  className = '',
  id,
  children,
  ...props
}) {
  const generatedId = useId();
  const selectId = id || generatedId;

  return (
    <div className={`flex flex-col gap-1.5 w-full ${className}`}>
      {label && (
        <label
          htmlFor={selectId}
          className="font-bold text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300"
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full rounded-xl px-3.5 py-2.5 text-sm transition duration-200 outline-none
          text-[#172B4D] dark:text-slate-100
          ${borderless
            ? 'border-0 bg-[#F4F5F7] dark:bg-[#0E1624] focus:ring-2 focus:ring-[#3B6988]/20 dark:focus:ring-[#6BA3C8]/20'
            : `border bg-white dark:bg-[#0E1624] border-[#DFE1E6] dark:border-[#3E4C5E] focus:border-[#3B6988] focus:ring-2 focus:ring-[#3B6988]/20 dark:focus:border-[#6BA3C8] dark:focus:ring-[#6BA3C8]/20 ${error ? 'border-[#BF2600] dark:border-[#FF6369] focus:ring-[#BF2600]/20' : ''}`
          }`}
        {...props}
      >
        {children ? children : options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <span className="text-xs text-[#BF2600] dark:text-[#FF6369] font-medium mt-0.5">
          {error}
        </span>
      )}
    </div>
  );
}
