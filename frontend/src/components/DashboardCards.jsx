import { Users, Code2, Cpu, Layers } from 'lucide-react';

export default function DashboardCards({ stats }) {
  const cards = [
    {
      label: 'Total Registered Students',
      value: stats?.totalStudents ?? 0,
      caption: 'All enrolled branches',
      icon: Users,
      accent: 'text-[#a3e635]',
      ring: 'border-[#a3e635]/30 bg-[#a3e635]/10',
    },
    {
      label: 'CSE Students',
      value: stats?.cseStudents ?? 0,
      caption: 'Computer Science & Eng.',
      icon: Code2,
      accent: 'text-[#10b981]',
      ring: 'border-[#10b981]/30 bg-[#10b981]/10',
    },
    {
      label: 'AI/ML Students',
      value: stats?.aimlStudents ?? 0,
      caption: 'Artificial Intelligence & ML',
      icon: Cpu,
      accent: 'text-[#34d399]',
      ring: 'border-[#34d399]/30 bg-[#34d399]/10',
    },
    {
      label: 'Other Branch Students',
      value: stats?.otherBranchStudents ?? 0,
      caption: 'CSD, CCE, ECE, ICB, MECH',
      icon: Layers,
      accent: 'text-[#6ee7b7]',
      ring: 'border-[#10b981]/25 bg-[#10b981]/10',
    },
  ];

  return (
    <section aria-label="Dashboard statistics" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="cyber-card group rounded-2xl p-3.5 transition duration-200 hover:-translate-y-0.5 hover:border-[#10b981]/45 sm:p-5"
          >
            <div className="flex items-start justify-between gap-2 sm:gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#94a3b8] sm:text-xs">
                  {card.label}
                </p>
                <p className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#f0fdf4] sm:mt-2 sm:text-3xl">
                  {card.value}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#94a3b8] sm:mt-1 sm:text-xs">
                  {card.caption}
                </p>
              </div>
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border sm:h-11 sm:w-11 ${card.ring} ${card.accent} transition group-hover:shadow-[0_0_20px_rgba(16,185,129,0.25)]`}
              >
                <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
