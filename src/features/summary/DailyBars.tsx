import { useReducedMotion } from 'framer-motion'
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DayPoint } from '@/domain/stats'
import { cn } from '@/lib/cn'
import { capitalize, relativeDayLabel } from '@/lib/dates'
import { formatBRL, formatBRLCompact } from '@/lib/format'

interface DailyBarsProps {
  days: DayPoint[]
  today: string
  average: number
}

interface Point {
  day: number
  date: string
  cents: number
}

const TICKS = [1, 5, 10, 15, 20, 25, 30]

/**
 * Gasto por dia do mês. Uma série só, barras finas: hoje em violeta, dias
 * passados em cinza, dias futuros (agendados) mais apagados. Linha tracejada
 * marca a média diária. Toque/hover mostra o valor do dia.
 */
export function DailyBars({ days, today, average }: DailyBarsProps) {
  const reduce = useReducedMotion()
  const data: Point[] = days.map((d) => ({ day: Number(d.date.slice(8, 10)), date: d.date, cents: d.cents }))
  const max = Math.max(...data.map((d) => d.cents), average, 1)

  return (
    <div className="chart h-[188px] select-none">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 4, bottom: 0, left: 0 }} barCategoryGap="14%" accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" ticks={TICKS.filter((t) => t <= data.length)} interval={0} tickLine={false} axisLine tickMargin={8} />
          <YAxis
            width={54}
            tickCount={3}
            domain={[0, Math.ceil(max * 1.08)]}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => (v === 0 ? '0' : formatBRLCompact(v))}
          />
          <Tooltip cursor={{ radius: 4 }} content={<DayTooltip today={today} />} isAnimationActive={false} />
          {average > 0 && (
            <ReferenceLine
              y={average}
              strokeDasharray="3 4"
              ifOverflow="extendDomain"
              label={{ value: 'média', position: 'insideTopRight', fontSize: 11, dy: -12 }}
            />
          )}
          <Bar dataKey="cents" maxBarSize={14} radius={[3, 3, 0, 0]} minPointSize={0} isAnimationActive={!reduce} animationDuration={700} animationEasing="ease-out">
            {data.map((d) => (
              <Cell
                key={d.date}
                className={cn(d.date === today ? 'fill-accent' : d.date > today ? 'fill-fg/[0.08]' : 'fill-fg/20', 'transition-[fill]')}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function DayTooltip({ active, payload, today }: { active?: boolean; payload?: { payload: Point }[]; today: string }) {
  const point = payload?.[0]?.payload
  if (!active || !point) return null
  return (
    <div className="rounded-md border border-line-strong bg-surface-2/95 px-3 py-2 shadow-float backdrop-blur">
      <p className="text-caption text-fg-subtle">
        {capitalize(relativeDayLabel(point.date, today))}
        {point.date > today && ' · agendado'}
      </p>
      <p className="tabular text-small font-semibold text-fg">{formatBRL(point.cents)}</p>
    </div>
  )
}
