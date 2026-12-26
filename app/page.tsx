import Link from 'next/link'
import { GitPullRequest, Zap, BarChart3, Bell, ArrowRight, GitBranch } from 'lucide-react'

const features = [
  {
    icon: GitPullRequest,
    label: 'PR Analytics',
    desc: 'Cycle time, merge rate, and time to first review for each repo.',
  },
  {
    icon: Zap,
    label: 'AI Reviews',
    desc: 'Get a risk level and review points for any PR diff, on demand.',
  },
  {
    icon: BarChart3,
    label: 'Team Velocity',
    desc: 'Weekly PR activity, plus PRs opened and reviewed per contributor.',
  },
  {
    icon: Bell,
    label: 'Slack Alerts',
    desc: 'Send a list of stale, unreviewed PRs to your Slack workspace.',
  },
]

export default function LandingPage() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* Grid background */}
      <div className="grid-bg pointer-events-none absolute inset-0 opacity-40" />

      {/* Glow orb */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[520px] w-[720px] -translate-x-1/2 rounded-full opacity-20 blur-[120px]"
        style={{ background: 'radial-gradient(ellipse, #7c6dfa 0%, transparent 70%)' }}
      />

      {/* Nav */}
      <header className="relative z-10 flex items-center justify-between px-8 py-6">
        <div className="flex items-center gap-2">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ background: 'var(--accent)' }}
          >
            <GitPullRequest size={16} color="#fff" />
          </div>
          <span className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-1)' }}>
            DevPulse
          </span>
        </div>
        <Link
          href="/login"
          className="mono flex items-center gap-2 rounded-lg px-4 py-2 text-sm transition-all"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            color: 'var(--text-2)',
          }}
        >
          <GitBranch size={14} />
          Sign in
        </Link>
      </header>

      {/* Hero */}
      <main className="relative z-10 mx-auto max-w-4xl px-8 pt-24 text-center">
        <div
          className="mono mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs"
          style={{
            background: 'var(--accent-dim)',
            border: '1px solid var(--accent)',
            color: 'var(--accent-hover)',
          }}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: 'var(--green)' }}
          />
          PR analytics · AI reviews · Slack alerts
        </div>

        <h1
          className="mb-6 text-6xl font-extrabold leading-[1.08] tracking-tight"
          style={{ color: 'var(--text-1)' }}
        >
          Your GitHub PRs,
          <br />
          <span style={{ color: 'var(--accent)' }}>finally legible.</span>
        </h1>

        <p className="mx-auto mb-10 max-w-xl text-lg leading-relaxed" style={{ color: 'var(--text-2)' }}>
          DevPulse connects to your GitHub org and turns PR chaos into clean analytics, AI reviews,
          and Slack alerts for stale PRs.
        </p>

        <Link
          href="/login"
          className="glow inline-flex items-center gap-2 rounded-xl px-8 py-4 text-base font-semibold transition-all hover:opacity-90"
          style={{ background: 'var(--accent)', color: '#fff' }}
        >
          <GitBranch size={18} />
          Continue with GitHub
          <ArrowRight size={16} />
        </Link>

        {/* Features grid */}
        <div className="mt-20 grid grid-cols-2 gap-3">
          {features.map((f) => (
            <div
              key={f.label}
              className="rounded-2xl p-5 text-left transition-all hover:border-white/10"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
            >
              <div
                className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg"
                style={{ background: 'var(--accent-dim)' }}
              >
                <f.icon size={18} style={{ color: 'var(--accent)' }} />
              </div>
              <div className="mb-1 font-semibold" style={{ color: 'var(--text-1)' }}>
                {f.label}
              </div>
              <div className="text-sm leading-relaxed" style={{ color: 'var(--text-2)' }}>
                {f.desc}
              </div>
            </div>
          ))}
        </div>
      </main>

      <footer className="mono relative z-10 py-12 text-center text-xs" style={{ color: 'var(--text-3)' }}>
        DevPulse · built with Next.js 16 + AI
      </footer>
    </div>
  )
}