// Unit conversion. Each factor is the size of the unit in the first unit of its group.
import Decimal from 'decimal.js'

const D = Decimal.clone({ precision: 34 })
type Unit = [name: string, factor: string]
export type Group = 'length' | 'area' | 'volume' | 'weight' | 'temperature'
export const UNITS: Record<Group, Unit[]> = {
  length: [['m', '1'], ['mm', '0.001'], ['cm', '0.01'], ['km', '1000'], ['in', '0.0254'], ['ft', '0.3048'], ['yd', '0.9144'], ['mi', '1609.344'], ['nmi', '1852']],
  area: [['m²', '1'], ['cm²', '0.0001'], ['km²', '1000000'], ['dunam', '1000'], ['ha', '10000'], ['in²', '0.00064516'], ['ft²', '0.09290304'], ['yd²', '0.83612736'], ['acre', '4046.8564224']],
  volume: [['L', '1'], ['mL', '0.001'], ['m³', '1000'], ['cm³', '0.001'], ['in³', '0.016387064'], ['ft³', '28.316846592'], ['gal (US)', '3.785411784'], ['gal (UK)', '4.54609'], ['fl oz (US)', '0.0295735295625']],
  weight: [['kg', '1'], ['g', '0.001'], ['mg', '0.000001'], ['t', '1000'], ['lb', '0.45359237'], ['oz', '0.028349523125'], ['oz t', '0.0311034768']],
  temperature: [['°C', '1'], ['°F', '1'], ['K', '1']],
}

export function convert(value: string, group: Group, from: string, to: string): string {
  const v = new D(value)
  let r: Decimal
  if (group === 'temperature') {
    const c = from === '°F' ? v.sub(32).mul(5).div(9) : from === 'K' ? v.sub('273.15') : v
    r = to === '°F' ? c.mul(9).div(5).add(32) : to === 'K' ? c.add('273.15') : c
  } else {
    const f = (n: string) => UNITS[group].find(u => u[0] === n)![1]
    r = v.mul(f(from)).div(f(to))
  }
  return r.toSignificantDigits(10).toFixed()
}
