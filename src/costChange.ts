export type Driver = { name: string; pp: number }

// Positive contributions mean a cost took a smaller share of sales.
export function costChange({ name, pp }: Driver) {
  const category = name === 'Employees' ? 'Staff costs' : name
  const difference = Math.abs(pp).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return (
    category +
    ' ' +
    (pp < 0 ? 'rose' : 'fell') +
    ' by ₹' +
    difference +
    ' per ₹100 of sales compared with a year earlier.'
  )
}
