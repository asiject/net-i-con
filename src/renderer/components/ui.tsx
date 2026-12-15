import type { ButtonHTMLAttributes, ReactNode } from 'react'

const control =
  'w-full rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800'

export const buttonClass =
  'rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900 hover:bg-stone-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800 disabled:cursor-not-allowed disabled:opacity-50'

export const primaryClass =
  'rounded-md bg-stone-900 px-3 py-1.5 text-sm text-stone-50 hover:bg-stone-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800 disabled:cursor-not-allowed disabled:opacity-50'

export const inputClass = control

export const textAreaClass = `${control} min-h-28 font-[inherit]`

export const Button = ({
  variant = 'default',
  className = '',
  type,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary'
}) => (
  <button
    {...props}
    type={type ?? 'button'}
    className={`${variant === 'primary' ? primaryClass : buttonClass} ${className}`}
  />
)

export const Field = ({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint?: string
  children: ReactNode
}) => (
  <div className="flex flex-col gap-1">
    <label htmlFor={id} className="text-sm font-medium text-stone-800">
      {label}
    </label>
    {children}
    {hint ? (
      <p id={`${id}-hint`} className="text-sm text-stone-600">
        {hint}
      </p>
    ) : null}
  </div>
)

export const Panel = ({ children }: { children: ReactNode }) => (
  <section className="rounded-lg border border-stone-200 bg-white p-4">
    {children}
  </section>
)
